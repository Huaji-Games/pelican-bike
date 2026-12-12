package main

import (
	"io"
	"log"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	maxConnections = 24
	idleTimeout    = 10 * time.Minute
	writeTimeout   = 2 * time.Second
	// Server shutdown must not let a handful of stalled clients hold the
	// process open for one write timeout each.
	closeWriteTimeout = 400 * time.Millisecond
	// Whole shutdown budget. Connections are closed concurrently, so this is
	// the total time a stalled client can add to process exit.
	shutdownTimeout = 500 * time.Millisecond
	// 15 fps keeps telnet bandwidth sane while still feeling alive. The
	// simulation is time-based, so a slow client never changes physics.
	frameInterval = time.Second / 15
)

// Disable line wrap: every row is exactly 80 cells and gets rewritten in place.
const enterScreen = "\x1b[?1049h\x1b[?7l\x1b[?25l\x1b[2J\x1b[H"
const leaveScreen = "\x1b[0m\x1b[?7h\x1b[?25h\x1b[?1049l"

// TuiServerOptions configures the telnet room.
type TuiServerOptions struct {
	Port int
	Host string
	// Lang is the default UI language; individual players can toggle it with L.
	Lang Lang
	// DisableBots starts every ride with the local bot flock turned off.
	DisableBots bool
}

// TuiServer is a running telnet room.
type TuiServer struct {
	mu        sync.Mutex
	listeners []net.Listener
	conns     map[*clientConn]struct{}
	order     []*clientConn
	worldSeed uint32
	nextRider int
	closed    bool
	closeOnce sync.Once
	wg        sync.WaitGroup
	lang      Lang
	// disableBots is the server-wide default for fresh connections.
	disableBots bool
}

type clientConn struct {
	srv       *TuiServer
	socket    net.Conn
	id        string
	label     string
	game      *Game
	previous  []string
	done      chan struct{}
	closeOnce sync.Once
	// writeMu serialises the render loop with shutdown. Each write also sets
	// its own deadline, so the two paths cannot inherit each other's timeout.
	writeMu sync.Mutex
}

// writeWithDeadline prevents one client that stops reading from pinning the
// render goroutine forever. A timed-out write is fatal for that connection.
func writeWithDeadline(conn net.Conn, text string, timeout time.Duration) error {
	if err := conn.SetWriteDeadline(time.Now().Add(timeout)); err != nil {
		return err
	}
	_, err := io.WriteString(conn, text)
	_ = conn.SetWriteDeadline(time.Time{})
	return err
}

// send is the single write path for an established connection. Holding the
// mutex means a shutdown frame can never interleave with a render frame.
func (c *clientConn) send(text string, timeout time.Duration) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	return writeWithDeadline(c.socket, text, timeout)
}

func (c *clientConn) write(text string) bool {
	if err := c.send(text, writeTimeout); err != nil {
		c.closeOnce.Do(func() { close(c.done) })
		_ = c.socket.Close()
		return false
	}
	return true
}

// StartTuiServer listens on the requested address and returns a handle used by
// tests and the main process.
func StartTuiServer(options TuiServerOptions) (*TuiServer, error) {
	lang := options.Lang
	if lang != LangEN && lang != LangZH {
		lang = LangZH
	}
	server := &TuiServer{
		conns:       make(map[*clientConn]struct{}),
		worldSeed:   uint32(time.Now().UnixMilli()) ^ uint32(os.Getpid())*0x9e3779b1,
		lang:        lang,
		disableBots: options.DisableBots,
	}

	primary, err := net.Listen("tcp", net.JoinHostPort(options.Host, strconv.Itoa(options.Port)))
	if err != nil {
		return nil, err
	}
	server.listeners = append(server.listeners, primary)
	boundPort := primary.Addr().(*net.TCPAddr).Port
	log.Printf("[tui] listening on %s:%d", options.Host, boundPort)

	// Binding 0.0.0.0 (or 127.0.0.1) is IPv4-only. Some clients resolve
	// `localhost` to ::1 and get connection refused, which looks like "the
	// second player can't join". Add a matching IPv6 socket on the same port,
	// but never fail startup when this host has IPv6 disabled.
	var companionHost, companionLabel string
	switch options.Host {
	case "0.0.0.0":
		companionHost, companionLabel = "::", "[::]"
	case "127.0.0.1":
		companionHost, companionLabel = "::1", "[::1]"
	}
	if companionHost != "" {
		extra, extraErr := net.Listen("tcp6", net.JoinHostPort(companionHost, strconv.Itoa(boundPort)))
		if extraErr != nil {
			log.Printf("[tui] %s listener unavailable: %v", companionLabel, extraErr)
		} else {
			server.listeners = append(server.listeners, extra)
			log.Printf("[tui] listening on %s:%d", companionLabel, boundPort)
		}
	}

	for _, listener := range server.listeners {
		server.wg.Add(1)
		go server.acceptLoop(listener)
	}
	return server, nil
}

// Addr is the primary listener address, useful for ephemeral test ports.
func (s *TuiServer) Addr() net.Addr {
	if len(s.listeners) == 0 {
		return nil
	}
	return s.listeners[0].Addr()
}

func (s *TuiServer) acceptLoop(listener net.Listener) {
	defer s.wg.Done()
	for {
		socket, err := listener.Accept()
		if err != nil {
			return
		}
		s.accept(socket)
	}
}

func (s *TuiServer) accept(socket net.Conn) {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		socket.Close()
		return
	}
	if len(s.conns) >= maxConnections {
		s.mu.Unlock()
		_ = writeWithDeadline(socket, "Server is full, please try again later.\r\n", closeWriteTimeout)
		socket.Close()
		return
	}
	s.nextRider++
	conn := &clientConn{
		srv:    s,
		socket: socket,
		id:     "r" + strconv.Itoa(s.nextRider),
		label:  "P" + strconv.Itoa(s.nextRider),
		game:   NewGame(s.worldSeed, GameOptions{Lang: s.lang, SharedSeed: true, DisableBots: s.disableBots}),
		done:   make(chan struct{}),
	}
	s.conns[conn] = struct{}{}
	s.order = append(s.order, conn)
	s.wg.Add(1)
	s.mu.Unlock()

	go conn.run()
}

// Close disconnects every rider and stops listening.
func (s *TuiServer) Close() {
	s.closeOnce.Do(func() {
		s.mu.Lock()
		s.closed = true
		conns := make([]*clientConn, 0, len(s.conns))
		for conn := range s.conns {
			conns = append(conns, conn)
		}
		s.mu.Unlock()

		for _, listener := range s.listeners {
			_ = listener.Close()
		}

		// Close connections concurrently so N slow clients cost one shutdown
		// budget instead of N write timeouts. The wait below is capped, and
		// force-closing any survivor unblocks a render write stuck in progress.
		var writes sync.WaitGroup
		for _, conn := range conns {
			writes.Add(1)
			go func(c *clientConn) {
				defer writes.Done()
				c.shutdown()
			}(conn)
		}
		done := make(chan struct{})
		go func() {
			writes.Wait()
			close(done)
		}()
		select {
		case <-done:
		case <-time.After(shutdownTimeout):
			for _, conn := range conns {
				_ = conn.socket.Close()
			}
			<-done
		}
	})

	finished := make(chan struct{})
	go func() {
		s.wg.Wait()
		close(finished)
	}()
	select {
	case <-finished:
	case <-time.After(time.Second):
	}
}

// shutdown stops a rider's render loop, paints the leave screen through the
// shared write path, then releases the socket.
func (c *clientConn) shutdown() {
	c.closeOnce.Do(func() { close(c.done) })
	_ = c.send(leaveScreen, closeWriteTimeout)
	_ = c.socket.Close()
}

func (s *TuiServer) remove(conn *clientConn) {
	s.mu.Lock()
	delete(s.conns, conn)
	for i, other := range s.order {
		if other == conn {
			s.order = append(s.order[:i], s.order[i+1:]...)
			break
		}
	}
	s.mu.Unlock()
}

// peerSnapshots copies the live state of every other rider in the room.
func (s *TuiServer) peerSnapshots(self *clientConn) []PeerSnapshot {
	s.mu.Lock()
	others := make([]*clientConn, 0, len(s.order))
	for _, conn := range s.order {
		if conn != self {
			others = append(others, conn)
		}
	}
	s.mu.Unlock()

	peers := make([]PeerSnapshot, 0, len(others))
	for _, conn := range others {
		live := conn.game.RiderState()
		if live.Phase != PhaseRunning {
			continue
		}
		peers = append(peers, PeerSnapshot{
			ID:       conn.id,
			Label:    conn.label,
			Scroll:   live.Scroll,
			Y:        live.Y,
			Airborne: live.Airborne,
			Phase:    live.Phase,
		})
	}
	return peers
}

func (c *clientConn) run() {
	defer func() {
		c.socket.Close()
		c.srv.remove(c)
		c.srv.wg.Done()
	}()

	if tcp, ok := c.socket.(*net.TCPConn); ok {
		_ = tcp.SetNoDelay(true)
		_ = tcp.SetKeepAlive(true)
		_ = tcp.SetKeepAlivePeriod(20 * time.Second)
	}

	// Ask the client for character-at-a-time input and no local echo.
	if !c.write(string([]byte{255, 251, 1, 255, 251, 3})) { // IAC WILL ECHO, IAC WILL SGA
		return
	}
	if !c.write(enterScreen) {
		return
	}

	c.previous = make([]string, Rows)
	log.Printf("[tui] %s joined", c.label)
	if !c.paint() {
		return
	}

	input := make(chan string, 16)
	go c.readLoop(input)

	ticker := time.NewTicker(frameInterval)
	defer ticker.Stop()
	lastInput := time.Now()
	lastTick := time.Now()

	for {
		select {
		case <-c.done:
			return
		case <-ticker.C:
			now := time.Now()
			dt := now.Sub(lastTick).Seconds()
			if dt > 0.1 {
				dt = 0.1
			}
			lastTick = now
			c.game.SetPeers(c.srv.peerSnapshots(c))
			c.game.Tick(dt)
			if !c.paint() {
				return
			}
			if time.Since(lastInput) > idleTimeout {
				c.quit()
				return
			}
		case chunk, ok := <-input:
			if !ok {
				return
			}
			lastInput = time.Now()
			if c.handleInput(chunk) {
				c.quit()
				return
			}
		}
	}
}

func (c *clientConn) readLoop(input chan<- string) {
	defer close(input)
	buffer := make([]byte, 1024)
	for {
		n, err := c.socket.Read(buffer)
		if n > 0 {
			text := mapCursorKeys(string(stripTelnet(buffer[:n])))
			if text != "" {
				select {
				case input <- text:
				default:
				}
			}
		}
		if err != nil {
			return
		}
	}
}

// paint writes only the rows that changed since the last frame.
func (c *clientConn) paint() bool {
	lines := c.game.Frame()
	var output strings.Builder
	for row, line := range lines {
		if line == c.previous[row] {
			continue
		}
		c.previous[row] = line
		// Full-width rows, wrap disabled: no erase-to-end needed and no risk
		// of eating the last column after the cursor clamps at 80.
		output.WriteString("\x1b[")
		output.WriteString(strconv.Itoa(row + 1))
		output.WriteString(";1H")
		output.WriteString(line)
	}
	if output.Len() == 0 {
		return true
	}
	return c.write(output.String())
}

func (c *clientConn) quit() {
	_ = c.write(leaveScreen + copyFor(c.game.Language()).Exit + "\r\n")
}

func (c *clientConn) handleInput(text string) bool {
	for _, key := range text {
		switch {
		case key == 'q' || key == 'Q' || key == '\x03':
			return true
		case key == 'r' || key == 'R':
			c.game.Press(ActionRestart)
		case key == 'c' || key == 'C':
			c.game.Press(ActionColor)
			// Force a full repaint after switching between plain and ANSI frames.
			c.previous = make([]string, Rows)
		case key == 'l' || key == 'L':
			c.game.Press(ActionLang)
			// Wide glyphs change cell boundaries, so repaint the whole grid.
			c.previous = make([]string, Rows)
		case key == 'm' || key == 'M':
			c.game.Press(ActionMode)
			c.previous = make([]string, Rows)
		case key == 'b' || key == 'B':
			c.game.Press(ActionBots)
		case key == '1':
			c.game.Press(ActionChoose1)
		case key == '2':
			c.game.Press(ActionChoose2)
		case key == '3':
			c.game.Press(ActionChoose3)
		case key == ' ' || key == 'w' || key == 'W' || key == '\r' || key == '\n':
			c.game.Press(ActionJump)
		case key == 'd' || key == 'D':
			c.game.Press(ActionBoost)
		case key == 's' || key == 'S':
			c.game.Press(ActionTuck)
		case key == 'a' || key == 'A':
			c.game.Press(ActionBrake)
		}
	}
	return false
}

var cursorKeys = strings.NewReplacer(
	"\x1b[A", "w", "\x1bOA", "w", "\x1b[1A", "w", "\x1b[1;2A", "w", "\x1b[1;5A", "w",
	"\x1b[B", "s", "\x1bOB", "s", "\x1b[1B", "s", "\x1b[2B", "s", "\x1b[1;2B", "s", "\x1b[1;5B", "s",
	"\x1b[C", "d", "\x1bOC", "d", "\x1b[1C", "d", "\x1b[1;2C", "d", "\x1b[1;5C", "d",
	"\x1b[D", "a", "\x1bOD", "a", "\x1b[1D", "a", "\x1b[1;2D", "a", "\x1b[1;5D", "a",
)

func mapCursorKeys(text string) string {
	return cursorKeys.Replace(text)
}

// stripTelnet drops telnet IAC negotiation so it never leaks into game input.
func stripTelnet(data []byte) []byte {
	out := make([]byte, 0, len(data))
	for i := 0; i < len(data); i++ {
		value := data[i]
		if value != 0xff {
			out = append(out, value)
			continue
		}
		if i+1 >= len(data) {
			break
		}
		command := data[i+1]
		if command == 0xff {
			out = append(out, 0xff)
			i++
			continue
		}
		if command >= 251 && command <= 254 {
			// WILL/WONT/DO/DONT + option byte.
			i += 2
			continue
		}
		if command == 250 {
			// Subnegotiation: skip until IAC SE.
			i += 2
			for i < len(data)-1 && !(data[i] == 0xff && data[i+1] == 240) {
				i++
			}
			i++
			continue
		}
		// Remaining two-byte commands.
		i++
	}
	return out
}

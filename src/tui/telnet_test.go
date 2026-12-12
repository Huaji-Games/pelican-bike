package main

import (
	"net"
	"strings"
	"sync"
	"testing"
	"time"
)

func readUntil(t *testing.T, conn net.Conn, needle string, timeout time.Duration) string {
	t.Helper()
	deadline := time.Now().Add(timeout)
	buffer := make([]byte, 4096)
	var seen strings.Builder
	for time.Now().Before(deadline) {
		_ = conn.SetReadDeadline(deadline)
		n, err := conn.Read(buffer)
		if n > 0 {
			seen.Write(buffer[:n])
			if strings.Contains(seen.String(), needle) {
				return seen.String()
			}
		}
		if err != nil {
			break
		}
	}
	t.Fatalf("did not see %q within %s; got %q", needle, timeout, seen.String())
	return ""
}

func TestTelnetRoomAcceptsTwoRidersAndDrawsGhosts(t *testing.T) {
	server, err := StartTuiServer(TuiServerOptions{Port: 0, Host: "127.0.0.1", Lang: LangZH})
	if err != nil {
		t.Fatalf("start server: %v", err)
	}
	defer server.Close()

	first, err := net.Dial("tcp", server.Addr().String())
	if err != nil {
		t.Fatalf("first dial: %v", err)
	}
	defer first.Close()
	readUntil(t, first, "PELICAN'T RIDE", 3*time.Second)

	second, err := net.Dial("tcp", server.Addr().String())
	if err != nil {
		t.Fatalf("second dial: %v", err)
	}
	defer second.Close()
	readUntil(t, second, "PELICAN'T RIDE", 3*time.Second)

	if _, err := first.Write([]byte(" ")); err != nil {
		t.Fatalf("start first rider: %v", err)
	}
	if _, err := second.Write([]byte(" ")); err != nil {
		t.Fatalf("start second rider: %v", err)
	}

	// The first rider should see the second as a labelled ghost once both are
	// running on the shared course.
	readUntil(t, first, "[P2]", 5*time.Second)
}

func TestWriteDeadlineUnblocksAStalledClient(t *testing.T) {
	server, client := net.Pipe()
	defer server.Close()
	defer client.Close()

	// Nobody reads from the other end, so this write must time out instead of
	// pinning the render loop forever.
	started := time.Now()
	err := writeWithDeadline(server, strings.Repeat("x", 2048), 40*time.Millisecond)
	if err == nil {
		t.Fatal("expected a write timeout")
	}
	if elapsed := time.Since(started); elapsed > time.Second {
		t.Fatalf("write deadline took too long: %v", elapsed)
	}
}

func TestClientWriteClosesDoneWhenThePeerIsGone(t *testing.T) {
	socket, peer := net.Pipe()
	_ = peer.Close()
	defer socket.Close()

	conn := &clientConn{socket: socket, done: make(chan struct{})}
	if conn.write("hello") {
		t.Fatal("expected the write to fail")
	}
	select {
	case <-conn.done:
	default:
		t.Fatal("a failed write must signal the connection to stop")
	}
}

func TestCloseIsBoundedWhenWritesAreStalled(t *testing.T) {
	server := &TuiServer{conns: make(map[*clientConn]struct{})}
	peers := make([]net.Conn, 0, 4)
	var writers sync.WaitGroup

	for i := 0; i < 4; i++ {
		socket, peer := net.Pipe()
		conn := &clientConn{socket: socket, done: make(chan struct{})}
		server.conns[conn] = struct{}{}
		peers = append(peers, peer)

		// Simulate a render write that grabbed the lock and then stalled on a
		// client that never reads.
		writers.Add(1)
		go func(c *clientConn) {
			defer writers.Done()
			_ = c.write(strings.Repeat("x", 32))
		}(conn)
	}

	time.Sleep(50 * time.Millisecond)

	started := time.Now()
	server.Close()
	if elapsed := time.Since(started); elapsed > shutdownTimeout+time.Second {
		t.Fatalf("Close waited too long for stalled writers: %v", elapsed)
	}

	for _, peer := range peers {
		_ = peer.Close()
	}
	writers.Wait()
}

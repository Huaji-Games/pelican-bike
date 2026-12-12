package main

import (
	"net"
	"strings"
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

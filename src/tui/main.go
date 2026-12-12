package main

import (
	"fmt"
	"log"
	"os"
	"os/signal"
	"runtime"
	"strconv"
	"strings"
	"syscall"
)

func readPort(raw string) (int, error) {
	if strings.TrimSpace(raw) == "" {
		return 2333, nil
	}
	value, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || value < 1 || value > 65535 {
		return 0, fmt.Errorf("invalid TUI_PORT: %q (expected an integer between 1 and 65535)", raw)
	}
	return value, nil
}

func readLang(raw string) Lang {
	value := strings.ToLower(strings.TrimSpace(raw))
	if value == "en" || value == "zh" {
		return Lang(value)
	}
	return LangZH
}

func readBots(raw string) bool {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "0", "off", "false", "no", "none":
		return false
	default:
		return true
	}
}

func main() {
	log.SetFlags(0)

	// `--check` lets deployments prove the binary matches the target CPU and
	// can actually be executed before PM2 replaces a running game with it.
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "--check", "-check", "--version", "-version":
			fmt.Printf("pelicant-tui (%s/%s)\n", runtime.GOOS, runtime.GOARCH)
			return
		}
	}

	port, err := readPort(os.Getenv("TUI_PORT"))
	if err != nil {
		log.Fatal(err)
	}
	host := strings.TrimSpace(os.Getenv("TUI_HOST"))
	if host == "" {
		host = "0.0.0.0"
	}
	lang := readLang(os.Getenv("TUI_LANG"))
	botsEnabled := readBots(os.Getenv("TUI_BOTS"))

	server, err := StartTuiServer(TuiServerOptions{
		Port:        port,
		Host:        host,
		Lang:        lang,
		DisableBots: !botsEnabled,
	})
	if err != nil {
		log.Fatalf("[tui] failed to listen on %s:%d: %v", host, port, err)
	}

	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
	received := <-signals
	log.Printf("[tui] %s, shutting down", received)
	server.Close()
}

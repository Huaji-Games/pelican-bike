package main

import (
	"fmt"
	"log"
	"os"
	"os/signal"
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

func main() {
	log.SetFlags(0)

	port, err := readPort(os.Getenv("TUI_PORT"))
	if err != nil {
		log.Fatal(err)
	}
	host := strings.TrimSpace(os.Getenv("TUI_HOST"))
	if host == "" {
		host = "0.0.0.0"
	}
	lang := readLang(os.Getenv("TUI_LANG"))

	server, err := StartTuiServer(TuiServerOptions{Port: port, Host: host, Lang: lang})
	if err != nil {
		log.Fatalf("[tui] failed to listen on %s:%d: %v", host, port, err)
	}

	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
	received := <-signals
	log.Printf("[tui] %s, shutting down", received)
	server.Close()
}

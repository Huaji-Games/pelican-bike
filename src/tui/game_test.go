package main

import (
	"math"
	"reflect"
	"regexp"
	"testing"
)

var ansiPattern = regexp.MustCompile("\x1b\\[[0-9;]*m")

func stripAnsi(line string) string {
	return ansiPattern.ReplaceAllString(line, "")
}

func TestEveryFrameStaysEightyByTwentyFour(t *testing.T) {
	for _, lang := range []Lang{LangEN, LangZH} {
		game := NewGame(1, GameOptions{Lang: lang})
		plain := game.Render()
		if len(plain) != Rows {
			t.Fatalf("expected %d rows, got %d", Rows, len(plain))
		}
		for _, row := range plain {
			if width := DisplayWidth(row); width != Cols {
				t.Fatalf("row width %d != %d: %q", width, Cols, row)
			}
		}
		ansi := game.RenderAnsi()
		for i, row := range ansi {
			if got := stripAnsi(row); got != plain[i] {
				t.Fatalf("colour shifted glyphs on row %d: %q != %q", i, got, plain[i])
			}
		}
	}
}

func TestCalmRideAdvancesJumpsAndLands(t *testing.T) {
	game := NewGame(2, GameOptions{Calm: true})
	game.Press(ActionJump)
	for i := 0; i < 10; i++ {
		game.Tick(1.0 / 60.0)
	}
	before := game.State()
	if before.Phase != PhaseRunning {
		t.Fatalf("expected running, got %s", before.Phase)
	}
	if before.Airborne {
		t.Fatal("must be on the ground before jumping")
	}

	game.Press(ActionJump)
	game.Tick(0.05)
	if !game.State().Airborne {
		t.Fatal("a jump must leave the road")
	}
	if game.State().Y >= before.Y {
		t.Fatalf("row numbers must shrink while the bike rises: %f >= %f", game.State().Y, before.Y)
	}

	guard := 0
	for game.State().Airborne && guard < 300 {
		game.Tick(1.0 / 60.0)
		guard++
	}
	if game.State().Airborne {
		t.Fatal("and it must come back down")
	}
	if game.State().Distance < before.Distance {
		t.Fatal("distance must not go backwards")
	}
}

func TestObstacleCostsSpeedButNeverEndsTheRun(t *testing.T) {
	game := NewGame(5, GameOptions{})
	game.Press(ActionJump)
	sawHit := false
	for i := 0; i < 60*60 && game.State().Phase != PhaseOver; i++ {
		if game.State().Phase == PhaseBlessing {
			game.Press(ActionChoose1)
		}
		game.Tick(1.0 / 30.0)
		if game.State().Hits > 0 {
			sawHit = true
		}
	}
	if !sawHit {
		t.Fatal("the ride should have hit something over a minute")
	}
	state := game.State()
	if state.Cause != "" && state.Cause != "surge" && state.Cause != "finish" {
		t.Fatalf("unexpected end: %s", state.Cause)
	}
}

func TestIdleRiderIsEventuallyCaughtByTheSurge(t *testing.T) {
	game := NewGame(10, GameOptions{})
	game.Press(ActionJump)
	guard := 0
	for game.State().Phase != PhaseOver && guard < 60*400 {
		if game.State().Phase == PhaseBlessing {
			game.Press(ActionChoose1)
		}
		game.Tick(1.0 / 30.0)
		guard++
	}
	state := game.State()
	if state.Phase != PhaseOver {
		t.Fatal("the surge must eventually catch an idle rider")
	}
	if state.Cause != "surge" {
		t.Fatalf("expected surge, got %q", state.Cause)
	}
}

func TestModeSelectionCyclesAndLocksOnceRiding(t *testing.T) {
	game := NewGame(14, GameOptions{Calm: true, Lang: LangEN})
	if game.State().Mode != ModeInfinite {
		t.Fatalf("expected infinite, got %s", game.State().Mode)
	}
	game.Press(ActionMode)
	if game.State().Target != 300 {
		t.Fatalf("expected 300, got %d", game.State().Target)
	}
	game.Press(ActionMode)
	if game.State().Target != 600 {
		t.Fatalf("expected 600, got %d", game.State().Target)
	}
	game.Press(ActionMode)
	if game.State().Target != 1000 {
		t.Fatalf("expected 1000, got %d", game.State().Target)
	}
	game.Press(ActionMode)
	if game.State().Mode != ModeInfinite {
		t.Fatalf("expected cycle back to infinite, got %s", game.State().Mode)
	}
	game.Press(ActionMode)
	game.Press(ActionJump)
	target := game.State().Target
	game.Press(ActionMode)
	if game.State().Target != target {
		t.Fatal("the choice must lock once riding")
	}
}

func TestSameSeedReplaysTheSameCalmCourse(t *testing.T) {
	a := NewGame(6, GameOptions{Calm: true})
	b := NewGame(6, GameOptions{Calm: true})
	a.Press(ActionJump)
	b.Press(ActionJump)
	for i := 0; i < 600; i++ {
		a.Tick(1.0 / 60.0)
		b.Tick(1.0 / 60.0)
	}
	if !reflect.DeepEqual(a.State(), b.State()) {
		t.Fatal("the same seed must replay the same course")
	}
}

func TestFixedModeFinishesAtTheTarget(t *testing.T) {
	target := 300
	game := NewGame(21, GameOptions{Calm: true, Mode: ModeFixed, TargetMeters: &target})
	game.Press(ActionJump)
	guard := 0
	for game.State().Phase != PhaseOver && guard < 60*200 {
		if game.State().Phase == PhaseBlessing {
			game.Press(ActionChoose1)
		}
		game.Tick(1.0 / 30.0)
		guard++
	}
	state := game.State()
	if state.Phase != PhaseOver {
		t.Fatal("the fixed ride must finish")
	}
	if state.Cause != "finish" {
		t.Fatalf("expected finish, got %q", state.Cause)
	}
	if state.Distance != target {
		t.Fatalf("expected %dm, got %dm", target, state.Distance)
	}
}

func TestCanvasWideGlyphsOccupyTwoCells(t *testing.T) {
	canvas := NewCanvas(6, 1)
	canvas.Text(1, 0, "鹈鹕", "", "")
	if DisplayWidth(canvas.Lines()[0]) != 6 {
		t.Fatalf("wide text must keep the row width stable: %q", canvas.Lines()[0])
	}
	if canvas.Get(2, 0) != " " || canvas.Get(4, 0) != " " {
		t.Fatal("the right half of a wide glyph must read as a blank tail")
	}
}

func TestReadPortAndLang(t *testing.T) {
	port, err := readPort("")
	if err != nil || port != 2333 {
		t.Fatalf("default port: %d %v", port, err)
	}
	if _, err := readPort("0"); err == nil {
		t.Fatal("port 0 must be rejected")
	}
	if _, err := readPort("abc"); err == nil {
		t.Fatal("non-numeric port must be rejected")
	}
	if got := readLang(" EN "); got != LangEN {
		t.Fatalf("expected en, got %s", got)
	}
	if got := readLang("fr"); got != LangZH {
		t.Fatalf("expected zh fallback, got %s", got)
	}
	for _, raw := range []string{"", "1", "on", "true", "yes"} {
		if !readBots(raw) {
			t.Fatalf("expected bots on for %q", raw)
		}
	}
	for _, raw := range []string{"0", "off", "false", "no", "none", " OFF "} {
		if readBots(raw) {
			t.Fatalf("expected bots off for %q", raw)
		}
	}
}

func TestMathHelpers(t *testing.T) {
	if got := jsRound(2.5); got != 3 {
		t.Fatalf("jsRound(2.5) = %f", got)
	}
	if got := jsRound(-2.5); got != -2 {
		t.Fatalf("jsRound(-2.5) = %f", got)
	}
	if got := scoreText(123); got != "000123" {
		t.Fatalf("scoreText = %q", got)
	}
	if got := distanceText(12345); got != "12.3k" {
		t.Fatalf("distanceText = %q", got)
	}
	if math.Abs(hash(42, 7)-hash(42, 7)) > 0 {
		t.Fatal("hash must be deterministic")
	}
}

func TestStripTelnetAndCursorKeys(t *testing.T) {
	input := []byte{255, 251, 1, 'a', 255, 250, 24, 1, 255, 240, 'b'}
	if got := string(stripTelnet(input)); got != "ab" {
		t.Fatalf("stripTelnet = %q", got)
	}
	if got := mapCursorKeys("\x1b[A\x1b[B\x1b[1;5C\x1bOD"); got != "wsda" {
		t.Fatalf("cursor mapping = %q", got)
	}
}

func TestBotsRideAlongAndStayInsideTheFrame(t *testing.T) {
	game := NewGame(77, GameOptions{})
	game.Press(ActionJump)
	sawBots := false
	modes := map[BotMode]bool{}
	for i := 0; i < 30*25; i++ {
		switch game.State().Phase {
		case PhaseBlessing:
			game.Press(ActionChoose1)
		case PhaseOver:
			game.Press(ActionRestart)
		}
		game.Tick(1.0 / 30.0)

		game.mu.Lock()
		if len(game.bots) > 0 {
			sawBots = true
		}
		for _, bot := range game.bots {
			modes[bot.Mode] = true
			if math.IsNaN(bot.Scroll) || math.IsNaN(bot.Y) ||
				math.IsInf(bot.Scroll, 0) || math.IsInf(bot.Y, 0) {
				game.mu.Unlock()
				t.Fatalf("bot %s left the world: %+v", bot.ID, bot)
			}
		}
		game.mu.Unlock()

		if i%20 == 0 {
			for _, row := range game.Render() {
				if width := DisplayWidth(row); width != Cols {
					t.Fatalf("bot frame row width %d != %d: %q", width, Cols, row)
				}
			}
		}
	}
	if !sawBots {
		t.Fatal("the ride should have company")
	}
	if !modes[BotSkyfall] && !modes[BotWipeout] && !modes[BotRocket] {
		t.Fatal("the bots never did anything funny")
	}
}

func TestBotSkyfallLandsAndKeepsRiding(t *testing.T) {
	game := NewGame(99, GameOptions{})
	game.Press(ActionJump)

	game.mu.Lock()
	game.bots = nil
	game.spawnBotLocked(BotSkyfall)
	id := game.bots[0].ID
	startY := game.bots[0].Y
	game.mu.Unlock()
	if startY >= float64(ViewTop) {
		t.Fatalf("a skyfall bot should start above the view: y=%f", startY)
	}

	landed := false
	for i := 0; i < 30*10 && !landed; i++ {
		game.Tick(1.0 / 30.0)
		game.mu.Lock()
		for _, bot := range game.bots {
			if bot.ID == id && bot.Mode == BotRiding && !bot.Airborne {
				landed = true
			}
		}
		game.mu.Unlock()
	}
	if !landed {
		t.Fatal("the skyfall bot must eventually hit the ground")
	}
}

func TestBotWipeoutAndRocketRecover(t *testing.T) {
	game := NewGame(123, GameOptions{})
	game.Press(ActionJump)

	game.mu.Lock()
	game.bots = nil
	game.spawnBotLocked(BotRiding)
	id := game.bots[0].ID
	game.startBotWipeoutLocked(&game.bots[0])
	game.mu.Unlock()

	for i := 0; i < 30*5; i++ {
		game.Tick(1.0 / 30.0)
	}
	game.mu.Lock()
	if len(game.bots) == 0 || game.bots[0].ID != id || game.bots[0].Mode == BotWipeout {
		game.mu.Unlock()
		t.Fatal("a wiped-out bot must get back on the bike")
	}
	game.startBotRocketLocked(&game.bots[0])
	game.mu.Unlock()

	for i := 0; i < 30*5; i++ {
		game.Tick(1.0 / 30.0)
	}
	game.mu.Lock()
	mode := BotRiding
	if len(game.bots) > 0 {
		mode = game.bots[0].Mode
	}
	game.mu.Unlock()
	if mode == BotRocket {
		t.Fatal("a rocket bot must run out of rocket")
	}
}

func TestBotsCanStartDisabled(t *testing.T) {
	game := NewGame(5, GameOptions{DisableBots: true})
	game.Press(ActionJump)
	for i := 0; i < 30*20; i++ {
		switch game.State().Phase {
		case PhaseBlessing:
			game.Press(ActionChoose1)
		case PhaseOver:
			game.Press(ActionRestart)
		}
		game.Tick(1.0 / 30.0)
		if bots := game.State().Bots; bots != 0 {
			t.Fatalf("bots must stay off for the whole ride, got %d", bots)
		}
	}
}

func TestBotsToggleWithB(t *testing.T) {
	game := NewGame(8, GameOptions{})
	game.Press(ActionJump)
	if game.State().Bots == 0 {
		t.Fatal("the ride should start with a bot")
	}

	game.Press(ActionBots)
	if game.State().Bots != 0 {
		t.Fatal("B must clear the local flock")
	}
	game.Tick(1.0 / 30.0)
	if game.State().Bots != 0 {
		t.Fatal("disabled bots must not respawn")
	}

	game.Press(ActionBots)
	if game.State().Bots == 0 {
		t.Fatal("B must bring the flock back")
	}
}

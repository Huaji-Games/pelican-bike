package main

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"sync"
)

// Pelican't Ride: Infinite Flow - the terminal edition.
//
// Pure game state and rendering: no IO, no timers. Tick(dt) advances the run
// and Render() / RenderAnsi() return a full 80x24 frame, so any transport
// (telnet today, SSH later) can reuse it. The only mutable package state is the
// shared best score, which is what makes separate telnet sessions compete.

const (
	Cols = 80
	Rows = 24

	footer        = Rows - 1
	playerX       = 10
	playerCenter  = playerX + HeroW/2
	biomeSpan     = 1700
	relicSpan     = 900
	cruise        = 27.0
	maxSpeed      = 62.0
	gravity       = 72.0
	jumpV         = 32.0
	tideStart     = -30.0
	metersPerUnit = 0.1
)

var (
	bestMu       sync.Mutex
	highScore    int
	bestDistance int
)

type Phase string

const (
	PhaseReady    Phase = "ready"
	PhaseRunning  Phase = "running"
	PhaseBlessing Phase = "blessing"
	PhaseOver     Phase = "over"
)

type RideMode string

const (
	ModeInfinite RideMode = "infinite"
	ModeFixed    RideMode = "fixed"
)

// FixedTargets are the fixed-distance finishes offered by pressing M on the
// READY panel.
var fixedTargets = []int{300, 600, 1000}

type Action string

const (
	ActionJump    Action = "jump"
	ActionBoost   Action = "boost"
	ActionTuck    Action = "tuck"
	ActionBrake   Action = "brake"
	ActionMode    Action = "mode"
	ActionRestart Action = "restart"
	ActionChoose1 Action = "choose1"
	ActionChoose2 Action = "choose2"
	ActionChoose3 Action = "choose3"
	ActionColor   Action = "color"
	ActionLang    Action = "language"
	ActionBots    Action = "bots"
)

type Hazard struct {
	Kind   HazardKind
	WX     float64
	W      int
	H      int
	Art    []string
	Alt    float64
	Drift  float64
	Bob    float64
	Dead   bool
	Passed bool
}

type Fish struct {
	WX     float64
	Alt    float64
	Golden bool
	Phase  float64
	Dead   bool
}

type Particle struct {
	X       float64
	Y       float64
	VX      float64
	VY      float64
	Life    float64
	Max     float64
	Char    rune
	Style   string
	Gravity float64
}

type ToastState struct {
	Text  string
	Style string
	TTL   float64
}

type GameOptions struct {
	// Calm disables hazards, the tide and the local bot flock; used by the
	// attract loop and tests.
	Calm bool
	// Lang is the UI language; Chinese by default because the cabinet lives in
	// a zh terminal.
	Lang Lang
	// SharedSeed keeps the same hazard/fish course after a restart, for shared
	// races.
	SharedSeed bool
	// Mode `fixed` ends the ride at TargetMeters; defaults to the endless mode.
	Mode RideMode
	// TargetMeters is the finish distance for fixed mode; ignored in infinite
	// mode.
	TargetMeters *int
	// DisableBots starts the ride with the local bot flock turned off. Players
	// can toggle it with B.
	DisableBots bool
}

// PeerSnapshot is another live rider, pushed in by the telnet room every frame.
type PeerSnapshot struct {
	ID       string
	Label    string
	Scroll   float64
	Y        float64
	Airborne bool
	Phase    Phase
}

// RiderState is the live position other connections use to draw a ghost.
type RiderState struct {
	Scroll   float64
	Y        float64
	Airborne bool
	Phase    Phase
}

type GameState struct {
	Phase    Phase
	Lang     Lang
	Mode     RideMode
	Target   int
	Cause    string
	Distance int
	Score    int
	Fish     int
	Combo    int
	MaxCombo int
	Hits     int
	Tide     float64
	Speed    float64
	Stamina  float64
	Shields  int
	MaxJumps int
	Relics   map[BlessingID]int
	Offers   []BlessingID
	Airborne bool
	Diving   bool
	Braking  bool
	Drafting bool
	Peers    int
	Bots     int
	Y        float64
	Hazards  int
	Fishes   int
}

type Game struct {
	mu sync.Mutex

	seed       uint32
	calm       bool
	sharedSeed bool
	rng        func() float64
	fxRng      func() float64
	runCount   int

	phase       Phase
	colour      bool
	lang        Lang
	mode        RideMode
	target      int
	time        float64
	scroll      float64
	speed       float64
	y           float64
	vy          float64
	airborne    bool
	jumpsLeft   int
	tuck        float64
	diveFx      float64
	brakeTimer  float64
	stamina     float64
	boostPad    float64
	invuln      float64
	stumble     float64
	combo       int
	comboTimer  float64
	maxCombo    int
	fish        int
	score       float64
	hits        int
	tideX       float64
	spawnCursor float64
	nextRelic   float64
	biomeIndex  int
	bubbleTimer float64
	overAt      float64
	cause       string

	// The run that just ended, frozen so cycling modes on the OVER panel cannot
	// rewrite it.
	runMode      RideMode
	runTarget    int
	finishMeters int

	hazards      []Hazard
	fishes       []Fish
	particles    []Particle
	offers       []BlessingDef
	owned        map[BlessingID]int
	toastState   *ToastState
	peers        []PeerSnapshot
	peerCooldown map[string]float64
	drafting     float64
	draftFx      float64
	draftOn      bool

	bots          []Bot
	botsEnabled   bool
	botRng        func() float64
	botSpawnTimer float64
	botToastTimer float64
	botSerial     int

	maxJumps  int
	jumpPower float64
	speedMult float64
	scoreMult float64
	magnet    int
	shields   int
	glide     int
	feast     int
	undertow  int
	boostCost int
	regen     float64
}

// NewGame builds a ride from a seed. The same seed always replays the same
// course.
func NewGame(seed uint32, options GameOptions) *Game {
	game := &Game{
		seed:         seed,
		calm:         options.Calm,
		lang:         LangZH,
		sharedSeed:   options.SharedSeed,
		mode:         ModeInfinite,
		colour:       true,
		phase:        PhaseReady,
		botsEnabled:  !options.DisableBots,
		owned:        make(map[BlessingID]int),
		peerCooldown: make(map[string]float64),
	}
	if options.Lang == LangEN {
		game.lang = LangEN
	}
	if options.Mode == ModeFixed {
		target := fixedTargets[0]
		if options.TargetMeters != nil {
			target = normalizeTarget(*options.TargetMeters)
		}
		game.mode = ModeFixed
		game.target = target
	}
	game.rng = mulberry32(game.seed)
	game.fxRng = mulberry32(game.seed ^ 0x9e3779b9)
	game.y = groundOr(playerCenter)
	game.resetRunDefaults()
	return game
}

func (g *Game) resetRunDefaults() {
	g.speed = cruise
	g.vy = 0
	g.airborne = false
	g.jumpsLeft = 1
	g.tuck = 0
	g.diveFx = 0
	g.brakeTimer = 0
	g.stamina = 100
	g.boostPad = 0
	g.invuln = 0
	g.stumble = 0
	g.combo = 0
	g.comboTimer = 0
	g.maxCombo = 0
	g.fish = 0
	g.score = 0
	g.hits = 0
	g.tideX = tideStart
	g.spawnCursor = Cols
	g.nextRelic = relicSpan
	g.biomeIndex = 0
	g.bubbleTimer = 0
	g.overAt = 0
	g.cause = ""
	g.runMode = ModeInfinite
	g.runTarget = 0
	g.finishMeters = 0
	g.hazards = nil
	g.fishes = nil
	g.particles = nil
	g.offers = nil
	g.owned = make(map[BlessingID]int)
	g.peerCooldown = make(map[string]float64)
	g.drafting = 0
	g.draftFx = 0
	g.draftOn = false
	g.maxJumps = 1
	g.jumpPower = 1
	g.speedMult = 1
	g.scoreMult = 1
	g.magnet = 0
	g.shields = 0
	g.glide = 0
	g.feast = 0
	g.undertow = 0
	g.boostCost = 26
	g.regen = 5.5

	g.bots = nil
	g.botRng = mulberry32(g.seed ^ 0x00b07b07)
	g.botSpawnTimer = 0
	g.botToastTimer = 0
	g.botSerial = 0
}

// ColourEnabled reports whether the client asked for ANSI colour.
func (g *Game) ColourEnabled() bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.colour
}

// Language is the current UI language.
func (g *Game) Language() Lang {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.lang
}

// SetPeers replaces the ghost riders shown alongside this game.
func (g *Game) SetPeers(peers []PeerSnapshot) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.peers = append(g.peers[:0:0], peers...)
}

// RiderState is the live position other connections use for this ghost.
func (g *Game) RiderState() RiderState {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.riderStateLocked()
}

func (g *Game) riderStateLocked() RiderState {
	return RiderState{Scroll: g.scroll, Y: g.y, Airborne: g.airborne, Phase: g.phase}
}

// Press applies one key action.
func (g *Game) Press(action Action) {
	g.mu.Lock()
	defer g.mu.Unlock()
	switch action {
	case ActionColor:
		g.colour = !g.colour
	case ActionLang:
		if g.lang == LangZH {
			g.lang = LangEN
		} else {
			g.lang = LangZH
		}
		g.toastState = nil
	case ActionMode:
		g.cycleModeLocked()
	case ActionBots:
		g.toggleBotsLocked()
	case ActionRestart:
		g.startLocked()
	case ActionJump:
		if g.phase == PhaseReady || g.phase == PhaseOver {
			g.startLocked()
			return
		}
		if g.phase == PhaseRunning {
			g.jumpLocked()
		}
	case ActionBoost:
		if g.phase == PhaseRunning {
			g.boostLocked()
		}
	case ActionTuck:
		if g.phase == PhaseRunning && g.airborne && g.stumble <= 0 && g.tuck <= 0 {
			g.tuck = 0.9
			g.diveFx = 0
			g.vy += 10
			g.puffLocked(playerX+2, g.y-2, 5, []rune{'v', '|', '\\'}, UI.Spark, 1.6)
		}
	case ActionBrake:
		if g.phase == PhaseRunning {
			g.brakeLocked()
		}
	case ActionChoose1:
		g.chooseLocked(0)
	case ActionChoose2:
		g.chooseLocked(1)
	case ActionChoose3:
		g.chooseLocked(2)
	}
}

// Tick advances the simulation.
func (g *Game) Tick(dt float64) {
	g.mu.Lock()
	defer g.mu.Unlock()
	step := math.Max(0, math.Min(0.1, dt))
	g.time += step
	g.updateParticlesLocked(step)
	if g.toastState != nil {
		g.toastState.TTL -= step
		if g.toastState.TTL <= 0 {
			g.toastState = nil
		}
	}

	if g.phase == PhaseReady {
		g.attractLocked(step)
		return
	}
	if g.phase != PhaseRunning {
		return
	}
	g.updateRunningLocked(step)
}

func (g *Game) cycleModeLocked() {
	if g.phase == PhaseRunning || g.phase == PhaseBlessing {
		return
	}
	if g.mode == ModeInfinite {
		g.mode = ModeFixed
		g.target = fixedTargets[0]
	} else {
		index := -1
		for i, target := range fixedTargets {
			if target == g.target {
				index = i
				break
			}
		}
		if index < 0 || index == len(fixedTargets)-1 {
			g.mode = ModeInfinite
			g.target = 0
		} else {
			g.target = fixedTargets[index+1]
		}
	}
	g.toastState = nil
}

// State returns a plain snapshot for tests and transports.
func (g *Game) State() GameState {
	g.mu.Lock()
	defer g.mu.Unlock()
	relics := make(map[BlessingID]int, len(g.owned))
	for id, count := range g.owned {
		relics[id] = count
	}
	offers := make([]BlessingID, len(g.offers))
	for i, offer := range g.offers {
		offers[i] = offer.ID
	}
	distance := g.metersLocked()
	if g.cause == "finish" {
		distance = g.finishMeters
	}
	return GameState{
		Phase:    g.phase,
		Lang:     g.lang,
		Mode:     g.mode,
		Target:   g.target,
		Cause:    g.cause,
		Distance: distance,
		Score:    int(math.Floor(g.score)),
		Fish:     g.fish,
		Combo:    g.combo,
		MaxCombo: g.maxCombo,
		Hits:     g.hits,
		Tide:     g.tideX,
		Speed:    g.speed,
		Stamina:  g.stamina,
		Shields:  g.shields,
		MaxJumps: g.maxJumps,
		Relics:   relics,
		Offers:   offers,
		Airborne: g.airborne,
		Diving:   g.tuck > 0 && g.airborne,
		Braking:  g.brakeTimer > 0,
		Drafting: g.drafting > 0,
		Peers:    len(g.peers),
		Bots:     len(g.bots),
		Y:        g.y,
		Hazards:  len(g.hazards),
		Fishes:   len(g.fishes),
	}
}

// Render returns plain text rows for tests and non-colour clients.
func (g *Game) Render() []string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.buildCanvasLocked().Lines()
}

// RenderAnsi returns rows with grouped SGR escape sequences.
func (g *Game) RenderAnsi() []string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.buildCanvasLocked().AnsiLines()
}

// Frame returns the frame the client asked for: plain text when colour is off,
// grouped ANSI otherwise.
func (g *Game) Frame() []string {
	g.mu.Lock()
	defer g.mu.Unlock()
	canvas := g.buildCanvasLocked()
	if g.colour {
		return canvas.AnsiLines()
	}
	return canvas.Lines()
}

func (g *Game) metersLocked() int {
	return int(math.Floor(g.scroll * metersPerUnit))
}

func (g *Game) startLocked() {
	g.runCount++
	if g.sharedSeed {
		g.rng = mulberry32(g.seed)
	} else {
		g.rng = mulberry32(g.seed + uint32(g.runCount)*0x85ebca6b)
	}
	g.fxRng = mulberry32(g.seed ^ uint32(g.runCount)*0x9e3779b9)
	g.phase = PhaseRunning
	g.runMode = g.mode
	if g.mode == ModeFixed {
		g.runTarget = g.target
	} else {
		g.runTarget = 0
	}
	g.finishMeters = 0
	g.scroll = 0
	g.speed = cruise
	g.y = groundOr(playerCenter)
	g.vy = 0
	g.airborne = false
	g.jumpsLeft = 1
	g.tuck = 0
	g.diveFx = 0
	g.brakeTimer = 0
	g.stamina = 100
	g.boostPad = 0
	g.invuln = 1.1
	g.stumble = 0
	g.combo = 0
	g.comboTimer = 0
	g.maxCombo = 0
	g.fish = 0
	g.score = 0
	g.hits = 0
	g.tideX = tideStart
	g.hazards = nil
	g.fishes = nil
	g.particles = nil
	g.offers = nil
	g.owned = make(map[BlessingID]int)
	g.peerCooldown = make(map[string]float64)
	g.drafting = 0
	g.draftFx = 0
	g.draftOn = false
	g.spawnCursor = Cols + 12
	g.nextRelic = relicSpan
	g.biomeIndex = 0
	g.bubbleTimer = 0
	g.overAt = 0
	g.cause = ""
	g.maxJumps = 1
	g.jumpPower = 1
	g.speedMult = 1
	g.scoreMult = 1
	g.magnet = 0
	g.shields = 0
	g.glide = 0
	g.feast = 0
	g.undertow = 0
	g.boostCost = 26
	g.regen = 5.5

	g.bots = nil
	g.botRng = mulberry32(g.seed ^ 0x00b07b07 ^ uint32(g.runCount)*0x27d4eb2d)
	g.botSpawnTimer = 0
	g.botToastTimer = 0
	g.botSerial = 0
	g.seedBotsLocked()
}

func (g *Game) attractLocked(step float64) {
	g.scroll += 5 * step
	g.speed = cruise
	g.y = groundOr(g.scroll + playerCenter)
	g.biomeIndex = int(math.Floor(g.scroll/biomeSpan)) % len(biomes)
}

func (g *Game) updateRunningLocked(step float64) {
	g.invuln = math.Max(0, g.invuln-step)
	g.tuck = math.Max(0, g.tuck-step)
	g.brakeTimer = math.Max(0, g.brakeTimer-step)
	g.stumble = math.Max(0, g.stumble-step)
	g.boostPad *= math.Exp(-1.9 * step)
	if g.stumble <= 0 {
		g.stamina = math.Min(100, g.stamina+g.regen*step)
	}
	for id, ttl := range g.peerCooldown {
		left := ttl - step
		if left <= 0 {
			delete(g.peerCooldown, id)
		} else {
			g.peerCooldown[id] = left
		}
	}
	g.drafting = g.peerDraftLocked()

	wx := g.scroll + playerCenter
	ground, groundOK := groundHeight(wx)
	slope := groundSlope(wx)
	braking := g.brakeTimer > 0
	var target float64
	if g.stumble > 0 {
		target = 9
	} else {
		target = math.Min(
			maxSpeed,
			(cruise+math.Min(14, float64(g.metersLocked())*0.0035)+float64(g.combo)*0.35)*g.speedMult+
				g.boostPad+
				g.drafting*6+
				slope*11,
		)
		if braking {
			target *= 0.55
		}
	}
	g.speed += (target - g.speed) * math.Min(1, step*2.6)
	g.speed = math.Max(10, g.speed)
	g.scroll += g.speed * step

	g.score += step * (6 + g.speed*0.3) * (1 + float64(g.combo)*0.04) * g.scoreMult

	if g.mode == ModeFixed && g.scroll+playerCenter >= float64(g.target)/metersPerUnit {
		g.finishLocked()
		return
	}

	if groundOK {
		g.updateVerticalLocked(step, &ground)
	} else {
		g.updateVerticalLocked(step, nil)
	}
	if g.phase != PhaseRunning {
		return
	}

	g.spawnAheadLocked()
	g.moveHazardsLocked(step)
	g.updateBotsLocked(step)
	g.collectFishLocked()
	g.checkHazardsLocked()
	if g.phase != PhaseRunning {
		return
	}
	g.checkPeerCollisionsLocked()
	g.updatePeerTrailsLocked(step)
	if g.phase != PhaseRunning {
		return
	}

	if g.comboTimer > 0 {
		g.comboTimer -= step
		if g.comboTimer <= 0 {
			g.combo = 0
		}
	}

	if !g.calm {
		// The surge is a pressure clock, not a reflex test: a clean rider who
		// keeps their speed up slowly pulls away, while repeated crashes let it
		// close the gap.
		rate := 0.55 + float64(g.metersLocked())/1800 - float64(g.undertow)*0.4
		relief := math.Max(0, g.speed-28) * 0.05
		if g.boostPad > 0.4 {
			relief += 0.45
		}
		g.tideX += (rate - relief) * step
		if g.tideX >= playerX-1 {
			g.crashLocked("surge")
			return
		}
		g.updateTideBubblesLocked(step)
	}

	if g.scroll >= g.nextRelic {
		g.openRelicsLocked()
		return
	}

	index := int(math.Floor(g.scroll/biomeSpan)) % len(biomes)
	if index != g.biomeIndex {
		g.biomeIndex = index
		biome := biomes[index]
		g.toastLocked(biomeName(biome, g.lang), biome.Accent, 1.6)
		g.confettiLocked(playerX+4, g.y-3, biome.Accent, 8)
	}
}

func (g *Game) updateVerticalLocked(step float64, ground *float64) {
	if !g.airborne {
		if ground == nil || *ground > g.y+0.45 {
			g.airborne = true
			g.vy = 0
		} else {
			g.y = *ground
		}
	}

	if !g.airborne {
		return
	}

	gv := gravity * math.Max(0.35, 1-float64(g.glide)*0.22)
	if g.tuck > 0 {
		gv *= 2.15
	}
	g.vy += gv * step
	g.y += g.vy * step

	if ground != nil && g.y >= *ground {
		impact := g.vy
		diving := g.tuck > 0
		g.y = *ground
		g.vy = 0
		g.airborne = false
		g.jumpsLeft = g.maxJumps
		g.tuck = 0
		if impact > 9 || diving {
			spread := 2.2
			count := 7
			if diving {
				spread = 3.4
				count = 12
			}
			g.puffLocked(playerX+3, g.y, count, []rune{'.', '*', '\''}, UI.Dust, spread)
			g.score += 2 * g.scoreMult
		}
		return
	}

	if g.y > Rows+3 {
		g.splashLocked()
	}
}

// splash drops the rider into a chasm: remount on the far side instead of
// ending the run.
func (g *Game) splashLocked() {
	wx := int(math.Floor(g.scroll + playerCenter))
	safe := -1
	for ahead := 2; ahead < 240; ahead++ {
		probe := wx + ahead
		if _, ok := groundHeight(float64(probe)); ok {
			if _, ok2 := groundHeight(float64(probe) + 2); ok2 {
				safe = probe
				break
			}
		}
	}
	if safe < 0 {
		for back := 0; back < 240; back++ {
			probe := wx - back
			if _, ok := groundHeight(float64(probe)); ok {
				if _, ok2 := groundHeight(float64(probe) - 2); ok2 {
					safe = probe
					break
				}
			}
		}
	}
	if safe < 0 {
		safe = wx
	}
	g.scroll = math.Max(0, float64(safe-playerCenter))
	g.y = groundOr(float64(safe))
	g.vy = 0
	g.airborne = false
	g.speed = 10
	g.stumble = 0.9
	g.invuln = math.Max(g.invuln, 1.6)
	g.combo = 0
	g.comboTimer = 0
	g.hits++
	g.stamina = math.Max(0, g.stamina-16)
	g.score = math.Max(0, g.score-30)
	// Close in hard, but don't clip through the rider; the surge still has to
	// take the last few units on the next ticks.
	g.raiseTideLocked(4)
	g.puffLocked(playerX+3, g.y, 14, []rune{'~', 'o', '.'}, UI.WaterFoam, 3.4)
	g.toastLocked(copyFor(g.lang).Splash, UI.WaterFoam, 1.1)
}

func (g *Game) jumpLocked() {
	if g.stumble > 0 || g.jumpsLeft <= 0 {
		return
	}
	first := !g.airborne
	g.jumpsLeft--
	g.airborne = true
	power := 1.0
	if !first {
		power = 0.86
	}
	g.vy = -jumpV * g.jumpPower * power
	count := 4
	if first {
		count = 7
	}
	g.puffLocked(playerX+2, g.y, count, []rune{'.', '\'', '-'}, UI.Dust, 1.8)
	if !first {
		g.puffLocked(playerX+4, g.y-2, 3, []rune{'*'}, UI.Spark, 1.2)
	}
}

func (g *Game) boostLocked() {
	if g.stumble > 0 {
		return
	}
	if g.stamina < float64(g.boostCost) {
		g.toastLocked(copyFor(g.lang).Tired, UI.Warn, 0.7)
		return
	}
	g.stamina -= float64(g.boostCost)
	g.boostPad = math.Min(17, g.boostPad+7)
	g.tideX = math.Max(-40, g.tideX-0.8)
	g.score += 2 * g.scoreMult
	g.puffLocked(playerX-1, g.y-2, 8, []rune{'-', '~', '='}, UI.Boost, 4.4)
}

// brakeLocked scrubs speed to line up a landing or dodge a gull.
func (g *Game) brakeLocked() {
	if g.stumble > 0 {
		return
	}
	g.brakeTimer = 0.55
	g.puffLocked(playerX+1, g.y, 3, []rune{'-', '.'}, UI.Dust, 1.2)
}

func (g *Game) updateTideBubblesLocked(step float64) {
	g.bubbleTimer -= step
	if g.bubbleTimer > 0 || g.tideX < -2 {
		return
	}
	g.bubbleTimer = 0.16
	x := math.Max(0, math.Floor(g.tideX))
	y := float64(ViewTop+2) + g.fxRng()*12
	vx := 2 + g.fxRng()*5
	vy := -2 - g.fxRng()*2
	ch := '~'
	if g.fxRng() < 0.4 {
		ch = 'o'
	}
	g.particles = append(g.particles, Particle{
		X:       x,
		Y:       y,
		VX:      vx,
		VY:      vy,
		Life:    0.7,
		Max:     0.7,
		Char:    ch,
		Style:   UI.WaterFoam,
		Gravity: 0,
	})
}

func (g *Game) spawnAheadLocked() {
	if g.calm {
		return
	}
	horizon := g.scroll + Cols + 10
	for g.spawnCursor < horizon {
		at := g.spawnCursor
		biome := g.biomeAtLocked(at)
		kind := biome.HazardWeights[int(math.Floor(g.rng()*float64(len(biome.HazardWeights))))]
		art, ok := wideHazardArt[kind]
		if !ok || g.rng() >= 0.4 {
			art = hazardArt[kind]
		}
		width := len([]rune(art[0]))
		height := len(art)

		nearGull := false
		nearGround := false
		for i := range g.hazards {
			hazard := &g.hazards[i]
			if math.Abs(hazard.WX-at) < 58 {
				if hazard.Kind == HazardGull {
					nearGull = true
				} else {
					nearGround = true
				}
			}
		}
		blocked := false
		if kind == HazardGull {
			blocked = nearGround || !solidSpan(at-10, float64(width)+30)
		} else {
			blocked = nearGull
		}

		if !blocked && solidSpan(at, float64(width)) {
			alt := 0.0
			if kind == HazardGull {
				alt = 4.6 + g.rng()*2.6
			}
			g.hazards = append(g.hazards, Hazard{
				Kind: kind,
				WX:   at,
				W:    width,
				H:    height,
				Art:  art,
				Alt:  alt,
				Bob:  g.rng() * math.Pi * 2,
			})
		}

		if g.rng() < 0.68 && kind != HazardGull {
			count := 3 + int(math.Floor(g.rng()*4))
			base := at + float64(width) + 4 + g.rng()*4
			peak := 2.2 + g.rng()*1.6
			for i := 0; i < count; i++ {
				t := 0.5
				if count != 1 {
					t = float64(i) / float64(count-1)
				}
				g.fishes = append(g.fishes, Fish{
					WX:     base + float64(i)*2.1,
					Alt:    1.1 + math.Sin(t*math.Pi)*peak,
					Golden: g.rng() < 0.07,
					Phase:  g.rng() * math.Pi * 2,
				})
			}
		}

		pressure := math.Min(9, float64(g.metersLocked())*0.0065)
		jumpDistance := g.speed * 0.85
		g.spawnCursor = at + math.Max(32, jumpDistance*(1.32+g.rng()*0.5)-pressure)
	}
}

func (g *Game) moveHazardsLocked(step float64) {
	for i := range g.hazards {
		hazard := &g.hazards[i]
		if hazard.Drift != 0 {
			hazard.WX += hazard.Drift * step
		}
	}
	kept := g.hazards[:0]
	for _, hazard := range g.hazards {
		if !hazard.Dead && hazard.WX+float64(hazard.W) > g.scroll-14 {
			kept = append(kept, hazard)
		}
	}
	g.hazards = kept
	keptFish := g.fishes[:0]
	for _, fish := range g.fishes {
		if !fish.Dead && fish.WX > g.scroll-16 {
			keptFish = append(keptFish, fish)
		}
	}
	g.fishes = keptFish
}

func (g *Game) collectFishLocked() {
	centerX := float64(playerX + HeroW/2)
	centerY := g.y - 2.2
	reachX := 1.7 + float64(g.magnet)*3.4
	reachY := 2.1 + float64(g.magnet)*1.3

	for i := range g.fishes {
		fish := &g.fishes[i]
		if fish.Dead {
			continue
		}
		ground := groundOr(fish.WX)
		fishY := ground - fish.Alt
		fishX := fish.WX - g.scroll + 1.5
		if math.Abs(fishX-centerX) > reachX || math.Abs(fishY-centerY) > reachY {
			continue
		}

		fish.Dead = true
		if fish.Golden {
			g.fish += 3
		} else {
			g.fish++
		}
		if fish.Golden {
			g.combo += 2
		} else {
			g.combo += 1 + g.feast
		}
		g.maxCombo = max(g.maxCombo, g.combo)
		g.comboTimer = 4.2
		g.stamina = math.Min(100, g.stamina+5)
		multiplier := 1.0
		if fish.Golden {
			multiplier = 2
		}
		g.score += (16 + float64(g.combo)*2) * multiplier * g.scoreMult
		if fish.Golden {
			g.tideX = math.Max(-40, g.tideX-0.12)
		} else {
			g.tideX = math.Max(-40, g.tideX-0.03)
		}
		style := UI.Fish
		if fish.Golden {
			style = UI.Golden
		}
		count := 4
		if fish.Golden {
			count = 8
		}
		g.puffLocked(fishX, fishY, count, []rune{'*', '+', '\''}, style, 2.4)
		if g.combo > 0 && g.combo%10 == 0 {
			g.toastLocked(frenzyLine(g.lang, g.combo), UI.Gold, 1.4)
		} else if fish.Golden {
			g.toastLocked(copyFor(g.lang).Golden, UI.Gold, 1.1)
		}
	}
}

func (g *Game) checkHazardsLocked() {
	left := float64(playerX + 2)
	right := float64(playerX + 8)
	top := g.y - 3.9
	bottom := g.y - 0.2

	for i := range g.hazards {
		hazard := &g.hazards[i]
		if hazard.Dead {
			continue
		}
		hx0 := hazard.WX - g.scroll
		hx1 := hx0 + float64(hazard.W)
		if !hazard.Passed && hx1 < left {
			hazard.Passed = true
			g.score += 3 * g.scoreMult
		}
		if hx1 <= left+0.2 || hx0 >= right-0.2 {
			continue
		}

		ground := groundOr(hazard.WX + float64(hazard.W)/2)
		bob := 0.0
		if hazard.Kind == HazardGull {
			bob = math.Sin(g.time*3+hazard.Bob) * 0.6
		}
		hBottom := ground - hazard.Alt + bob
		hTop := hBottom - float64(hazard.H)
		if hBottom <= top+0.15 || hTop >= bottom-0.1 {
			continue
		}

		if g.invuln > 0 {
			continue
		}
		if g.shields > 0 {
			g.shields--
			hazard.Dead = true
			g.invuln = 2.4
			g.combo = 0
			g.tideX += 2
			g.puffLocked(hx0, hTop, 12, []rune{'*', 'x', '+'}, UI.Gold, 3.2)
			g.toastLocked(copyFor(g.lang).Shell, UI.Good, 1.2)
			continue
		}
		hazard.Dead = true
		g.bumpLocked(hazard.Kind, hx0, hTop)
		return
	}
}

// bumpLocked hurts and slows the ride, but only the surge can end it.
func (g *Game) bumpLocked(kind HazardKind, x, y float64) {
	bomb := kind == HazardBomb
	sharp := kind == HazardSpikes || kind == HazardThorns
	gull := kind == HazardGull
	g.hits++
	switch {
	case bomb:
		g.stumble = 1
	case sharp:
		g.stumble = 0.9
	case gull:
		g.stumble = 0.5
	default:
		g.stumble = 0.65
	}
	g.invuln = math.Max(g.invuln, 1.3)
	g.combo = 0
	g.comboTimer = 0
	factor := 0.42
	switch {
	case bomb:
		factor = 0.62
	case sharp:
		factor = 0.2
	case gull:
		factor = 0.66
	}
	g.speed = math.Max(7, g.speed*factor)
	loss := 14.0
	if bomb {
		loss = 22
	}
	g.stamina = math.Max(0, g.stamina-loss)
	g.score = math.Max(0, g.score-50*g.scoreMult)
	switch {
	case bomb:
		g.raiseTideLocked(5)
	case gull:
		g.raiseTideLocked(2)
	default:
		g.raiseTideLocked(3)
	}
	if !gull {
		g.airborne = true
		lift := -16.0
		if bomb {
			lift = -26
		}
		g.vy = math.Min(g.vy, lift)
		if bomb {
			g.y = math.Max(ViewTop+3, g.y-1)
		}
	}
	style := UI.Dust
	if bomb || sharp {
		style = UI.Warn
	}
	count := 10
	chars := []rune{'.', '\'', '-'}
	if bomb {
		count = 18
		chars = []rune{'*', 'x', '+'}
	}
	g.puffLocked(x, y, count, chars, style, 3.6)
	copy := copyFor(g.lang)
	text := copy.Bump
	switch {
	case bomb:
		text = copy.Bombed
	case sharp:
		text = copy.Flat
	case gull:
		text = copy.Gulled
	}
	g.toastLocked(text, style, 0.9)
}

// peerDraftLocked reports how much slipstream a rider just ahead is giving us.
func (g *Game) peerDraftLocked() float64 {
	best := 0.0
	g.forEachRivalLocked(func(id, _ string, scroll, y float64, airborne bool) {
		if _, cooling := g.peerCooldown[id]; cooling {
			return
		}
		ahead := scroll - g.scroll
		if ahead < 9 || ahead > 40 {
			return
		}
		if airborne != g.airborne {
			return
		}
		if math.Abs(y-g.y) > 3.2 {
			return
		}
		best = math.Max(best, 1-(ahead-9)/31)
	})
	wasDrafting := g.draftOn
	g.draftOn = best > 0
	if g.draftOn && !wasDrafting {
		g.toastLocked(copyFor(g.lang).Draft, UI.Boost, 1.1)
	}
	return best
}

// checkPeerCollisionsLocked treats a rider clipping another as a soft bump,
// then both fade through.
func (g *Game) checkPeerCollisionsLocked() {
	if g.invuln > 0 || g.stumble > 0 {
		return
	}
	hit := false
	g.forEachRivalLocked(func(id, label string, scroll, y float64, airborne bool) {
		if hit {
			return
		}
		if _, cooling := g.peerCooldown[id]; cooling {
			return
		}
		if math.Abs(scroll-g.scroll) >= 7 {
			return
		}
		if airborne != g.airborne {
			return
		}
		if math.Abs(y-g.y) > 2.8 {
			return
		}
		g.peerBumpLocked(PeerSnapshot{ID: id, Label: label})
		hit = true
	})
}

func (g *Game) peerBumpLocked(peer PeerSnapshot) {
	copy := copyFor(g.lang)
	g.hits++
	g.peerCooldown[peer.ID] = 1.3
	g.invuln = math.Max(g.invuln, 0.9)
	g.stumble = math.Max(g.stumble, 0.24)
	g.speed = math.Max(10, g.speed*0.86)
	g.combo = 0
	g.comboTimer = 0
	g.boostPad *= 0.5
	g.puffLocked(playerX+4, g.y-3, 10, []rune{'*', '~', '+'}, UI.Feather, 3)
	g.toastLocked(copy.Bump+" "+peer.Label, UI.Dust, 0.9)
}

// updatePeerTrailsLocked draws speed streaks for diving and slipstream.
func (g *Game) updatePeerTrailsLocked(step float64) {
	g.diveFx -= step
	g.draftFx -= step
	if g.tuck > 0 && g.diveFx <= 0 {
		g.diveFx = 0.06
		px := playerX - 1 + g.fxRng()*3
		py := g.y - 2 + g.fxRng()*4
		vx := -18 - g.fxRng()*10
		vy := (g.fxRng() - 0.5) * 2
		ch := '\\'
		if g.fxRng() < 0.5 {
			ch = '-'
		}
		g.particles = append(g.particles, Particle{
			X:       px,
			Y:       py,
			VX:      vx,
			VY:      vy,
			Life:    0.22,
			Max:     0.22,
			Char:    ch,
			Style:   UI.Spark,
			Gravity: 0,
		})
	}
	if g.drafting > 0 && g.draftFx <= 0 {
		g.draftFx = 0.1
		g.particles = append(g.particles, Particle{
			X:       playerX - 2,
			Y:       g.y - 2 - g.fxRng()*2,
			VX:      -10,
			VY:      0,
			Life:    0.3,
			Max:     0.3,
			Char:    '>',
			Style:   UI.Boost,
			Gravity: 0,
		})
	}
	if len(g.particles) > 180 {
		g.particles = g.particles[len(g.particles)-180:]
	}
}

func (g *Game) openRelicsLocked() {
	pool := make([]BlessingDef, 0, len(blessings))
	for _, blessing := range blessings {
		if g.owned[blessing.ID] < blessing.Max {
			pool = append(pool, blessing)
		}
	}
	if len(pool) == 0 {
		g.nextRelic = g.scroll + relicSpan
		return
	}
	shuffled := append([]BlessingDef(nil), pool...)
	for i := len(shuffled) - 1; i > 0; i-- {
		j := int(math.Floor(g.rng() * float64(i+1)))
		shuffled[i], shuffled[j] = shuffled[j], shuffled[i]
	}
	count := 3
	if len(shuffled) < count {
		count = len(shuffled)
	}
	g.offers = shuffled[:count]
	g.phase = PhaseBlessing
	g.boostPad = 0
	g.toastState = nil
}

func (g *Game) chooseLocked(index int) {
	if g.phase != PhaseBlessing || index < 0 || index >= len(g.offers) {
		return
	}
	blessing := g.offers[index]
	g.owned[blessing.ID]++
	g.applyBlessingLocked(blessing.ID)
	g.offers = nil
	g.phase = PhaseRunning
	g.invuln = 1.4
	g.nextRelic = g.scroll + relicSpan
	g.toastLocked(blessingName(blessing, g.lang), blessing.Style, 1.6)
	g.confettiLocked(playerX+4, g.y-4, blessing.Style, 14)
}

func (g *Game) applyBlessingLocked(id BlessingID) {
	switch id {
	case BlessingUpdraft:
		g.maxJumps = min(3, g.maxJumps+1)
		g.jumpsLeft = g.maxJumps
	case BlessingTailwind:
		g.speedMult += 0.1
	case BlessingShell:
		g.shields++
	case BlessingMagnet:
		g.magnet++
	case BlessingSprings:
		g.jumpPower += 0.12
	case BlessingGlide:
		g.glide++
	case BlessingFeast:
		g.feast++
	case BlessingUndertow:
		g.undertow++
	case BlessingAdrenaline:
		g.boostCost = max(12, int(jsRound(float64(g.boostCost)*0.84)))
		g.regen += 3
	case BlessingPelicanomics:
		g.scoreMult += 0.25
	}
}

// raiseTideLocked pushes the surge forward without teleporting it onto the
// rider.
func (g *Game) raiseTideLocked(delta float64) {
	g.tideX = math.Max(g.tideX, math.Min(playerX-4.6, g.tideX+delta))
}

func (g *Game) finishLocked() {
	if g.phase != PhaseRunning {
		return
	}
	g.phase = PhaseOver
	g.cause = "finish"
	g.finishMeters = g.runTarget
	g.overAt = g.time
	g.combo = 0
	g.boostPad = 0
	g.toastState = nil
	recordBest(int(math.Floor(g.score)), g.runTarget)
	g.confettiLocked(playerX+3, g.y-5, UI.Gold, 24)
}

func (g *Game) crashLocked(cause string) {
	if g.phase != PhaseRunning {
		return
	}
	g.phase = PhaseOver
	g.cause = cause
	g.overAt = g.time
	g.combo = 0
	g.boostPad = 0
	g.toastState = nil
	recordBest(int(math.Floor(g.score)), g.metersLocked())
	g.puffLocked(playerX+4, g.y-3, 18, []rune{'*', 'x', '+', '\''}, UI.Feather, 4.2)
}

func (g *Game) puffLocked(x, y float64, count int, chars []rune, style string, spread float64) {
	for i := 0; i < count; i++ {
		g.particles = append(g.particles, Particle{
			X:       x + (g.fxRng()-0.5)*spread,
			Y:       y + (g.fxRng()-0.5)*spread*0.6,
			VX:      (g.fxRng()-0.5)*spread*3 - 1.5,
			VY:      -g.fxRng()*spread - 0.5,
			Life:    0.4 + g.fxRng()*0.5,
			Max:     0.9,
			Char:    chars[int(math.Floor(g.fxRng()*float64(len(chars))))],
			Style:   style,
			Gravity: 7,
		})
	}
	if len(g.particles) > 180 {
		g.particles = g.particles[len(g.particles)-180:]
	}
}

func (g *Game) confettiLocked(x, y float64, style string, count int) {
	chars := []rune{'*', '+', 'o', '\'', '-'}
	for i := 0; i < count; i++ {
		g.particles = append(g.particles, Particle{
			X:       x + (g.fxRng()-0.5)*10,
			Y:       y + (g.fxRng()-0.5)*4,
			VX:      (g.fxRng() - 0.5) * 18,
			VY:      -3 - g.fxRng()*8,
			Life:    0.9 + g.fxRng()*0.8,
			Max:     1.7,
			Char:    chars[int(math.Floor(g.fxRng()*float64(len(chars))))],
			Style:   style,
			Gravity: 11,
		})
	}
	if len(g.particles) > 180 {
		g.particles = g.particles[len(g.particles)-180:]
	}
}

func (g *Game) updateParticlesLocked(step float64) {
	for i := range g.particles {
		particle := &g.particles[i]
		particle.Life -= step
		particle.X += particle.VX * step
		particle.Y += particle.VY * step
		particle.VY += particle.Gravity * step
		particle.VX *= 0.985
	}
	kept := g.particles[:0]
	for _, particle := range g.particles {
		if particle.Life > 0 && particle.Y < Rows && particle.X > -2 && particle.X < Cols+2 {
			kept = append(kept, particle)
		}
	}
	g.particles = kept
}

func (g *Game) toastLocked(text, style string, ttl float64) {
	g.toastState = &ToastState{Text: text, Style: style, TTL: ttl}
}

func (g *Game) biomeAtLocked(wx float64) Biome {
	index := int(math.Floor(math.Max(0, wx)/biomeSpan)) % len(biomes)
	return biomes[index]
}

// ------------------------------------------------------------------ render

func (g *Game) buildCanvasLocked() *Canvas {
	canvas := NewCanvas(Cols, Rows)
	biome := g.biomeAtLocked(g.scroll + playerCenter)
	canvas.Clear(biome.Sky[0])
	g.drawSkyLocked(canvas, biome)
	g.drawBackdropLocked(canvas, biome)
	g.drawGroundLocked(canvas, biome)
	g.drawFinishLocked(canvas)
	g.drawPeersLocked(canvas)
	g.drawBotsLocked(canvas)
	g.drawTideLocked(canvas)
	g.drawFishLocked(canvas, biome)
	g.drawHazardsLocked(canvas)
	g.drawParticlesLocked(canvas)
	g.drawPlayerLocked(canvas)
	g.drawHudLocked(canvas, biome)
	switch g.phase {
	case PhaseReady:
		g.drawReadyLocked(canvas)
	case PhaseBlessing:
		g.drawBlessingLocked(canvas)
	case PhaseOver:
		g.drawOverLocked(canvas)
	}
	g.drawToastLocked(canvas)
	return canvas
}

func (g *Game) drawSkyLocked(canvas *Canvas, biome Biome) {
	canvas.FillRect(0, ViewTop, Cols, 7-ViewTop, ' ', "", biome.Sky[0])
	canvas.FillRect(0, 7, Cols, Horizon-7, ' ', "", biome.Sky[1])
	canvas.FillRect(0, Horizon, Cols, Rows-Horizon, ' ', "", biome.Sky[2])

	if biome.Night {
		for i := 0; i < 54; i++ {
			x := int(math.Floor(hash(int32(i), 3) * Cols))
			y := ViewTop + int(math.Floor(hash(int32(i), 5)*8))
			twinkle := math.Mod(g.time*1.7+float64(i)*0.37, 3)
			if twinkle > 2.4 {
				continue
			}
			ch := '.'
			if twinkle < 0.5 {
				ch = '+'
			}
			canvas.Put(x, y, ch, biome.Star, "")
		}
	}

	sunX := 66
	sunY := 4
	if biome.Night {
		canvas.Text(sunX, sunY, " _ ", biome.Sun, "")
		canvas.Text(sunX, sunY+1, "(@)", biome.Sun, "")
		canvas.Text(sunX, sunY+2, " ` ", biome.Sun, "")
	} else {
		canvas.Text(sunX, sunY, "\\ /", biome.Sun, "")
		canvas.Text(sunX, sunY+1, "-@-", biome.Sun, "")
		canvas.Text(sunX, sunY+2, "/ \\", biome.Sun, "")
	}

	cloudShapes := []string{" .--. ", "  ~~  ", " ~--~ ", "  .-. "}
	for i := 0; i < 6; i++ {
		drift := math.Mod(float64(i)*113+g.time*2.2-g.scroll*0.04, 150)
		if drift < 0 {
			drift += 150
		}
		drift -= 22
		y := 4 + (i*5)%5
		if drift > 58 && drift < 76 && y < 8 {
			continue
		}
		shape := cloudShapes[i%len(cloudShapes)]
		canvas.Text(int(math.Floor(drift)), y, shape, biome.Cloud, "")
	}
}

func (g *Game) drawBackdropLocked(canvas *Canvas, biome Biome) {
	// Far silhouettes: very slow parallax, anchored just above the horizon.
	farShift := g.scroll * 0.2
	farChunk := 150.0
	farFirst := math.Floor(farShift/farChunk) * farChunk
	for base := farFirst - farChunk; base <= farShift+Cols+farChunk; base += farChunk {
		chunk := math.Floor(base / farChunk)
		seed := hash(int32(chunk), 17)
		if seed < 0.28 {
			continue
		}
		x := int(jsRound(base-farShift)) + int(math.Floor(hash(int32(chunk), 19)*54)) - 18
		bottom := Horizon + 2
		for row := 0; row < len(biome.FarArt); row++ {
			canvas.Text(x, bottom-len(biome.FarArt)+1+row, biome.FarArt[row], biome.Far, "")
		}
	}

	// Mid treeline: faster parallax, still behind the playfield.
	midShift := g.scroll * 0.5
	midChunk := 118.0
	midFirst := math.Floor(midShift/midChunk) * midChunk
	decor := decorArt[biome.DecorKind]
	for base := midFirst - midChunk; base <= midShift+Cols+midChunk; base += midChunk {
		chunk := math.Floor(base / midChunk)
		if hash(int32(chunk), 23) < 0.4 {
			continue
		}
		x := int(jsRound(base-midShift)) + int(math.Floor(hash(int32(chunk), 29)*70)) - 24
		bottom := Horizon + 4
		for row := 0; row < len(decor); row++ {
			canvas.Text(x, bottom-len(decor)+1+row, decor[row], biome.Decor, "")
		}
	}
}

func (g *Game) drawGroundLocked(canvas *Canvas, biome Biome) {
	surface := '='
	switch biome.ID {
	case "coast", "mangrove":
		surface = '_'
	case "tundra":
		surface = '-'
	}
	for col := 0; col < Cols; col++ {
		wx := g.scroll + float64(col)
		height, ok := groundHeight(wx)
		if !ok {
			canvas.FillRect(col, 14, 1, Rows-14, ' ', "", UI.Abyss)
			speck := hash(int32(math.Floor(wx)), 31)
			if speck < 0.42 {
				y := 15 + int(math.Floor(hash(int32(math.Floor(wx)), 33)*6))
				ch := ':'
				if speck >= 0.12 {
					ch = '.'
				}
				canvas.Put(col, y, ch, UI.AbyssSpeck, "")
			}
			continue
		}

		row := max(ViewTop+2, min(Rows-2, int(jsRound(height))))
		canvas.Put(col, row, surface, biome.GroundTop, "")
		if row+1 < footer {
			canvas.FillRect(col, row+1, 1, footer-row-1, ' ', "", biome.Soil)
			canvas.Put(col, row+1, '-', biome.GroundLine, "")
		}
		for y := row + 2; y < footer; y++ {
			spot := hash(int32(math.Floor(wx))*7+int32(y)*131, 41)
			if spot < 0.17 {
				ch := ':'
				if spot < 0.05 {
					ch = '"'
				}
				canvas.Put(col, y, ch, biome.Speck, "")
			}
		}
		if hash(int32(math.Floor(wx)), 43) < 0.05 {
			canvas.Put(col, row-1, '\'', biome.GroundTop, "")
		}
	}
}

func (g *Game) drawTideLocked(canvas *Canvas) {
	if g.tideX < -2 {
		return
	}
	edge := min(Cols-1, int(math.Floor(g.tideX)))
	tick := int(math.Floor(g.time * 7))
	if edge >= 0 {
		for x := 0; x <= edge; x++ {
			for y := ViewTop; y < footer; y++ {
				canvas.Put(x, y, ' ', "", UI.Water)
			}
		}
	}

	// A jagged foam edge, so the wall reads as moving water rather than a block.
	for y := ViewTop + 1; y < footer; y++ {
		x := edge
		if (y+tick)%5 == 0 {
			x++
		}
		x = min(Cols-1, x)
		if x >= 0 {
			ch := '|'
			if (y+tick)%3 == 0 {
				ch = '~'
			}
			canvas.Put(x, y, ch, UI.WaterFoam, UI.Water)
		}
	}

	// The surge itself: a crest with a face, leaning over the rider.
	if edge > 7 && edge < Cols-2 {
		face := []string{" .-~~~-. ", "/ o   o \\", "|   ^   |", "\\  \\_/  /", " ~~~~~~~ "}
		for row := 0; row < len(face); row++ {
			canvas.Text(edge-6, ViewTop+1+row, face[row], UI.WaterFoam, UI.Water)
		}
	}
}

func (g *Game) drawHazardsLocked(canvas *Canvas) {
	for i := range g.hazards {
		hazard := &g.hazards[i]
		if hazard.Dead {
			continue
		}
		ground := groundOr(hazard.WX + float64(hazard.W)/2)
		bob := 0.0
		if hazard.Kind == HazardGull {
			bob = math.Sin(g.time*3+hazard.Bob) * 0.6
		}
		bottom := ground - hazard.Alt + bob
		x := int(jsRound(hazard.WX - g.scroll))
		top := int(jsRound(bottom)) - hazard.H + 1
		style := "1;38;5;203"
		if hazard.Kind == HazardDriftwood {
			style = "1;38;5;137"
		}
		for row := 0; row < len(hazard.Art); row++ {
			line := []rune(hazard.Art[row])
			for col := 0; col < len(line); col++ {
				ch := line[col]
				if ch != ' ' {
					canvas.Put(x+col, top+row, ch, style, "")
				}
			}
		}
	}
}

func (g *Game) drawFishLocked(canvas *Canvas, biome Biome) {
	for i := range g.fishes {
		fish := &g.fishes[i]
		if fish.Dead {
			continue
		}
		ground := groundOr(fish.WX)
		bob := math.Sin(g.time*4+fish.Phase) * 0.35
		x := int(jsRound(fish.WX - g.scroll))
		y := int(jsRound(ground - fish.Alt + bob))
		art := "><>"
		if int(math.Floor(g.time*6+fish.Phase))%2 != 0 {
			art = "<><"
		}
		style := UI.Fish
		if fish.Golden {
			style = UI.Golden
		}
		canvas.Text(x, y, art, style, "")
		if hash(int32(math.Floor(fish.WX)), 47) < 0.25 {
			canvas.Put(x+3, y-1, '.', biome.Cloud, "")
		}
	}
}

func (g *Game) drawParticlesLocked(canvas *Canvas) {
	for _, particle := range g.particles {
		canvas.Put(int(jsRound(particle.X)), int(jsRound(particle.Y)), particle.Char, particle.Style, "")
	}
}

// drawFinishLocked draws the gold-and-grey checker banner that marks the
// fixed-distance finish line.
func (g *Game) drawFinishLocked(canvas *Canvas) {
	mode := g.mode
	target := g.target
	if g.phase == PhaseOver {
		mode = g.runMode
		target = g.runTarget
	}
	if mode != ModeFixed {
		return
	}
	finishWx := float64(target) / metersPerUnit
	x := int(jsRound(finishWx - g.scroll))
	if x < -2 || x > Cols+2 {
		return
	}
	ground := int(jsRound(groundOr(finishWx)))
	for row := ViewTop + 1; row < ground; row++ {
		for col := 0; col < 2; col++ {
			style := UI.Dim
			ch := ':'
			if (row+col)%2 == 0 {
				style = UI.Gold
				ch = '#'
			}
			canvas.Put(x+col, row, ch, style, "")
		}
	}
	if x >= 0 && x+2 < Cols {
		canvas.Text(x, ViewTop, "F=", UI.Gold, "")
	}
}

// drawPeersLocked draws other players as dim ghosts, so the local rider always
// reads first.
func (g *Game) drawPeersLocked(canvas *Canvas) {
	for _, peer := range g.peers {
		if peer.Phase != PhaseRunning {
			continue
		}
		x := playerX + int(jsRound(peer.Scroll-g.scroll))
		if x <= -HeroW || x >= Cols+HeroW {
			continue
		}
		frame := pelicanRide
		if peer.Airborne {
			frame = pelicanAir
		}
		top := int(jsRound(peer.Y)) - len(frame) + 1
		_, fading := g.peerCooldown[peer.ID]
		touching := math.Abs(peer.Scroll-g.scroll) < HeroW && math.Abs(peer.Y-g.y) < 3
		style := UI.Ghost
		if fading {
			style = UI.GhostFade
		} else if touching {
			style = UI.Warn
		}
		for row := 0; row < len(frame); row++ {
			line := []rune(frame[row])
			for col := 0; col < len(line); col++ {
				ch := line[col]
				if ch == ' ' {
					continue
				}
				canvas.Put(x+col, top+row, ch, style, "")
			}
		}
		label := "[" + peer.Label + "]"
		if top-1 >= ViewTop && x >= 0 && x+len(label) <= Cols {
			labelStyle := UI.Dim
			if fading {
				labelStyle = UI.GhostFade
			}
			canvas.Text(x, top-1, label, labelStyle, "")
		}
	}
}

func (g *Game) drawPlayerLocked(canvas *Canvas) {
	if g.invuln > 0 && g.stumble <= 0 && !g.airborne && int(math.Floor(g.time*14))%2 == 0 {
		return
	}
	tumble := g.stumble > 0 || (g.phase == PhaseOver && g.time-g.overAt < 0.55)
	diving := g.tuck > 0 && g.airborne
	var frame []string
	switch {
	case tumble:
		frame = pelicanWipeout
	case diving:
		if int(math.Floor(g.time*18))%2 == 0 {
			frame = pelicanDive
		} else {
			frame = pelicanDive2
		}
	case g.airborne:
		frame = pelicanAir
	default:
		if int(math.Floor(g.time*8))%2 == 0 {
			frame = pelicanRide
		} else {
			frame = pelicanPedal
		}
	}
	body := UI.Hero
	jitter := 0
	if g.stumble > 0 {
		jitter = int(math.Floor(g.time*30))%3 - 1
	}
	x := playerX
	if g.phase == PhaseReady {
		x = 4
	}
	x += jitter
	top := int(jsRound(g.y)) - len(frame) + 1
	for row := 0; row < len(frame); row++ {
		line := []rune(frame[row])
		for col := 0; col < len(line); col++ {
			ch := line[col]
			if ch == ' ' {
				continue
			}
			style := body
			switch ch {
			case '>', '~':
				style = UI.Beak
			case '=', '|', '+':
				style = UI.Bike
			case 'o', 'O', '@':
				style = UI.Wheel
			case 'x':
				style = UI.Warn
			}
			canvas.Put(x+col, top+row, ch, style, "")
		}
	}
}

// distanceLabelLocked shows progress toward the line; the OVER panel keeps the
// finished run.
func (g *Game) distanceLabelLocked() string {
	if g.phase == PhaseOver {
		if g.runMode != ModeFixed {
			return distanceText(g.metersLocked())
		}
		shown := g.metersLocked()
		if g.cause == "finish" {
			shown = g.finishMeters
		} else {
			shown = min(g.metersLocked(), g.runTarget)
		}
		return distanceText(shown) + "/" + distanceText(g.runTarget)
	}
	if g.mode != ModeFixed {
		return distanceText(g.metersLocked())
	}
	return distanceText(min(g.metersLocked(), g.target)) + "/" + distanceText(g.target)
}

func (g *Game) drawHudLocked(canvas *Canvas, biome Biome) {
	copy := copyFor(g.lang)
	canvas.FillRect(0, 0, Cols, 2, ' ', "", UI.Bg)

	best, _ := bestSnapshot()
	cursor := 1
	field := func(label, value, valueStyle string) {
		canvas.Text(cursor, 0, label, UI.Dim, UI.Bg)
		cursor += DisplayWidth(label) + 1
		canvas.Text(cursor, 0, value, valueStyle, UI.Bg)
		cursor += DisplayWidth(value) + 2
	}
	score := int(math.Floor(g.score))
	field(copy.HudScore, scoreText(score), UI.Label)
	field(copy.HudBest, scoreText(max(best, score)), UI.Label)
	field(copy.HudDist, g.distanceLabelLocked(), UI.Label)
	comboStyle := UI.Text
	if g.combo >= 5 {
		comboStyle = UI.Gold
	}
	field("", "x"+strconv.Itoa(max(0, g.combo)), comboStyle)
	if riders := len(g.peers) + len(g.bots) + 1; riders > 1 {
		field(copy.HudRiders, strconv.Itoa(riders), UI.Text)
	}

	biomeLabel := biomeName(biome, g.lang)
	canvas.Text(Cols-DisplayWidth(biomeLabel)-1, 0, biomeLabel, biome.Accent, UI.Bg)

	tideGap := g.tideX - (playerX - 1)
	danger := math.Max(0, math.Min(1, 1+tideGap/30))
	tideBehind := max(0, int(jsRound((playerX-1)-g.tideX)))
	cursor = 1
	canvas.Text(cursor, 1, copy.HudSurge, UI.Dim, UI.Bg)
	cursor += DisplayWidth(copy.HudSurge) + 1
	tideStyle := UI.WaterFoam
	if tideGap > -8 {
		tideStyle = UI.Warn
	}
	g.drawBarLocked(canvas, cursor, 1, 12, danger, tideStyle)
	cursor += 14
	gapText := " " + pad(tideBehind, 2) + "m"
	gapStyle := UI.Text
	if tideGap > -8 {
		gapStyle = UI.Warn
	}
	canvas.Text(cursor, 1, gapText, gapStyle, UI.Bg)
	cursor += DisplayWidth(gapText) + 2

	canvas.Text(cursor, 1, copy.HudStamina, UI.Dim, UI.Bg)
	cursor += DisplayWidth(copy.HudStamina) + 1
	staminaStyle := UI.Boost
	if g.stamina < float64(g.boostCost) {
		staminaStyle = UI.Warn
	}
	g.drawBarLocked(canvas, cursor, 1, 8, g.stamina/100, staminaStyle)
	cursor += 10
	if g.shields > 0 {
		canvas.Text(cursor, 1, strings.Repeat("#", g.shields), UI.Good, UI.Bg)
	}

	relicDistance := max(0, int(math.Ceil((g.nextRelic-g.scroll)*metersPerUnit)))
	relicText := copy.HudRelic + " " + pad(relicDistance, 3) + "m"
	if g.phase == PhaseOver {
		relicText = ""
	} else if g.phase == PhaseBlessing {
		relicText = copy.HudPick
	}
	if relicText != "" {
		canvas.Text(Cols-DisplayWidth(relicText)-1, 1, relicText, UI.Gold, UI.Bg)
	}

	footerText := copy.FooterRunning
	switch g.phase {
	case PhaseReady:
		footerText = copy.FooterReady
	case PhaseBlessing:
		footerText = copy.FooterBlessing
	case PhaseOver:
		footerText = copy.FooterOver
	}
	canvas.Center(footer, footerText, UI.Dim, UI.PanelDeep)
}

func (g *Game) drawBarLocked(canvas *Canvas, x, y, width int, ratio float64, fillStyle string) {
	clamped := math.Max(0, math.Min(1, ratio))
	filled := int(jsRound(clamped * float64(width)))
	canvas.Put(x, y, '[', UI.Dim, UI.Bg)
	for i := 0; i < width; i++ {
		ch := '-'
		style := UI.Dim
		if i < filled {
			ch = '#'
			style = fillStyle
		}
		canvas.Put(x+1+i, y, ch, style, UI.Bg)
	}
	canvas.Put(x+width+1, y, ']', UI.Dim, UI.Bg)
}

func panel(canvas *Canvas, x, y, width, height int, border, fill string) {
	canvas.FillRect(x, y, width, height, ' ', "", fill)
	for col := 1; col < width-1; col++ {
		canvas.Put(x+col, y, '-', border, fill)
		canvas.Put(x+col, y+height-1, '-', border, fill)
	}
	for row := 1; row < height-1; row++ {
		canvas.Put(x, y+row, '|', border, fill)
		canvas.Put(x+width-1, y+row, '|', border, fill)
	}
	canvas.Put(x, y, '+', border, fill)
	canvas.Put(x+width-1, y, '+', border, fill)
	canvas.Put(x, y+height-1, '+', border, fill)
	canvas.Put(x+width-1, y+height-1, '+', border, fill)
}

func (g *Game) drawReadyLocked(canvas *Canvas) {
	copy := copyFor(g.lang)
	width := 44
	height := 12
	x := (Cols - width) / 2
	y := 5
	panel(canvas, x, y, width, height, UI.Border, UI.Panel)
	canvas.Text(x+3, y+2, "PELICAN'T RIDE", UI.Accent, UI.Panel)
	canvas.Text(x+3, y+3, copy.ReadySub, UI.Gold, UI.Panel)
	canvas.Text(x+3, y+4, modeLine(g.lang, g.mode, g.target), UI.Label, UI.Panel)
	canvas.Text(x+3, y+5, copy.ReadyStart, UI.Good, UI.Panel)
	canvas.Text(x+3, y+6, languageLine(g.lang), UI.Label, UI.Panel)
	canvas.Text(x+3, y+8, copy.ReadyControls, UI.Dim, UI.Panel)
	canvas.Text(x+3, y+9, copy.ReadyDive, UI.Dim, UI.Panel)
	canvas.Text(x+3, y+10, copy.ReadyKeys, UI.Dim, UI.Panel)
}

func (g *Game) drawBlessingLocked(canvas *Canvas) {
	// A clean curtain, so the choice is readable at any terrain height and the
	// ride literally waits for the player.
	copy := copyFor(g.lang)
	canvas.FillRect(0, ViewTop, Cols, footer-ViewTop, ' ', "", UI.Bg)
	canvas.Center(4, copy.PickRelic, UI.Accent, UI.Bg)

	width := 22
	height := 6
	y := 9
	total := len(g.offers)*width + max(0, len(g.offers)-1)*2
	startX := max(2, (Cols-total)/2)
	for i := 0; i < len(g.offers); i++ {
		blessing := g.offers[i]
		x := startX + i*(width+2)
		panel(canvas, x, y, width, height, blessing.Style, UI.PanelDeep)
		canvas.Text(x+2, y+1, blessingTag(blessing, g.lang), blessing.Style, UI.PanelDeep)
		canvas.Text(x+width-5, y+1, "["+strconv.Itoa(i+1)+"]", UI.Gold, UI.PanelDeep)
		canvas.Text(x+2, y+2, blessingName(blessing, g.lang), blessing.Style, UI.PanelDeep)
		canvas.Text(x+2, y+3, blessingBlurb(blessing, g.lang), UI.Text, UI.PanelDeep)
		owned := g.owned[blessing.ID]
		level := "x" + strconv.Itoa(owned) + "/" + strconv.Itoa(blessing.Max)
		canvas.Text(x+width-2-DisplayWidth(level), y+4, level, UI.Dim, UI.PanelDeep)
	}
}

func (g *Game) drawOverLocked(canvas *Canvas) {
	copy := copyFor(g.lang)
	won := g.cause == "finish"
	width := 42
	height := 10
	x := (Cols - width) / 2
	y := 6
	centerIn := func(text string) int {
		return x + max(1, (width-DisplayWidth(text))/2)
	}
	border := UI.BorderHot
	if won {
		border = UI.Good
	}
	panel(canvas, x, y, width, height, border, UI.Panel)
	title := copy.OverTitle
	if won {
		title = copy.FinishTitle
	}
	titleStyle := UI.Warn
	if won {
		titleStyle = UI.Good
	}
	canvas.Text(centerIn(title), y+2, title, titleStyle, UI.Panel)
	causeText := g.cause
	if won {
		causeText = copy.FinishCause
	} else if g.cause == "surge" {
		causeText = copy.OverCause
	}
	cause := truncate(causeText, width-4)
	canvas.Text(centerIn(cause), y+3, cause, UI.Text, UI.Panel)
	canvas.Text(
		x+3,
		y+5,
		copy.StatDist+" "+g.distanceLabelLocked()+" / "+copy.StatScore+" "+scoreText(int(math.Floor(g.score))),
		UI.Label,
		UI.Panel,
	)
	canvas.Text(
		x+3,
		y+6,
		copy.StatFish+" "+pad(g.fish, 3)+" / "+copy.StatCombo+" x"+pad(g.maxCombo, 2)+" / "+copy.StatHits+" "+pad(g.hits, 2),
		UI.Text,
		UI.Panel,
	)
	best, bestDist := bestSnapshot()
	canvas.Text(
		x+3,
		y+7,
		copy.StatBest+" "+scoreText(max(best, int(math.Floor(g.score))))+" / "+distanceText(bestDist),
		UI.Dim,
		UI.Panel,
	)
	canvas.Text(centerIn(copy.Again), y+8, copy.Again, UI.Good, UI.Panel)
}

func (g *Game) drawToastLocked(canvas *Canvas) {
	if g.toastState == nil {
		return
	}
	text := truncate(g.toastState.Text, Cols-8)
	textWidth := DisplayWidth(text)
	x := max(1, (Cols-textWidth)/2)
	canvas.FillRect(x-2, ViewTop, textWidth+4, 1, ' ', "", UI.PanelDeep)
	canvas.Text(x, ViewTop, text, g.toastState.Style, UI.PanelDeep)
}

// ------------------------------------------------------------------ helpers

func pad(value, width int) string {
	text := strconv.Itoa(max(0, int(math.Floor(float64(value)))))
	for len(text) < width {
		text = "0" + text
	}
	return text
}

func normalizeTarget(value int) int {
	meters := int(jsRound(float64(value)))
	return max(100, min(100000, meters))
}

func scoreText(value int) string {
	score := max(0, value)
	if score < 1000000 {
		return pad(score, 6)
	}
	if score < 10000000 {
		return fmt.Sprintf("%.2fM", float64(score)/1000000)
	}
	return strconv.Itoa(score/1000000) + "M"
}

func distanceText(value int) string {
	meters := max(0, int(math.Floor(float64(value))))
	if meters < 10000 {
		return pad(meters, 4) + "m"
	}
	return fmt.Sprintf("%.1fk", float64(meters)/1000)
}

func truncate(value string, width int) string {
	if DisplayWidth(value) <= width {
		return value
	}
	var out strings.Builder
	used := 0
	for _, char := range value {
		charCols := CharWidth(char)
		if used+charCols > width-1 {
			break
		}
		out.WriteRune(char)
		used += charCols
	}
	return out.String() + "~"
}

func bestSnapshot() (int, int) {
	bestMu.Lock()
	defer bestMu.Unlock()
	return highScore, bestDistance
}

func recordBest(score, distance int) {
	bestMu.Lock()
	defer bestMu.Unlock()
	highScore = max(highScore, score)
	bestDistance = max(bestDistance, distance)
}

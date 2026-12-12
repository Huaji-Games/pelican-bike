package main

import (
	"math"
	"strconv"
)

// Bots are the other pelicans on the road. They are simulated locally against
// the same deterministic terrain, which keeps them cheap and lets them be as
// stupid as the bit requires: they skyfall, eat the floor, taunt, and
// occasionally rocket past the player. They never end your run; they only give
// you someone to blame.

// BotMode is the bit of slapstick a bot is currently performing.
type BotMode int

const (
	BotRiding BotMode = iota
	BotSkyfall
	BotRocket
	BotWipeout
)

// Bot is one locally simulated pelican.
type Bot struct {
	ID          string
	Label       string
	Style       string
	Scroll      float64
	Y           float64
	Vy          float64
	Airborne    bool
	Mode        BotMode
	Timer       float64
	ActionTimer float64
	Pace        float64
	Bubble      string
	BubbleTTL   float64
	Landings    int
}

const (
	maxBots        = 2
	initialBots    = 1
	botSpawnGap    = 5.0
	botSpawnJitter = 6.0
)

// seedBotsLocked drops the opening flock on the road. One of them usually
// arrives from the sky, because that is the joke.
func (g *Game) seedBotsLocked() {
	if g.calm || !g.botsEnabled {
		return
	}
	for i := 0; i < initialBots; i++ {
		mode := BotRiding
		if g.botRng() < 0.45 {
			mode = BotSkyfall
		}
		g.spawnBotLocked(mode)
	}
	g.botSpawnTimer = botSpawnGap + g.botRng()*botSpawnJitter
}

func (g *Game) spawnBotLocked(mode BotMode) {
	if !g.botsEnabled || len(g.bots) >= maxBots {
		return
	}
	g.botSerial++
	bot := Bot{
		ID:          "bot-" + strconv.Itoa(g.botSerial),
		Label:       botCallsigns[int(math.Floor(g.botRng()*float64(len(botCallsigns))))],
		Style:       botStyles[int(math.Floor(g.botRng()*float64(len(botStyles))))],
		Pace:        0.9 + g.botRng()*0.3,
		ActionTimer: 1.2 + g.botRng()*3,
		Mode:        mode,
	}
	switch mode {
	case BotSkyfall:
		bot.Scroll = g.scroll + 20 + g.botRng()*30
		bot.Y = float64(ViewTop - 8 - int(g.botRng()*5))
		bot.Vy = 10 + g.botRng()*8
		bot.Airborne = true
		bot.Bubble = "!"
		bot.BubbleTTL = 1.2
	default:
		// Mostly ahead in plain sight; sometimes just behind, already
		// overtaking before the player notices.
		if g.botRng() < 0.3 {
			bot.Scroll = g.scroll - 16 - g.botRng()*18
		} else {
			bot.Scroll = g.scroll + 24 + g.botRng()*44
		}
		bot.Y = groundOr(bot.Scroll + playerCenter)
	}
	g.bots = append(g.bots, bot)
}

func (g *Game) updateBotsLocked(step float64) {
	if g.calm || !g.botsEnabled {
		return
	}
	if g.botToastTimer > 0 {
		g.botToastTimer -= step
	}

	g.botSpawnTimer -= step
	if g.botSpawnTimer <= 0 {
		if len(g.bots) < maxBots {
			mode := BotRiding
			if g.botRng() < 0.35 {
				mode = BotSkyfall
			}
			g.spawnBotLocked(mode)
		}
		g.botSpawnTimer = botSpawnGap + g.botRng()*botSpawnJitter
	}

	kept := g.bots[:0]
	for i := range g.bots {
		bot := &g.bots[i]
		g.tickBotLocked(bot, step)
		if bot.Scroll < g.scroll-80 || bot.Scroll > g.scroll+130 {
			continue
		}
		kept = append(kept, *bot)
	}
	g.bots = kept
	if len(g.bots) == 0 {
		g.botSpawnTimer = math.Min(g.botSpawnTimer, 1.2)
	}
}

func (g *Game) tickBotLocked(bot *Bot, step float64) {
	if bot.BubbleTTL > 0 {
		bot.BubbleTTL -= step
		if bot.BubbleTTL <= 0 {
			bot.Bubble = ""
		}
	}

	speed := math.Max(12, g.speed) * bot.Pace
	switch bot.Mode {
	case BotWipeout:
		speed *= 0.18
	case BotRocket:
		speed *= 1.75
	case BotSkyfall:
		speed *= 0.5
	}
	before := bot.Scroll
	bot.Scroll += speed * step

	// A rocket bot that actually overtakes the player becomes insufferable.
	if bot.Mode == BotRocket && before <= g.scroll && bot.Scroll > g.scroll {
		bot.Bubble = ">"
		bot.BubbleTTL = 1.1
		g.botEventLocked(bot, botTauntLine(g.lang, g.botRng()), UI.Warn, 1.1)
	}

	if bot.Mode == BotSkyfall {
		bot.Vy += gravity * 0.7 * step
		bot.Y += bot.Vy * step
		if ground, ok := groundHeight(bot.Scroll + playerCenter); ok && bot.Y >= ground {
			bot.Y = ground
			bot.Vy = 0
			bot.Airborne = false
			bot.Mode = BotRiding
			bot.Timer = 0
			bot.ActionTimer = 1.4 + g.botRng()*2.2
			bot.Bubble = "!"
			bot.BubbleTTL = 1
			g.botFeathersLocked(bot, 12, UI.Feather)
			g.botEventLocked(bot, copyFor(g.lang).BotSkyfall, UI.Warn, 1.3)
		}
		return
	}

	switch bot.Mode {
	case BotWipeout:
		bot.Timer -= step
		if bot.Timer <= 0 {
			bot.Mode = BotRiding
			bot.Timer = 0
			bot.Bubble = "?"
			bot.BubbleTTL = 0.8
		}
	case BotRocket:
		bot.Timer -= step
		if bot.Timer <= 0 {
			bot.Mode = BotRiding
			bot.Timer = 0
		}
	}

	ground, solid := groundHeight(bot.Scroll + playerCenter)
	if bot.Airborne {
		bot.Vy += gravity * step
		bot.Y += bot.Vy * step
		if solid && bot.Y >= ground {
			impact := bot.Vy
			bot.Y = ground
			bot.Vy = 0
			bot.Airborne = false
			bot.Landings++
			if impact > 15 && bot.Mode == BotRiding && g.botRng() < 0.15 {
				g.startBotWipeoutLocked(bot)
			}
		}
		if bot.Y > Rows+2 {
			// The chasm swallowed another one. Splash if it happened on
			// screen, then quietly recycle the bot ahead of the player.
			if bot.Scroll > g.scroll-5 && bot.Scroll < g.scroll+Cols {
				x := float64(playerX) + bot.Scroll - g.scroll
				g.puffLocked(x, float64(footer-1), 10, []rune{'~', 'o', '.'}, UI.WaterFoam, 3)
				g.botEventLocked(bot, copyFor(g.lang).BotSplash, UI.WaterFoam, 1.1)
			}
			bot.Scroll = g.scroll + 40 + g.botRng()*40
			bot.Y = groundOr(bot.Scroll + playerCenter)
			bot.Vy = 0
			bot.Airborne = false
			bot.Mode = BotRiding
			bot.Timer = 0
			bot.Bubble = "..."
			bot.BubbleTTL = 0.8
		}
		return
	}

	if !solid {
		bot.Airborne = true
		bot.Vy = 0
		return
	}
	bot.Y = ground

	// Bots can see a chasm coming, which makes the random wipeouts land
	// funnier: they are clearly capable, right up until they aren't.
	if bot.Mode != BotWipeout {
		probe := bot.Scroll + playerCenter + 9 + speed*0.35
		if _, ok := groundHeight(probe); !ok {
			bot.Airborne = true
			bot.Vy = -jumpV * (0.82 + g.botRng()*0.2)
			g.botFeathersLocked(bot, 4, UI.Dust)
			return
		}
	}

	bot.ActionTimer -= step
	if bot.ActionTimer > 0 {
		return
	}
	bot.ActionTimer = 1.4 + g.botRng()*3.2
	if bot.Mode != BotRiding {
		return
	}
	switch roll := g.botRng(); {
	case roll < 0.10:
		g.startBotWipeoutLocked(bot)
	case roll < 0.24:
		g.startBotRocketLocked(bot)
	case roll < 0.62:
		bot.Airborne = true
		bot.Vy = -jumpV * (0.78 + g.botRng()*0.34)
		bot.Bubble = "^"
		bot.BubbleTTL = 0.5
		g.botFeathersLocked(bot, 4, UI.Dust)
	case roll < 0.72:
		bot.Bubble = botTauntMark(g.botRng())
		bot.BubbleTTL = 1.1
		if g.botToastTimer <= 0 {
			g.botEventLocked(bot, botTauntLine(g.lang, g.botRng()), UI.Dim, 1.1)
		}
	}
}

func (g *Game) startBotWipeoutLocked(bot *Bot) {
	bot.Mode = BotWipeout
	bot.Timer = 0.9 + g.botRng()*0.6
	bot.Bubble = "x"
	bot.BubbleTTL = bot.Timer
	bot.Airborne = true
	bot.Vy = math.Min(bot.Vy, -6)
	g.botFeathersLocked(bot, 14, UI.Feather)
	g.botEventLocked(bot, copyFor(g.lang).BotWipeout, UI.Warn, 1)
}

func (g *Game) startBotRocketLocked(bot *Bot) {
	bot.Mode = BotRocket
	bot.Timer = 1.2 + g.botRng()*1.1
	bot.Bubble = ">>"
	bot.BubbleTTL = bot.Timer
	g.botEventLocked(bot, copyFor(g.lang).BotRocket, UI.Boost, 1)
}

// toggleBotsLocked flips the local flock for this connection only.
func (g *Game) toggleBotsLocked() {
	g.botsEnabled = !g.botsEnabled
	if !g.botsEnabled {
		g.bots = nil
		g.botToastTimer = 0
		g.toastLocked(copyFor(g.lang).BotOff, UI.Dim, 1.1)
		return
	}
	if g.phase == PhaseRunning {
		g.seedBotsLocked()
	}
	g.toastLocked(copyFor(g.lang).BotOn, UI.Label, 1.1)
}

func (g *Game) botFeathersLocked(bot *Bot, count int, style string) {
	x := float64(playerX) + bot.Scroll - g.scroll + 3
	y := bot.Y - 2
	g.puffLocked(x, y, count, []rune{'*', '\'', 'x'}, style, 3.2)
}

// botEventLocked lets the bots interrupt the player's toast, but not constantly.
func (g *Game) botEventLocked(bot *Bot, text, style string, ttl float64) {
	if g.botToastTimer > 0 || g.phase != PhaseRunning {
		return
	}
	// Let the player's own pickups and mistakes finish first; bots always have
	// their bubble to fall back on.
	if g.toastState != nil && g.toastState.TTL > 0.6 {
		return
	}
	g.botToastTimer = 2
	g.toastLocked("["+bot.Label+"] "+text, style, ttl)
}

func botTauntMark(roll float64) string {
	marks := []string{"!", "?", "*", "..."}
	return marks[int(math.Floor(roll*float64(len(marks))))]
}

// forEachRivalLocked visits every rider that can be drafted off or bumped into:
// real telnet peers first, then the local flock. Skyfall and wipeout bots are
// deliberately excluded so the player cannot be body-slammed by slapstick.
func (g *Game) forEachRivalLocked(fn func(id, label string, scroll, y float64, airborne bool)) {
	for _, peer := range g.peers {
		if peer.Phase != PhaseRunning {
			continue
		}
		fn(peer.ID, peer.Label, peer.Scroll, peer.Y, peer.Airborne)
	}
	for i := range g.bots {
		bot := &g.bots[i]
		if bot.Mode == BotSkyfall || bot.Mode == BotWipeout {
			continue
		}
		fn(bot.ID, bot.Label, bot.Scroll, bot.Y, bot.Airborne)
	}
}

func (g *Game) botFrameLocked(bot *Bot) []string {
	switch bot.Mode {
	case BotSkyfall:
		return pelicanSkyfall
	case BotWipeout:
		return pelicanWipeout
	case BotRocket:
		if int(math.Floor(g.time*16))%2 == 0 {
			return pelicanRocket
		}
		return pelicanRide
	}
	if bot.Airborne {
		return pelicanAir
	}
	if int(math.Floor(g.time*8+float64(bot.Landings)))%2 == 0 {
		return pelicanRide
	}
	return pelicanPedal
}

func (g *Game) drawBotsLocked(canvas *Canvas) {
	if !g.botsEnabled {
		return
	}
	for i := range g.bots {
		bot := &g.bots[i]
		x := playerX + int(jsRound(bot.Scroll-g.scroll))
		if x <= -HeroW || x >= Cols+HeroW {
			continue
		}

		frame := g.botFrameLocked(bot)
		top := int(jsRound(bot.Y)) - len(frame) + 1
		_, fading := g.peerCooldown[bot.ID]
		style := bot.Style
		if fading {
			style = UI.GhostFade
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

		label := "[" + bot.Label + "]"
		if bot.Bubble != "" {
			label += bot.Bubble
		}
		if top-1 >= ViewTop && x >= 0 && x+DisplayWidth(label) <= Cols {
			labelStyle := UI.Dim
			if bot.Bubble != "" {
				labelStyle = UI.Warn
			}
			if fading {
				labelStyle = UI.GhostFade
			}
			canvas.Text(x, top-1, label, labelStyle, "")
		}

		// Motion streaks sell the "dropped from orbit" entrance.
		if bot.Mode == BotSkyfall {
			for trail := 0; trail < 3; trail++ {
				ty := top - 2 - trail*2
				if ty < ViewTop {
					continue
				}
				ch := '|'
				if (int(g.time*16)+trail)%3 == 0 {
					ch = 'v'
				}
				canvas.Put(x+4, ty, ch, UI.WaterFoam, "")
			}
		}
	}
}

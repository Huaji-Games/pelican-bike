package main

import "math"

// Deterministic endless terrain. Nothing here allocates per frame: ground
// height, chasms and background props are all pure functions of world x, so a
// run can be replayed from its seed and tests never depend on wall time.

const (
	ViewTop    = 2
	Horizon    = 11
	GroundBase = 16
	MinGround  = 14
	MaxGround  = 18
	FirstGap   = 900
)

// jsRound matches Math.round: ties go toward positive infinity.
func jsRound(value float64) float64 {
	return math.Floor(value + 0.5)
}

// hash is a cheap integer hash in [0,1). Stable across platforms. It mirrors
// the TypeScript implementation exactly: 32-bit words and unsigned shifts.
func hash(value, salt int32) float64 {
	h := uint32(value) ^ 0x9e3779b9
	h *= 0x85ebca6b
	h ^= uint32(salt)
	h ^= h >> 13
	h *= 0xc2b2ae35
	h ^= h >> 16
	return float64(h) / 4294967296.0
}

// mulberry32 is the deterministic PRNG used by every ride.
func mulberry32(seed uint32) func() float64 {
	a := seed
	return func() float64 {
		a += 0x6d2b79f5
		t := a
		t = (t ^ (t >> 15)) * (t | 1)
		t ^= t + (t^(t>>7))*(t|61)
		return float64(t^(t>>14)) / 4294967296.0
	}
}

// Gap is one chasm in world units.
type Gap struct {
	Start float64
	Width float64
}

// gapAt returns one chasm every two or three chunks; width stays jumpable.
func gapAt(wx float64) (Gap, bool) {
	if wx < FirstGap {
		return Gap{}, false
	}
	chunk := math.Floor(wx / 620)
	h := math.Floor(hash(int32(chunk), 0x51ed) * 1000000)
	if int64(h)%100 >= 34 {
		return Gap{}, false
	}
	start := chunk*620 + 150 + float64((int64(h)>>8)%240)
	width := 6 + float64((int64(h)>>16)%5)
	return Gap{Start: start, Width: width}, true
}

func inGap(wx float64) bool {
	gap, ok := gapAt(wx)
	return ok && wx >= gap.Start && wx < gap.Start+gap.Width
}

// solidSpan reports whether the whole [wx, wx+width] span sits on solid ground.
func solidSpan(wx, width float64) bool {
	from := int(math.Floor(wx)) - 3
	to := int(math.Ceil(wx+width)) + 3
	for x := from; x <= to; x++ {
		if inGap(float64(x)) {
			return false
		}
	}
	return true
}

// groundHeight returns a float ground height in rows. Bigger is lower on
// screen; ok is false inside a chasm. Sine layers are cheap and smooth, which
// keeps the bike glued to the surface instead of stair-stepping.
func groundHeight(wx float64) (float64, bool) {
	if inGap(wx) {
		return 0, false
	}
	wobble := math.Sin(wx*0.019+0.6)*1.15 +
		math.Sin(wx*0.0067+2.4)*0.95 +
		math.Sin(wx*0.051+1.1)*0.28
	row := GroundBase + wobble
	return math.Max(MinGround, math.Min(MaxGround, row)), true
}

// groundSlope returns the local slope; positive means the ground drops away.
func groundSlope(wx float64) float64 {
	here, okHere := groundHeight(wx)
	ahead, okAhead := groundHeight(wx + 4)
	if !okHere || !okAhead {
		return 0
	}
	return (ahead - here) / 4
}

// groundOr returns the ground height or the base fallback used by rendering.
func groundOr(wx float64) float64 {
	if height, ok := groundHeight(wx); ok {
		return height
	}
	return GroundBase
}

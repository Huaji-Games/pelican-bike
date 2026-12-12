package main

import "math"

// Static content for the terminal ride: biome palettes, ASCII props, hazard
// silhouettes and the relic pool. Keeping it separate means game.go stays
// about simulation and layout only.

type HazardKind string

const (
	HazardCrab      HazardKind = "crab"
	HazardDriftwood HazardKind = "driftwood"
	HazardSpikes    HazardKind = "spikes"
	HazardThorns    HazardKind = "thorns"
	HazardBuoy      HazardKind = "buoy"
	HazardBomb      HazardKind = "bomb"
	HazardGull      HazardKind = "gull"
)

type DecorKind string

const (
	DecorPalm DecorKind = "palm"
	DecorTree DecorKind = "tree"
	DecorMesa DecorKind = "mesa"
	DecorPine DecorKind = "pine"
	DecorPost DecorKind = "post"
)

type Biome struct {
	ID            string
	Name          string
	ZhName        string
	Sky           [3]string
	Cloud         string
	Sun           string
	Star          string
	Far           string
	Decor         string
	GroundTop     string
	GroundLine    string
	Soil          string
	Speck         string
	Accent        string
	Night         bool
	HazardWeights []HazardKind
	DecorKind     DecorKind
	FarArt        []string
}

var biomes = []Biome{
	{
		ID: "coast", Name: "COAST", ZhName: "海岸",
		Sky:   [3]string{"48;5;232", "48;5;233", "48;5;234"},
		Cloud: "38;5;240", Sun: "1;38;5;179", Star: "38;5;242",
		Far: "38;5;238", Decor: "38;5;241", GroundTop: "1;38;5;179",
		GroundLine: "38;5;137", Soil: "48;5;235", Speck: "38;5;238",
		Accent: "1;38;5;74", Night: false,
		HazardWeights: []HazardKind{HazardCrab, HazardDriftwood, HazardSpikes, HazardGull, HazardBuoy},
		DecorKind:     DecorPalm,
		FarArt:        []string{"  _____  ", " /~~~~~\\ ", "/_______\\"},
	},
	{
		ID: "mangrove", Name: "MANGROVE", ZhName: "红树林",
		Sky:   [3]string{"48;5;232", "48;5;233", "48;5;234"},
		Cloud: "38;5;241", Sun: "1;38;5;143", Star: "38;5;240",
		Far: "38;5;236", Decor: "38;5;65", GroundTop: "1;38;5;65",
		GroundLine: "38;5;28", Soil: "48;5;234", Speck: "38;5;237",
		Accent: "1;38;5;71", Night: false,
		HazardWeights: []HazardKind{HazardThorns, HazardDriftwood, HazardSpikes, HazardBomb, HazardGull},
		DecorKind:     DecorTree,
		FarArt:        []string{" .%%%%%. ", "%%%%#%%%%", "   |||   "},
	},
	{
		ID: "canyon", Name: "CANYON", ZhName: "峡谷",
		Sky:   [3]string{"48;5;232", "48;5;233", "48;5;234"},
		Cloud: "38;5;240", Sun: "1;38;5;131", Star: "38;5;240",
		Far: "38;5;237", Decor: "38;5;95", GroundTop: "1;38;5;173",
		GroundLine: "38;5;94", Soil: "48;5;235", Speck: "38;5;238",
		Accent: "1;38;5;173", Night: false,
		HazardWeights: []HazardKind{HazardSpikes, HazardBomb, HazardDriftwood, HazardGull, HazardCrab},
		DecorKind:     DecorMesa,
		FarArt:        []string{"  _____  ", " /#####\\ ", "/#######\\"},
	},
	{
		ID: "tundra", Name: "FROSTLINE", ZhName: "霜线",
		Sky:   [3]string{"48;5;232", "48;5;233", "48;5;234"},
		Cloud: "38;5;245", Sun: "1;38;5;195", Star: "38;5;242",
		Far: "38;5;238", Decor: "38;5;60", GroundTop: "1;38;5;117",
		GroundLine: "38;5;67", Soil: "48;5;234", Speck: "38;5;238",
		Accent: "1;38;5;117", Night: false,
		HazardWeights: []HazardKind{HazardSpikes, HazardBuoy, HazardDriftwood, HazardThorns, HazardGull},
		DecorKind:     DecorPine,
		FarArt:        []string{"   /\\    ", "  /  \\   ", " /____\\  "},
	},
	{
		ID: "nightfall", Name: "NIGHTFALL", ZhName: "夜幕",
		Sky:   [3]string{"48;5;16", "48;5;232", "48;5;233"},
		Cloud: "38;5;60", Sun: "1;38;5;252", Star: "38;5;245",
		Far: "38;5;238", Decor: "38;5;242", GroundTop: "38;5;244",
		GroundLine: "38;5;238", Soil: "48;5;233", Speck: "38;5;237",
		Accent: "1;38;5;132", Night: true,
		HazardWeights: []HazardKind{HazardGull, HazardBomb, HazardSpikes, HazardBuoy, HazardCrab},
		DecorKind:     DecorPost,
		FarArt:        []string{"|#|#|#|#|", "|#|#|#|#|", "|#|#|#|#|"},
	},
}

var hazardArt = map[HazardKind][]string{
	HazardCrab:      {"_w_", "(^)"},
	HazardDriftwood: {"=~~~~=", " =--= "},
	HazardSpikes:    {"/\\/\\/\\", "^^^^^^"},
	HazardThorns:    {"/\\/\\/\\", "\\/\\/\\/", "  ||  "},
	HazardBuoy:      {" _ ", "(o)", " | ", "_|_"},
	HazardBomb:      {" . ", "(@)", "/|\\"},
	HazardGull:      {"\\v/", " ~ "},
}

var wideHazardArt = map[HazardKind][]string{
	HazardSpikes: {"/\\/\\/\\/\\", "^^^^^^^^"},
	HazardThorns: {"/\\/\\/\\/\\", "\\/\\/\\/\\/", "   ||   "},
}

var decorArt = map[DecorKind][]string{
	DecorPalm: {" \\|/ ", "  |  ", "  |  "},
	DecorTree: {" .%%%. ", "%%###%%", "   |   "},
	DecorMesa: {" ____ ", "|####|", "|####|"},
	DecorPine: {"  /\\  ", " /||\\ ", "/_||_\\"},
	DecorPost: {" | | ", " | | "},
}

// Pelican on a bicycle, five rows tall and ten columns wide.
var pelicanRide = []string{
	"   .--.   ",
	"  (o>~~)  ",
	" /(____)\\ ",
	"+=|====|=+",
	" o      o ",
}
var pelicanPedal = []string{
	"   .--.   ",
	"  (o>~~)  ",
	" /(____)\\ ",
	"+=|====|=+",
	" O      O ",
}
var pelicanAir = []string{
	"  .--.    ",
	" (o>~~)   ",
	"/(____)\\  ",
	" +=|==|+  ",
	"   o  o   ",
}
var pelicanDive = []string{
	"          ",
	"   .--.   ",
	"  (o>~~)  ",
	" /(____)\\ ",
	" +=|==|+  ",
}
var pelicanDive2 = []string{
	"          ",
	"  .--.    ",
	" (o>~~)   ",
	"/(____)\\  ",
	"+=|==|+   ",
}
var pelicanWipeout = []string{
	"  .--.    ",
	" (x>~~)   ",
	"/(____)\\  ",
	"x=|====|=x",
	"  x    x  ",
}
var pelicanSkyfall = []string{
	"  .--.    ",
	" (o>~~)   ",
	"/|____|\\  ",
	"  /||\\    ",
	"  ^  ^    ",
}
var pelicanRocket = []string{
	"  .--.    ",
	" (o>~~)   ",
	"/(____)\\  ",
	" +=|==|+  ",
	"  O    O  ",
}

const (
	HeroW = 10
	HeroH = 5
)

func biomeName(biome Biome, lang Lang) string {
	if lang == LangZH {
		return biome.ZhName
	}
	return biome.Name
}

func blessingName(blessing BlessingDef, lang Lang) string {
	if lang == LangZH {
		return blessing.ZhName
	}
	return blessing.Name
}

func blessingTag(blessing BlessingDef, lang Lang) string {
	if lang == LangZH {
		return blessing.ZhTag
	}
	return blessing.Tag
}

func blessingBlurb(blessing BlessingDef, lang Lang) string {
	if lang == LangZH {
		return blessing.ZhBlurb
	}
	return blessing.Blurb
}

type BlessingID string

const (
	BlessingUpdraft      BlessingID = "updraft"
	BlessingTailwind     BlessingID = "tailwind"
	BlessingShell        BlessingID = "shell"
	BlessingMagnet       BlessingID = "magnet"
	BlessingSprings      BlessingID = "springs"
	BlessingGlide        BlessingID = "glide"
	BlessingFeast        BlessingID = "feast"
	BlessingUndertow     BlessingID = "undertow"
	BlessingAdrenaline   BlessingID = "adrenaline"
	BlessingPelicanomics BlessingID = "pelicanomics"
)

type BlessingDef struct {
	ID      BlessingID
	Name    string
	ZhName  string
	Tag     string
	ZhTag   string
	Blurb   string
	ZhBlurb string
	Max     int
	Style   string
}

var blessings = []BlessingDef{
	{ID: BlessingUpdraft, Name: "UPDRAFT", ZhName: "上升气流", Tag: "AIR", ZhTag: "空", Blurb: "+1 air jump", ZhBlurb: "多一次空中跳", Max: 2, Style: "1;38;5;74"},
	{ID: BlessingTailwind, Name: "TAILWIND", ZhName: "顺风", Tag: "PACE", ZhTag: "速", Blurb: "+10% cruise", ZhBlurb: "巡航速度 +10%", Max: 3, Style: "1;38;5;71"},
	{ID: BlessingShell, Name: "SPARE SHELL", ZhName: "备用贝壳", Tag: "SAFE", ZhTag: "护", Blurb: "absorb one hit", ZhBlurb: "挡下一次碰撞", Max: 3, Style: "1;38;5;180"},
	{ID: BlessingMagnet, Name: "FISH LURE", ZhName: "鱼群诱饵", Tag: "LURE", ZhTag: "诱", Blurb: "fish fly to you", ZhBlurb: "鱼群自动靠近", Max: 2, Style: "1;38;5;132"},
	{ID: BlessingSprings, Name: "SPRING LEGS", ZhName: "弹簧腿", Tag: "HOP", ZhTag: "跳", Blurb: "+12% jump", ZhBlurb: "跳跃高度 +12%", Max: 3, Style: "1;38;5;73"},
	{ID: BlessingGlide, Name: "FEATHER FALL", ZhName: "羽毛缓降", Tag: "WIND", ZhTag: "羽", Blurb: "softer falls", ZhBlurb: "下落更慢", Max: 2, Style: "1;38;5;110"},
	{ID: BlessingFeast, Name: "FEAST MODE", ZhName: "饱餐模式", Tag: "FISH", ZhTag: "鱼", Blurb: "fish feed combo", ZhBlurb: "吃鱼增加连击", Max: 2, Style: "1;38;5;179"},
	{ID: BlessingUndertow, Name: "UNDERTOW", ZhName: "退潮", Tag: "TIDE", ZhTag: "潮", Blurb: "slower surge", ZhBlurb: "浪头追得更慢", Max: 2, Style: "1;38;5;67"},
	{ID: BlessingAdrenaline, Name: "ADRENALINE", ZhName: "肾上腺素", Tag: "FIRE", ZhTag: "火", Blurb: "cheaper boosts", ZhBlurb: "加速更省体力", Max: 2, Style: "1;38;5;167"},
	{ID: BlessingPelicanomics, Name: "PELICANOMICS", ZhName: "鹈鹕经济学", Tag: "GOLD", ZhTag: "金", Blurb: "+25% score", ZhBlurb: "分数 +25%", Max: 3, Style: "1;38;5;143"},
}

type uiStyles struct {
	Bg         string
	Panel      string
	PanelDeep  string
	Text       string
	Dim        string
	Label      string
	Accent     string
	Good       string
	Gold       string
	Warn       string
	Border     string
	BorderHot  string
	Water      string
	WaterFoam  string
	Abyss      string
	AbyssSpeck string
	Hero       string
	Beak       string
	Bike       string
	Wheel      string
	Fish       string
	Golden     string
	Spark      string
	Dust       string
	Feather    string
	Boost      string
	Ghost      string
	GhostFade  string
}

var UI = uiStyles{
	Bg:         "48;5;232",
	Panel:      "48;5;234",
	PanelDeep:  "48;5;233",
	Text:       "38;5;250",
	Dim:        "38;5;242",
	Label:      "1;38;5;252",
	Accent:     "1;38;5;180",
	Good:       "1;38;5;108",
	Gold:       "1;38;5;179",
	Warn:       "1;38;5;167",
	Border:     "38;5;238",
	BorderHot:  "1;38;5;167",
	Water:      "48;5;17",
	WaterFoam:  "1;38;5;110",
	Abyss:      "48;5;232",
	AbyssSpeck: "38;5;236",
	Hero:       "1;38;5;252",
	Beak:       "1;38;5;173",
	Bike:       "1;38;5;131",
	Wheel:      "38;5;248",
	Fish:       "1;38;5;179",
	Golden:     "1;38;5;221",
	Spark:      "1;38;5;116",
	Dust:       "38;5;241",
	Feather:    "38;5;250",
	Boost:      "1;38;5;74",
	Ghost:      "38;5;244",
	GhostFade:  "38;5;238",
}

// Bot callsigns are deliberately goofy and stay ASCII so the `[TAG]` bubble
// always occupies the expected number of terminal cells.
var botCallsigns = []string{
	"PELI", "WING", "BEAK", "FLAP", "EGG",
	"FISH", "GULL", "MOP", "B0B", "NPC",
}

var botStyles = []string{
	"1;38;5;74",
	"1;38;5;71",
	"1;38;5;180",
	"1;38;5;176",
	"1;38;5;143",
	"1;38;5;110",
}

func botTauntLine(lang Lang, roll float64) string {
	en := []string{"SEE YA!", "COMING THROUGH!", "I KNOW THIS ROAD.", "WATCH THIS!", "CAN'T CATCH ME!"}
	zh := []string{"先走一步！", "让一让！", "这路我熟。", "看我的！", "追不上吧？"}
	lines := en
	if lang == LangZH {
		lines = zh
	}
	index := int(math.Floor(roll * float64(len(lines))))
	if index < 0 || index >= len(lines) {
		index = 0
	}
	return lines[index]
}

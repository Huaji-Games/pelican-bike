package main

import "strconv"

// Tiny two-language dictionary for the terminal ride. Only UI chrome lives
// here; biome and relic names sit next to their data in content.go.

type Lang string

const (
	LangEN Lang = "en"
	LangZH Lang = "zh"
)

type Copy struct {
	LanguageName   string
	ReadySub       string
	ReadyStart     string
	ReadyMode      string
	ReadyUnit      string
	ReadyControls  string
	ReadyDive      string
	ReadyKeys      string
	HudScore       string
	HudBest        string
	HudDist        string
	HudSurge       string
	HudStamina     string
	HudRelic       string
	HudPick        string
	HudRiders      string
	PickRelic      string
	OverTitle      string
	OverCause      string
	FinishTitle    string
	FinishCause    string
	StatDist       string
	StatScore      string
	StatFish       string
	StatCombo      string
	StatHits       string
	StatBest       string
	Again          string
	Splash         string
	Tired          string
	Shell          string
	Bombed         string
	Flat           string
	Gulled         string
	Bump           string
	Golden         string
	Draft          string
	BotSkyfall     string
	BotWipeout     string
	BotRocket      string
	BotSplash      string
	BotOn          string
	BotOff         string
	FooterReady    string
	FooterRunning  string
	FooterBlessing string
	FooterOver     string
	Exit           string
}

var copyEN = Copy{
	LanguageName:   "ENGLISH",
	ReadySub:       "INFINITE FLOW",
	ReadyStart:     "PRESS SPACE TO START",
	ReadyMode:      "MODE",
	ReadyUnit:      "m",
	ReadyControls:  "SPACE jump / D boost",
	ReadyDive:      "S or ↓ dive / A or ← brake",
	ReadyKeys:      "M mode / L lang / C colour / Q quit",
	HudScore:       "SCORE",
	HudBest:        "BEST",
	HudDist:        "DIST",
	HudSurge:       "SURGE",
	HudStamina:     "STAM",
	HudRelic:       "RELIC",
	HudPick:        "PICK",
	HudRiders:      "RIDERS",
	PickRelic:      "PICK A RELIC",
	OverTitle:      "WIPEOUT",
	OverCause:      "caught by the surge",
	FinishTitle:    "FINISHED",
	FinishCause:    "finish line crossed",
	StatDist:       "DIST",
	StatScore:      "SCORE",
	StatFish:       "FISH",
	StatCombo:      "COMBO",
	StatHits:       "HITS",
	StatBest:       "BEST",
	Again:          "[SPACE] RIDE AGAIN",
	Splash:         "SPLASH",
	Tired:          "TIRED",
	Shell:          "SHELL",
	Bombed:         "BOMBED",
	Flat:           "FLAT",
	Gulled:         "GULLED",
	Bump:           "BUMP",
	Golden:         "GOLDEN",
	Draft:          "DRAFT",
	BotSkyfall:     "PELICAN INCOMING!",
	BotWipeout:     "ATE THE FLOOR",
	BotRocket:      "ZOOM",
	BotSplash:      "SPLASH, AGAIN",
	BotOn:          "BOTS ON",
	BotOff:         "BOTS OFF",
	FooterReady:    "SPACE start / M mode / L lang / C colour / B bots / Q quit",
	FooterRunning:  "SPACE jump / D boost / S/↓ dive / A/← brake / B bots / L lang / Q quit",
	FooterBlessing: "1 / 2 / 3 choose",
	FooterOver:     "SPACE retry / M mode / L lang / B bots / Q quit",
	Exit:           "Thanks for riding!",
}

var copyZH = Copy{
	LanguageName:   "中文",
	ReadySub:       "无限流",
	ReadyStart:     "按空格开始",
	ReadyMode:      "模式",
	ReadyUnit:      "米",
	ReadyControls:  "空格 跳跃 / D 加速",
	ReadyDive:      "S 或 ↓ 俯冲 / A 或 ← 减速",
	ReadyKeys:      "M 模式 / L 语言 / C 颜色 / Q 退出",
	HudScore:       "分数",
	HudBest:        "最佳",
	HudDist:        "距离",
	HudSurge:       "浪头",
	HudStamina:     "体力",
	HudRelic:       "遗物",
	HudPick:        "选择",
	HudRiders:      "同骑",
	PickRelic:      "选一个遗物",
	OverTitle:      "翻车",
	OverCause:      "被浪头追上",
	FinishTitle:    "完赛",
	FinishCause:    "冲过终点线",
	StatDist:       "距离",
	StatScore:      "分数",
	StatFish:       "鱼",
	StatCombo:      "连击",
	StatHits:       "碰撞",
	StatBest:       "最佳",
	Again:          "[空格] 再来一次",
	Splash:         "落水",
	Tired:          "力竭",
	Shell:          "贝壳",
	Bombed:         "炸飞",
	Flat:           "撞扁",
	Gulled:         "被鸟撞",
	Bump:           "碰撞",
	Golden:         "金鱼",
	Draft:          "跟车",
	BotSkyfall:     "天降鹈鹕！",
	BotWipeout:     "翻车了！",
	BotRocket:      "嗖——",
	BotSplash:      "又一只落水",
	BotOn:          "bot 开启",
	BotOff:         "bot 关闭",
	FooterReady:    "空格 开始 / M 模式 / L 语言 / C 颜色 / B bot / Q 退出",
	FooterRunning:  "空格 跳跃 / D 加速 / S/↓ 俯冲 / A/← 减速 / B bot / L 语言 / Q 退出",
	FooterBlessing: "1 / 2 / 3 选择",
	FooterOver:     "空格 重来 / M 模式 / L 语言 / B bot / Q 退出",
	Exit:           "感谢骑行！",
}

func copyFor(lang Lang) Copy {
	if lang == LangEN {
		return copyEN
	}
	return copyZH
}

func languageLine(lang Lang) string {
	if lang == LangZH {
		return "[L] 语言: " + copyZH.LanguageName
	}
	return "[L] LANGUAGE: " + copyEN.LanguageName
}

func frenzyLine(lang Lang, combo int) string {
	if lang == LangZH {
		return "连击 x" + strconv.Itoa(combo)
	}
	return "FRENZY x" + strconv.Itoa(combo)
}

// modeLine is the READY panel mode row, e.g. `MODE  ∞` or `模式  300 米`.
func modeLine(lang Lang, mode RideMode, target int) string {
	copy := copyFor(lang)
	value := "∞"
	if mode == ModeFixed {
		value = strconv.Itoa(target) + " " + copy.ReadyUnit
	}
	return copy.ReadyMode + "  " + value
}

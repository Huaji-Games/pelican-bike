/**
 * The background score.
 *
 * Two sources share the "music" bus. A live match gets a recorded loop
 * (`/assets/bgm.mp3`, streamed through a media-element source so three
 * megabytes never have to be decoded into memory) while the menus keep the
 * small step sequencer below, which schedules notes a little ahead of the audio
 * clock so timing does not depend on frame rate. Both answer to the same mute
 * switch and level ramps.
 */

import {
  audioBus,
  audioNow,
  ensureAudio,
  hasAudio,
  MUSIC_LEVEL,
  noise,
  setBusLevel,
  tone,
} from './synth.ts';

export type TrackName = 'menu' | 'race';

const A4 = 440;

function hz(semitones: number): number {
  return A4 * 2 ** (semitones / 12);
}

interface TrackDef {
  bpm: number;
  /** One entry per eighth note; null is a rest. Semitones from A4. */
  bass: (number | null)[];
  lead: (number | null)[];
  leadType: OscillatorType;
  leadGain: number;
  /** Eighth-note indices that get a shaker hit. */
  shaker: number[];
  /** Eighth-note indices that get a soft kick. */
  kick: number[];
}

const STEPS = 16;
const LOOKAHEAD = 0.2;

// A minor pentatonic bounce: bass walks A-C-D-E-G, lead answers it.
const MENU: TrackDef = {
  bpm: 124,
  bass: [-24, null, null, -24, -21, null, -19, null, -17, null, null, -17, -14, null, -19, -24],
  lead: [3, null, 5, 7, null, 10, 7, null, 5, null, 3, null, 2, 3, null, 0],
  leadType: 'triangle',
  leadGain: 0.13,
  shaker: [2, 6, 10, 14],
  kick: [0, 8],
};

/** Which tracks are a file on disk instead of sequencer notes. */
const RECORDED: Partial<Record<TrackName, string>> = {
  race: '/assets/bgm.mp3',
};

/**
 * The recording is mastered far louder than the synthesised menu loop, so it
 * gets its own trim stage before the shared music bus. Raise this if the ride
 * feels quiet - the mute switch still works, because it acts on the bus
 * downstream of this node.
 */
const RECORDED_TRIM = 1.5;

let timer: ReturnType<typeof setInterval> | null = null;
/** The sequencer pattern currently running, if any. */
let synth: TrackDef | null = null;
let track: TrackName | null = null;
/** The loop the app wants, which may be remembered before audio is unlocked. */
let wanted: TrackName | null = null;
let step = 0;
let nextTime = 0;
let muted = false;

/** The streaming element behind a recorded track, built on first use. */
let recorded: HTMLAudioElement | null = null;
let recordedUrl: string | null = null;

function emitStep(def: TrackDef, at: number, stepDuration: number, index: number): void {
  const bass = def.bass[index] ?? null;
  if (bass !== null) {
    tone({
      at,
      freq: hz(bass),
      dur: stepDuration * 1.7,
      type: 'triangle',
      gain: 0.2,
      bus: 'music',
      filter: { type: 'lowpass', freq: 620, q: 0.9 },
    });
  }

  const lead = def.lead[index] ?? null;
  if (lead !== null) {
    tone({
      at,
      freq: hz(lead),
      dur: stepDuration * 0.85,
      type: def.leadType,
      gain: def.leadGain,
      bus: 'music',
    });
  }

  if (def.shaker.includes(index)) {
    noise({
      at,
      dur: 0.055,
      gain: 0.05,
      bus: 'music',
      filter: { type: 'highpass', freq: 6200, q: 0.7 },
    });
  }

  if (def.kick.includes(index)) {
    tone({ at, freq: hz(-29), dur: 0.13, type: 'sine', gain: 0.17, glideTo: hz(-41), bus: 'music' });
  }
}

function pump(): void {
  const def = synth;
  if (!def) return;
  const now = audioNow();
  if (now === 0) return;

  // A hidden tab freezes timers; re-anchor instead of scheduling a burst of
  // catch-up notes the moment it comes back.
  if (now - nextTime > 1) nextTime = now + 0.05;

  const stepDuration = 60 / def.bpm / 2;
  while (nextTime < now + LOOKAHEAD) {
    if (!muted) emitStep(def, nextTime, stepDuration, step);
    nextTime += stepDuration;
    step = (step + 1) % STEPS;
  }
}

/**
 * Ask for a loop. Nothing is scheduled until the browser has been unlocked by a
 * gesture (`resumeMusic`), which is why this never builds a context itself -
 * iOS happily creates one outside a gesture and then refuses to play it.
 */
export function startMusic(name: TrackName): void {
  wanted = name;
  if (hasAudio()) begin(name);
}

/** Called from the first real gesture; starts whatever loop was requested. */
export function resumeMusic(): void {
  if (wanted) begin(wanted);
}

function begin(name: TrackName): void {
  const context = ensureAudio();
  if (!context) return;
  if (track === name) {
    setBusLevel('music', muted ? 0 : MUSIC_LEVEL, 0.5);
    // A recording may have been paused by a mute or a sleeping tab even though
    // the app still wants this track; nudge it without restarting from zero.
    if (recorded && recordedUrl === RECORDED[name] && recorded.paused && !muted) playRecorded();
    return;
  }

  track = name;
  setBusLevel('music', muted ? 0 : MUSIC_LEVEL, 0.8);

  const file = RECORDED[name];
  if (file) {
    stopSynth();
    startRecorded(file);
    return;
  }

  stopRecorded();
  synth = MENU;
  step = 0;
  nextTime = context.currentTime + 0.1;
  if (timer === null) timer = setInterval(pump, 40);
  pump();
}

/**
 * Stream a file instead of generating it. A media element decodes on its own
 * thread and can be looped by the browser, so a three megabyte track costs no
 * javascript and no full decode.
 */
function startRecorded(url: string): void {
  const context = ensureAudio();
  const bus = audioBus('music');
  if (!context || !bus) return;

  if (!recorded || recordedUrl !== url) {
    discardRecorded();
    const element = new Audio(url);
    element.loop = true;
    element.preload = 'auto';
    // Routing the element through the graph is the only way to keep it behind
    // the shared mute/level ramps; createMediaElementSource may only be called
    // once per element, which is why the element is cached rather than rebuilt.
    const source = context.createMediaElementSource(element);
    const trim = context.createGain();
    trim.gain.value = RECORDED_TRIM;
    source.connect(trim);
    trim.connect(bus);
    recorded = element;
    recordedUrl = url;
  }

  playRecorded();
}

function playRecorded(): void {
  if (!recorded) return;
  const attempt = recorded.play();
  // Browsers reject playback until a gesture has unlocked the page. The next
  // `resumeMusic()` from a real interaction simply tries again.
  if (attempt) void attempt.catch(() => {});
}

function stopRecorded(): void {
  if (!recorded) return;
  recorded.pause();
  recorded.currentTime = 0;
}

function discardRecorded(): void {
  if (!recorded) return;
  recorded.pause();
  recorded.removeAttribute('src');
  recorded.load();
  recorded = null;
  recordedUrl = null;
}

function stopSynth(): void {
  if (timer === null) return;
  clearInterval(timer);
  timer = null;
  synth = null;
}

export function stopMusic(): void {
  stopSynth();
  stopRecorded();
  track = null;
  setBusLevel('music', 0, 0.2);
}

export function setMusicMuted(value: boolean): void {
  muted = value;
  setBusLevel('music', value ? 0 : MUSIC_LEVEL, 0.25);
  // The bus already silences the recording, but pausing it saves battery and
  // stops the browser from buffering a track nobody can hear.
  if (!recorded) return;
  if (value) recorded.pause();
  else if (track && RECORDED[track]) playRecorded();
}

export function isMusicPlaying(): boolean {
  if (muted) return false;
  if (recorded && recordedUrl && !recorded.paused) return true;
  return timer !== null;
}

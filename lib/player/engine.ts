import { AWAKE, type Dim } from "./bedtime";
import { buildTimeline, locate, type Timeline } from "../timeline";
import type { ChapterAudio, Segment } from "../types";
import { lineAt, timeOf } from "./recording";
import { SILENCE } from "./speaker"; // played on the first tap, so Safari lets later clips start by themselves
import { pickVoices, textLanguage } from "./voices";

/** "recording" is the chapter as one file, made earlier on a computer. */
export type Provider = "elevenlabs" | "studio" | "recording" | "browser";
type ClipProvider = "elevenlabs" | "studio";
export interface Tape {
  audio: ChapterAudio;
  load: () => Promise<Blob>;
}
/** Makes or fetches the audio for one segment. Urgent means the listener is waiting for it. */
export type ClipSource = (index: number, urgent: boolean) => Promise<Blob>;
export interface PlayerState {
  status: "idle" | "loading" | "playing" | "paused" | "ended";
  index: number;
  /** How far into the current segment, 0 to 1. */
  fraction: number;
  speed: number;
  provider: Provider;
  notice: string | null;
}

/** Plays one chapter, segment by segment, with audio clips (ElevenLabs or the expressive voices) or the device's own voices. */
export class NarrationEngine {
  state: PlayerState;
  timeline: Timeline;
  onEnded: () => void = () => {};

  private listeners = new Set<() => void>();
  // Every start or stop bumps this. Callbacks from an older run see the mismatch and do nothing.
  private run = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ticker: ReturnType<typeof setInterval> | undefined;
  private clips = new Map<number, Promise<string>>();
  private basic = false; // reading with the device's voice until the expressive ones are here
  private utterance: SpeechSynthesisUtterance | null = null; // Chrome drops events if this is collected
  private tapeUrl: Promise<string> | null = null;
  private tapeSrc: string | null = null; // set once the recording is here
  private plainVoice = false; // the picked voice stayed silent, so the device chooses
  private unlocked = false;
  private readonly lang: string;
  private dim = AWAKE; // quieter and slower, on top of the chosen speed

  constructor(
    private segments: Segment[],
    private readonly sources: Record<ClipProvider, ClipSource>,
    private readonly audio: HTMLAudioElement | null,
    /** While the expressive voices are still downloading, the device's voice reads instead. */
    private readonly studio: { able: boolean; ready: () => boolean; warm: () => void },
    private readonly tape: Tape | null,
    options: { startAt: number; speed: number; provider: Provider },
  ) {
    this.timeline = buildTimeline(segments);
    this.lang = textLanguage(segments.slice(0, 20).map((s) => s.text).join(" "));
    this.state = {
      status: "idle",
      ...locate(this.timeline, options.startAt),
      speed: options.speed,
      provider: options.provider,
      notice: null,
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getState = () => this.state;

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  get seconds() {
    const { index, fraction, status } = this.state;
    if (status === "ended") return this.timeline.total;
    return (this.timeline.starts[index] ?? 0) + (this.timeline.speech[index] ?? 0) * fraction;
  }

  /** Place and length for the lock screen. A recording knows them exactly, other voices are estimated. */
  get clock() {
    if (this.state.provider !== "recording" || !this.tape) return { at: this.seconds, total: this.timeline.total };
    const { audio } = this.tape;
    const at = this.state.status === "ended" ? audio.seconds : timeOf(audio, this.segments, this.state.index, this.state.fraction);
    return { at, total: audio.seconds };
  }

  /** Moves to a moment of that same clock. */
  goTo(at: number) {
    if (this.state.provider !== "recording" || !this.tape) return this.seek(at);
    this.moveTo(lineAt(this.tape.audio, this.segments, Math.min(Math.max(0, at), this.tape.audio.seconds - 0.1)));
  }

  play() {
    if (!this.segments.length) return;
    this.basic = false;
    if (this.state.status === "ended") this.set({ index: 0, fraction: 0 });
    // iPhones mute pages while the ring switch is off, unless they say they play audio.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    // They also only let a page speak right after a tap. The voice list can come too late for that, so
    // an empty line keeps the permission.
    if (typeof speechSynthesis !== "undefined" && this.state.provider !== "recording" && !speechSynthesis.getVoices().length) {
      speechSynthesis.speak(new SpeechSynthesisUtterance(" "));
    }
    if (this.state.provider !== "browser" && !this.tapeSrc && !this.unlocked && this.audio) {
      this.unlocked = true;
      this.audio.src = SILENCE;
      this.audio.play().catch(() => {});
    }
    this.start();
  }

  pause() {
    this.halt();
    if (this.state.status !== "ended") this.set({ status: "paused" });
  }

  toggle() {
    if (this.state.status === "playing" || this.state.status === "loading") this.pause();
    else this.play();
  }

  seek(seconds: number) {
    this.moveTo(locate(this.timeline, seconds));
  }

  skip(delta: number) {
    this.seek(this.seconds + delta);
  }

  jumpTo(index: number, andPlay = false) {
    if (andPlay && this.state.status !== "playing") {
      this.set({ index, fraction: 0, status: "paused" });
      this.play();
    } else this.moveTo({ index, fraction: 0 });
  }

  setSpeed(speed: number) {
    this.set({ speed });
    if (this.state.provider !== "browser" && this.audio) this.tune(this.audio);
    // System voices cannot change speed mid-sentence, so carry on from the current word.
    else if (this.active) this.start();
  }

  /** For the bedtime mode. The device's own voice follows from the next line on. */
  setDim(dim: Dim) {
    this.dim = dim;
    if (this.audio) this.tune(this.audio);
  }

  /** An iPhone leaves the volume to its buttons and ignores it here. */
  private tune(audio: HTMLAudioElement) {
    audio.playbackRate = this.state.speed * this.dim.rate;
    audio.volume = this.dim.volume;
  }

  /** Gets the first line ready before play is pressed. Only for voices that cost nothing. */
  prepare() {
    if (this.state.provider === "recording" && this.tape) return void this.loadTape(this.tape).catch(() => {});
    if (this.state.provider === "studio" && this.studio.ready() && !this.active) this.clip(this.state.index).catch(() => {});
  }

  /** Swaps in better labels for the same lines, without interrupting the one being read. */
  relabel(segments: Segment[]) {
    if (segments.length !== this.segments.length) return;
    this.segments = segments;
    this.timeline = buildTimeline(segments);
    // Lines about to be heard stay as they are, so there is no gap; later ones are made again.
    const keep = this.state.index + (this.active ? 2 : -1);
    for (const [key, clip] of this.clips) {
      if (key <= keep) continue;
      this.clips.delete(key);
      clip.then(URL.revokeObjectURL, () => {});
    }
    this.set({});
    this.prepare();
  }

  /** Changes the voices, also halfway through a line. Same provider again = remake the clips. */
  setProvider(provider: Provider) {
    const wasActive = this.active;
    this.halt();
    this.dropClips();
    this.set({ provider, notice: null, ...(wasActive ? { status: "loading" as const } : {}) });
    if (wasActive) this.play();
  }

  dismissNotice() {
    this.set({ notice: null });
  }

  destroy() {
    this.halt();
    this.listeners.clear();
    this.dropClips();
    this.tapeUrl?.then(URL.revokeObjectURL, () => {});
  }

  private dropClips() {
    this.clips.forEach((p) => p.then(URL.revokeObjectURL, () => {}));
    this.clips.clear();
  }

  private get active() {
    return this.state.status === "playing" || this.state.status === "loading";
  }

  private moveTo(at: { index: number; fraction: number }) {
    const wasActive = this.active;
    this.halt();
    this.set({ ...at, status: wasActive ? "loading" : "paused" });
    if (wasActive) this.start();
  }

  private halt() {
    this.run++;
    clearTimeout(this.timer);
    clearInterval(this.ticker);
    this.audio?.pause();
    if (this.utterance) {
      this.utterance = null;
      speechSynthesis.cancel();
    }
  }

  private start() {
    this.halt();
    const run = this.run;
    // Once the device's voice has started a chapter it keeps going: no change of person halfway.
    const waiting = this.state.provider === "studio" && (this.basic || !this.studio.ready());
    if (waiting && !this.basic) this.studio.warm();
    // An older recording of these people is closer than the device's voice.
    if (waiting && this.tape) this.set({ provider: "recording", notice: "The expressive voices are still loading, so this is the older recording." });
    this.basic = waiting && !this.tape;
    if (this.state.provider === "recording" && this.tape) void this.playTape(run, this.tape);
    else if (this.state.provider !== "browser" && !this.basic) void this.playClip(run);
    else this.speak(run);
  }

  private next(run: number) {
    if (run !== this.run) return;
    clearInterval(this.ticker);
    this.utterance = null;
    this.set({ fraction: 1 });
    const { index } = this.state;
    const speed = this.state.speed * this.dim.rate;
    this.timer = setTimeout(() => {
      if (run !== this.run) return;
      if (index + 1 >= this.segments.length) {
        this.halt();
        this.set({ status: "ended" });
        this.onEnded();
        return;
      }
      this.set({ index: index + 1, fraction: 0 });
      this.start();
    }, this.segments[index].pauseAfterMs / speed);
  }

  // ---- Audio clips

  private clip(index: number, urgent = false) {
    let clip = this.clips.get(index);
    if (!clip) {
      const made = this.sources[this.state.provider as ClipProvider](index, urgent).then(URL.createObjectURL);
      clip = made;
      this.clips.set(index, made);
      made.catch(() => this.clips.get(index) === made && this.clips.delete(index));
      // Keep a small window in memory; older clips stay in the browser's HTTP cache.
      for (const [key, old] of this.clips) {
        if (this.clips.size <= 12) break;
        if (key === index || key === this.state.index) continue;
        this.clips.delete(key);
        old.then(URL.revokeObjectURL, () => {});
      }
    }
    return clip;
  }

  private loadTape(tape: Tape) {
    const loading = (this.tapeUrl ??= tape.load().then((blob) => (this.tapeSrc = URL.createObjectURL(blob))));
    loading.catch(() => this.tapeUrl === loading && (this.tapeUrl = null)); // the next press of play tries again
    return loading;
  }

  /** One file for the whole chapter, pauses included, so it also plays on with the screen locked. */
  private async playTape(run: number, tape: Tape) {
    const audio = this.audio!;
    if (this.state.status !== "playing") this.set({ status: "loading" });
    try {
      const url = this.tapeSrc ?? (await this.loadTape(tape));
      if (run !== this.run) return;
      const from = timeOf(tape.audio, this.segments, this.state.index, this.state.fraction);
      const fresh = audio.src !== url;
      let placed = !fresh;
      const place = () => {
        if (run !== this.run) return;
        audio.currentTime = from;
        placed = true;
      };
      audio.onerror = null;
      audio.onpause = null;
      audio.ontimeupdate = () => {
        if (run === this.run && placed) this.set(lineAt(tape.audio, this.segments, audio.currentTime));
      };
      audio.onended = () => {
        if (run !== this.run) return;
        this.halt();
        this.set({ status: "ended" });
        this.onEnded();
      };
      audio.onloadedmetadata = fresh ? place : null;
      if (fresh) audio.src = url;
      else place();
      // Play at once: an iPhone loads nothing before that, so waiting for the file first would never end.
      const started = audio.play();
      this.tune(audio);
      audio.defaultPlaybackRate = audio.playbackRate; // loading the file resets the speed to this
      await Promise.race([
        started,
        new Promise((_, reject) => setTimeout(reject, 15_000, new Error("The recording did not start."))),
      ]);
      if (run !== this.run) return;
      this.set({ status: "playing" });
      // A phone call or another app can stop the sound without asking us.
      audio.onpause = () => {
        if (run === this.run && audio.paused && !audio.ended) this.pause();
      };
    } catch (err) {
      if (run !== this.run) return;
      const tap = err instanceof DOMException && err.name === "NotAllowedError";
      this.halt();
      // Never swap to another voice here: the listener chose this one.
      this.set({ status: "paused", notice: tap ? "Your browser wants a tap first. Press play." : `${(err as Error).message} Check your internet and press play again.` });
    }
  }

  private async playClip(run: number) {
    const audio = this.audio!;
    const { index, fraction } = this.state;
    if (!this.clips.has(index)) this.set({ status: "loading" });
    try {
      const url = await this.clip(index, true);
      if (run !== this.run) return;
      audio.onended = () => this.next(run);
      audio.ontimeupdate = () => {
        if (run === this.run && audio.duration) this.set({ fraction: Math.min(1, audio.currentTime / audio.duration) });
      };
      audio.onerror = null;
      audio.src = url;
      if (fraction > 0) {
        await new Promise<void>((resolve, reject) => {
          audio.onloadedmetadata = () => resolve();
          audio.onerror = () => reject(new Error("The clip could not be played."));
        });
        if (run !== this.run) return;
        audio.currentTime = audio.duration * fraction;
      }
      this.tune(audio);
      await audio.play();
      if (run !== this.run) return;
      this.set({ status: "playing" });
      // The expressive voices are made on this device, so stay a few lines ahead.
      const ahead = this.state.provider === "studio" ? 4 : 1;
      for (let k = index + 1; k <= index + ahead && k < this.segments.length; k++) this.clip(k).catch(() => {});
    } catch (err) {
      if (run !== this.run) return;
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        this.set({ status: "paused", notice: "Your browser wants a tap first. Press play." });
        return;
      }
      // The voice service refused or failed: this device makes the voices itself.
      if (!this.tape && this.state.provider === "elevenlabs" && this.studio.able) {
        this.dropClips();
        this.set({ provider: "studio" });
        return this.start();
      }
      const why = err instanceof Error ? err.message : "The voice service did not answer.";
      this.set(this.tape ? { provider: "recording", notice: `${why} Carrying on with the recording.` } : { provider: "browser", notice: `${why} Carrying on with your device's voices.` });
      this.start();
    }
  }

  // ---- Browser voices

  private speak(run: number, retried = false) {
    if (typeof speechSynthesis === "undefined") {
      this.set({ status: "paused", notice: "This browser cannot speak. Try Chrome, Edge or Safari." });
      return;
    }
    const { index, fraction } = this.state;
    const speed = this.state.speed * this.dim.rate;
    const segment = this.segments[index];
    const text = segment.text;
    // Resume at the start of a word.
    let offset = Math.floor(text.length * fraction);
    if (offset > 0) offset = Math.max(0, text.lastIndexOf(" ", offset) + 1);

    const begin = () => {
      if (run !== this.run) return;
      const picked = pickVoices(speechSynthesis.getVoices(), this.lang)[segment.pov];
      // Some listed voices are not really on the device and stay silent: the second try leaves the choice to it.
      if (retried) this.plainVoice = true;
      const voice = this.plainVoice ? null : picked.voice;
      // The device then gives everyone one voice, so only the pitch tells a man from a woman.
      const pitch = this.plainVoice && segment.pov === "male" ? 0.75 : picked.pitch;
      const u = new SpeechSynthesisUtterance(text.slice(offset));
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? (this.lang === "en" ? "en-US" : this.lang); // plain "en" can turn out British
      u.pitch = pitch;
      u.volume = this.dim.volume;
      u.rate = Math.min(3, segment.rate * speed);

      const from = offset / text.length;
      let startedAt = 0;
      let hasBoundaries = false;
      u.onstart = () => {
        if (run !== this.run) return;
        clearTimeout(this.timer);
        startedAt = performance.now();
        this.set({ status: "playing" });
        const expected = this.timeline.speech[index] / speed;
        this.ticker = setInterval(() => {
          // Some voices never report words, so estimate until one does.
          if (hasBoundaries || run !== this.run) return;
          const guess = from + (performance.now() - startedAt) / 1000 / expected;
          this.set({ fraction: Math.min(0.97, guess) });
        }, 250);
      };
      u.onboundary = (e) => {
        if (run !== this.run) return;
        hasBoundaries = true;
        this.set({ fraction: Math.min(0.99, (offset + e.charIndex) / text.length) });
      };
      u.onend = () => {
        // Some phones report a voice as finished at once without having said anything.
        const wanted = text.length - offset;
        if (run === this.run && !this.plainVoice && !retried && wanted > 25 && performance.now() - startedAt < (wanted / 60) * 1000 / u.rate) return fail();
        this.next(run);
      };
      u.onerror = () => fail();
      const fail = () => {
        if (run !== this.run) return;
        this.halt();
        if (!retried) this.speak(this.run, true);
        else this.set({ status: "paused", notice: "Your device's voice did not start. Check that a system voice is installed, then press play." });
      };
      this.utterance = u;
      speechSynthesis.speak(u);
      speechSynthesis.resume(); // Chrome can be left paused after a tab switch
      this.timer = setTimeout(fail, voice?.localService ? 3000 : 6000); // online voices need longer
    };

    if (this.state.status !== "playing") this.set({ status: "loading" });
    // Chrome swallows a speak() that follows cancel() too closely.
    if (speechSynthesis.speaking || speechSynthesis.pending) this.timer = setTimeout(begin, 80);
    else if (!speechSynthesis.getVoices().length && !retried) this.timer = setTimeout(begin, 500);
    else begin();
  }
}

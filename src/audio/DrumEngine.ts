import { ChordStyle, DrumGrooveId, TonePreset } from '../types/guitar';

export type DrumVoice =
  | 'kick'
  | 'snare'
  | 'rim'
  | 'hatClosed'
  | 'hatOpen'
  | 'ride'
  | 'crash'
  | 'shaker'
  | 'tomLow'
  | 'tomMid'
  | 'tomHigh';

export interface DrumHit {
  /** Offset in beats within the bar (0 .. beatsPerBar) */
  beatOffset: number;
  voice: DrumVoice;
  vel: number;
}

export interface DrumGrooveOption {
  id: DrumGrooveId;
  label: string;
  shortLabel: string;
}

export const DRUM_GROOVE_OPTIONS: DrumGrooveOption[] = [
  { id: 'auto', label: 'Auto (Smart Match)', shortLabel: 'Auto' },
  { id: 'rock', label: 'Rock Pocket', shortLabel: 'Rock' },
  { id: 'shuffle', label: 'Shuffle / Blues Rock', shortLabel: 'Shuffle' },
  { id: 'ballad', label: 'Ballad / Half-Time', shortLabel: 'Ballad' },
  { id: 'folk', label: 'Folk / Pop Acoustic', shortLabel: 'Folk' },
  { id: 'acoustic', label: 'Soft Acoustic / Cajón', shortLabel: 'Acoustic' },
  { id: 'jazz', label: 'Jazz Swing Ride', shortLabel: 'Jazz' },
  { id: 'waltz', label: 'Waltz (3/4)', shortLabel: 'Waltz 3/4' },
  { id: 'sixEight', label: 'Compound (6/8)', shortLabel: '6/8' },
  { id: 'funk', label: 'Funk / Tight Pocket', shortLabel: 'Funk' },
  { id: 'metal', label: 'Driving Double-Time', shortLabel: 'Drive' }
];

export type ResolvedGrooveId = Exclude<DrumGrooveId, 'auto'>;

export interface SongDrumContext {
  tone: TonePreset;
  chordStyle?: ChordStyle;
  timeSigNum?: number;
  timeSigDen?: number;
  bpm: number;
  isShuffle?: boolean;
  genre?: string;
}

export function resolveDrumGroove(
  selected: DrumGrooveId,
  song: SongDrumContext
): ResolvedGrooveId {
  if (selected !== 'auto') return selected;

  const num = song.timeSigNum ?? 4;
  const den = song.timeSigDen ?? 4;
  const genreBag = (song.genre || '').toLowerCase();

  if (num === 3 && den === 4) return 'waltz';
  if (num === 6 && den === 8) return 'sixEight';
  if (song.chordStyle === 'strumWaltz') return 'waltz';
  if (song.chordStyle === 'pickWaltz') return num === 6 ? 'sixEight' : 'waltz';

  if (song.isShuffle || /\b(shuffle|swing|texas blues|boogie)\b/.test(genreBag)) {
    return song.tone === 'jazz' ? 'jazz' : 'shuffle';
  }
  if (song.tone === 'jazz' || song.chordStyle === 'strumJazz' || /\b(jazz|bossa|bebop|fusion)\b/.test(genreBag)) {
    return 'jazz';
  }
  if (song.tone === 'nylon' || /\b(classical|spanish|flamenco|fingerstyle)\b/.test(genreBag)) {
    return 'acoustic';
  }
  if (/\b(funk|disco|motown|neo-soul|groove)\b/.test(genreBag)) {
    return 'funk';
  }
  if (/\b(metal|thrash|punk|hardcore)\b/.test(genreBag)) {
    return 'metal';
  }
  if (song.tone === 'rock' || song.tone === 'crunch' || song.chordStyle === 'strumPower') {
    if (song.bpm >= 158) return 'metal';
    if (song.bpm < 90) return 'ballad';
    return 'rock';
  }
  if (song.chordStyle === 'pickArpeggio' || (song.tone === 'acoustic' && song.bpm < 88)) {
    return 'acoustic';
  }
  if (song.chordStyle === 'strumBallad' || song.bpm < 92) {
    return 'ballad';
  }
  if (song.chordStyle === 'strumFolk' || song.chordStyle === 'strumDrive' || song.tone === 'acoustic') {
    return 'folk';
  }
  if (song.tone === 'bass') {
    return song.bpm >= 100 && song.bpm <= 130 ? 'funk' : 'rock';
  }
  return song.bpm >= 112 ? 'rock' : 'ballad';
}

export function getGrooveLabel(id: ResolvedGrooveId): string {
  return DRUM_GROOVE_OPTIONS.find((o) => o.id === id)?.shortLabel ?? id;
}

/**
 * Generates one musical bar of drum hits adapted to meter, groove, bar index (for automatic
 * crashes & fills on 4/8-bar phrasing), and section energy (0..1).
 */
export function buildDrumBarPattern(
  groove: ResolvedGrooveId,
  barIndex: number,
  beatsPerBar: number,
  energy = 0.85
): DrumHit[] {
  const hits: DrumHit[] = [];
  const eScale = Math.max(0.45, Math.min(1.1, energy));
  const isPhraseStart = barIndex > 0 && barIndex % 8 === 0;
  const isFillBar = barIndex > 0 && (barIndex + 1) % 4 === 0 && eScale >= 0.62;
  const isBigFill = barIndex > 0 && (barIndex + 1) % 8 === 0 && eScale >= 0.68;
  const bpb = Math.max(2, Math.round(beatsPerBar));

  const add = (beatOffset: number, voice: DrumVoice, vel: number) => {
    if (beatOffset < 0 || beatOffset >= beatsPerBar - 0.001) return;
    hits.push({ beatOffset, voice, vel: Math.min(1, Math.max(0.08, vel * eScale)) });
  };

  if (groove === 'waltz') {
    // 3/4 flowing waltz: Kick on 1, delicate brush/hat/rim on 2 & 3
    add(0, 'kick', 0.88);
    if (isPhraseStart && eScale > 0.72) add(0, 'crash', 0.42);
    add(0, 'hatClosed', 0.42);
    add(1, 'rim', 0.52);
    add(1, 'shaker', 0.45);
    add(2, 'hatClosed', 0.4);
    add(2, 'shaker', 0.36);
    if (isFillBar) {
      add(2.5, 'snare', 0.38);
      if (isBigFill) add(2.75, 'tomMid', 0.46);
    }
    return hits;
  }

  if (groove === 'sixEight') {
    // Represented as 3 main beats per bar with triplet feel (1.5 beats = half-bar backbeat)
    const half = beatsPerBar / 2;
    const step = beatsPerBar / 6;
    add(0, 'kick', 0.9);
    if (isPhraseStart && eScale > 0.72) add(0, 'crash', 0.5);
    for (let i = 0; i < 6; i++) {
      add(i * step, i % 3 === 0 ? 'ride' : 'hatClosed', i % 3 === 0 ? 0.52 : 0.32);
    }
    add(half, 'snare', 0.76);
    if (eScale > 0.75) add(half + step * 2, 'kick', 0.52);
    if (isFillBar) {
      add(beatsPerBar - step, 'tomMid', 0.56);
      if (isBigFill) add(beatsPerBar - step * 0.5, 'tomLow', 0.65);
    }
    return hits;
  }

  if (groove === 'jazz') {
    // Classic swung jazz ride ("ding - ding-a - ding - ding-a"), feather kick, hi-hat chick on 2 & 4
    const swing = 2 / 3;
    for (let b = 0; b < bpb; b++) {
      const isBack = b % 2 === 1;
      add(b, 'ride', isBack ? 0.76 : 0.58);
      if (isBack) {
        add(b, 'hatClosed', 0.64);
        add(b + swing, 'ride', 0.52);
      }
      if (b === 0) add(0, 'kick', 0.44);
      if (b === 2 && barIndex % 2 === 1) add(2 + swing, 'snare', 0.32);
      if (b === 1 && barIndex % 3 === 0) add(1 + swing, 'rim', 0.3);
    }
    if (isFillBar) {
      add(bpb - 1 + swing, 'snare', 0.48);
    }
    return hits;
  }

  if (groove === 'shuffle') {
    // Driving Texas blues-rock triplet shuffle (Cliffs of Dover feel!)
    const swing = 2 / 3;
    if (isPhraseStart && eScale > 0.72) add(0, 'crash', 0.62);
    for (let b = 0; b < bpb; b++) {
      const isBack = b % 2 === 1;
      const inFill = isFillBar && b >= bpb - (isBigFill ? 1 : 0.5);
      add(b, isBack && eScale > 0.8 ? 'ride' : 'hatClosed', isBack ? 0.64 : 0.56);
      add(b + swing, 'hatClosed', 0.38);

      if (!inFill) {
        if (b === 0) add(0, 'kick', 0.94);
        else if (b === 2) {
          add(2, 'kick', 0.85);
          if (eScale > 0.7) add(2 + swing, 'kick', 0.68);
        }
        if (isBack) add(b, 'snare', 0.86);
        if (b === 3 && eScale > 0.75) add(3 + swing, 'snare', 0.34);
      }
    }
    if (isFillBar) {
      if (isBigFill) {
        add(bpb - 1, 'snare', 0.82);
        add(bpb - 1 + 0.33, 'tomHigh', 0.78);
        add(bpb - 1 + 0.67, 'tomMid', 0.84);
        add(bpb - 0.15, 'tomLow', 0.88);
      } else {
        add(bpb - 1 + swing, 'snare', 0.72);
        add(bpb - 0.18, 'kick', 0.62);
      }
    }
    return hits;
  }

  if (groove === 'acoustic') {
    // Soft intimate cajón/acoustic pocket: warm thump + cross-stick + shaker
    add(0, 'kick', 0.74);
    add(0, 'shaker', 0.42);
    for (let b = 0; b < bpb; b++) {
      if (b > 0) add(b, 'shaker', 0.32);
      add(b + 0.5, 'shaker', 0.24);
      if (b % 2 === 1) add(b, 'rim', 0.54);
    }
    if (bpb >= 4) {
      add(2.5, 'kick', 0.58);
      if (barIndex % 2 === 1) add(3.5, 'shaker', 0.34);
    }
    if (isFillBar && bpb >= 4) {
      add(bpb - 0.5, 'rim', 0.48);
    }
    return hits;
  }

  if (groove === 'ballad') {
    // Relaxed, spacious ballad pocket
    if (isPhraseStart && eScale > 0.72) add(0, 'crash', 0.44);
    for (let b = 0; b < bpb; b++) {
      add(b, 'hatClosed', b % 2 === 0 ? 0.5 : 0.36);
      add(b + 0.5, 'hatClosed', 0.28);
      if (b === 0) add(0, 'kick', 0.84);
      if (b === 2) {
        add(2, eScale > 0.76 ? 'snare' : 'rim', 0.68);
      }
      if (bpb >= 4 && b === 3) add(3.5, 'kick', 0.46);
    }
    if (isFillBar && bpb >= 4) {
      add(bpb - 1, 'snare', 0.56);
      add(bpb - 0.5, 'tomMid', 0.52);
    }
    return hits;
  }

  if (groove === 'folk') {
    // Upbeat acoustic folk/pop groove
    if (isPhraseStart && eScale > 0.72) add(0, 'crash', 0.48);
    for (let b = 0; b < bpb; b++) {
      add(b, 'shaker', b % 2 === 0 ? 0.48 : 0.38);
      add(b + 0.5, 'shaker', 0.34);
      add(b, 'hatClosed', 0.44);
      if (b % 2 === 0) add(b, 'kick', b === 0 ? 0.88 : 0.74);
      else add(b, 'snare', 0.72);
    }
    if (bpb >= 4) {
      add(1.5, 'kick', 0.54);
      add(2.5, 'kick', 0.62);
    }
    if (isFillBar && bpb >= 4) {
      add(bpb - 0.5, 'snare', 0.6);
      add(bpb - 0.25, 'tomMid', 0.58);
    }
    return hits;
  }

  if (groove === 'funk') {
    // Crisp syncopated funk pocket with ghost snares
    if (isPhraseStart && eScale > 0.72) add(0, 'crash', 0.54);
    for (let b = 0; b < bpb; b++) {
      add(b, 'hatClosed', 0.58);
      add(b + 0.25, 'hatClosed', 0.26);
      add(b + 0.5, 'hatClosed', b === 2 ? 0.56 : 0.42);
      add(b + 0.75, 'hatClosed', 0.28);
      if (b === 0) add(0, 'kick', 0.94);
      if (b % 2 === 1) add(b, 'snare', 0.86);
    }
    if (bpb >= 4) {
      add(0.75, 'kick', 0.6);
      add(1.75, 'snare', 0.26); // ghost note
      add(2.5, 'kick', 0.84);
      add(3.25, 'snare', 0.28);
      add(3.5, 'hatOpen', 0.48);
    }
    if (isFillBar && bpb >= 4) {
      add(bpb - 0.5, 'snare', 0.76);
      add(bpb - 0.25, 'tomHigh', 0.66);
    }
    return hits;
  }

  if (groove === 'metal') {
    // High-energy driving rock/metal pocket
    if (isPhraseStart && eScale > 0.7) add(0, 'crash', 0.72);
    for (let b = 0; b < bpb; b++) {
      const inBigFill = isBigFill && b >= bpb - 1;
      add(b, eScale > 0.85 ? 'ride' : 'hatOpen', 0.52);
      add(b + 0.5, 'hatClosed', 0.46);
      if (!inBigFill) {
        if (b % 2 === 0) {
          add(b, 'kick', 0.96);
          add(b + 0.5, 'kick', 0.74);
        } else {
          add(b, 'snare', 0.94);
          if (eScale > 0.8) add(b + 0.75, 'kick', 0.66);
        }
      }
    }
    if (isBigFill && bpb >= 4) {
      add(bpb - 1, 'snare', 0.9);
      add(bpb - 0.75, 'snare', 0.8);
      add(bpb - 0.5, 'tomHigh', 0.84);
      add(bpb - 0.25, 'tomLow', 0.92);
    } else if (isFillBar && bpb >= 4) {
      add(bpb - 0.5, 'snare', 0.82);
      add(bpb - 0.25, 'tomMid', 0.82);
    }
    return hits;
  }

  // Default: classic 'rock' pocket
  if (isPhraseStart && eScale > 0.72) add(0, 'crash', 0.64);
  for (let b = 0; b < bpb; b++) {
    const inBigFill = isBigFill && b >= bpb - 1;
    if (!inBigFill) {
      add(b, 'hatClosed', b % 2 === 0 ? 0.6 : 0.46);
      add(b + 0.5, 'hatClosed', 0.36);
      if (b === 0) add(0, 'kick', 0.94);
      if (b === 2) add(2, 'kick', 0.86);
      if (b % 2 === 1) add(b, 'snare', 0.88);
    }
  }
  if (bpb >= 4 && !isBigFill) {
    add(2.5, 'kick', barIndex % 2 === 0 ? 0.62 : 0.78);
  }
  if (isBigFill && bpb >= 4) {
    add(bpb - 1, 'snare', 0.82);
    add(bpb - 0.75, 'tomHigh', 0.78);
    add(bpb - 0.5, 'tomMid', 0.82);
    add(bpb - 0.25, 'tomLow', 0.88);
  } else if (isFillBar && bpb >= 4) {
    add(bpb - 0.5, 'snare', 0.7);
    add(bpb - 0.25, 'kick', 0.62);
  }
  return hits;
}

export class DrumEngine {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  private roomSend: GainNode | null = null;
  private roomConv: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private openHatGain: GainNode | null = null;
  private openHatStopTime = 0;

  public volume = 0.62;

  public attach(ctx: AudioContext, destination: AudioNode): void {
    if (this.ctx === ctx && this.bus) return;
    this.ctx = ctx;

    this.bus = ctx.createGain();
    this.bus.gain.value = this.volume;

    // Gentle drum bus glue compressor so kick/snare stay punchy without burying guitar
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 10;
    this.comp.ratio.value = 3.2;
    this.comp.attack.value = 0.008;
    this.comp.release.value = 0.11;

    // Tight drum room ambience (stereo early reflections + short tail)
    this.roomConv = ctx.createConvolver();
    this.roomConv.buffer = this.createDrumRoomIR(ctx, 0.42);
    this.roomSend = ctx.createGain();
    this.roomSend.gain.value = 0.22;

    this.bus.connect(this.comp);
    this.bus.connect(this.roomSend);
    this.roomSend.connect(this.roomConv);
    this.roomConv.connect(this.comp);
    this.comp.connect(destination);

    // Build reusable white noise buffer (1.6s for cymbals/crashes)
    const len = Math.floor(ctx.sampleRate * 1.6);
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1.4, vol));
    if (this.bus) this.bus.gain.value = this.volume;
  }

  private createDrumRoomIR(ctx: AudioContext, dur: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * dur);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 3.2);
        const n = (Math.random() * 2 - 1) * env;
        lp = lp * 0.55 + n * 0.45;
        d[i] = lp * 0.38;
      }
      // Early stereo room reflections
      const taps = ch === 0 ? [0.008, 0.017, 0.029] : [0.011, 0.021, 0.034];
      taps.forEach((sec, idx) => {
        const p = Math.floor(sec * sr);
        if (p < len) d[p] += 0.25 / (idx + 1);
      });
    }
    return buf;
  }

  public trigger(voice: DrumVoice, when: number, velocity = 0.8): void {
    if (!this.ctx || !this.bus || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t = Math.max(ctx.currentTime, when);
    const v = Math.max(0.05, Math.min(1.1, velocity));

    // Tiny subtle human velocity & timing feel handled by caller; crisp voice synthesis here
    if (voice === 'kick') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(148 + v * 22, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.055);
      osc.frequency.exponentialRampToValueAtTime(41, t + 0.24);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.85 * v, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(this.bus);
      osc.start(t);
      osc.stop(t + 0.34);

      // Subtle beater click for definition on small speakers
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1950;
      bp.Q.value = 1.6;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.18 * v, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
      click.connect(bp);
      bp.connect(cg);
      cg.connect(this.bus);
      click.start(t);
      click.stop(t + 0.025);
      return;
    }

    if (voice === 'snare') {
      // Snare wires noise
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1150;
      const bp = ctx.createBiquadFilter();
      bp.type = 'peaking';
      bp.frequency.value = 3200;
      bp.gain.value = 4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.56 * v, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      n.connect(hp);
      hp.connect(bp);
      bp.connect(ng);
      ng.connect(this.bus);
      n.start(t);
      n.stop(t + 0.22);

      // Shell body tone
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(215, t);
      osc.frequency.exponentialRampToValueAtTime(142, t + 0.065);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.42 * v, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(og);
      og.connect(this.bus);
      osc.start(t);
      osc.stop(t + 0.13);
      return;
    }

    if (voice === 'rim') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.018);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.44 * v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
      osc.connect(g);
      g.connect(this.bus);
      osc.start(t);
      osc.stop(t + 0.05);

      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400;
      bp.Q.value = 3.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.28 * v, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.bus);
      n.start(t);
      n.stop(t + 0.03);
      return;
    }

    if (voice === 'hatClosed') {
      // Choke any open hi-hat ring smoothly
      if (this.openHatGain && this.openHatStopTime > t) {
        try {
          this.openHatGain.gain.cancelScheduledValues(t);
          this.openHatGain.gain.setValueAtTime(0.08, t);
          this.openHatGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.018);
        } catch {
          // ignore
        }
      }
      this.spawnMetallicNoise(t, 7600, 1.4, 0.052, 0.24 * v);
      return;
    }

    if (voice === 'hatOpen') {
      const gainNode = this.spawnMetallicNoise(t, 6800, 1.1, 0.28, 0.28 * v);
      this.openHatGain = gainNode;
      this.openHatStopTime = t + 0.3;
      return;
    }

    if (voice === 'ride') {
      this.spawnMetallicNoise(t, 6400, 1.8, 0.38, 0.18 * v);
      // Warm brass bell ping
      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(3420, t);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.055 * v, t);
      pg.gain.exponentialRampToValueAtTime(0.0006, t + 0.22);
      ping.connect(pg);
      pg.connect(this.bus);
      ping.start(t);
      ping.stop(t + 0.24);
      return;
    }

    if (voice === 'crash') {
      this.spawnMetallicNoise(t, 5200, 0.7, 1.15, 0.32 * v);
      return;
    }

    if (voice === 'shaker') {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 6200;
      bp.Q.value = 2.1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16 * v, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
      n.connect(bp);
      bp.connect(g);
      g.connect(this.bus);
      n.start(t);
      n.stop(t + 0.08);
      return;
    }

    // Toms (high / mid / low)
    const tomStart = voice === 'tomHigh' ? 210 : voice === 'tomMid' ? 158 : 116;
    const tomEnd = voice === 'tomHigh' ? 118 : voice === 'tomMid' ? 88 : 66;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(tomStart, t);
    osc.frequency.exponentialRampToValueAtTime(tomEnd, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(this.bus);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  private spawnMetallicNoise(
    t: number,
    cutoffHz: number,
    q: number,
    decaySec: number,
    amp: number
  ): GainNode {
    const ctx = this.ctx!;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer!;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = cutoffHz;
    hp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decaySec);
    n.connect(hp);
    hp.connect(g);
    g.connect(this.bus!);
    n.start(t);
    n.stop(t + decaySec + 0.03);
    return g;
  }
}

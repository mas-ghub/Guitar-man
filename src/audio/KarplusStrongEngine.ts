import { NoteTech, TonePreset } from '../types/guitar';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface PluckOptions {
  fromMidi?: number;
  bendSemitones?: number;
  bendRelease?: boolean;
  hasVibrato?: boolean;
  voiceKey?: string;
  isBassPitch?: boolean;
  trillMidi?: number;
  whammySemitones?: number;
  tremoloHz?: number;
}

interface ActiveVoice {
  stop: (when: number, fadeSec?: number) => void;
  stopTime: number;
  baseMidi?: number;
  currentMidi?: number;
  voiceTone?: TonePreset;
  chainCount?: number;
  canLegatoAt?: (t: number, voiceTone: TonePreset, targetMidi: number) => boolean;
  glideTo?: (
    targetMidi: number,
    t: number,
    tech: NoteTech,
    gainVal: number,
    opts?: PluckOptions
  ) => void;
}

export class KarplusStrongEngine {
  public ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;
  private dryGain: GainNode | null = null;

  // Clean / Acoustic / Orchestral Bus
  private lowRes: BiquadFilterNode | null = null;
  private midRes: BiquadFilterNode | null = null;
  private hiShelf: BiquadFilterNode | null = null;
  private bodyConv: ConvolverNode | null = null;
  private bodyWetGain: GainNode | null = null;
  private chorusWetGain: GainNode | null = null;
  private chorusDelayL: DelayNode | null = null;
  private chorusDelayR: DelayNode | null = null;
  private chorusLfo: OscillatorNode | null = null;
  private inputBus: AudioNode | null = null;

  // Dedicated Dual-Stage Rock Tube Amp + 4x12 Cabinet IR Bus
  private rockInput: GainNode | null = null;
  private rockPreHp: BiquadFilterNode | null = null;
  private rockDrive1: WaveShaperNode | null = null;
  private rockMidHump: BiquadFilterNode | null = null;
  private rockDrive: WaveShaperNode | null = null;
  private rockCabConv: ConvolverNode | null = null;
  private rockCabLp: BiquadFilterNode | null = null;
  private rockCabBump: BiquadFilterNode | null = null;
  private rockOutGain: GainNode | null = null;
  private currentRockMode: 'crunch' | 'rock' | null = null;

  // Gentle master output stage shared with DrumEngine
  private mixBus: GainNode | null = null;

  public tone: TonePreset = 'acoustic';
  public reverbAmount = 0.32;
  public volume = 0.85;

  private bufferCache = new Map<string, AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  private activeVoices = new Map<string, ActiveVoice>();
  public micStream: MediaStream | null = null;
  public micAnalyser: AnalyserNode | null = null;
  private micData: Uint8Array<ArrayBuffer> | null = null;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }

    this.ctx = new AudioCtx();

    this.mixBus = this.ctx.createGain();
    this.mixBus.gain.value = 1.0;

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -11;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 4.0;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.13;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;

    // 1. Clean / Acoustic / Studio / Orchestral Bus + Modal Body IR + Subtle Stereo Chorus
    this.lowRes = this.ctx.createBiquadFilter();
    this.lowRes.type = 'peaking';
    this.lowRes.frequency.value = 110;
    this.lowRes.Q.value = 1.3;
    this.lowRes.gain.value = 3.2;

    this.midRes = this.ctx.createBiquadFilter();
    this.midRes.type = 'peaking';
    this.midRes.frequency.value = 420;
    this.midRes.Q.value = 1.1;
    this.midRes.gain.value = 1.2;

    this.hiShelf = this.ctx.createBiquadFilter();
    this.hiShelf.type = 'highshelf';
    this.hiShelf.frequency.value = 3400;
    this.hiShelf.gain.value = 1.5;

    this.bodyConv = this.ctx.createConvolver();
    this.bodyConv.buffer = this.createAcousticBodyIR();
    this.bodyWetGain = this.ctx.createGain();
    this.bodyWetGain.gain.value = 0.38;

    // Gentle stereo chorus/doubler for clean electric & acoustic air
    this.chorusDelayL = this.ctx.createDelay(0.05);
    this.chorusDelayR = this.ctx.createDelay(0.05);
    this.chorusDelayL.delayTime.value = 0.014;
    this.chorusDelayR.delayTime.value = 0.019;
    this.chorusLfo = this.ctx.createOscillator();
    this.chorusLfo.type = 'sine';
    this.chorusLfo.frequency.value = 0.58;
    const chDepthL = this.ctx.createGain();
    const chDepthR = this.ctx.createGain();
    chDepthL.gain.value = 0.0024;
    chDepthR.gain.value = -0.0022;
    this.chorusLfo.connect(chDepthL);
    this.chorusLfo.connect(chDepthR);
    chDepthL.connect(this.chorusDelayL.delayTime);
    chDepthR.connect(this.chorusDelayR.delayTime);
    this.chorusLfo.start();

    const chMerger = this.ctx.createChannelMerger(2);
    this.chorusWetGain = this.ctx.createGain();
    this.chorusWetGain.gain.value = 0.14;

    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.createReverbIR(2.1, 2.7);

    this.dryGain = this.ctx.createGain();
    this.reverbGain = this.ctx.createGain();
    this.updateReverbMix();

    this.inputBus = this.lowRes;
    this.lowRes.connect(this.midRes);
    this.midRes.connect(this.hiShelf);

    // Parallel Acoustic Body Resonance + Dry String Path
    this.hiShelf.connect(this.dryGain);
    this.hiShelf.connect(this.bodyConv);
    this.bodyConv.connect(this.bodyWetGain);
    this.bodyWetGain.connect(this.dryGain);
    this.bodyWetGain.connect(this.reverbNode);

    // Gentle Stereo Doubler Path
    this.hiShelf.connect(this.chorusDelayL);
    this.hiShelf.connect(this.chorusDelayR);
    this.chorusDelayL.connect(chMerger, 0, 0);
    this.chorusDelayR.connect(chMerger, 0, 1);
    chMerger.connect(this.chorusWetGain);
    this.chorusWetGain.connect(this.dryGain);
    this.chorusWetGain.connect(this.reverbNode);

    this.hiShelf.connect(this.reverbNode);

    // 2. Dual-Stage Rock Tube Amp + 4x12 Celestion Cabinet IR Bus
    this.rockInput = this.ctx.createGain();
    this.rockInput.gain.value = 2.0;

    this.rockPreHp = this.ctx.createBiquadFilter();
    this.rockPreHp.type = 'highpass';
    this.rockPreHp.frequency.value = 92;
    this.rockPreHp.Q.value = 0.7;

    this.rockDrive1 = this.ctx.createWaveShaper();
    this.rockDrive1.oversample = '4x';

    this.rockMidHump = this.ctx.createBiquadFilter();
    this.rockMidHump.type = 'peaking';
    this.rockMidHump.frequency.value = 980;
    this.rockMidHump.Q.value = 1.1;
    this.rockMidHump.gain.value = 6.2;

    this.rockDrive = this.ctx.createWaveShaper();
    this.rockDrive.oversample = '4x';
    this.updateRockDriveCurve('rock');

    // Procedural 4x12 cabinet impulse response blended with subtle direct presence
    // so woody speaker punch stays intact without attenuating high lead solo notes
    this.rockCabConv = this.ctx.createConvolver();
    this.rockCabConv.buffer = this.createCab4x12IR();
    const rockCabWet = this.ctx.createGain();
    rockCabWet.gain.value = 0.72;
    const rockCabDirect = this.ctx.createGain();
    rockCabDirect.gain.value = 0.34;

    this.rockCabLp = this.ctx.createBiquadFilter();
    this.rockCabLp.type = 'lowpass';
    this.rockCabLp.frequency.value = 5800;
    this.rockCabLp.Q.value = 0.78;

    this.rockCabBump = this.ctx.createBiquadFilter();
    this.rockCabBump.type = 'peaking';
    this.rockCabBump.frequency.value = 128;
    this.rockCabBump.Q.value = 1.15;
    this.rockCabBump.gain.value = 3.0;

    this.rockOutGain = this.ctx.createGain();
    this.rockOutGain.gain.value = 1.65;

    this.rockInput.connect(this.rockPreHp);
    this.rockPreHp.connect(this.rockDrive1);
    this.rockDrive1.connect(this.rockMidHump);
    this.rockMidHump.connect(this.rockDrive);
    this.rockDrive.connect(this.rockCabConv);
    this.rockCabConv.connect(rockCabWet);
    rockCabWet.connect(this.rockCabLp);
    this.rockDrive.connect(rockCabDirect);
    rockCabDirect.connect(this.rockCabLp);
    this.rockCabLp.connect(this.rockCabBump);
    this.rockCabBump.connect(this.rockOutGain);
    this.rockOutGain.connect(this.dryGain);
    this.rockOutGain.connect(this.reverbNode);

    this.reverbNode.connect(this.reverbGain);
    this.dryGain.connect(this.mixBus);
    this.reverbGain.connect(this.mixBus);
    this.mixBus.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Pre-build short reusable noise buffer for piano hammers, pick transients & slide friction
    const nLen = Math.floor(this.ctx.sampleRate * 0.35);
    this.noiseBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
    const nd = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;

    this.setTone(this.tone);
  }

  public getMixDestination(): AudioNode | null {
    return this.mixBus ?? this.compressor;
  }

  /**
   * Procedural stereo studio room reverb with early reflections + warm diffused tail.
   */
  private createReverbIR(duration: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp1 = 0;
      let lp2 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay) * Math.min(1, i / (sr * 0.012));
        const noise = (Math.random() * 2 - 1) * env;
        lp1 = lp1 * 0.42 + noise * 0.58;
        lp2 = lp2 * 0.62 + lp1 * 0.38;
        data[i] = lp2 * 0.44;
      }
      // Decorrelated early studio wall reflections for true stereo width
      const erTimes =
        ch === 0
          ? [0.009, 0.019, 0.031, 0.047, 0.068]
          : [0.012, 0.023, 0.036, 0.053, 0.074];
      erTimes.forEach((sec, idx) => {
        const pos = Math.floor(sec * sr);
        if (pos < len) {
          const sign = idx % 2 === 0 ? 1 : -1;
          data[pos] += sign * (0.28 / (idx + 1.1));
        }
      });
    }
    return buf;
  }

  /**
   * Procedural multi-mode acoustic guitar body impulse response
   * (Helmholtz air cavity ~98Hz, main spruce top ~205Hz, cross-brace ~440Hz, woody taps).
   */
  private createAcousticBodyIR(): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.095);
    const buf = ctx.createBuffer(2, len, sr);
    const modes = [
      { f: 98, damp: 34, a: 0.42 },
      { f: 206, damp: 48, a: 0.36 },
      { f: 428, damp: 82, a: 0.22 },
      { f: 680, damp: 118, a: 0.14 },
      { f: 1450, damp: 210, a: 0.09 },
      { f: 2650, damp: 310, a: 0.05 }
    ];
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      const detune = ch === 0 ? 0.996 : 1.004;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        let sample = i === 0 ? 0.45 : 0;
        for (const m of modes) {
          sample += Math.sin(2 * Math.PI * m.f * detune * t) * Math.exp(-m.damp * t) * m.a;
        }
        data[i] = sample * 0.42;
      }
    }
    return buf;
  }

  /**
   * Procedural 4x12 guitar speaker cabinet IR (cone resonance, mids bite, smooth off-axis rolloff).
   */
  private createCab4x12IR(): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.042);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    const modes = [
      { f: 112, damp: 120, a: 0.34 },
      { f: 245, damp: 185, a: 0.24 },
      { f: 920, damp: 310, a: 0.22 },
      { f: 2350, damp: 500, a: 0.28 },
      { f: 3450, damp: 620, a: 0.2 },
      { f: 4300, damp: 760, a: 0.14 }
    ];
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let val = i === 0 ? 0.85 : 0;
      for (const m of modes) {
        val += Math.sin(2 * Math.PI * m.f * t) * Math.exp(-m.damp * t) * m.a;
      }
      // Subtle cab micro-air smear
      val += (Math.random() * 2 - 1) * Math.exp(-260 * t) * 0.05;
      lp = lp * 0.28 + val * 0.72;
      data[i] = lp * 0.62;
    }
    return buf;
  }

  private updateRockDriveCurve(mode: 'crunch' | 'rock'): void {
    if (
      !this.rockDrive ||
      !this.rockDrive1 ||
      !this.rockInput ||
      !this.rockCabLp ||
      !this.rockMidHump ||
      !this.rockOutGain
    ) {
      return;
    }
    if (this.currentRockMode === mode) return;
    this.currentRockMode = mode;

    const n = 2048;
    const curve1 = new Float32Array(n);
    const curve2 = new Float32Array(n);
    const gain1 = mode === 'rock' ? 3.2 : 1.75;
    const gain2 = mode === 'rock' ? 5.6 : 2.35;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      // Stage 1: warm triode preamp soft-clip
      curve1[i] = Math.tanh((x + 0.08 * x * x) * gain1);
      // Stage 2: richer asymmetric power-tube saturation
      const asym = x + 0.14 * x * x - 0.04 * x * x * x;
      curve2[i] = Math.tanh(asym * gain2);
    }
    this.rockDrive1.curve = curve1;
    this.rockDrive.curve = curve2;
    if (mode === 'rock') {
      this.rockInput.gain.value = 2.15;
      this.rockMidHump.gain.value = 5.6;
      this.rockCabLp.frequency.value = 5800;
      this.rockOutGain.gain.value = 1.65;
    } else {
      this.rockInput.gain.value = 1.45;
      this.rockMidHump.gain.value = 3.2;
      this.rockCabLp.frequency.value = 6300;
      this.rockOutGain.gain.value = 1.52;
    }
  }

  public setTone(tone: TonePreset): void {
    this.tone = tone;
    if (!this.ctx || !this.lowRes || !this.midRes || !this.hiShelf) return;

    if (tone === 'acoustic') {
      this.lowRes.frequency.value = 105;
      this.lowRes.gain.value = 3.6;
      this.midRes.frequency.value = 240;
      this.midRes.gain.value = 1.6;
      this.hiShelf.frequency.value = 3400;
      this.hiShelf.gain.value = 2.8;
      if (this.bodyWetGain) this.bodyWetGain.gain.value = 0.44;
      if (this.chorusWetGain) this.chorusWetGain.gain.value = 0.08;
    } else if (tone === 'nylon') {
      this.lowRes.frequency.value = 120;
      this.lowRes.gain.value = 4.2;
      this.midRes.frequency.value = 340;
      this.midRes.gain.value = 1.2;
      this.hiShelf.frequency.value = 2200;
      this.hiShelf.gain.value = -4.2;
      if (this.bodyWetGain) this.bodyWetGain.gain.value = 0.48;
      if (this.chorusWetGain) this.chorusWetGain.gain.value = 0.05;
    } else if (tone === 'clean') {
      this.lowRes.frequency.value = 140;
      this.lowRes.gain.value = 1.5;
      this.midRes.frequency.value = 800;
      this.midRes.gain.value = 1.5;
      this.hiShelf.frequency.value = 3800;
      this.hiShelf.gain.value = 3.4;
      if (this.bodyWetGain) this.bodyWetGain.gain.value = 0.06;
      if (this.chorusWetGain) this.chorusWetGain.gain.value = 0.22;
    } else if (tone === 'jazz') {
      this.lowRes.frequency.value = 160;
      this.lowRes.gain.value = 3.2;
      this.midRes.frequency.value = 480;
      this.midRes.gain.value = 2.4;
      this.hiShelf.frequency.value = 1850;
      this.hiShelf.gain.value = -5.5;
      if (this.bodyWetGain) this.bodyWetGain.gain.value = 0.16;
      if (this.chorusWetGain) this.chorusWetGain.gain.value = 0.1;
    } else if (tone === 'crunch' || tone === 'rock') {
      this.updateRockDriveCurve(tone);
      if (this.bodyWetGain) this.bodyWetGain.gain.value = 0.0;
      if (this.chorusWetGain) this.chorusWetGain.gain.value = 0.0;
    } else if (tone === 'bass') {
      this.lowRes.frequency.value = 78;
      this.lowRes.gain.value = 6.0;
      this.midRes.frequency.value = 550;
      this.midRes.gain.value = 2.2;
      this.hiShelf.frequency.value = 2400;
      this.hiShelf.gain.value = -3.8;
      if (this.bodyWetGain) this.bodyWetGain.gain.value = 0.0;
      if (this.chorusWetGain) this.chorusWetGain.gain.value = 0.0;
    } else {
      // Balanced transparent studio curve for Piano, E-Piano, Harp, Saxophone, Strings
      this.lowRes.frequency.value = 110;
      this.lowRes.gain.value = 1.8;
      this.midRes.frequency.value = 450;
      this.midRes.gain.value = 0.6;
      this.hiShelf.frequency.value = 4200;
      this.hiShelf.gain.value = 1.4;
      if (this.bodyWetGain) this.bodyWetGain.gain.value = 0.08;
      if (this.chorusWetGain) this.chorusWetGain.gain.value = 0.12;
    }
  }

  public setReverb(val: number): void {
    this.reverbAmount = val;
    this.updateReverbMix();
  }

  private updateReverbMix(): void {
    if (!this.dryGain || !this.reverbGain) return;
    this.dryGain.gain.value = 1.0 - this.reverbAmount * 0.28;
    this.reverbGain.gain.value = this.reverbAmount * 0.78;
  }

  public setVolume(val: number): void {
    this.volume = val;
    if (this.masterGain) {
      this.masterGain.gain.value = val;
    }
  }

  private getKarplusBuffer(
    tone: TonePreset,
    midi: number,
    stringIdx: number,
    tech: NoteTech
  ): AudioBuffer {
    const isMuted = tech === 'mute';
    const isPalmMute = tech === 'palmMute';
    const isLegato = tech === 'hammer' || tech === 'pull' || tech === 'tap';
    const isHarmonic = tech === 'harmonic';
    const tag = isMuted ? 'm' : isPalmMute ? 'pm' : isHarmonic ? 'hr' : isLegato ? 'l' : 'p';
    const key = `${tone}_${midi}_${stringIdx}_${tag}`;
    const cached = this.bufferCache.get(key);
    if (cached) return cached;

    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const freq = midiToFreq(midi);

    let blend = 0.5;
    let damping = 0.9965;
    let pluckPos = 0.19;
    let preFilter = 0.35;
    let duration = 3.4;

    if (tone === 'nylon') {
      blend = 0.62;
      damping = 0.9948;
      pluckPos = 0.25;
      preFilter = 0.62;
      duration = 2.8;
    } else if (tone === 'clean') {
      blend = 0.45;
      damping = 0.9979;
      pluckPos = 0.16;
      preFilter = 0.25;
      duration = 3.8;
    } else if (tone === 'jazz') {
      blend = 0.65;
      damping = 0.9958;
      pluckPos = 0.28;
      preFilter = 0.68;
      duration = 3.0;
    } else if (tone === 'crunch') {
      blend = 0.42;
      damping = 0.9985;
      pluckPos = 0.14;
      preFilter = 0.18;
      duration = 4.0;
    } else if (tone === 'rock') {
      blend = 0.38;
      damping = 0.9991;
      pluckPos = 0.12;
      preFilter = 0.12;
      duration = 4.6;
    } else if (tone === 'harp') {
      blend = 0.54;
      damping = 0.9982;
      pluckPos = 0.42;
      preFilter = 0.16;
      duration = 4.2;
    } else if (tone === 'bass') {
      blend = 0.68;
      damping = 0.9976;
      pluckPos = 0.27;
      preFilter = 0.56;
      duration = 3.3;
    }

    const stringWeight = Math.min(5, Math.max(0, stringIdx)) / 5;
    damping = Math.min(0.9993, damping + stringWeight * 0.0014 - (1 - stringWeight) * 0.0007);
    if (isMuted) {
      duration = tone === 'rock' || tone === 'crunch' ? 0.19 : 0.22;
      damping = tone === 'rock' ? 0.935 : 0.925;
      preFilter = tone === 'rock' ? 0.48 : 0.72;
    } else if (isPalmMute) {
      duration = tone === 'rock' || tone === 'crunch' ? 0.44 : 0.36;
      damping = tone === 'rock' || tone === 'crunch' ? 0.972 : 0.962;
      preFilter = tone === 'rock' ? 0.56 : 0.68;
      pluckPos = 0.14;
    } else if (isHarmonic) {
      duration = 3.2;
      damping = 0.9989;
      preFilter = 0.88;
      pluckPos = 0.5;
    } else if (isLegato) {
      preFilter = Math.min(0.76, preFilter + 0.2);
      damping = Math.min(0.9993, damping + 0.0005);
    }

    const period = sr / freq;
    const delayTotal = Math.max(2.1, period - (1 - blend));
    const M = Math.floor(delayTotal);
    const mu = delayTotal - M;
    const allpassC = (1 - mu) / (1 + mu);

    const numSamples = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(1, numSamples, sr);
    const out = buffer.getChannelData(0);

    const ringSize = M + 2;
    const ring = new Float32Array(ringSize);
    if (isHarmonic) {
      for (let i = 0; i < ringSize; i++) {
        ring[i] = Math.sin((2 * Math.PI * i) / period) * 0.78;
      }
    } else {
      let lpState = 0;
      for (let i = 0; i < ringSize; i++) {
        const white = Math.random() * 2 - 1;
        lpState = lpState * preFilter + white * (1 - preFilter);
        ring[i] = lpState;
      }
      const combDelay = Math.max(1, Math.min(ringSize - 1, Math.round(pluckPos * M)));
      const combed = new Float32Array(ringSize);
      let maxAmp = 0.001;
      for (let i = 0; i < ringSize; i++) {
        const prevIdx = (i - combDelay + ringSize) % ringSize;
        combed[i] = ring[i] - 0.85 * ring[prevIdx];
        maxAmp = Math.max(maxAmp, Math.abs(combed[i]));
      }
      const baseAmp = isLegato
        ? 0.85
        : isPalmMute
          ? 0.86
          : isMuted
            ? 0.72
            : tone === 'rock'
              ? 0.94
              : 0.84;
      for (let i = 0; i < ringSize; i++) {
        ring[i] = (combed[i] / maxAmp) * baseAmp;
      }
    }

    let writeIdx = 0;
    let prevSample = 0;
    let prevLp = 0;
    let prevAp = 0;

    for (let n = 0; n < numSamples; n++) {
      const readIdx = (writeIdx - M + ringSize) % ringSize;
      const cur = ring[readIdx];
      const lp = blend * cur + (1 - blend) * prevSample;
      prevSample = cur;

      const ap = allpassC * lp + prevLp - allpassC * prevAp;
      prevLp = lp;
      prevAp = ap;

      const nextVal = ap * damping;
      ring[writeIdx] = nextVal;
      writeIdx = (writeIdx + 1) % ringSize;

      let env = 1.0;
      if (n < 48) env = n / 48;
      else if (n > numSamples - 2400) env = (numSamples - n) / 2400;
      out[n] = nextVal * env;
    }

    if (this.bufferCache.size > 360) {
      const firstKey = this.bufferCache.keys().next().value;
      if (firstKey !== undefined) this.bufferCache.delete(firstKey);
    }
    this.bufferCache.set(key, buffer);
    return buffer;
  }

  private applyTechPitchCurve(
    param: AudioParam,
    baseRate: number,
    tech: NoteTech,
    t: number,
    midi: number,
    opts?: PluckOptions
  ): void {
    param.cancelScheduledValues(t);
    if (tech === 'bend') {
      const semis = Math.max(0.25, Math.min(4, opts?.bendSemitones ?? 2));
      const midRate = baseRate * Math.pow(2, (semis * 0.5) / 12);
      const target = baseRate * Math.pow(2, semis / 12);
      const riseDur = Math.max(0.06, Math.min(0.145, 0.048 + semis * 0.036));
      param.setValueAtTime(baseRate, t);
      param.setValueAtTime(baseRate, t + 0.01);
      param.exponentialRampToValueAtTime(midRate, t + 0.01 + riseDur * 0.45);
      param.exponentialRampToValueAtTime(target, t + 0.01 + riseDur);
      if (opts?.bendRelease) {
        const holdEnd = t + 0.01 + riseDur + 0.065;
        param.setValueAtTime(target, holdEnd);
        param.exponentialRampToValueAtTime(baseRate, holdEnd + 0.105);
      } else {
        param.setValueAtTime(target, t + 0.48);
      }
    } else if (tech === 'preBend') {
      const semis = Math.max(0.25, Math.min(4, opts?.bendSemitones ?? 2));
      const bentRate = baseRate * Math.pow(2, semis / 12);
      param.setValueAtTime(bentRate, t);
      if (opts?.bendRelease) {
        param.setValueAtTime(bentRate, t + 0.055);
        param.exponentialRampToValueAtTime(baseRate, t + 0.19);
      }
    } else if (tech === 'whammy') {
      const dipSemis = Math.max(-12, Math.min(-0.5, opts?.whammySemitones ?? -3));
      const dipRate = baseRate * Math.pow(2, dipSemis / 12);
      param.setValueAtTime(baseRate, t);
      param.setValueAtTime(baseRate, t + 0.02);
      param.exponentialRampToValueAtTime(dipRate, t + 0.14);
      param.setValueAtTime(dipRate, t + 0.17);
      param.exponentialRampToValueAtTime(baseRate, t + 0.36);
    } else if (tech === 'tremolo' && opts?.trillMidi !== undefined && opts.trillMidi !== midi) {
      // Expressive trill alternating cleanly between base note and trill target
      const hiRate = baseRate * Math.pow(2, (opts.trillMidi - midi) / 12);
      const step = 0.052;
      let curT = t;
      param.setValueAtTime(baseRate, curT);
      for (let i = 1; i <= 7; i++) {
        curT += step;
        const r = i % 2 === 1 ? hiRate : baseRate;
        param.exponentialRampToValueAtTime(r, curT);
        curT += 0.022;
        param.setValueAtTime(r, curT);
      }
      param.exponentialRampToValueAtTime(baseRate, curT + 0.04);
    } else if (tech === 'slideUp' || tech === 'slideFromBelow') {
      const semis =
        opts?.fromMidi !== undefined && opts.fromMidi !== midi
          ? Math.max(-14, Math.min(14, opts.fromMidi - midi))
          : -3;
      const dur = Math.min(0.18, Math.max(0.068, Math.abs(semis) * 0.02 + 0.045));
      param.setValueAtTime(baseRate * Math.pow(2, semis / 12), t);
      param.exponentialRampToValueAtTime(baseRate, t + dur);
    } else if (tech === 'slideDown') {
      const semis =
        opts?.fromMidi !== undefined && opts.fromMidi !== midi
          ? Math.max(-14, Math.min(14, opts.fromMidi - midi))
          : 3;
      const dur = Math.min(0.18, Math.max(0.068, Math.abs(semis) * 0.02 + 0.045));
      param.setValueAtTime(baseRate * Math.pow(2, semis / 12), t);
      param.exponentialRampToValueAtTime(baseRate, t + dur);
    } else if (tech === 'slideDownOut') {
      param.setValueAtTime(baseRate, t);
      param.setValueAtTime(baseRate, t + 0.038);
      param.exponentialRampToValueAtTime(baseRate * Math.pow(2, -7 / 12), t + 0.23);
    } else if (tech === 'slideUpOut') {
      param.setValueAtTime(baseRate, t);
      param.setValueAtTime(baseRate, t + 0.038);
      param.exponentialRampToValueAtTime(baseRate * Math.pow(2, 5 / 12), t + 0.22);
    } else if (
      (tech === 'hammer' || tech === 'pull' || tech === 'tap') &&
      opts?.fromMidi !== undefined &&
      opts.fromMidi !== midi
    ) {
      const diff = Math.max(-7, Math.min(7, opts.fromMidi - midi));
      const snapRatio = baseRate * Math.pow(2, (diff * 0.36) / 12);
      param.setValueAtTime(snapRatio, t);
      param.exponentialRampToValueAtTime(baseRate, t + 0.016);
    } else {
      param.setValueAtTime(baseRate, t);
    }
  }

  private spawnArticulationTexture(
    tech: NoteTech,
    t: number,
    gainVal: number,
    targetBus: AudioNode
  ): AudioBufferSourceNode | null {
    if (!this.noiseBuffer) return null;
    const ctx = this.ctx!;
    if (tech === 'hammer' || tech === 'pull' || tech === 'tap') {
      const clickSrc = ctx.createBufferSource();
      clickSrc.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = tech === 'pull' ? 2750 : tech === 'tap' ? 3200 : 1650;
      bp.Q.value = tech === 'pull' ? 2.1 : 1.7;
      const cg = ctx.createGain();
      const clickAmp = tech === 'tap' ? 0.16 : tech === 'pull' ? 0.11 : 0.085;
      cg.gain.setValueAtTime(gainVal * clickAmp, t);
      cg.gain.exponentialRampToValueAtTime(0.0008, t + 0.013);
      clickSrc.connect(bp);
      bp.connect(cg);
      cg.connect(targetBus);
      clickSrc.start(t);
      clickSrc.stop(t + 0.02);
      return clickSrc;
    }
    if (tech === 'slideUp' || tech === 'slideDown' || tech === 'slideFromBelow') {
      // Subtle wound-string finger glide whisper
      const slideSrc = ctx.createBufferSource();
      slideSrc.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(tech === 'slideDown' ? 2600 : 1850, t);
      bp.frequency.linearRampToValueAtTime(tech === 'slideDown' ? 1650 : 2850, t + 0.09);
      bp.Q.value = 2.6;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.001, t);
      sg.gain.linearRampToValueAtTime(gainVal * 0.055, t + 0.025);
      sg.gain.exponentialRampToValueAtTime(0.0008, t + 0.105);
      slideSrc.connect(bp);
      bp.connect(sg);
      sg.connect(targetBus);
      slideSrc.start(t);
      slideSrc.stop(t + 0.12);
      return slideSrc;
    }
    return null;
  }

  private triggerSynthInstrument(
    tone: TonePreset,
    midi: number,
    t: number,
    tech: NoteTech,
    gainVal: number,
    opts?: PluckOptions
  ): ActiveVoice {
    const ctx = this.ctx!;
    const freq = midiToFreq(midi);
    const out = ctx.createGain();
    out.connect(this.inputBus!);

    const nodesToStop: (OscillatorNode | AudioBufferSourceNode)[] = [];
    let dur = 2.0;

    if (tone === 'piano') {
      dur = Math.max(1.3, 3.0 - Math.max(0, midi - 45) * 0.035);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const startCut = Math.min(11500, freq * 8.5);
      const endCut = Math.min(2400, freq * 2.1);
      lp.frequency.setValueAtTime(startCut, t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(180, endCut), t + 0.65);
      lp.connect(out);

      const partials = [
        { mult: 1.0, type: 'triangle' as OscillatorType, amp: 0.62, detune: -1.5 },
        { mult: 1.0, type: 'sine' as OscillatorType, amp: 0.45, detune: 1.5 },
        { mult: 2.0, type: 'sine' as OscillatorType, amp: 0.28, detune: 0 },
        { mult: 3.0, type: 'sine' as OscillatorType, amp: 0.14, detune: 0 },
        { mult: 4.0, type: 'sine' as OscillatorType, amp: 0.06, detune: 0 }
      ];

      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        const pg = ctx.createGain();
        osc.type = p.type;
        this.applyTechPitchCurve(osc.frequency, freq * p.mult, tech, t, midi, opts);
        osc.detune.setValueAtTime(p.detune, t);
        pg.gain.setValueAtTime(p.amp, t);
        osc.connect(pg);
        pg.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.05);
        nodesToStop.push(osc);
      });

      if (this.noiseBuffer) {
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const nBp = ctx.createBiquadFilter();
        nBp.type = 'bandpass';
        nBp.frequency.value = Math.min(4000, freq * 3.5);
        nBp.Q.value = 1.6;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.18 * gainVal, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
        nSrc.connect(nBp);
        nBp.connect(nGain);
        nGain.connect(out);
        nSrc.start(t);
        nSrc.stop(t + 0.025);
        nodesToStop.push(nSrc);
      }

      out.gain.setValueAtTime(0.0001, t);
      out.gain.linearRampToValueAtTime(gainVal * 0.56, t + 0.006);
      out.gain.exponentialRampToValueAtTime(gainVal * 0.24, t + 0.22);
      out.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    } else if (tone === 'epiano') {
      dur = 2.1;
      const body = ctx.createOscillator();
      body.type = 'sine';
      this.applyTechPitchCurve(body.frequency, freq, tech, t, midi, opts);

      const warm2 = ctx.createOscillator();
      warm2.type = 'triangle';
      this.applyTechPitchCurve(warm2.frequency, freq, tech, t, midi, opts);
      const warm2Gain = ctx.createGain();
      warm2Gain.gain.setValueAtTime(0.22, t);
      warm2Gain.gain.exponentialRampToValueAtTime(0.04, t + 0.4);

      const tine = ctx.createOscillator();
      tine.type = 'sine';
      tine.frequency.setValueAtTime(freq * 7.0, t);
      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(0.16, t);
      tineGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);

      body.connect(out);
      warm2.connect(warm2Gain);
      warm2Gain.connect(out);
      tine.connect(tineGain);
      tineGain.connect(out);

      body.start(t);
      warm2.start(t);
      tine.start(t);
      body.stop(t + dur + 0.04);
      warm2.stop(t + dur + 0.04);
      tine.stop(t + 0.12);
      nodesToStop.push(body, warm2, tine);

      out.gain.setValueAtTime(0.0001, t);
      out.gain.linearRampToValueAtTime(gainVal * 0.6, t + 0.005);
      out.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    } else if (tone === 'saxophone') {
      dur = 0.85;
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      this.applyTechPitchCurve(osc1.frequency, freq, tech, t, midi, opts);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      this.applyTechPitchCurve(osc2.frequency, freq * 0.998, tech, t, midi, opts);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 5.3;
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0, t);
      lfoGain.gain.linearRampToValueAtTime(freq * 0.011, t + 0.24);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);
      lfoGain.connect(osc2.frequency);

      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = 920;
      formant.Q.value = 1.6;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.max(550, freq * 1.4), t);
      lp.frequency.linearRampToValueAtTime(Math.min(3400, freq * 4.6), t + 0.065);
      lp.frequency.exponentialRampToValueAtTime(Math.min(2100, freq * 2.8), t + 0.55);

      const osc2G = ctx.createGain();
      osc2G.gain.value = 0.45;
      const formantG = ctx.createGain();
      formantG.gain.value = 0.48;

      osc1.connect(lp);
      osc2.connect(osc2G);
      osc2G.connect(lp);
      osc1.connect(formant);
      formant.connect(formantG);
      formantG.connect(out);
      lp.connect(out);

      if (this.noiseBuffer) {
        const bSrc = ctx.createBufferSource();
        bSrc.buffer = this.noiseBuffer;
        const bBp = ctx.createBiquadFilter();
        bBp.type = 'bandpass';
        bBp.frequency.value = 2100;
        bBp.Q.value = 2.0;
        const bGain = ctx.createGain();
        bGain.gain.setValueAtTime(0.08 * gainVal, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        bSrc.connect(bBp);
        bBp.connect(bGain);
        bGain.connect(out);
        bSrc.start(t);
        bSrc.stop(t + 0.06);
        nodesToStop.push(bSrc);
      }

      osc1.start(t);
      osc2.start(t);
      lfo.start(t);
      osc1.stop(t + dur + 0.05);
      osc2.stop(t + dur + 0.05);
      lfo.stop(t + dur + 0.05);
      nodesToStop.push(osc1, osc2, lfo);

      out.gain.setValueAtTime(0.0001, t);
      out.gain.linearRampToValueAtTime(gainVal * 0.48, t + 0.042);
      out.gain.setValueAtTime(gainVal * 0.44, t + dur - 0.16);
      out.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    } else {
      dur = 1.35;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(3200, freq * 4.5), t);
      lp.Q.value = 0.8;
      lp.connect(out);

      const detunes = [-8, 0, 8];
      detunes.forEach((cents, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 1 ? 'triangle' : 'sawtooth';
        osc.detune.setValueAtTime(cents, t);
        this.applyTechPitchCurve(osc.frequency, freq, tech, t, midi, opts);
        const og = ctx.createGain();
        og.gain.value = idx === 1 ? 0.35 : 0.25;
        osc.connect(og);
        og.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.05);
        nodesToStop.push(osc);
      });

      out.gain.setValueAtTime(0.0001, t);
      out.gain.linearRampToValueAtTime(gainVal * 0.46, t + 0.085);
      out.gain.setValueAtTime(gainVal * 0.4, t + dur - 0.28);
      out.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    }

    return {
      stopTime: t + dur,
      stop: (when: number) => {
        try {
          out.gain.cancelScheduledValues(when);
          out.gain.setValueAtTime(Math.max(0.0001, out.gain.value || 0.25), when);
          out.gain.linearRampToValueAtTime(0.0001, when + 0.03);
          nodesToStop.forEach((n) => {
            try {
              n.stop(when + 0.035);
            } catch {
              // Ignore stopped node
            }
          });
        } catch {
          // Ignore already stopped
        }
      }
    };
  }

  public pluck(
    midi: number,
    stringIdx: number,
    when = 0,
    tech: NoteTech = 'pick',
    gainVal = 0.72,
    overrideTone?: TonePreset,
    opts?: PluckOptions
  ): void {
    this.init();
    const ctx = this.ctx!;
    const t = when > 0 ? when : ctx.currentTime;
    const voiceTone = overrideTone ?? this.tone;
    const voiceKey = opts?.voiceKey ?? String(stringIdx);
    const isContinuousLegato =
      tech === 'hammer' ||
      tech === 'pull' ||
      tech === 'tap' ||
      tech === 'slideUp' ||
      tech === 'slideDown';

    const shouldDropBassOctave = voiceTone === 'bass' && !opts?.isBassPitch && midi > 48;
    const effectiveMidi = shouldDropBassOctave ? midi - 12 : midi;
    const effectiveOpts: PluckOptions | undefined =
      shouldDropBassOctave && opts
        ? {
            ...opts,
            fromMidi: opts.fromMidi !== undefined ? opts.fromMidi - 12 : undefined,
            trillMidi: opts.trillMidi !== undefined ? opts.trillMidi - 12 : undefined
          }
        : opts;

    // Non-guitar orchestral/keyboard instruments
    if (
      voiceTone === 'piano' ||
      voiceTone === 'epiano' ||
      voiceTone === 'saxophone' ||
      voiceTone === 'strings'
    ) {
      const prevSynth = this.activeVoices.get(voiceKey);
      if (prevSynth && prevSynth.stopTime > t) {
        prevSynth.stop(t, isContinuousLegato ? 0.025 : 0.016);
      }
      this.activeVoices.set(
        voiceKey,
        this.triggerSynthInstrument(voiceTone, effectiveMidi, t, tech, gainVal, effectiveOpts)
      );
      return;
    }

    const prev = this.activeVoices.get(voiceKey);
    // True continuous waveguide legato: glide/snap the already-ringing string voice in-place
    // (capped so long trills/legato runs re-excite fresh string energy instead of fading out!)
    if (
      isContinuousLegato &&
      prev?.canLegatoAt &&
      prev.glideTo &&
      prev.canLegatoAt(t, voiceTone, effectiveMidi)
    ) {
      prev.glideTo(effectiveMidi, t, tech, gainVal, effectiveOpts);
      return;
    }

    if (prev && prev.stopTime > t) {
      prev.stop(t, isContinuousLegato ? 0.018 : 0.012);
    }

    // Preserve smooth pitch connection when re-exciting a fresh voice in a long legato chain
    const connectedOpts: PluckOptions | undefined =
      isContinuousLegato &&
      prev?.currentMidi !== undefined &&
      effectiveOpts?.fromMidi === undefined &&
      Math.abs(effectiveMidi - prev.currentMidi) <= 13
        ? { ...effectiveOpts, fromMidi: prev.currentMidi }
        : effectiveOpts;

    // Tremolo picking (rapid alternate-pick bursts when not a pitched trill)
    if (tech === 'tremolo' && (effectiveOpts?.trillMidi === undefined || effectiveOpts.trillMidi === effectiveMidi)) {
      const hz = effectiveOpts?.tremoloHz ?? 12.5;
      const period = 1 / hz;
      const subHits = 4;
      for (let h = 0; h < subHits; h++) {
        const subOpts: PluckOptions = {
          ...effectiveOpts,
          trillMidi: undefined,
          hasVibrato: h === subHits - 1 ? effectiveOpts?.hasVibrato : false
        };
        this.spawnGuitarVoice(
          voiceKey,
          voiceTone,
          effectiveMidi,
          stringIdx,
          t + h * period,
          'pick',
          gainVal * (h === 0 ? 0.94 : 0.78 - h * 0.05),
          subOpts
        );
      }
      return;
    }

    this.spawnGuitarVoice(
      voiceKey,
      voiceTone,
      effectiveMidi,
      stringIdx,
      t,
      tech,
      gainVal,
      connectedOpts
    );
  }

  private spawnGuitarVoice(
    voiceKey: string,
    voiceTone: TonePreset,
    effectiveMidi: number,
    stringIdx: number,
    t: number,
    tech: NoteTech,
    gainVal: number,
    effectiveOpts?: PluckOptions
  ): void {
    const ctx = this.ctx!;
    const buf = this.getKarplusBuffer(voiceTone, effectiveMidi, stringIdx, tech);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    this.applyTechPitchCurve(src.playbackRate, 1.0, tech, t, effectiveMidi, effectiveOpts);

    // Subtle organic humanization so repeated 8ths/16ths feel played by a real guitarist
    const microDetune = (Math.random() - 0.5) * 3.0;
    src.detune.setValueAtTime(microDetune, t);
    const humanGain = gainVal * (0.94 + Math.random() * 0.12);

    // Expressive velocity/tension brightness filter: harder plucks & bends ring brighter
    const tensionFilter = ctx.createBiquadFilter();
    tensionFilter.type = 'lowpass';
    tensionFilter.Q.value = 0.68;
    const baseCut = Math.min(
      14500,
      Math.max(2600, 5600 + humanGain * 8200 + (voiceTone === 'nylon' ? -2200 : 0))
    );
    tensionFilter.frequency.setValueAtTime(baseCut, t);
    if (tech === 'bend' || tech === 'preBend') {
      const semis = Math.max(0.5, Math.min(4, effectiveOpts?.bendSemitones ?? 2));
      tensionFilter.frequency.setValueAtTime(Math.min(7800, baseCut), t);
      tensionFilter.frequency.linearRampToValueAtTime(11800 + semis * 1200, t + 0.16);
    }

    const g = ctx.createGain();
    const isFreshLegato = tech === 'hammer' || tech === 'pull' || tech === 'tap';
    // When starting a fresh legato note with no prior ringing string, skip initial plectrum burst
    const startOffset = isFreshLegato ? 0.014 : 0;

    if (tech === 'slideDownOut' || tech === 'slideUpOut') {
      g.gain.setValueAtTime(humanGain, t);
      g.gain.setValueAtTime(humanGain, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.39);
    } else if (isFreshLegato) {
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(humanGain * 0.96, t + 0.007);
      g.gain.exponentialRampToValueAtTime(humanGain * 0.86, t + 0.11);
    } else {
      g.gain.setValueAtTime(humanGain, t);
    }

    // Delayed-bloom vibrato LFO (also supports natural end-of-bend shimmer)
    let vibLfo: OscillatorNode | null = null;
    let vibGain: GainNode | null = null;
    let vibAmpLfoGain: GainNode | null = null;
    const wantsVibrato =
      tech === 'vibrato' ||
      Boolean(effectiveOpts?.hasVibrato) ||
      ((tech === 'bend' || tech === 'preBend') && !effectiveOpts?.bendRelease);

    if (wantsVibrato) {
      const isBendShimmer = tech === 'bend' || tech === 'preBend';
      const delayStart = isBendShimmer ? 0.24 : 0.06;
      const peakCents = tech === 'vibrato' || effectiveOpts?.hasVibrato ? 32 : 16;

      vibLfo = ctx.createOscillator();
      vibLfo.type = 'sine';
      vibLfo.frequency.value = isBendShimmer ? 5.7 : 5.35;

      vibGain = ctx.createGain();
      vibGain.gain.setValueAtTime(0, t);
      vibGain.gain.setValueAtTime(0, t + delayStart);
      vibGain.gain.linearRampToValueAtTime(peakCents, t + delayStart + 0.09);
      vibGain.gain.setValueAtTime(peakCents, t + delayStart + 0.58);
      vibGain.gain.linearRampToValueAtTime(peakCents * 0.48, t + delayStart + 1.35);

      vibLfo.connect(vibGain);
      vibGain.connect(src.detune);

      // Subtle amplitude tremolo accompanying finger vibrato
      vibAmpLfoGain = ctx.createGain();
      vibAmpLfoGain.gain.setValueAtTime(0, t);
      vibAmpLfoGain.gain.setValueAtTime(0, t + delayStart);
      vibAmpLfoGain.gain.linearRampToValueAtTime(gainVal * 0.038, t + delayStart + 0.12);
      vibAmpLfoGain.gain.linearRampToValueAtTime(0, t + delayStart + 1.15);
      vibLfo.connect(vibAmpLfoGain);
      vibAmpLfoGain.connect(g.gain);

      vibLfo.start(t);
      vibLfo.stop(t + Math.max(0.5, buf.duration - startOffset));
    }

    const targetBus =
      voiceTone === 'rock' || voiceTone === 'crunch' ? this.rockInput! : this.inputBus!;
    if (voiceTone === 'rock' || voiceTone === 'crunch') {
      this.updateRockDriveCurve(voiceTone);
    }

    src.connect(tensionFilter);
    tensionFilter.connect(g);
    g.connect(targetBus);
    src.start(t, startOffset);

    const extraSources: AudioBufferSourceNode[] = [];
    // Tone-specific pick/flesh attack transient adds crisp realism on plucked notes
    if (
      this.noiseBuffer &&
      !isFreshLegato &&
      tech !== 'harmonic' &&
      tech !== 'mute' &&
      (voiceTone === 'acoustic' ||
        voiceTone === 'nylon' ||
        voiceTone === 'clean' ||
        voiceTone === 'crunch' ||
        voiceTone === 'rock' ||
        voiceTone === 'jazz')
    ) {
      const pSrc = ctx.createBufferSource();
      pSrc.buffer = this.noiseBuffer;
      const pBp = ctx.createBiquadFilter();
      pBp.type = 'bandpass';
      const isFlesh = voiceTone === 'nylon' || voiceTone === 'jazz';
      pBp.frequency.value = isFlesh
        ? 1150 + Math.random() * 240
        : voiceTone === 'rock' || voiceTone === 'crunch'
          ? 3400 + Math.random() * 650
          : 2600 + Math.random() * 520;
      pBp.Q.value = isFlesh ? 1.5 : 1.9;
      const pG = ctx.createGain();
      const pAmp = isFlesh ? 0.042 : voiceTone === 'acoustic' ? 0.068 : 0.052;
      pG.gain.setValueAtTime(humanGain * pAmp, t);
      pG.gain.exponentialRampToValueAtTime(0.0006, t + (isFlesh ? 0.011 : 0.009));
      pSrc.connect(pBp);
      pBp.connect(pG);
      pG.connect(targetBus);
      pSrc.start(t);
      pSrc.stop(t + 0.018);
      extraSources.push(pSrc);
    }

    const artSrc = this.spawnArticulationTexture(tech, t, humanGain, targetBus);
    if (artSrc) extraSources.push(artSrc);

    // Subtle glassy overtone shimmer on Natural Harmonics & Concert Harp
    let shimmerOsc: OscillatorNode | null = null;
    if ((voiceTone === 'harp' && tech !== 'mute') || tech === 'harmonic') {
      shimmerOsc = ctx.createOscillator();
      shimmerOsc.type = 'sine';
      shimmerOsc.frequency.setValueAtTime(
        midiToFreq(tech === 'harmonic' ? effectiveMidi : effectiveMidi + 12),
        t
      );
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(gainVal * (tech === 'harmonic' ? 0.34 : 0.08), t);
      sGain.gain.exponentialRampToValueAtTime(0.0005, t + (tech === 'harmonic' ? 1.8 : 0.55));
      shimmerOsc.connect(sGain);
      sGain.connect(this.inputBus!);
      shimmerOsc.start(t);
      shimmerOsc.stop(t + (tech === 'harmonic' ? 1.9 : 0.6));
    }

    const naturalStopTime = t + Math.max(0.25, buf.duration - startOffset);
    const voiceRecord: ActiveVoice = {
      baseMidi: effectiveMidi,
      currentMidi: effectiveMidi,
      voiceTone,
      chainCount: 0,
      stopTime: naturalStopTime,
      canLegatoAt: (checkT: number, checkTone: TonePreset, targetMidi: number) => {
        if (checkTone !== voiceTone) return false;
        if (
          tech === 'mute' ||
          tech === 'palmMute' ||
          tech === 'harmonic' ||
          tech === 'bend' ||
          tech === 'preBend' ||
          tech === 'slideDownOut' ||
          tech === 'slideUpOut' ||
          tech === 'tremolo' ||
          tech === 'whammy'
        ) {
          return false;
        }
        if ((voiceRecord.chainCount ?? 0) >= 2) return false;
        if (checkT <= t || checkT - t >= 0.26 || checkT >= naturalStopTime - 0.65) return false;
        return Math.abs(targetMidi - effectiveMidi) <= 13;
      },
      glideTo: (
        targetMidi: number,
        legatoT: number,
        legatoTech: NoteTech,
        legatoGain: number,
        legatoOpts?: PluckOptions
      ) => {
        const curMidi = voiceRecord.currentMidi ?? effectiveMidi;
        const curRate = Math.pow(2, (curMidi - effectiveMidi) / 12);
        const targetRate = Math.pow(2, (targetMidi - effectiveMidi) / 12);

        try {
          src.playbackRate.cancelScheduledValues(legatoT);
          src.playbackRate.setValueAtTime(curRate, legatoT);

          if (legatoTech === 'slideUp' || legatoTech === 'slideDown') {
            const semis = Math.abs(targetMidi - curMidi);
            const glideDur = Math.min(0.18, Math.max(0.068, semis * 0.02 + 0.045));
            src.playbackRate.exponentialRampToValueAtTime(targetRate, legatoT + glideDur);
            g.gain.cancelScheduledValues(legatoT);
            const holdLevel = Math.max(0.08, legatoGain * 0.96);
            g.gain.setValueAtTime(holdLevel * 0.8, legatoT);
            g.gain.linearRampToValueAtTime(holdLevel * 1.08, legatoT + 0.018);
            g.gain.exponentialRampToValueAtTime(holdLevel * 0.9, legatoT + glideDur + 0.22);
            tensionFilter.frequency.setValueAtTime(11800, legatoT);
            tensionFilter.frequency.linearRampToValueAtTime(14500, legatoT + glideDur);
          } else {
            // Hammer-on / Pull-off / Tap continuous snap
            const snapDur = legatoTech === 'pull' ? 0.01 : 0.013;
            src.playbackRate.exponentialRampToValueAtTime(targetRate, legatoT + snapDur);
            // Gentle deterministic energy lift so legato notes stay clearly audible
            g.gain.cancelScheduledValues(legatoT);
            const holdLevel = Math.max(0.08, legatoGain * 0.92);
            g.gain.setValueAtTime(holdLevel * 0.78, legatoT);
            g.gain.linearRampToValueAtTime(holdLevel * 1.06, legatoT + 0.012);
            g.gain.exponentialRampToValueAtTime(holdLevel * 0.86, legatoT + 0.26);
            tensionFilter.frequency.setValueAtTime(14500, legatoT);
          }

          if (legatoOpts?.hasVibrato && vibGain) {
            vibGain.gain.cancelScheduledValues(legatoT);
            vibGain.gain.setValueAtTime(0, legatoT);
            vibGain.gain.linearRampToValueAtTime(30, legatoT + 0.08);
          }

          const tex = this.spawnArticulationTexture(legatoTech, legatoT, legatoGain, targetBus);
          if (tex) extraSources.push(tex);

          voiceRecord.currentMidi = targetMidi;
          voiceRecord.chainCount = (voiceRecord.chainCount ?? 0) + 1;
        } catch {
          // Ignore parameter scheduling error on ended nodes
        }
      },
      stop: (whenStop: number, fadeSec = 0.018) => {
        try {
          g.gain.cancelScheduledValues(whenStop);
          g.gain.setValueAtTime(Math.max(0.0001, g.gain.value || 0.4), whenStop);
          g.gain.linearRampToValueAtTime(0.0001, whenStop + fadeSec);
          src.stop(whenStop + fadeSec + 0.006);
          if (shimmerOsc) shimmerOsc.stop(whenStop + fadeSec + 0.006);
          if (vibLfo) vibLfo.stop(whenStop + fadeSec + 0.006);
          extraSources.forEach((es) => {
            try {
              es.stop(whenStop + fadeSec + 0.006);
            } catch {
              // Ignore stopped node
            }
          });
        } catch {
          // Ignore stopped node errors
        }
      }
    };

    this.activeVoices.set(voiceKey, voiceRecord);
  }

  public playMetronomeClick(when: number, accent = false): void {
    this.init();
    const ctx = this.ctx!;
    const t = when > 0 ? when : ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, t);
    osc.frequency.exponentialRampToValueAtTime(accent ? 660 : 440, t + 0.035);
    g.gain.setValueAtTime(accent ? 0.35 : 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(g);
    g.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  public stopTrack(trackId: string): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const prefix = `${trackId}:`;
    for (const [k, v] of this.activeVoices.entries()) {
      if (k.startsWith(prefix)) {
        v.stop(t, 0.02);
        this.activeVoices.delete(k);
      }
    }
  }

  public stopAll(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [k, v] of this.activeVoices.entries()) {
      v.stop(t, 0.02);
      this.activeVoices.delete(k);
    }
  }

  public async toggleMic(): Promise<boolean> {
    this.init();
    if (this.micStream) {
      this.micStream.getTracks().forEach((tr) => tr.stop());
      this.micStream = null;
      this.micAnalyser = null;
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone input requires HTTPS or localhost.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });
    this.micStream = stream;
    const ctx = this.ctx!;
    const src = ctx.createMediaStreamSource(stream);
    this.micAnalyser = ctx.createAnalyser();
    this.micAnalyser.fftSize = 256;
    this.micData = new Uint8Array(new ArrayBuffer(this.micAnalyser.frequencyBinCount));
    const micGain = ctx.createGain();
    micGain.gain.value = 0.75;
    src.connect(this.micAnalyser);
    src.connect(micGain);
    micGain.connect(this.inputBus!);
    return true;
  }

  public getMicLevel(): number {
    if (!this.micAnalyser || !this.micData) return 0;
    this.micAnalyser.getByteTimeDomainData(this.micData);
    let max = 0;
    for (let i = 0; i < this.micData.length; i++) {
      max = Math.max(max, Math.abs(this.micData[i] - 128) / 128);
    }
    return Math.min(1, max * 2.2);
  }

  public dispose(): void {
    this.stopAll();
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }
  }
}

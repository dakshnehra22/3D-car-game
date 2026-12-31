import type { WeatherMode } from '../types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;

  private rainGain: GainNode | null = null;
  private cityGain: GainNode | null = null;
  private interiorGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;

  private volume = 0.7;
  private muted = false;
  private musicEnabled = true;
  private initialized = false;

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Engine layers
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 380;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;

      this.engineSub = this.ctx.createOscillator();
      this.engineSub.type = 'triangle';
      this.engineSub.frequency.value = 27.5;

      this.engineOsc.connect(this.engineFilter);
      this.engineSub.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();
      this.engineSub.start();

      // Shared white-noise buffer for rain, tires, ambience
      const noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      // Rain bed
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1400;
      rainFilter.Q.value = 0.5;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.masterGain);
      rainSrc.start();

      // City hum bed
      const citySrc = this.ctx.createBufferSource();
      citySrc.buffer = noiseBuf;
      citySrc.loop = true;
      const cityFilter = this.ctx.createBiquadFilter();
      cityFilter.type = 'lowpass';
      cityFilter.frequency.value = 240;
      this.cityGain = this.ctx.createGain();
      this.cityGain.gain.value = 0.03;
      citySrc.connect(cityFilter).connect(this.cityGain).connect(this.masterGain);
      citySrc.start();

      // Tire screech bed
      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;
      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.value = 950;
      this.tireFilter.Q.value = 4.5;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0;
      tireSrc.connect(this.tireFilter).connect(this.tireGain).connect(this.masterGain);
      tireSrc.start();

      // Interior room tone
      const intOsc = this.ctx.createOscillator();
      intOsc.type = 'sine';
      intOsc.frequency.value = 62;
      this.interiorGain = this.ctx.createGain();
      this.interiorGain.gain.value = 0;
      intOsc.connect(this.interiorGain).connect(this.masterGain);
      intOsc.start();

      // Police siren
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 640;
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(this.sirenGain).connect(this.masterGain);
      this.sirenOsc.start();

      this.startSynthMusic();
      this.initialized = true;
    } catch {
      // Web Audio blocked
    }
  }

  private startSynthMusic(): void {
    if (this.musicTimer !== null) return;
    // Original subtle dark synthwave arpeggio bassline (procedural, zero copyright)
    const bassNotes = [55, 55, 65.41, 55, 49, 49, 61.74, 49, 43.65, 43.65, 55, 43.65, 49, 55, 65.41, 73.42];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || !this.musicEnabled || this.muted || this.ctx.state !== 'running') return;
      const freq = bassNotes[this.musicStep % bassNotes.length];
      this.musicStep++;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.34);
      g.gain.setValueAtTime(0.022, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
      osc.connect(filter).connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.38);
    }, 420);
  }

  setVolume(vol: number, muted: boolean, musicEnabled: boolean): void {
    this.volume = vol;
    this.muted = muted;
    this.musicEnabled = musicEnabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : vol, this.ctx.currentTime, 0.05);
    }
  }

  update(params: {
    active: boolean;
    driving: boolean;
    speed: number;
    rpm: number;
    enginePitch: number;
    drifting: boolean;
    weather: WeatherMode;
    inInterior: boolean;
    sirenStrength: number;
    time: number;
  }): void {
    if (!this.ctx || !this.initialized) return;
    const t = this.ctx.currentTime;

    if (this.engineGain && this.engineOsc && this.engineSub && this.engineFilter) {
      if (params.active && params.driving && !params.inInterior) {
        const rpmRatio = Math.min(1.4, params.rpm / 6500);
        const targetFreq = (42 + rpmRatio * 140) * params.enginePitch;
        this.engineOsc.frequency.setTargetAtTime(targetFreq, t, 0.05);
        this.engineSub.frequency.setTargetAtTime(targetFreq * 0.5, t, 0.05);
        this.engineFilter.frequency.setTargetAtTime(220 + rpmRatio * 900, t, 0.06);
        this.engineGain.gain.setTargetAtTime(0.032 + rpmRatio * 0.055, t, 0.06);
      } else {
        this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      }
    }

    if (this.tireGain) {
      const screech = params.active && params.driving && params.drifting && Math.abs(params.speed) > 5 ? 0.055 : 0;
      this.tireGain.gain.setTargetAtTime(screech, t, 0.04);
    }

    if (this.rainGain) {
      const rainVol = !params.inInterior && params.weather === 'rain' ? 0.08 : 0.0;
      this.rainGain.gain.setTargetAtTime(rainVol, t, 0.2);
    }

    if (this.cityGain && this.interiorGain) {
      this.cityGain.gain.setTargetAtTime(params.inInterior ? 0.005 : 0.025, t, 0.2);
      this.interiorGain.gain.setTargetAtTime(params.inInterior ? 0.015 : 0, t, 0.2);
    }

    if (this.sirenGain && this.sirenOsc) {
      const vol = Math.min(0.05, params.sirenStrength * 0.05);
      this.sirenGain.gain.setTargetAtTime(params.active ? vol : 0, t, 0.08);
      if (vol > 0.001) {
        const wail = 600 + Math.sin(params.time * 4.5) * 240;
        this.sirenOsc.frequency.setTargetAtTime(wail, t, 0.03);
      }
    }
  }

  playHorn(dual = true): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    for (const f of dual ? [330, 415] : [380]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      o.connect(g).connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.3);
    }
  }

  playFootstep(surface: 'asphalt' | 'grass' | 'sand' | 'wood' | 'water' = 'asphalt'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const freqMap = { asphalt: 115, grass: 82, sand: 70, wood: 145, water: 260 };
    o.type = surface === 'water' ? 'sine' : 'triangle';
    o.frequency.setValueAtTime(freqMap[surface] + Math.random() * 25, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.06);
    g.gain.setValueAtTime(surface === 'water' ? 0.05 : 0.035, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    o.connect(g).connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.08);
  }

  playPulse(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(920, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.16);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.19);
  }

  playThunder(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 1.4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    const g = this.ctx.createGain();
    g.gain.value = 0.14;
    src.connect(f).connect(g).connect(this.masterGain);
    src.start(t);
  }

  playUI(kind: 'click' | 'buy' | 'reward' | 'error' | 'door' = 'click'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (kind === 'click') {
      o.frequency.setValueAtTime(520, t);
      g.gain.setValueAtTime(0.035, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      o.connect(g).connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.06);
    } else if (kind === 'buy' || kind === 'reward') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(523, t);
      o.frequency.setValueAtTime(659, t + 0.07);
      o.frequency.setValueAtTime(784, t + 0.14);
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g).connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.32);
    } else if (kind === 'door') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.15);
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g).connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.2);
    } else {
      o.type = 'square';
      o.frequency.setValueAtTime(180, t);
      g.gain.setValueAtTime(0.04, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g).connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.17);
    }
  }
}

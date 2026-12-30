export type MusicTrack = 'menu' | 'match' | 'none';

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.12;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Acordes MIDI para pista MENU (soleada, deportiva, tipo lounge / funk latino)
// Am9 -> Fmaj7 -> Cmaj7 -> G6 (4 compases x 16 pasos = 64 pasos)
const MENU_CHORDS: number[][] = [
  [57, 60, 64, 67, 71], // Am9
  [53, 57, 60, 64, 67], // Fmaj7
  [48, 55, 59, 62, 64], // Cmaj7
  [55, 59, 62, 64, 69], // G6
];

const MENU_BASS: Array<number | null> = [
  // Compás 1 (Am)
  45, null, null, 45, null, null, 48, null, 43, null, 45, null, null, 52, null, null,
  // Compás 2 (F)
  41, null, null, 41, null, null, 45, null, 40, null, 41, null, null, 48, null, null,
  // Compás 3 (C)
  36, null, null, 36, null, null, 43, null, 40, null, 36, null, null, 43, null, 45,
  // Compás 4 (G)
  43, null, null, 43, null, null, 47, null, 45, null, 43, null, 50, null, 47, null,
];

const MENU_MELODY: Array<number | null> = [
  // Marimba/pluck cálida
  76, null, 72, null, 74, null, 71, null, null, 69, null, 72, null, 76, null, null,
  74, null, 72, null, 69, null, 67, null, null, 69, null, 72, null, 74, null, null,
  79, null, 76, null, 74, null, 72, null, null, 71, null, 72, null, 76, null, 74,
  74, null, 71, null, 69, null, 67, null, 71, null, 74, null, 72, null, null, null,
];

// Acordes MIDI para pista MATCH (competitiva, enérgica, arcade deportiva)
// 8 compases: Em -> C -> G -> D  (variación sutil en compases 5-8: Em -> C -> D -> B7)
const MATCH_CHORDS: number[][] = [
  [52, 55, 59, 64], // Em
  [48, 52, 55, 60], // C
  [55, 59, 62, 67], // G
  [50, 54, 57, 62], // D
  [52, 55, 59, 64], // Em
  [48, 52, 55, 60], // C
  [50, 54, 57, 62], // D
  [47, 51, 54, 59], // B
];

const MATCH_BASS_ROOTS = [40, 36, 43, 38, 40, 36, 38, 35];

// Patrón rítmico de arpegio / lead (offset sobre el acorde del compás)
const MATCH_ARP_PATTERN: Array<number | null> = [
  0, null, 2, 1, 3, null, 2, null, 1, 2, null, 3, 2, null, 1, null,
];

/**
 * Motor de música original procedural sobre Web Audio API.
 * Dos pistas en bucle (menu y match) con secuenciador lookahead preciso.
 */
export class MusicEngine {
  private ctx: AudioContext | null = null;
  private destination: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private track: MusicTrack = 'none';
  private enabled = true;
  private running = false;
  private timerId: number | null = null;

  private currentStep = 0;
  private nextNoteTime = 0;

  public attach(ctx: AudioContext, destination: AudioNode): void {
    this.ctx = ctx;
    this.destination = destination;
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.5);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stop();
    } else if (this.track !== 'none') {
      this.start();
    }
  }

  public setTrack(track: MusicTrack): void {
    if (this.track === track) return;
    this.track = track;
    this.currentStep = 0;
    if (this.ctx) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
    }
    if (track === 'none') {
      this.stop();
    } else if (this.enabled && this.ctx && this.ctx.state === 'running') {
      this.start();
    }
  }

  public start(): void {
    if (!this.enabled || this.track === 'none' || !this.ctx || !this.destination) return;
    if (this.ctx.state !== 'running') return;
    if (this.running) return;

    this.running = true;
    this.nextNoteTime = this.ctx.currentTime + 0.06;
    this.timerId = window.setInterval(() => this.scheduler(), LOOKAHEAD_MS);
  }

  public stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private getBpm(): number {
    return this.track === 'match' ? 126 : 108;
  }

  private getTotalSteps(): number {
    return this.track === 'match' ? 128 : 64;
  }

  private scheduler(): void {
    if (!this.running || !this.ctx || !this.destination) return;

    const secondsPerStep = 60 / this.getBpm() / 4; // semicorchea

    while (this.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      if (this.track === 'menu') {
        this.scheduleMenuStep(this.currentStep, this.nextNoteTime, secondsPerStep);
      } else if (this.track === 'match') {
        this.scheduleMatchStep(this.currentStep, this.nextNoteTime, secondsPerStep);
      }

      this.nextNoteTime += secondsPerStep;
      this.currentStep = (this.currentStep + 1) % this.getTotalSteps();
    }
  }

  private scheduleMenuStep(step: number, time: number, stepSec: number): void {
    const bar = Math.floor(step / 16) % MENU_CHORDS.length;
    const beatStep = step % 16;
    const chord = MENU_CHORDS[bar];

    // Acordes cálidos pad/electric piano en tiempo 1 y síncopa en 6/10
    if (beatStep === 0 || beatStep === 6 || beatStep === 10) {
      const dur = beatStep === 0 ? stepSec * 5.2 : stepSec * 3.4;
      const gain = beatStep === 0 ? 0.048 : 0.032;
      this.playChordPad(chord, time, dur, gain, 1150);
    }

    // Bajo sincopado cálido
    const bassMidi = MENU_BASS[step % MENU_BASS.length];
    if (bassMidi !== null) {
      this.playBass(midiToFreq(bassMidi), time, stepSec * 2.1, 0.14, 520);
    }

    // Melodía marimba/pluck soleada
    const melMidi = MENU_MELODY[step % MENU_MELODY.length];
    if (melMidi !== null) {
      this.playPluck(midiToFreq(melMidi), time, stepSec * 1.9, 0.075, 'triangle', 2200);
    }

    // Percusión suave estilo lounge deportivo
    if (beatStep === 0 || beatStep === 8 || beatStep === 10) {
      this.playKick(time, beatStep === 0 ? 0.2 : 0.13, 125, 46);
    }
    if (beatStep === 4 || beatStep === 12) {
      this.playRimshot(time, 0.07);
    }
    // Clave/rim ligero en síncopa
    if (beatStep === 3 || beatStep === 14) {
      this.playRimshot(time, 0.038);
    }
    // Shaker continuo sutil
    const shakerGain = beatStep % 2 === 0 ? 0.022 : 0.012;
    this.playHiHat(time, shakerGain, 0.035, 6200);
  }

  private scheduleMatchStep(step: number, time: number, stepSec: number): void {
    const bar = Math.floor(step / 16) % MATCH_CHORDS.length;
    const beatStep = step % 16;
    const chord = MATCH_CHORDS[bar];
    const root = MATCH_BASS_ROOTS[bar];

    // Bombo four-on-the-floor enérgico
    if (beatStep % 4 === 0) {
      this.playKick(time, 0.25, 145, 44);
    }

    // Caja / clap en tiempos 2 y 4
    if (beatStep === 4 || beatStep === 12) {
      this.playSnare(time, 0.12);
    }

    // Hi-hats en semicorcheas (acento en contratiempo)
    if (beatStep % 4 === 2) {
      this.playHiHat(time, 0.055, 0.085, 8200); // abierto suave
    } else if (beatStep % 2 === 0) {
      this.playHiHat(time, 0.032, 0.032, 9000);
    } else {
      this.playHiHat(time, 0.016, 0.024, 9500);
    }

    // Bajo octavado vibrante
    const isOctave = beatStep % 4 === 2 || beatStep === 15;
    const isFifth = beatStep === 11;
    if (beatStep % 2 === 0 || beatStep === 11 || beatStep === 15) {
      const midi = root + (isOctave ? 12 : isFifth ? 7 : 0);
      this.playBass(midiToFreq(midi), time, stepSec * 1.45, 0.15, 760);
    }

    // Stabs armónicos rítmicos
    if (beatStep === 0 || beatStep === 6 || beatStep === 12) {
      this.playChordPad(chord, time, stepSec * 2.4, 0.036, 1750);
    }

    // Arpegio / lead brillante equilibrado
    const arpIdx = MATCH_ARP_PATTERN[beatStep];
    if (arpIdx !== null) {
      const note = chord[arpIdx % chord.length] + 12;
      this.playPluck(midiToFreq(note), time, stepSec * 1.15, 0.052, 'sawtooth', 2400);
    }

    // Relleno sutil de transición al final de cada frase de 4 compases
    if ((bar === 3 || bar === 7) && (beatStep === 13 || beatStep === 14 || beatStep === 15)) {
      this.playSnare(time, 0.065 + (beatStep - 12) * 0.02);
    }
  }

  private playKick(time: number, volume: number, startFreq: number, endFreq: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.11);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.destination!);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private playSnare(time: number, volume: number): void {
    const ctx = this.ctx!;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1850, time);
      filter.Q.value = 0.85;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.destination!);
      src.start(time);
      src.stop(time + 0.14);
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(110, time + 0.06);
    gain.gain.setValueAtTime(volume * 0.55, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.07);
    osc.connect(gain);
    gain.connect(this.destination!);
    osc.start(time);
    osc.stop(time + 0.08);
  }

  private playRimshot(time: number, volume: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(860, time);
    osc.frequency.exponentialRampToValueAtTime(360, time + 0.025);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.032);
    osc.connect(gain);
    gain.connect(this.destination!);
    osc.start(time);
    osc.stop(time + 0.035);
  }

  private playHiHat(time: number, volume: number, duration: number, freq: number): void {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(freq, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.destination!);
    src.start(time);
    src.stop(time + duration + 0.01);
  }

  private playBass(
    freq: number,
    time: number,
    duration: number,
    volume: number,
    cutoff: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.35), time + duration);
    filter.Q.value = 1.4;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.destination!);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private playChordPad(
    notes: number[],
    time: number,
    duration: number,
    volume: number,
    cutoff: number,
  ): void {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    filter.connect(gain);
    gain.connect(this.destination!);

    for (const midi of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.03);
    }
  }

  private playPluck(
    freq: number,
    time: number,
    duration: number,
    volume: number,
    type: OscillatorType,
    cutoff: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, cutoff * 0.4), time + duration);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.destination!);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }
}

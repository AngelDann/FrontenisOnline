export type MusicTrack = 'menu' | 'match' | 'none';
export type MusicIntensity = 'normal' | 'intense' | 'clutch';

export interface MatchSongInfo {
  id: string;
  name: string;
  intensity: MusicIntensity;
}

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.12;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Acordes MIDI para pista MENU (soleada, deportiva, tipo lounge / funk latino)
const MENU_CHORDS: number[][] = [
  [57, 60, 64, 67, 71], // Am9
  [53, 57, 60, 64, 67], // Fmaj7
  [48, 55, 59, 62, 64], // Cmaj7
  [55, 59, 62, 64, 69], // G6
];

const MENU_BASS: Array<number | null> = [
  45, null, null, 45, null, null, 48, null, 43, null, 45, null, null, 52, null, null,
  41, null, null, 41, null, null, 45, null, 40, null, 41, null, null, 48, null, null,
  36, null, null, 36, null, null, 43, null, 40, null, 36, null, null, 43, null, 45,
  43, null, null, 43, null, null, 47, null, 45, null, 43, null, 50, null, 47, null,
];

const MENU_MELODY: Array<number | null> = [
  76, null, 72, null, 74, null, 71, null, null, 69, null, 72, null, 76, null, null,
  74, null, 72, null, 69, null, 67, null, null, 69, null, 72, null, 74, null, null,
  79, null, 76, null, 74, null, 72, null, null, 71, null, 72, null, 76, null, 74,
  74, null, 71, null, 69, null, 67, null, 71, null, 74, null, 72, null, null, null,
];

interface MatchSongDef extends MatchSongInfo {
  bpm: number;
  chords: number[][];
  bassRoots: number[];
  arpPattern: Array<number | null>;
  melody?: Array<number | null>;
  leadWave: OscillatorType;
  leadCutoff: number;
  leadGain: number;
  padCutoff: number;
  bassCutoff: number;
  kickStyle: 'four' | 'syncopated' | 'driving';
  useRimshot?: boolean;
  hatBrightness: number;
  snareFillBars: number[];
}

// 7 pistas procedurales organizadas por nivel de tensión según el puntaje:
// - normal: inicio de set (alegres / funk / groove)
// - intense: mitad-final de set (más rápidas y enérgicas)
// - clutch: punto de set / punto de partido (máxima tensión y velocidad)
const MATCH_SONGS: MatchSongDef[] = [
  // Original
  {
    id: 'fronton_arcade',
    name: 'Frontón Arcade',
    intensity: 'normal',
    bpm: 126,
    chords: [
      [52, 55, 59, 64], // Em
      [48, 52, 55, 60], // C
      [55, 59, 62, 67], // G
      [50, 54, 57, 62], // D
      [52, 55, 59, 64], // Em
      [48, 52, 55, 60], // C
      [50, 54, 57, 62], // D
      [47, 51, 54, 59], // B
    ],
    bassRoots: [40, 36, 43, 38, 40, 36, 38, 35],
    arpPattern: [0, null, 2, 1, 3, null, 2, null, 1, 2, null, 3, 2, null, 1, null],
    leadWave: 'sawtooth',
    leadCutoff: 2400,
    leadGain: 0.052,
    padCutoff: 1750,
    bassCutoff: 760,
    kickStyle: 'four',
    hatBrightness: 8200,
    snareFillBars: [3, 7],
  },
  // Nueva #1: Funk latino soleado
  {
    id: 'veracruz_funk',
    name: 'Veracruz Funk',
    intensity: 'normal',
    bpm: 118,
    chords: [
      [50, 53, 57, 60, 64], // Dm9
      [55, 59, 62, 65, 69], // G13
      [48, 52, 55, 59, 62], // Cmaj9
      [57, 61, 64, 67], // A7
      [50, 53, 57, 60, 64], // Dm9
      [53, 57, 60, 64], // Fmaj7
      [52, 55, 59, 62], // Em7
      [57, 61, 64, 67], // A7
    ],
    bassRoots: [38, 43, 36, 45, 38, 41, 40, 45],
    arpPattern: [0, null, null, 2, null, 3, null, 1, 2, null, 3, null, 1, null, 0, null],
    melody: [
      74, null, 72, 69, null, 72, null, 74, null, 76, null, 72, 69, null, null, null,
      79, null, 77, 74, null, 71, null, 74, null, 77, null, 76, 74, null, null, null,
      76, null, 74, 72, null, 67, null, 72, null, 76, null, 79, 76, null, 74, null,
      73, null, 76, null, 79, null, 76, 73, null, 69, null, 73, null, 76, null, null,
    ],
    leadWave: 'triangle',
    leadCutoff: 2800,
    leadGain: 0.068,
    padCutoff: 1350,
    bassCutoff: 680,
    kickStyle: 'syncopated',
    useRimshot: true,
    hatBrightness: 6800,
    snareFillBars: [3, 7],
  },
  // Nueva #2: Synthwave veloz estilo Mario Tennis
  {
    id: 'pelota_turbo',
    name: 'Pelota Turbo',
    intensity: 'clutch',
    bpm: 138,
    chords: [
      [53, 56, 60, 65], // Fm
      [49, 53, 56, 61], // Db
      [56, 60, 63, 68], // Ab
      [51, 55, 58, 63], // Eb
      [53, 56, 60, 65], // Fm
      [49, 53, 56, 61], // Db
      [51, 55, 58, 63], // Eb
      [52, 55, 58, 64], // C7b9-ish tension
    ],
    bassRoots: [41, 37, 44, 39, 41, 37, 39, 36],
    arpPattern: [0, 1, 2, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2],
    leadWave: 'sawtooth',
    leadCutoff: 3200,
    leadGain: 0.046,
    padCutoff: 2100,
    bassCutoff: 980,
    kickStyle: 'driving',
    hatBrightness: 9400,
    snareFillBars: [3, 7],
  },
  // Nueva #3: Pop-fusión alegre estilo Nintendo Sports
  {
    id: 'sol_de_cancha',
    name: 'Sol de Cancha',
    intensity: 'normal',
    bpm: 122,
    chords: [
      [48, 52, 55, 59], // Cmaj7
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [55, 59, 62, 65], // G7
      [48, 52, 55, 59], // Cmaj7
      [52, 55, 59, 62], // Em7
      [53, 57, 60, 64], // Fmaj7
      [55, 59, 62, 67], // G6
    ],
    bassRoots: [36, 45, 41, 43, 36, 40, 41, 43],
    arpPattern: [0, null, 2, null, 3, null, 2, 1, 0, null, 1, 2, null, 3, null, 2],
    melody: [
      72, null, 76, null, 79, null, 76, 74, null, 72, null, 74, null, 76, null, null,
      81, null, 79, null, 76, null, 72, null, 74, null, 76, null, 72, null, null, null,
      77, null, 76, null, 74, null, 72, 69, null, 72, null, 77, null, 76, null, null,
      79, null, 76, null, 74, null, 71, null, 72, null, 74, null, 79, null, null, null,
    ],
    leadWave: 'square',
    leadCutoff: 1950,
    leadGain: 0.036,
    padCutoff: 1550,
    bassCutoff: 640,
    kickStyle: 'four',
    useRimshot: true,
    hatBrightness: 7600,
    snareFillBars: [3, 7],
  },
  // Nueva #4: Electro-house nocturno
  {
    id: 'noche_de_rebote',
    name: 'Noche de Rebote',
    intensity: 'intense',
    bpm: 132,
    chords: [
      [47, 50, 54, 59], // Bm
      [55, 59, 62, 67], // G
      [57, 61, 64, 69], // A
      [54, 57, 61, 66], // F#m
      [47, 50, 54, 59], // Bm
      [52, 55, 59, 64], // Em
      [55, 59, 62, 67], // G
      [54, 58, 61, 66], // F#
    ],
    bassRoots: [35, 43, 45, 42, 35, 40, 43, 42],
    arpPattern: [null, 2, 0, null, 3, null, 1, 2, null, 2, 3, null, 1, 0, null, 3],
    leadWave: 'sawtooth',
    leadCutoff: 2150,
    leadGain: 0.045,
    padCutoff: 1450,
    bassCutoff: 880,
    kickStyle: 'four',
    hatBrightness: 10000,
    snareFillBars: [3, 7],
  },
  // Nueva #5: Himno competitivo de final
  {
    id: 'campeon_fipv',
    name: 'Campeón FIPV',
    intensity: 'intense',
    bpm: 135,
    chords: [
      [50, 54, 57, 62], // D
      [57, 61, 64, 69], // A
      [47, 50, 54, 59], // Bm
      [55, 59, 62, 67], // G
      [50, 54, 57, 62], // D
      [57, 61, 64, 69], // A
      [55, 59, 62, 67], // G
      [57, 61, 64, 69], // A
    ],
    bassRoots: [38, 45, 35, 43, 38, 45, 43, 45],
    arpPattern: [0, null, 2, 3, 2, null, 3, 1, 0, null, 2, 3, 1, null, 2, null],
    melody: [
      74, null, 74, 78, null, 81, null, 78, 76, null, 74, null, 76, null, 78, null,
      81, null, 79, 76, null, 73, null, 76, 78, null, 76, null, 73, null, null, null,
      74, null, 78, 79, null, 81, null, 83, 81, null, 79, null, 78, null, 76, null,
      79, null, 78, 74, null, 79, null, 81, 83, null, 81, null, 78, null, null, null,
    ],
    leadWave: 'triangle',
    leadCutoff: 3400,
    leadGain: 0.068,
    padCutoff: 2250,
    bassCutoff: 920,
    kickStyle: 'driving',
    hatBrightness: 8800,
    snareFillBars: [3, 6, 7],
  },
  // Nueva #6 (7.ª pista): Tensión máxima de punto de partido (CLUTCH)
  {
    id: 'punto_de_partido',
    name: 'Punto de Partido',
    intensity: 'clutch',
    bpm: 142,
    chords: [
      [55, 58, 62, 67], // Gm
      [51, 55, 58, 63], // Eb
      [48, 51, 55, 60], // Cm
      [50, 54, 57, 60], // D7
      [55, 58, 62, 67], // Gm
      [53, 57, 60, 65], // F
      [51, 55, 58, 63], // Eb
      [50, 54, 57, 62], // D
    ],
    bassRoots: [43, 39, 36, 38, 43, 41, 39, 38],
    arpPattern: [0, 3, 1, 2, 3, 0, 2, 1, 0, 3, 2, 1, 3, 2, 1, 0],
    melody: [
      79, null, 79, 82, null, 86, null, 82, 81, null, 79, null, 77, null, 79, null,
      82, null, 82, 86, null, 87, null, 86, 84, null, 82, null, 79, null, null, null,
      84, null, 82, 79, null, 84, null, 86, 87, null, 86, null, 84, null, 82, null,
      81, null, 84, 81, null, 78, null, 81, 86, null, 84, null, 81, null, null, null,
    ],
    leadWave: 'sawtooth',
    leadCutoff: 3600,
    leadGain: 0.056,
    padCutoff: 2350,
    bassCutoff: 1080,
    kickStyle: 'driving',
    hatBrightness: 10200,
    snareFillBars: [1, 3, 5, 7],
  },
];

/**
 * Motor de música original procedural sobre Web Audio API.
 * Incluye pista de menú + 6 pistas de partido con cambio aleatorio entre puntos.
 */
export class MusicEngine {
  private ctx: AudioContext | null = null;
  private destination: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private track: MusicTrack = 'none';
  private matchSongIdx = 0;
  private matchIntensity: MusicIntensity = 'normal';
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

  public getMatchSongList(): MatchSongInfo[] {
    return MATCH_SONGS.map(({ id, name, intensity }) => ({ id, name, intensity }));
  }

  public getCurrentMatchSong(): MatchSongInfo {
    const song = MATCH_SONGS[this.matchSongIdx] ?? MATCH_SONGS[0];
    return { id: song.id, name: song.name, intensity: song.intensity };
  }

  public getMatchIntensity(): MusicIntensity {
    return this.matchIntensity;
  }

  private getPoolIndicesForIntensity(intensity: MusicIntensity): number[] {
    if (intensity === 'clutch') {
      // Pistas más tensas y movidas para punto de partido / final de set
      return MATCH_SONGS.map((s, idx) =>
        s.intensity === 'clutch' || s.id === 'campeon_fipv' ? idx : -1,
      ).filter((i) => i >= 0);
    }
    if (intensity === 'intense') {
      return MATCH_SONGS.map((s, idx) =>
        s.intensity === 'intense' || s.id === 'pelota_turbo' ? idx : -1,
      ).filter((i) => i >= 0);
    }
    return MATCH_SONGS.map((s, idx) => (s.intensity === 'normal' ? idx : -1)).filter((i) => i >= 0);
  }

  public setMatchIntensity(intensity: MusicIntensity): { changed: boolean; song: MatchSongInfo } {
    this.matchIntensity = intensity;
    const pool = this.getPoolIndicesForIntensity(intensity);
    if (!pool.includes(this.matchSongIdx)) {
      const song = this.selectRandomMatchSong(true, intensity);
      return { changed: true, song };
    }
    return { changed: false, song: this.getCurrentMatchSong() };
  }

  public selectRandomMatchSong(
    excludeCurrent = true,
    intensityOverride?: MusicIntensity,
  ): MatchSongInfo {
    const targetIntensity = intensityOverride ?? this.matchIntensity;
    this.matchIntensity = targetIntensity;
    const pool = this.getPoolIndicesForIntensity(targetIntensity);
    const candidates =
      pool.length > 0 ? pool : MATCH_SONGS.map((_s, idx) => idx);

    if (candidates.length > 1) {
      const filtered = excludeCurrent
        ? candidates.filter((i) => i !== this.matchSongIdx)
        : candidates;
      const pickFrom = filtered.length > 0 ? filtered : candidates;
      this.matchSongIdx = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    } else if (candidates.length === 1) {
      this.matchSongIdx = candidates[0];
    }

    this.currentStep = 0;
    if (this.ctx) {
      this.nextNoteTime = this.ctx.currentTime + 0.08;
    }
    return this.getCurrentMatchSong();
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
    if (this.track === 'match') {
      const base = MATCH_SONGS[this.matchSongIdx]?.bpm ?? 126;
      return this.matchIntensity === 'clutch' ? base + 5 : base;
    }
    return 108;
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
        const song = MATCH_SONGS[this.matchSongIdx] ?? MATCH_SONGS[0];
        this.scheduleMatchSongStep(song, this.currentStep, this.nextNoteTime, secondsPerStep);
      }

      this.nextNoteTime += secondsPerStep;
      this.currentStep = (this.currentStep + 1) % this.getTotalSteps();
    }
  }

  private scheduleMenuStep(step: number, time: number, stepSec: number): void {
    const bar = Math.floor(step / 16) % MENU_CHORDS.length;
    const beatStep = step % 16;
    const chord = MENU_CHORDS[bar];

    if (beatStep === 0 || beatStep === 6 || beatStep === 10) {
      const dur = beatStep === 0 ? stepSec * 5.2 : stepSec * 3.4;
      const gain = beatStep === 0 ? 0.048 : 0.032;
      this.playChordPad(chord, time, dur, gain, 1150);
    }

    const bassMidi = MENU_BASS[step % MENU_BASS.length];
    if (bassMidi !== null) {
      this.playBass(midiToFreq(bassMidi), time, stepSec * 2.1, 0.14, 520);
    }

    const melMidi = MENU_MELODY[step % MENU_MELODY.length];
    if (melMidi !== null) {
      this.playPluck(midiToFreq(melMidi), time, stepSec * 1.9, 0.075, 'triangle', 2200);
    }

    if (beatStep === 0 || beatStep === 8 || beatStep === 10) {
      this.playKick(time, beatStep === 0 ? 0.2 : 0.13, 125, 46);
    }
    if (beatStep === 4 || beatStep === 12) {
      this.playRimshot(time, 0.07);
    }
    if (beatStep === 3 || beatStep === 14) {
      this.playRimshot(time, 0.038);
    }
    const shakerGain = beatStep % 2 === 0 ? 0.022 : 0.012;
    this.playHiHat(time, shakerGain, 0.035, 6200);
  }

  private scheduleMatchSongStep(
    song: MatchSongDef,
    step: number,
    time: number,
    stepSec: number,
  ): void {
    const bar = Math.floor(step / 16) % song.chords.length;
    const beatStep = step % 16;
    const chord = song.chords[bar];
    const root = song.bassRoots[bar];

    // Bombo según estilo rítmico
    if (song.kickStyle === 'four') {
      if (beatStep % 4 === 0) this.playKick(time, 0.24, 145, 44);
    } else if (song.kickStyle === 'syncopated') {
      if (beatStep === 0 || beatStep === 6 || beatStep === 10 || beatStep === 12) {
        this.playKick(time, beatStep === 0 || beatStep === 12 ? 0.23 : 0.16, 138, 46);
      }
    } else {
      // driving
      if (beatStep % 4 === 0 || beatStep === 14) {
        this.playKick(time, beatStep === 14 ? 0.16 : 0.26, 155, 42);
      }
    }

    // Caja / rimshot en tiempos 2 y 4
    if (beatStep === 4 || beatStep === 12) {
      this.playSnare(time, song.useRimshot ? 0.095 : 0.12);
    }
    if (song.useRimshot && (beatStep === 3 || beatStep === 7 || beatStep === 11 || beatStep === 14)) {
      this.playRimshot(time, 0.045);
    }

    // Hi-hats
    if (beatStep % 4 === 2) {
      this.playHiHat(time, 0.052, 0.085, song.hatBrightness);
    } else if (beatStep % 2 === 0) {
      this.playHiHat(time, 0.03, 0.032, song.hatBrightness + 800);
    } else {
      this.playHiHat(time, 0.015, 0.022, song.hatBrightness + 1200);
    }

    // Bajo
    if (song.kickStyle === 'driving') {
      if (beatStep % 2 === 0 || beatStep % 4 === 3) {
        const midi = root + (beatStep % 4 === 2 ? 12 : beatStep === 15 ? 7 : 0);
        this.playBass(midiToFreq(midi), time, stepSec * 1.1, 0.145, song.bassCutoff);
      }
    } else if (song.kickStyle === 'syncopated') {
      if (beatStep === 0 || beatStep === 3 || beatStep === 6 || beatStep === 8 || beatStep === 11 || beatStep === 14) {
        const midi = root + (beatStep === 6 || beatStep === 14 ? 12 : beatStep === 11 ? 7 : 0);
        this.playBass(midiToFreq(midi), time, stepSec * 1.65, 0.155, song.bassCutoff);
      }
    } else {
      const isOctave = beatStep % 4 === 2 || beatStep === 15;
      const isFifth = beatStep === 11;
      if (beatStep % 2 === 0 || beatStep === 11 || beatStep === 15) {
        const midi = root + (isOctave ? 12 : isFifth ? 7 : 0);
        this.playBass(midiToFreq(midi), time, stepSec * 1.45, 0.15, song.bassCutoff);
      }
    }

    // Stabs armónicos
    if (beatStep === 0 || beatStep === 6 || beatStep === 12) {
      this.playChordPad(chord, time, stepSec * 2.4, 0.034, song.padCutoff);
    }

    // Arpegio
    const arpIdx = song.arpPattern[beatStep];
    if (arpIdx !== null) {
      const note = chord[arpIdx % chord.length] + 12;
      this.playPluck(
        midiToFreq(note),
        time,
        stepSec * 1.15,
        song.leadGain * (song.melody ? 0.6 : 1),
        song.leadWave,
        song.leadCutoff,
      );
    }

    // Melodía principal (cuando la canción define una)
    if (song.melody) {
      const melMidi = song.melody[step % song.melody.length];
      if (melMidi !== null) {
        this.playPluck(
          midiToFreq(melMidi),
          time,
          stepSec * 1.75,
          song.leadGain,
          song.leadWave,
          song.leadCutoff + 400,
        );
      }
    }

    // Relleno de transición
    if (song.snareFillBars.includes(bar) && (beatStep === 13 || beatStep === 14 || beatStep === 15)) {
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

import {
  ChordEntry,
  ChordStyle,
  ChordVoicing,
  FingerAssignment,
  GuitarTuning,
  InstrumentOption,
  LyricCue,
  NoteTech,
  ParsedTab,
  PresetSong,
  RightHandStyle,
  SolvedSlice,
  SpacingMode,
  TabEvent,
  TabRegion,
  TabTrack,
  TimeSlice,
  TimingMap,
  TonePreset
} from '../types/guitar';

export const INSTRUMENT_OPTIONS: InstrumentOption[] = [
  { id: 'acoustic', label: 'Acoustic Steel Guitar', shortLabel: 'Acoustic', category: 'Guitar' },
  { id: 'nylon', label: 'Classical Nylon Guitar', shortLabel: 'Nylon', category: 'Guitar' },
  { id: 'clean', label: 'Clean Electric Guitar', shortLabel: 'Clean Elec', category: 'Guitar' },
  { id: 'jazz', label: 'Warm Jazz Guitar', shortLabel: 'Jazz Gtr', category: 'Guitar' },
  { id: 'crunch', label: 'Rock Crunch Overdrive', shortLabel: 'Crunch', category: 'Guitar' },
  { id: 'rock', label: 'Rock Lead / Heavy Stack', shortLabel: 'Rock Lead', category: 'Guitar' },
  { id: 'piano', label: 'Concert Grand Piano', shortLabel: 'Grand Piano', category: 'Keys & Harp' },
  { id: 'epiano', label: 'Electric Piano (Rhodes)', shortLabel: 'E-Piano', category: 'Keys & Harp' },
  { id: 'harp', label: 'Concert Harp', shortLabel: 'Harp', category: 'Keys & Harp' },
  { id: 'saxophone', label: 'Tenor Saxophone', shortLabel: 'Saxophone', category: 'Winds & Strings' },
  { id: 'strings', label: 'Bowed Strings / Violin', shortLabel: 'Strings', category: 'Winds & Strings' },
  { id: 'bass', label: 'Rock / Jazz Bass', shortLabel: 'Bass', category: 'Bass' }
];

export function getInstrumentOption(id?: TonePreset): InstrumentOption {
  return INSTRUMENT_OPTIONS.find((i) => i.id === id) ?? INSTRUMENT_OPTIONS[0];
}

const NOTE_MAP: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const STANDARD_TUNING_MIDI = [64, 59, 55, 50, 45, 40]; // idx 0 = high e4, idx 5 = low E2
export const STANDARD_LABELS = ['e', 'B', 'G', 'D', 'A', 'E'];
export const BASS_STANDARD_MIDI = [43, 38, 33, 28]; // idx 0 = G2, idx 3 = E1
export const BASS_STANDARD_LABELS = ['G', 'D', 'A', 'E'];
export const BASS_DROP_D_MIDI = [43, 38, 33, 26]; // idx 0 = G2, idx 3 = D1
export const BASS_DROP_D_LABELS = ['G', 'D', 'A', 'D'];

export function midiToName(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

export function midiToLabel(midi: number, isHighString = false): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  return isHighString && name === 'E' ? 'e' : isHighString && name.length === 1 ? name.toLowerCase() : name;
}

export function formatTuningDisplay(labels: string[]): string {
  return [...labels].reverse().join(' ');
}

export const TUNING_PRESETS: GuitarTuning[] = [
  {
    id: 'standard',
    name: 'E Standard',
    category: 'Standard',
    midi: [64, 59, 55, 50, 45, 40],
    labels: ['e', 'B', 'G', 'D', 'A', 'E']
  },
  // Drop Tunings
  {
    id: 'drop-d',
    name: 'Drop D',
    category: 'Drop',
    midi: [64, 59, 55, 50, 45, 38],
    labels: ['e', 'B', 'G', 'D', 'A', 'D']
  },
  {
    id: 'double-drop-d',
    name: 'Double Drop D',
    category: 'Drop',
    midi: [62, 59, 55, 50, 45, 38],
    labels: ['d', 'B', 'G', 'D', 'A', 'D']
  },
  {
    id: 'drop-db',
    name: 'Drop C# / Db',
    category: 'Drop',
    midi: [63, 58, 54, 49, 44, 37],
    labels: ['d#', 'A#', 'F#', 'C#', 'G#', 'C#']
  },
  {
    id: 'drop-c',
    name: 'Drop C',
    category: 'Drop',
    midi: [62, 57, 53, 48, 43, 36],
    labels: ['d', 'A', 'F', 'C', 'G', 'C']
  },
  {
    id: 'drop-b',
    name: 'Drop B',
    category: 'Drop',
    midi: [61, 56, 52, 47, 42, 35],
    labels: ['c#', 'G#', 'E', 'B', 'F#', 'B']
  },
  {
    id: 'drop-a',
    name: 'Drop A',
    category: 'Drop',
    midi: [59, 54, 50, 45, 40, 33],
    labels: ['b', 'F#', 'D', 'A', 'E', 'A']
  },
  // Lowered / Step-Down Tunings
  {
    id: 'eb-standard',
    name: 'Eb Standard (Half-Step Down)',
    category: 'Lowered',
    midi: [63, 58, 54, 49, 44, 39],
    labels: ['eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb']
  },
  {
    id: 'd-standard',
    name: 'D Standard (Whole-Step Down)',
    category: 'Lowered',
    midi: [62, 57, 53, 48, 43, 38],
    labels: ['d', 'A', 'F', 'C', 'G', 'D']
  },
  {
    id: 'db-standard',
    name: 'C# Standard',
    category: 'Lowered',
    midi: [61, 56, 52, 47, 42, 37],
    labels: ['c#', 'G#', 'E', 'B', 'F#', 'C#']
  },
  {
    id: 'c-standard',
    name: 'C Standard',
    category: 'Lowered',
    midi: [60, 55, 51, 46, 41, 36],
    labels: ['c', 'G', 'Eb', 'Bb', 'F', 'C']
  },
  {
    id: 'b-baritone',
    name: 'B Standard / Baritone',
    category: 'Lowered',
    midi: [59, 54, 50, 45, 40, 35],
    labels: ['b', 'F#', 'D', 'A', 'E', 'B']
  },
  // Open Tunings
  {
    id: 'open-e',
    name: 'Open E',
    category: 'Open',
    midi: [64, 59, 56, 52, 47, 40],
    labels: ['e', 'B', 'G#', 'E', 'B', 'E']
  },
  {
    id: 'open-d',
    name: 'Open D (Vestapol)',
    category: 'Open',
    midi: [62, 57, 54, 50, 45, 38],
    labels: ['d', 'A', 'F#', 'D', 'A', 'D']
  },
  {
    id: 'open-dm',
    name: 'Open D Minor',
    category: 'Open',
    midi: [62, 57, 53, 50, 45, 38],
    labels: ['d', 'A', 'F', 'D', 'A', 'D']
  },
  {
    id: 'open-g',
    name: 'Open G',
    category: 'Open',
    midi: [62, 59, 55, 50, 43, 38],
    labels: ['d', 'B', 'G', 'D', 'G', 'D']
  },
  {
    id: 'open-gm',
    name: 'Open G Minor',
    category: 'Open',
    midi: [62, 58, 55, 50, 43, 38],
    labels: ['d', 'Bb', 'G', 'D', 'G', 'D']
  },
  {
    id: 'open-a',
    name: 'Open A',
    category: 'Open',
    midi: [64, 61, 57, 52, 45, 40],
    labels: ['e', 'C#', 'A', 'E', 'A', 'E']
  },
  {
    id: 'open-c',
    name: 'Open C',
    category: 'Open',
    midi: [64, 60, 55, 48, 43, 36],
    labels: ['e', 'C', 'G', 'C', 'G', 'C']
  },
  {
    id: 'open-c6',
    name: 'Open C6',
    category: 'Open',
    midi: [64, 60, 55, 48, 45, 36],
    labels: ['e', 'C', 'G', 'C', 'A', 'C']
  },
  {
    id: 'open-f',
    name: 'Open F',
    category: 'Open',
    midi: [65, 60, 53, 48, 45, 41],
    labels: ['f', 'C', 'F', 'C', 'A', 'F']
  },
  // Modal & Alt Tunings
  {
    id: 'dadgad',
    name: 'DADGAD (Celtic)',
    category: 'Modal & Alt',
    midi: [62, 57, 55, 50, 45, 38],
    labels: ['d', 'A', 'G', 'D', 'A', 'D']
  },
  {
    id: 'dadead',
    name: 'DADEAD',
    category: 'Modal & Alt',
    midi: [62, 57, 52, 50, 45, 38],
    labels: ['d', 'A', 'E', 'D', 'A', 'D']
  },
  {
    id: 'facgce',
    name: 'FACGCE (Midwest Emo)',
    category: 'Modal & Alt',
    midi: [64, 60, 55, 48, 45, 41],
    labels: ['e', 'C', 'G', 'C', 'A', 'F']
  },
  {
    id: 'daeac#e',
    name: 'DAEAC#E',
    category: 'Modal & Alt',
    midi: [64, 61, 57, 52, 45, 38],
    labels: ['e', 'C#', 'A', 'E', 'A', 'D']
  },
  {
    id: 'orkney',
    name: 'Orkney (CGDGAD)',
    category: 'Modal & Alt',
    midi: [62, 57, 55, 50, 43, 36],
    labels: ['d', 'A', 'G', 'D', 'G', 'C']
  },
  {
    id: 'all-fourths',
    name: 'All Fourths',
    category: 'Modal & Alt',
    midi: [65, 60, 55, 50, 45, 40],
    labels: ['f', 'C', 'G', 'D', 'A', 'E']
  },
  {
    id: 'new-standard',
    name: 'New Standard Tuning',
    category: 'Modal & Alt',
    midi: [67, 64, 57, 50, 43, 36],
    labels: ['g', 'E', 'A', 'D', 'G', 'C']
  }
];

const CUSTOM_TUNINGS_STORAGE_KEY = 'aether-custom-tunings-v1';

export function loadCustomTunings(): GuitarTuning[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TUNINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is GuitarTuning =>
        t &&
        typeof t.id === 'string' &&
        typeof t.name === 'string' &&
        Array.isArray(t.midi) &&
        t.midi.length === 6 &&
        Array.isArray(t.labels) &&
        t.labels.length === 6
    );
  } catch {
    return [];
  }
}

export function saveCustomTunings(tunings: GuitarTuning[]): void {
  try {
    localStorage.setItem(CUSTOM_TUNINGS_STORAGE_KEY, JSON.stringify(tunings));
  } catch {
    // Ignore storage quota errors
  }
}

const TUNING_ALIASES: { pattern: RegExp; id: string }[] = [
  { pattern: /\bopen\s*e\b/i, id: 'open-e' },
  { pattern: /\bopen\s*d\s*m(?:in(?:or)?)?\b/i, id: 'open-dm' },
  { pattern: /\bopen\s*d\b/i, id: 'open-d' },
  { pattern: /\bopen\s*g\s*m(?:in(?:or)?)?\b/i, id: 'open-gm' },
  { pattern: /\bopen\s*g\b/i, id: 'open-g' },
  { pattern: /\bopen\s*a\b/i, id: 'open-a' },
  { pattern: /\bopen\s*c6\b/i, id: 'open-c6' },
  { pattern: /\bopen\s*c\b/i, id: 'open-c' },
  { pattern: /\bopen\s*f\b/i, id: 'open-f' },
  { pattern: /\bdadgad\b/i, id: 'dadgad' },
  { pattern: /\bdadead\b/i, id: 'dadead' },
  { pattern: /\bfacgce\b/i, id: 'facgce' },
  { pattern: /\bdaeac#e\b/i, id: 'daeac#e' },
  { pattern: /\bcgdgad\b|\borkney\b/i, id: 'orkney' },
  { pattern: /\bdouble\s*drop\s*d\b/i, id: 'double-drop-d' },
  { pattern: /\bdrop\s*(?:c#|db)\b/i, id: 'drop-db' },
  { pattern: /\bdrop\s*d\b/i, id: 'drop-d' },
  { pattern: /\bdrop\s*c\b/i, id: 'drop-c' },
  { pattern: /\bdrop\s*b\b/i, id: 'drop-b' },
  { pattern: /\bdrop\s*a\b/i, id: 'drop-a' },
  { pattern: /\b(?:half[- ]?step\s*down|eb\s*(?:standard|tuning)|e[- ]?flat(?:\s*(?:standard|tuning))?|d#\s*(?:standard|tuning)|d[- ]?sharp(?:\s*(?:standard|tuning))?)\b/i, id: 'eb-standard' },
  { pattern: /\b(?:whole[- ]?step\s*down|full[- ]?step\s*down|d\s*standard)\b/i, id: 'd-standard' },
  { pattern: /\b(?:c#\s*standard|db\s*standard)\b/i, id: 'db-standard' },
  { pattern: /\bc\s*standard\b/i, id: 'c-standard' },
  { pattern: /\b(?:b\s*standard|baritone)\b/i, id: 'b-baritone' },
  { pattern: /\ball\s*fourths\b/i, id: 'all-fourths' },
  { pattern: /\bnew\s*standard\b/i, id: 'new-standard' },
  { pattern: /\b(?:e\s*standard|standard\s*tuning)\b/i, id: 'standard' }
];

function matchPresetByPitchClasses(pcsHighToLow: number[]): GuitarTuning | null {
  for (const preset of TUNING_PRESETS) {
    let matches = true;
    for (let s = 0; s < 6; s++) {
      if (((preset.midi[s] % 12) + 12) % 12 !== pcsHighToLow[s]) {
        matches = false;
        break;
      }
    }
    if (matches) return preset;
  }
  return null;
}

function normalizeNoteToken(raw: string): string | null {
  const clean = raw.trim().replace(/[1-6]/g, '');
  if (!clean) return null;
  const norm = clean.charAt(0).toUpperCase() + clean.slice(1);
  return NOTE_MAP[norm] !== undefined ? norm : null;
}

export function applyTuningToParsedTab(parsed: ParsedTab, tuning: GuitarTuning): ParsedTab {
  const strCount = parsed.stringCount ?? tuning.midi.length;
  const slicedMidi = tuning.midi.slice(-strCount);
  const slicedLabels = tuning.labels.slice(-strCount);
  const nextEvents = parsed.events.map((ev) => ({
    ...ev,
    midi: (slicedMidi[ev.stringIdx] ?? tuning.midi[ev.stringIdx] ?? 40) + ev.fret
  }));
  return {
    ...parsed,
    tuningMidi: [...slicedMidi],
    tuningLabels: [...slicedLabels],
    detectedTuningId: tuning.id,
    events: nextEvents
  };
}

export const PRESET_SONGS: PresetSong[] = [
  {
    id: 'romance',
    label: 'Spanish Romance (Classical)',
    bpm: 96,
    tone: 'nylon',
    rightHand: 'fingerstyle',
    tuningId: 'standard',
    timeSigNum: 3,
    timeSigDen: 4,
    text: `
e|---7-----7-----7---|---7-----5-----3---|---3-----2-----0---|---0-----2-----3---|
B|-----0-----0-----0-|-----0-----0-----0-|-----0-----0-----0-|-----0-----0-----0-|
G|-0-----0-----0-----|-0-----0-----0-----|-0-----0-----0-----|-0-----0-----0-----|
D|-------------------|-------------------|-------------------|-------------------|
A|-------------------|-------------------|-------------------|-------------------|
E|-0-----------------|-0-----------------|-0-----------------|-0-----------------|

e|---7-----7-----7---|---8-----7-----5---|---5-----3-----2---|---2-----3-----5---|
B|-----0-----0-----0-|-----0-----0-----0-|-----1-----1-----1-|-----0-----0-----0-|
G|-0-----0-----0-----|-0-----0-----0-----|-2-----2-----2-----|-2-----2-----2-----|
D|-------------------|-------------------|-------------------|-------------------|
A|-------------------|-------------------|-0-----------------|-2-----------------|
E|-0-----------------|-0-----------------|-------------------|-------------------|

e|---7-----7-----7---|---10----8-----7---|---7-----5-----3---|---2-----3-----2---|---0---------------|
B|-----0-----0-----0-|-----0-----0-----0-|-----1-----1-----1-|-----0-----0-----0-|-----0-----0-------|
G|-0-----0-----0-----|-0-----0-----0-----|-2-----2-----2-----|-2-----2-----2-----|-------0-----0-----|
D|-------------------|-------------------|-------------------|-------------------|---------2---------|
A|-------------------|-------------------|-0-----------------|-2-----------------|-------------------|
E|-0-----------------|-0-----------------|-------------------|-------------------|-0-----------------|
`
  },
  {
    id: 'opene',
    label: 'Delta Porch (Open E Fingerstyle)',
    bpm: 86,
    tone: 'acoustic',
    rightHand: 'fingerstyle',
    tuningId: 'open-e',
    text: `Tuning: Open E

e|--0----0----0----0-----------0----0----0----0-----------|
B|--0----2----4----2-----------0----2----4----5-----------|
G#--0----0----0----0-----------0----0----0----0-----------|
E---------------------------------------------------------|
B|--0----2////4----2-----------0----2////4----5-----------|
E---------------------------------------------------------|

e|----5--------------------4--------0------0------5-------4--------|
B|----5--------------------4--------0------2------5-------4--------|
G#---5--------------------3--------0------0------5-------3--------|
E|----5--------------------4----------------------5-------4--------|
B|----5-----------------------------0------2------5----------------|
E|----5-------------------------------------------5----------------|
`
  },
  {
    id: 'christmas',
    label: 'The Christmas Song (Jazz Chords)',
    bpm: 82,
    tone: 'jazz',
    style: 'strumBallad',
    rightHand: 'pick',
    tuningId: 'standard',
    text: `[Verse 1]
Cmaj7     Dm7            Em7        Fmaj7
Chestnuts roasting on an open fire
Cmaj7      Gm7     C9      Fmaj7   Bb9
Jack Frost nipping at your nose
Am       Fm6          Cmaj7     B7
Yuletide carols being sung by a choir
    Emaj7         Fm7         Dm7/G    G7
And folks dressed up like Eskimos,     everybody

[Verse 2]
Cmaj7    Dm7             Em7       Fmaj7
Knows, a turkey and some mistletoe
Cmaj7   Gm7      C7     Fmaj7   Bb9
Help to make the season bright
Am   Dm7b5           Cmaj7     B7
Tiny tots with their eyes all aglow
     Em7     Am7     Dm7   G7  Cmaj7
Will find it hard to sleep tonight

[Bridge]
C9             Gm7     C9     Fmaj7
They know that Santa's on his way
            Gm7              C9              Fmaj7
He's loaded lots of toys and goodies on his sleigh
          Fm7           Bb7       Ebmaj7
And every mother's child is gonna spy
          G7sus4                      G7
To see if reindeer really know how to fly`
  },
  {
    id: 'blues',
    label: 'Midnight Blues (Slides & Bends)',
    bpm: 92,
    tone: 'crunch',
    rightHand: 'pick',
    tuningId: 'standard',
    text: `
e|-----------------------|-----------------------|-----------------------|-----------------------|
B|-----------------------|-----------------------|-----------------------|---------3--5b---------|
G|-----------0--2h4--2p0-|-----------0--2/4--2p0-|-----------0--2h4--2p0-|---0--2/4--------------|
D|-----0--2--------------|-----0--2--------------|-----0--2--------------|-2---------------------|
A|-0h2-------------------|-0h2-------------------|-0h2-------------------|-----------------------|
E|-0---------------------|-0---------------------|-0---------------------|-0---------------------|

e|-----------------------|-----------------------|-----------------------|-----------------------|
B|-----3-----------------|-----------------------|-----------------------|-----------------------|
G|-2/4---4\\2--0----------|-----------0--2/4--2---|-------2p0-------------|-----------------------|
D|---------------2--0----|-----0--2--------------|---2-------2p0---------|-----2--2--2--2--------|
A|---------------------2-|-0h2-------------------|-0--------------2--0---|-----2--2--2--2--------|
E|-----------------------|-0---------------------|---------------------3-|-0---0--0--0--0--------|
`
  },
  {
    id: 'ambient',
    label: 'Skyline Arpeggio (Fingerstyle)',
    bpm: 108,
    tone: 'clean',
    rightHand: 'fingerstyle',
    tuningId: 'standard',
    text: `
e|-------0-------0---|-------0-------0---|-------0-------0---|-------0-------0---|
B|-----3---3---3---3-|-----3---3---3---3-|-----1---1---1---1-|-----3---3---3---3-|
G|---0-------0-------|---0-------0-------|---0-------0-------|---2-------2-------|
D|-2-----------------|-0-----------------|-------------------|-0-----------------|
A|-3-----------------|-2-----------------|-0-----------------|-------------------|
E|-------------------|-------------------|-------------------|-------------------|

e|-------3-------3---|-------2-------2---|-------0-------0---|-------0-----------|
B|-----0---0---0---0-|-----3---3---3---3-|-----1---1---1---1-|-----0---0---------|
G|---0-------0-------|---2-------2-------|---0-------0-------|---0-------0-------|
D|-------------------|-0-----------------|-2-----------------|-2-----------2-----|
A|-------------------|-------------------|-3-----------------|-2-----------------|
E|-3-----------------|-------------------|-------------------|-0-----------------|
`
  },
  {
    id: 'dropd',
    label: 'Iron Groove (Drop-D Rock Riff)',
    bpm: 118,
    tone: 'rock',
    rightHand: 'pick',
    tuningId: 'drop-d',
    text: `
e|-----------------------|-----------------------|-----------------------|-----------------------|
B|-----------------------|-----------------------|-----------------------|-----------------------|
G|-----------------------|-----------------------|-----------------------|-----------------------|
D|-0--0--x--0--3h5--3--0-|-0--0--x--0--5/7--5--3-|-0--0--x--0--3h5--3--0-|-3--3--5--5--0---------|
A|-0--0--x--0--3h5--3--0-|-0--0--x--0--5/7--5--3-|-0--0--x--0--3h5--3--0-|-3--3--5--5--0---------|
D|-0--0--x--0------------|-0--0--x--0------------|-0--0--x--0------------|-3--3--5--5--0---------|
`
  }
];

const CHORD_LIBRARY: Record<string, ChordVoicing> = {
  C: { f: [-1, 3, 2, 0, 1, 0], fin: [0, 3, 2, 0, 1, 0] },
  Cmaj7: { f: [-1, 3, 2, 0, 0, 0], fin: [0, 3, 2, 0, 0, 0] },
  Cadd9: { f: [-1, 3, 2, 0, 3, 3], fin: [0, 2, 1, 0, 3, 4] },
  'C/G': { f: [3, 3, 2, 0, 1, 0], fin: [3, 4, 2, 0, 1, 0] },
  C7: { f: [-1, 3, 2, 3, 1, 0], fin: [0, 3, 2, 4, 1, 0] },
  C9: { f: [-1, 3, 2, 3, 3, 3], fin: [0, 2, 1, 3, 3, 3] },
  Cm7: { f: [-1, 3, 5, 3, 4, 3], fin: [0, 1, 3, 1, 2, 1] },
  'C#m': { f: [-1, 4, 6, 6, 5, 4], fin: [0, 1, 3, 4, 2, 1] },
  'C#m7': { f: [-1, 4, 6, 4, 5, 4], fin: [0, 1, 3, 1, 2, 1] },
  D: { f: [-1, -1, 0, 2, 3, 2], fin: [0, 0, 0, 1, 3, 2] },
  Dsus4: { f: [-1, -1, 0, 2, 3, 3], fin: [0, 0, 0, 1, 3, 4] },
  Dsus2: { f: [-1, -1, 0, 2, 3, 0], fin: [0, 0, 0, 1, 3, 0] },
  'D/F#': { f: [2, -1, 0, 2, 3, 2], fin: [1, 0, 0, 2, 4, 3] },
  Dm: { f: [-1, -1, 0, 2, 3, 1], fin: [0, 0, 0, 2, 3, 1] },
  Dm7: { f: [-1, -1, 0, 2, 1, 1], fin: [0, 0, 0, 2, 1, 1] },
  Dm7b5: { f: [-1, -1, 0, 1, 1, 1], fin: [0, 0, 0, 1, 2, 3] },
  'Dm7/G': { f: [3, -1, 0, 2, 1, 1], fin: [4, 0, 0, 3, 1, 2] },
  D7: { f: [-1, -1, 0, 2, 1, 2], fin: [0, 0, 0, 2, 1, 3] },
  D9: { f: [-1, 5, 4, 5, 5, 5], fin: [0, 2, 1, 3, 3, 3] },
  Dmaj7: { f: [-1, -1, 0, 2, 2, 2], fin: [0, 0, 0, 1, 2, 3] },
  E: { f: [0, 2, 2, 1, 0, 0], fin: [0, 2, 3, 1, 0, 0] },
  Esus4: { f: [0, 2, 2, 2, 0, 0], fin: [0, 2, 3, 4, 0, 0] },
  Em: { f: [0, 2, 2, 0, 0, 0], fin: [0, 2, 3, 0, 0, 0] },
  Em7: { f: [0, 2, 0, 0, 0, 0], fin: [0, 2, 0, 0, 0, 0] },
  Em9: { f: [-1, 7, 5, 7, 7, 0], fin: [0, 2, 1, 3, 4, 0] },
  E7: { f: [0, 2, 0, 1, 0, 0], fin: [0, 2, 0, 1, 0, 0] },
  Emaj7: { f: [0, 2, 1, 1, 0, 0], fin: [0, 3, 1, 2, 0, 0] },
  Ebmaj7: { f: [-1, 6, 5, 3, 3, 3], fin: [0, 4, 3, 1, 1, 1] },
  F: { f: [1, 3, 3, 2, 1, 1], fin: [1, 3, 4, 2, 1, 1] },
  Fmaj7: { f: [-1, -1, 3, 2, 1, 0], fin: [0, 0, 3, 2, 1, 0] },
  Fm: { f: [1, 3, 3, 1, 1, 1], fin: [1, 3, 4, 1, 1, 1] },
  Fm7: { f: [1, 3, 1, 1, 1, 1], fin: [1, 3, 1, 1, 1, 1] },
  Fm6: { f: [1, -1, 0, 1, 1, 1], fin: [1, 0, 0, 2, 3, 4] },
  'F#m': { f: [2, 4, 4, 2, 2, 2], fin: [1, 3, 4, 1, 1, 1] },
  'F#m7': { f: [2, 4, 2, 2, 2, 2], fin: [1, 3, 1, 1, 1, 1] },
  G: { f: [3, 2, 0, 0, 0, 3], fin: [2, 1, 0, 0, 0, 3] },
  'G/B': { f: [-1, 2, 0, 0, 3, 3], fin: [0, 1, 0, 0, 3, 4] },
  G7: { f: [3, 2, 0, 0, 0, 1], fin: [3, 2, 0, 0, 0, 1] },
  G7sus4: { f: [3, 3, 0, 0, 1, 1], fin: [3, 4, 0, 0, 1, 1] },
  Gm7: { f: [3, 5, 3, 3, 3, 3], fin: [1, 3, 1, 1, 1, 1] },
  'G#m': { f: [4, 6, 6, 4, 4, 4], fin: [1, 3, 4, 1, 1, 1] },
  A: { f: [-1, 0, 2, 2, 2, 0], fin: [0, 0, 1, 2, 3, 0] },
  Asus4: { f: [-1, 0, 2, 2, 3, 0], fin: [0, 0, 1, 2, 4, 0] },
  Asus2: { f: [-1, 0, 2, 2, 0, 0], fin: [0, 0, 1, 2, 0, 0] },
  Am: { f: [-1, 0, 2, 2, 1, 0], fin: [0, 0, 2, 3, 1, 0] },
  'Am/G': { f: [3, 0, 2, 2, 1, 0], fin: [3, 0, 2, 3, 1, 0] },
  Am7: { f: [-1, 0, 2, 0, 1, 0], fin: [0, 0, 2, 0, 1, 0] },
  Am9: { f: [-1, 0, 5, 5, 0, 0], fin: [0, 0, 1, 2, 0, 0] },
  A7: { f: [-1, 0, 2, 0, 2, 0], fin: [0, 0, 2, 0, 3, 0] },
  Amaj7: { f: [-1, 0, 2, 1, 2, 0], fin: [0, 0, 2, 1, 3, 0] },
  B7: { f: [-1, 2, 1, 2, 0, 2], fin: [0, 2, 1, 3, 0, 4] },
  Bm: { f: [-1, 2, 4, 4, 3, 2], fin: [0, 1, 3, 4, 2, 1] },
  Bm7: { f: [-1, 2, 4, 2, 3, 2], fin: [0, 1, 3, 1, 2, 1] },
  Bb: { f: [-1, 1, 3, 3, 3, 1], fin: [0, 1, 2, 3, 4, 1] },
  Bb7: { f: [-1, 1, 3, 1, 3, 1], fin: [0, 1, 3, 1, 4, 1] },
  Bb9: { f: [-1, 1, 0, 1, 1, 1], fin: [0, 1, 0, 2, 3, 4] },
  Bbmaj7: { f: [-1, 1, 3, 2, 3, 1], fin: [0, 1, 3, 2, 4, 1] }
};

export function getChordVoicing(
  symbol: string,
  customVoicings?: Record<string, ChordVoicing>
): ChordVoicing | null {
  const clean = symbol.trim().replace(/[[\]()]/g, '');
  if (customVoicings?.[clean]) return customVoicings[clean];
  if (CHORD_LIBRARY[clean]) return CHORD_LIBRARY[clean];

  const m = clean.match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);
  if (!m) return null;
  const [, root, qual, bass] = m;
  const rootPc = NOTE_MAP[root];
  if (rootPc === undefined) return null;

  if (bass && CHORD_LIBRARY[root + qual]) {
    const base = CHORD_LIBRARY[root + qual];
    const f = [...base.f];
    const fin = [...base.fin];
    const bassPc = NOTE_MAP[bass];
    if (bassPc !== undefined) {
      const fretE = (bassPc - 4 + 12) % 12;
      const fretA = (bassPc - 9 + 12) % 12;
      if (fretE <= 4) {
        f[0] = fretE;
        fin[0] = fretE === 0 ? 0 : 1;
      } else if (fretA <= 4) {
        f[0] = -1;
        fin[0] = 0;
        f[1] = fretA;
        fin[1] = fretA === 0 ? 0 : 2;
      }
    }
    return { f, fin };
  }

  const eRootFret = ((rootPc - 4 + 12) % 12) || 12;
  const aRootFret = ((rootPc - 9 + 12) % 12) || 12;
  const q = qual.toLowerCase();

  if (q === '5') {
    if (rootPc === 4) return { f: [0, 2, 2, -1, -1, -1], fin: [0, 1, 2, 0, 0, 0] };
    if (rootPc === 9) return { f: [-1, 0, 2, 2, -1, -1], fin: [0, 0, 1, 2, 0, 0] };
    if (rootPc === 2) return { f: [-1, -1, 0, 2, 3, -1], fin: [0, 0, 0, 1, 3, 0] };
    if (aRootFret <= 7 && aRootFret <= eRootFret) {
      return {
        f: [-1, aRootFret, aRootFret + 2, aRootFret + 2, -1, -1],
        fin: [0, 1, 3, 4, 0, 0]
      };
    }
    return {
      f: [eRootFret, eRootFret + 2, eRootFret + 2, -1, -1, -1],
      fin: [1, 3, 4, 0, 0, 0]
    };
  }

  const useA =
    aRootFret <= 7 &&
    (eRootFret > 7 || q.includes('9') || q.includes('maj7') || q.includes('m7b5') || q === 'sus2');

  let f: number[];
  let fin: number[];

  if (useA) {
    const r = aRootFret;
    if (q === 'm' || q === 'min') { f = [-1, r, r + 2, r + 2, r + 1, r]; fin = [0, 1, 3, 4, 2, 1]; }
    else if (q === 'm7' || q === 'min7') { f = [-1, r, r + 2, r, r + 1, r]; fin = [0, 1, 3, 1, 2, 1]; }
    else if (q === 'm9' || q === 'min9') { f = [-1, r, Math.max(0, r - 2), r, r, -1]; fin = [0, 2, 1, 3, 4, 0]; }
    else if (q === 'maj7' || q === 'm7+') { f = [-1, r, r + 2, r + 1, r + 2, r]; fin = [0, 1, 3, 2, 4, 1]; }
    else if (q === '7') { f = [-1, r, r + 2, r, r + 2, r]; fin = [0, 1, 3, 1, 4, 1]; }
    else if (q === '9') { f = [-1, r, r - 1, r, r, r]; fin = [0, 2, 1, 3, 3, 3]; }
    else if (q === 'add9') { f = [-1, r, r + 2, r + 4, r + 2, r]; fin = [0, 1, 2, 4, 3, 1]; }
    else if (q === 'sus2') { f = [-1, r, r + 2, r + 2, r, r]; fin = [0, 1, 3, 4, 1, 1]; }
    else if (q === 'm7b5' || q === 'ø') { f = [-1, r, r + 1, r, r + 1, -1]; fin = [0, 1, 3, 2, 4, 0]; }
    else if (q === 'dim' || q === 'dim7') { f = [-1, r, r + 1, r - 1, r + 1, -1]; fin = [0, 2, 3, 1, 4, 0]; }
    else if (q === 'sus4' || q === '7sus4') { f = [-1, r, r + 2, r, r + 3, r]; fin = [0, 1, 2, 1, 4, 1]; }
    else if (q === 'm6') { f = [-1, r, r + 2, r - 1, r + 1, -1]; fin = [0, 2, 4, 1, 3, 0]; }
    else { f = [-1, r, r + 2, r + 2, r + 2, r]; fin = [0, 1, 3, 3, 3, 1]; }
  } else {
    const r = eRootFret;
    if (q === 'm' || q === 'min') { f = [r, r + 2, r + 2, r, r, r]; fin = [1, 3, 4, 1, 1, 1]; }
    else if (q === 'm7' || q === 'min7') { f = [r, r + 2, r, r, r, r]; fin = [1, 3, 1, 1, 1, 1]; }
    else if (q === 'm9' || q === 'min9') { f = [r, r + 2, r, r, r, r + 2]; fin = [1, 3, 1, 1, 1, 4]; }
    else if (q === 'maj7') { f = [r, -1, r + 1, r + 1, r, -1]; fin = [1, 0, 3, 4, 2, 0]; }
    else if (q === '7') { f = [r, r + 2, r, r + 1, r, r]; fin = [1, 3, 1, 2, 1, 1]; }
    else if (q === '9') { f = [r, r + 2, r, r + 1, r, r + 2]; fin = [1, 3, 1, 2, 1, 4]; }
    else if (q === 'add9') { f = [r, r + 2, r + 4, r + 1, r, r]; fin = [1, 2, 4, 1, 1, 1]; }
    else if (q === 'm7b5' || q === 'ø') { f = [r, -1, r, r, r - 1, -1]; fin = [2, 0, 3, 4, 1, 0]; }
    else if (q === 'm6') { f = [r, -1, r - 1, r, r, -1]; fin = [2, 0, 1, 3, 4, 0]; }
    else if (q === 'sus4' || q === '7sus4') { f = [r, r + 2, r, r + 2, r, r]; fin = [1, 3, 1, 4, 1, 1]; }
    else { f = [r, r + 2, r + 2, r + 1, r, r]; fin = [1, 3, 4, 2, 1, 1]; }
  }

  f = f.map((v) => (v < -1 ? 0 : v));
  return { f, fin };
}

const CHORD_TOKEN_RE =
  /^([A-G](?:#|b)?(?:maj7|maj9|maj|min9|min7|min|m7b5|m7|m6|m9|m|7sus4|sus4|sus2|add9|dim7|dim|aug|9|7|6|5|11|13)?(?:\/[A-G][#b]?)?)$/;
const REPEAT_TOKEN_RE = /^\(?[x×](\d{1,2})\)?$|^\(?(\d{1,2})[x×]\)?$/i;

function isChordToken(tok: string): boolean {
  const clean = tok.replace(/[|()[\],.]/g, '');
  if (!clean) return false;
  return CHORD_TOKEN_RE.test(clean);
}

function isChordLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('[')) return false;
  if (trimmed.includes('---')) return false;
  // Never treat song metadata header lines (e.g. "Tuning: E A D G B E", "Key: Em", "Capo: 2") as playable chord lines
  if (/^(?:tuning|key|capo|tempo|bpm|time(?:\s*signature)?|title|song|artist|band|author|tabbed\s+by|e-?mail|difficulty|intro\s+tuning|track|instrument)\s*[:=\-]/i.test(trimmed)) {
    return false;
  }
  if (/\btuning\s*[:=]/i.test(trimmed) || /\bkey\s*[:=]\s*[A-G]/i.test(trimmed) || /\bcapo\s*[:=]/i.test(trimmed)) {
    return false;
  }
  // Never treat rhythm lines (W H Q E S +Q. a |) or counting lines (1 + 2 + 3 + 4 +) as chord lines
  if (isRhythmAnnotationLine(trimmed) || /^[\d\s+&eEaA|.]+$/.test(trimmed)) {
    return false;
  }
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  let chordCount = 0;
  let meaningfulCount = 0;
  let rhythmOnlyCount = 0;
  for (const t of tokens) {
    if (REPEAT_TOKEN_RE.test(t) || /^[|/\\()]+$/.test(t) || t === 'a') continue;
    if (/^[+-]?[WHQSTX]\.?$/i.test(t) || /^[+]E\.?$|^E\.$/i.test(t)) {
      rhythmOnlyCount++;
      meaningfulCount++;
      continue;
    }
    meaningfulCount++;
    if (isChordToken(t)) chordCount++;
  }
  if (rhythmOnlyCount > 0 && chordCount > 0 && !tokens.some((t) => t.length >= 2 && isChordToken(t))) {
    return false;
  }
  return meaningfulCount > 0 && chordCount >= 1 && chordCount / meaningfulCount >= 0.65;
}

const RHYTHM_BEATS: Record<string, number> = {
  W: 4,
  H: 2,
  Q: 1,
  E: 0.5,
  S: 0.25,
  T: 0.125,
  X: 0.0625
};

function isRhythmAnnotationLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length < 2) return false;
  if (trimmed.includes('---')) return false;
  const tokens = trimmed.replace(/[|]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;
  let validDur = 0;
  let hasNonE = false;
  let eCount = 0;
  for (const tk of tokens) {
    if (tk === 'a' || REPEAT_TOKEN_RE.test(tk)) {
      hasNonE = true;
      continue;
    }
    const m = tk.match(/^(\+?)([WHQESTX])(\.?)$/i);
    if (!m) return false;
    validDur++;
    if (m[2].toUpperCase() === 'E' && !m[1] && !m[3]) {
      eCount++;
    } else {
      hasNonE = true;
    }
  }
  return validDur >= 2 && (hasNonE || trimmed.includes('|') || eCount >= 3);
}

function parseRhythmMarkersLine(line: string, bodyOffset: number): { col: number; beats: number; tied?: boolean }[] {
  if (!isRhythmAnnotationLine(line)) return [];
  const res: { col: number; beats: number; tied?: boolean }[] = [];
  const re = /(?:^|\s)(\+?)([WHQESTX])(\.?)(?=\s|$|\|)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const base = RHYTHM_BEATS[m[2].toUpperCase()];
    if (!base) continue;
    const beats = m[3] === '.' ? base * 1.5 : base;
    const leadSpace = m[0].length - m[0].trimStart().length;
    res.push({
      col: Math.max(0, m.index + leadSpace - bodyOffset),
      beats,
      tied: m[1] === '+'
    });
  }
  return res;
}

const ART_TOKEN_RE = /^(?:h|p|s|sl|b|br|brp|rb|rbp|pb|t|v|tr|ub|\/|\\|\^|~+)$/i;

function isArticulationLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length < 1) return false;
  if (trimmed.includes('---') || trimmed.includes('***')) return false;
  // Don't swallow lines that look like lyrics or labeled headers
  if (/[:=]|^\d{1,2}:\d{2}/.test(trimmed)) return false;
  const tokens = trimmed.replace(/[|]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  let valid = 0;
  for (const tk of tokens) {
    if (!ART_TOKEN_RE.test(tk)) return false;
    valid++;
  }
  // Single standalone letter like "B" won't match ART_TOKEN_RE; require at least 1 valid marker
  // and if it's a single letter, only treat as art line when it's clearly lowercase/special or multi-char
  if (tokens.length === 1 && tokens[0].length === 1 && tokens[0] === tokens[0].toUpperCase()) {
    return false;
  }
  return valid >= 1;
}

interface ArtToken {
  start: number;
  end: number;
  token: string;
}

function extractArtTokens(line: string): ArtToken[] {
  const out: ArtToken[] = [];
  const re = /(?:^|[\s|])(brp|rbp|br|rb|pb|sl|tr|ub|[hpsbtv/\\^]|~+)(?=$|[\s|])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const tk = m[1].toLowerCase();
    const offset = m[0].length - m[1].length;
    const start = m.index + offset;
    out.push({ start, end: start + tk.length - 1, token: tk });
  }
  return out;
}

function isFloatingStringArtChar(line: string, idx: number): string | null {
  if (idx < 0 || idx >= line.length) return null;
  const ch = line[idx];
  const low = ch.toLowerCase();
  if (low !== 'h' && low !== 'p' && low !== 's' && low !== 'b' && low !== 't' && low !== 'v') {
    return null;
  }
  const prev = idx > 0 ? line[idx - 1] : '-';
  const next = idx + 1 < line.length ? line[idx + 1] : '-';
  // Only treat as floating cross-string marker when flanked by dashes/pipes/spaces (never digits like 12p10)
  const isBound = (c: string) => c === '-' || c === '|' || c === ' ' || c === '=';
  if (!isBound(prev) || !isBound(next)) return null;
  return low;
}

interface StrumStep {
  b: number;
  type: 'D' | 'U' | 'BASS' | 'P1' | 'P2' | 'P3';
  vel: number;
}

const STRUM_PATTERNS: Record<ChordStyle, { beatsPerChord: number; steps: StrumStep[] }> = {
  strumBallad: {
    beatsPerChord: 2,
    steps: [
      { b: 0.0, type: 'D', vel: 0.85 },
      { b: 0.75, type: 'D', vel: 0.65 },
      { b: 1.0, type: 'U', vel: 0.55 },
      { b: 1.5, type: 'U', vel: 0.60 },
      { b: 1.75, type: 'D', vel: 0.70 }
    ]
  },
  strumFolk: {
    beatsPerChord: 2,
    steps: [
      { b: 0.0, type: 'D', vel: 0.88 },
      { b: 0.5, type: 'D', vel: 0.68 },
      { b: 0.75, type: 'U', vel: 0.58 },
      { b: 1.25, type: 'U', vel: 0.55 },
      { b: 1.5, type: 'D', vel: 0.76 },
      { b: 1.75, type: 'U', vel: 0.56 }
    ]
  },
  strumDrive: {
    beatsPerChord: 2,
    steps: [
      { b: 0.0, type: 'BASS', vel: 0.90 },
      { b: 0.25, type: 'D', vel: 0.84 },
      { b: 0.75, type: 'U', vel: 0.52 },
      { b: 1.0, type: 'D', vel: 0.78 },
      { b: 1.25, type: 'U', vel: 0.68 },
      { b: 1.5, type: 'D', vel: 0.74 },
      { b: 1.75, type: 'U', vel: 0.60 }
    ]
  },
  strumWaltz: {
    beatsPerChord: 3,
    steps: [
      { b: 0.0, type: 'BASS', vel: 0.90 },
      { b: 1.0, type: 'D', vel: 0.74 },
      { b: 1.5, type: 'U', vel: 0.52 },
      { b: 2.0, type: 'D', vel: 0.70 },
      { b: 2.5, type: 'U', vel: 0.54 }
    ]
  },
  strumJazz: {
    beatsPerChord: 2,
    steps: [
      { b: 0.0, type: 'D', vel: 0.82 },
      { b: 0.67, type: 'U', vel: 0.60 },
      { b: 1.0, type: 'BASS', vel: 0.76 },
      { b: 1.67, type: 'D', vel: 0.64 }
    ]
  },
  strumPower: {
    beatsPerChord: 2,
    steps: [
      { b: 0.0, type: 'D', vel: 0.94 },
      { b: 0.5, type: 'D', vel: 0.64 },
      { b: 1.0, type: 'D', vel: 0.88 },
      { b: 1.5, type: 'D', vel: 0.70 }
    ]
  },
  pickArpeggio: {
    beatsPerChord: 2,
    steps: [
      { b: 0.0, type: 'BASS', vel: 0.88 },
      { b: 0.33, type: 'P3', vel: 0.68 },
      { b: 0.66, type: 'P2', vel: 0.72 },
      { b: 1.0, type: 'P1', vel: 0.78 },
      { b: 1.33, type: 'P2', vel: 0.65 },
      { b: 1.66, type: 'P3', vel: 0.68 }
    ]
  },
  pickWaltz: {
    beatsPerChord: 3,
    steps: [
      { b: 0.0, type: 'BASS', vel: 0.88 },
      { b: 0.5, type: 'P3', vel: 0.66 },
      { b: 1.0, type: 'P2', vel: 0.72 },
      { b: 1.5, type: 'P1', vel: 0.78 },
      { b: 2.0, type: 'P2', vel: 0.68 },
      { b: 2.5, type: 'P3', vel: 0.65 }
    ]
  },
  strumSimple: {
    beatsPerChord: 2,
    steps: [
      { b: 0.0, type: 'D', vel: 0.85 },
      { b: 1.0, type: 'D', vel: 0.72 }
    ]
  }
};

function detectTuningFromHeaderText(cleaned: string): GuitarTuning | null {
  const headerLines = cleaned.split('\n').slice(0, 28);
  for (const line of headerLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Match explicit "Tuning: ..." or "Open E tuning"
    if (/tuning/i.test(trimmed)) {
      for (const alias of TUNING_ALIASES) {
        if (alias.pattern.test(trimmed)) {
          return TUNING_PRESETS.find((t) => t.id === alias.id) || null;
        }
      }
      if (/\b(?:eb|e[- ]?flat|d#|d[- ]?sharp)\b/i.test(trimmed)) {
        return TUNING_PRESETS.find((t) => t.id === 'eb-standard') || null;
      }
      if (/\b(?:db|d[- ]?flat|c#|c[- ]?sharp)\b/i.test(trimmed)) {
        return TUNING_PRESETS.find((t) => t.id === 'db-standard') || null;
      }
      // Match explicit 6-note tuning list on the Tuning line, e.g. "Tuning: E B E G# B e"
      const afterColon = trimmed
        .replace(/^.*tuning\s*[:=\-]?\s*/i, '')
        .replace(/(?:key|capo|tempo|bpm)\s*:.*$/i, '')
        .replace(/([A-Ga-g][#b]?)(?=(?:Key|Capo|Tuning|Tempo)\s*:)/g, '$1 ');
      const cleanTuningSegment = afterColon.split(/\s+(?:Key|Capo|Tempo)\s*:/i)[0];
      const parts = cleanTuningSegment
        .split(/[\s\-/,]+/)
        .map(normalizeNoteToken)
        .filter((x): x is string => x !== null);
      if (parts.length === 6) {
        // Usually written low-to-high (string 6 -> string 1)
        const pcsLowToHigh = parts.map((p) => NOTE_MAP[p]);
        const pcsHighToLow = [...pcsLowToHigh].reverse();
        const preset = matchPresetByPitchClasses(pcsHighToLow);
        if (preset) return preset;
      }
    }
  }
  // Secondary scan of first 25 lines for strong open tuning phrases even without "Tuning:" prefix
  const topBlock = headerLines.join('\n');
  for (const alias of TUNING_ALIASES) {
    if (alias.id !== 'standard' && alias.pattern.test(topBlock)) {
      return TUNING_PRESETS.find((t) => t.id === alias.id) || null;
    }
  }
  return null;
}

function autoSolveVoicingFingers(fLowToHigh: number[]): number[] {
  const fretted = fLowToHigh.filter((v) => v > 0);
  if (fretted.length === 0) return [0, 0, 0, 0, 0, 0];
  const minF = Math.min(...fretted);
  const maxF = Math.max(...fretted);
  const base = minF <= 2 ? 1 : minF;
  const used = new Set<number>();
  const fin = [0, 0, 0, 0, 0, 0];
  // Assign lowest-fret notes first
  const idxs = [0, 1, 2, 3, 4, 5]
    .filter((i) => fLowToHigh[i] > 0)
    .sort((a, b) => fLowToHigh[a] - fLowToHigh[b] || a - b);
  for (const i of idxs) {
    const fret = fLowToHigh[i];
    let ideal = Math.min(4, Math.max(1, fret - base + (maxF - minF <= 2 && base > 1 ? 1 : 1)));
    if (used.has(ideal)) {
      const avail = [1, 2, 3, 4].filter((x) => !used.has(x));
      if (avail.length) {
        avail.sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));
        ideal = avail[0];
      }
    }
    used.add(ideal);
    fin[i] = ideal;
  }
  return fin;
}

function extractChordVoicingsFromTabBlock(
  blockLines: string[],
  labelLineAbove: string | null
): { customVoicings: Record<string, ChordVoicing>; isVoicingLegend: boolean } {
  if (!labelLineAbove || !isChordLine(labelLineAbove)) {
    return { customVoicings: {}, isVoicingLegend: false };
  }

  const labelTokens: { symbol: string; col: number }[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(labelLineAbove)) !== null) {
    const cleanTok = m[0].replace(/[|()[\],.]/g, '');
    if (isChordToken(cleanTok)) {
      labelTokens.push({ symbol: cleanTok, col: m.index });
    }
  }
  if (labelTokens.length === 0) {
    return { customVoicings: {}, isVoicingLegend: false };
  }

  // Normalize block lines preserving absolute column alignment with labelLineAbove
  const bodies = blockLines.map((line) => extractPrefix(line).rest);
  const firstIdx = blockLines[0] ? Math.max(0, blockLines[0].indexOf(bodies[0])) : 0;

  // Locate distinct vertical note/x columns inside the block
  const maxBodyLen = Math.max(...bodies.map((b) => b.length));
  const activeCols: number[] = [];
  for (let c = 0; c < maxBodyLen; c++) {
    let hasSymbol = false;
    for (let s = 0; s < 6; s++) {
      const ch = bodies[s]?.[c] || '-';
      if ((ch >= '0' && ch <= '9') || ch === 'x' || ch === 'X') {
        hasSymbol = true;
        break;
      }
    }
    // Skip second digit of a 2-digit fret
    if (hasSymbol) {
      const prevCol = activeCols[activeCols.length - 1];
      if (prevCol === undefined || c > prevCol + 1) activeCols.push(c);
    }
  }

  const isVoicingLegend =
    activeCols.length > 0 && activeCols.length <= Math.max(labelTokens.length * 2, labelTokens.length + 2);

  if (!isVoicingLegend) {
    return { customVoicings: {}, isVoicingLegend: false };
  }

  const customVoicings: Record<string, ChordVoicing> = {};
  labelTokens.forEach((lt, idx) => {
    // Match the column closest to the center of the chord label shifted into body coordinates
    const expectedBodyCol = Math.max(0, lt.col + Math.floor(lt.symbol.length / 2) - firstIdx);
    let targetCol = activeCols[Math.min(idx, activeCols.length - 1)];
    let bestDist = Infinity;
    for (const c of activeCols) {
      const d = Math.abs(c - expectedBodyCol);
      if (d < bestDist) {
        bestDist = d;
        targetCol = c;
      }
    }
    if (bestDist > 8 && idx < activeCols.length) {
      targetCol = activeCols[idx];
    }

    const fLowToHigh = [-1, -1, -1, -1, -1, -1];
    for (let s = 0; s < 6; s++) {
      const line = bodies[s] || '';
      // Search +-1 col in case label/char slightly offset
      const ch = line[targetCol] || '-';
      if (ch === 'x' || ch === 'X') {
        fLowToHigh[5 - s] = -1;
      } else if (ch >= '0' && ch <= '9') {
        let val = parseInt(ch, 10);
        const nextCh = line[targetCol + 1];
        if (nextCh && nextCh >= '0' && nextCh <= '9') {
          const two = val * 10 + parseInt(nextCh, 10);
          if (two <= 24) val = two;
        }
        fLowToHigh[5 - s] = val;
      } else {
        fLowToHigh[5 - s] = -1;
      }
    }

    if (fLowToHigh.some((v) => v >= 0)) {
      customVoicings[lt.symbol] = {
        f: fLowToHigh,
        fin: autoSolveVoicingFingers(fLowToHigh)
      };
    }
  });

  return { customVoicings, isVoicingLegend };
}

function allocateLineChordDurations(
  tokens: { col: number }[],
  lyricLen: number,
  isWaltz: boolean
): number[] {
  const n = tokens.length;
  if (n === 0) return [];
  if (isWaltz) {
    if (n === 1) return [3];
    if (n === 2) {
      const gap = tokens[1].col - tokens[0].col;
      return gap >= 14 || lyricLen >= 28 ? [3, 3] : [2, 1];
    }
    return new Array<number>(n).fill(3);
  }

  if (n === 1) return [4];
  if (n === 2) {
    const gap = tokens[1].col - tokens[0].col;
    return gap >= 18 || lyricLen >= 34 ? [4, 4] : [2, 2];
  }
  if (n === 4) return [2, 2, 2, 2];
  if (n === 8) return new Array<number>(8).fill(2);

  // Measure horizontal chord-over-lyric gaps and allocate in clean 2-beat (half-bar) musical units
  // whenever possible so chord changes always land smoothly on strong beats (1 & 3), never awkward beat-4 pickups.
  const spans = tokens.map((tk, idx) => {
    const nextCol =
      idx + 1 < n
        ? tokens[idx + 1].col
        : Math.max(lyricLen, tk.col + 10);
    return Math.max(4, nextCol - tk.col);
  });

  if (n === 3) {
    let maxIdx = 0;
    for (let i = 1; i < 3; i++) {
      if (spans[i] > spans[maxIdx]) maxIdx = i;
    }
    return [0, 1, 2].map((i) => (i === maxIdx ? 4 : 2));
  }

  // Try allocating in 2-beat units across a whole number of 4-beat bars (4, 8, 12, 16...)
  const maxLineCol = Math.max(lyricLen, tokens[n - 1].col + 8);
  const minUnits = n; // each chord gets at least 1 unit (2 beats)
  const targetBars =
    maxLineCol >= 58 || n >= 6
      ? Math.max(Math.ceil(minUnits / 2), Math.ceil((n + 1) / 2))
      : Math.max(Math.ceil(minUnits / 2), 3);
  const totalUnits = targetBars * 2; // each unit = 2 beats

  const sumSpan = spans.reduce((a, b) => a + b, 0);
  const exact = spans.map((s) => (s / sumSpan) * totalUnits);
  const units = exact.map((v) => Math.max(1, Math.min(2, Math.floor(v))));
  let diff = totalUnits - units.reduce((a, b) => a + b, 0);

  while (diff > 0) {
    let bestIdx = -1;
    let bestRem = -Infinity;
    for (let i = 0; i < n; i++) {
      if (units[i] < 2) {
        const rem = exact[i] - units[i];
        if (rem > bestRem) {
          bestRem = rem;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1) break;
    units[bestIdx]++;
    diff--;
  }
  while (diff < 0) {
    let bestIdx = -1;
    let bestExcess = -Infinity;
    for (let i = 0; i < n; i++) {
      if (units[i] > 1) {
        const exc = units[i] - exact[i];
        if (exc > bestExcess) {
          bestExcess = exc;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1) break;
    units[bestIdx]--;
    diff++;
  }
  return units.map((u) => u * 2);
}

function parseChordSheetToData(
  cleanedText: string,
  chordStyle: ChordStyle,
  headerTuning: GuitarTuning | null,
  customVoicings?: Record<string, ChordVoicing>,
  timeSigNum = 4
): ParsedTab | null {
  const lines = cleanedText.split('\n');
  const chordEntries: ChordEntry[] = [];
  let currentSection = '';
  let currentBeat = 0;
  const isWaltz =
    chordStyle === 'strumWaltz' ||
    chordStyle === 'pickWaltz' ||
    timeSigNum === 3 ||
    timeSigNum === 6;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const secMatch = trimmed.match(/^\[([^\]]+)\](?:\s*(.*))?$/);
    if (secMatch && !isChordLine(secMatch[2] || '')) {
      currentSection = secMatch[1].replace(/:$/, '').trim();
      continue;
    }

    if (isChordLine(raw)) {
      const tokens: { symbol: string; voicing: ChordVoicing; col: number }[] = [];
      let repeatCount = 1;
      const re = /\S+/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(raw)) !== null) {
        const rep = m[0].match(REPEAT_TOKEN_RE);
        if (rep) {
          const n = parseInt(rep[1] || rep[2], 10);
          if (n >= 2 && n <= 16) repeatCount = n;
          continue;
        }
        const cleanTok = m[0].replace(/[|()[\],.]/g, '');
        if (isChordToken(cleanTok)) {
          const voicing = getChordVoicing(cleanTok, customVoicings);
          if (voicing) tokens.push({ symbol: cleanTok, voicing, col: m.index });
        }
      }
      if (tokens.length === 0) continue;

      let lyricLine = '';
      if (i + 1 < lines.length) {
        const nextTrim = lines[i + 1].trim();
        if (nextTrim && !isChordLine(lines[i + 1]) && !/^\[.*\]$/.test(nextTrim)) {
          lyricLine = nextTrim;
          i++;
        }
      }

      const durs = allocateLineChordDurations(tokens, lyricLine.length, isWaltz);

      for (let repIdx = 0; repIdx < repeatCount; repIdx++) {
        tokens.forEach((tk, idx) => {
          const perChord = durs[idx] || (isWaltz ? 3 : 2);
          let snippet = lyricLine;
          if (currentSection && lyricLine) snippet = `[${currentSection}] ${lyricLine}`;
          else if (currentSection && !lyricLine) {
            snippet = repeatCount > 1 ? `[${currentSection}] (${repIdx + 1}/${repeatCount})` : `[${currentSection}]`;
          }

          chordEntries.push({
            symbol: tk.symbol,
            voicing: tk.voicing,
            beat: currentBeat,
            durBeats: perChord,
            lyric: snippet
          });
          currentBeat += perChord;
        });
      }
    }
  }

  if (chordEntries.length === 0) return null;

  const activeTuning = headerTuning ?? TUNING_PRESETS[0];
  const pattern = STRUM_PATTERNS[chordStyle] || STRUM_PATTERNS.strumBallad;
  const colsPerBeat = 4;
  const totalBeats = currentBeat;
  const totalCols = Math.ceil(totalBeats * colsPerBeat) + 4;

  const linesArr = Array.from({ length: 6 }, () => new Array<string>(totalCols).fill('-'));
  const chordRulerArr = new Array<string>(totalCols).fill(' ');
  const events: TabEvent[] = [];
  const barCols: number[] = [];
  const lyricMap: LyricCue[] = [];

  const barStep = isWaltz ? 3 : 4;
  for (let b = 0; b <= totalBeats; b += barStep) {
    const col = Math.min(totalCols - 1, Math.round(b * colsPerBeat));
    barCols.push(col);
    for (let s = 0; s < 6; s++) linesArr[s][col] = '|';
  }

  for (const ch of chordEntries) {
    const startCol = Math.round(ch.beat * colsPerBeat) + 1;
    for (let k = 0; k < ch.symbol.length && startCol + k < totalCols; k++) {
      chordRulerArr[startCol + k] = ch.symbol[k];
    }
    if (ch.lyric) lyricMap.push({ beat: ch.beat, text: ch.lyric });

    const activeStrings: { stringIdx: number; fret: number; finger: number }[] = [];
    for (let s = 0; s < 6; s++) {
      let fVal = ch.voicing.f[5 - s];
      // Compensate standard-shape low E bass when Chord Sheet specifies Drop D tuning
      if (fVal >= 0 && s === 5 && activeTuning.id === 'drop-d') {
        fVal = fVal + 2 <= 7 ? fVal + 2 : -1;
      }
      if (fVal >= 0) {
        activeStrings.push({ stringIdx: s, fret: fVal, finger: ch.voicing.fin[5 - s] });
      }
    }
    if (activeStrings.length === 0) continue;

    const bassStr = activeStrings[activeStrings.length - 1];
    const trebleStrings = [...activeStrings].sort((a, b) => a.stringIdx - b.stringIdx);

    let localBeat = 0;
    while (localBeat < ch.durBeats - 0.05) {
      for (const st of pattern.steps) {
        const b = ch.beat + localBeat + st.b;
        if (b >= ch.beat + ch.durBeats - 0.05) break;
        const col = Math.min(totalCols - 2, Math.max(0, Math.round(b * colsPerBeat) + 1));

        let pickedNotes: { stringIdx: number; fret: number; finger: number }[] = [];
        let strumDir: 'D' | 'U' | null = null;

        if (st.type === 'D' || st.type === 'U') {
          strumDir = st.type;
          pickedNotes =
            st.type === 'D'
              ? [...activeStrings].sort((a, b) => b.stringIdx - a.stringIdx)
              : [...activeStrings].sort((a, b) => a.stringIdx - b.stringIdx);
        } else if (st.type === 'BASS') {
          pickedNotes = [bassStr];
        } else if (st.type === 'P1') {
          pickedNotes = [trebleStrings[0] || bassStr];
        } else if (st.type === 'P2') {
          pickedNotes = [trebleStrings[Math.min(1, trebleStrings.length - 1)] || bassStr];
        } else if (st.type === 'P3') {
          pickedNotes = [trebleStrings[Math.min(2, trebleStrings.length - 1)] || bassStr];
        }

        pickedNotes.forEach((pn, orderIdx) => {
          const fStr = String(pn.fret);
          if (linesArr[pn.stringIdx][col] === '-') {
            linesArr[pn.stringIdx][col] = fStr[0];
            if (fStr.length > 1 && col + 1 < totalCols && linesArr[pn.stringIdx][col + 1] === '-') {
              linesArr[pn.stringIdx][col + 1] = fStr[1];
            }
          }

          events.push({
            col,
            beat: b,
            stringIdx: pn.stringIdx,
            fret: pn.fret,
            explicitFinger: pn.finger,
            tech: 'pick',
            midi: activeTuning.midi[pn.stringIdx] + pn.fret,
            strumDir,
            strumOrder: orderIdx,
            strumCount: pickedNotes.length,
            vel: st.vel || 0.75,
            chordName: ch.symbol,
            chordVoicing: ch.voicing
          });
        });
      }
      localBeat += pattern.beatsPerChord;
    }
  }

  const isPickStyle = chordStyle === 'pickArpeggio' || chordStyle === 'pickWaltz';

  return {
    isChordSheet: true,
    lines: linesArr.map((r) => r.join('')),
    chordRulerText: chordRulerArr.join(''),
    totalCols,
    barCols,
    events,
    chordEntries,
    lyricMap,
    tuningMidi: [...activeTuning.midi],
    tuningLabels: [...activeTuning.labels],
    detectedTuningId: activeTuning.id,
    blocksFound: chordEntries.length,
    detectedBpm: null,
    totalBeats,
    recommendedRightHand: isPickStyle ? 'fingerstyle' : 'pick'
  };
}

export function stripHTMLToText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw;
  if (/<[a-z][\s\S]*>/i.test(raw)) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, 'text/html');
    doc
      .querySelectorAll('script, style, noscript, svg, nav, footer, button, iframe')
      .forEach((el) => el.remove());
    doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    doc
      .querySelectorAll('p, div, li, tr, h1, h2, h3, h4, h5, h6, pre, section, article')
      .forEach((el) => {
        el.prepend(doc.createTextNode('\n'));
        el.append(doc.createTextNode('\n'));
      });
    text = doc.body ? doc.body.textContent || '' : doc.documentElement.textContent || '';
  }
  return (text || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[—–−─━]/g, '-')
    .replace(/[│┃]/g, '|')
    .replace(/\t/g, '    ')
    .replace(/\r\n?/g, '\n');
}

function isTabLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 8) return false;
  // Never treat pure separator lines ("---------", "=========") as tab lines
  if (!/[a-gA-G0-9|]/.test(trimmed) || /^[-=_*~.\s]{6,}$/.test(trimmed)) return false;
  // Never treat "PM------", "N.H.----", "let ring----", or vibrato legend lines as guitar strings
  if (/^(?:P\.?\s*M\.?|N\.?\s*H\.?|A\.?\s*H\.?|P\.?\s*H\.?|let\s*ring|vib(?:rato)?|trem(?:olo)?|slide|bend|hold)[\s.\-_|~*]*$/i.test(trimmed)) {
    return false;
  }
  const dashCount = (trimmed.match(/-/g) || []).length;
  const hasExplicitStringPipe = /^[a-gA-G1-6][#b]?\s*[\|:]/.test(trimmed);
  const digitCount = (trimmed.match(/[0-9]/g) || []).length;
  if (dashCount < 4 && !(hasExplicitStringPipe && (dashCount >= 1 || digitCount >= 2))) {
    return false;
  }
  const body = trimmed.replace(/^[a-gA-G1-6][#b]?\s*[\|:\-]?/, '');
  const valid = body.replace(/[-0-9|hpHPtTbBrRvVwWsS/\\~bxX()*^.+<>=[\]:o'\sPMpm]/g, '');
  return valid.length <= Math.max(2, body.length * 0.08);
}

function extractPrefix(line: string): { label: string | null; rest: string } {
  // Format 1: "e|---", "G#|---", "e:---", "G|o---"
  const m = line.match(/^\s*([a-gA-G1-6][#b]?)\s*([\|:])(.*)$/);
  if (m) return { label: m[1], rest: m[2] === '|' ? '|' + m[3] : m[3] };
  // Format 2: "e--0---", "G#-0---", "E ----0---" (no pipe delimiter)
  const m2 = line.match(/^\s*([a-gA-G1-6][#b]?)(\s*-.*)$/);
  if (m2) {
    const rawLbl = m2[1];
    // Preserve exact column alignment when a 2-char note label (e.g. G#-) replaces a 1-char label (e--)
    const padDash = rawLbl.length === 2 && m2[2].startsWith('-') ? '-' : '';
    return { label: rawLbl, rest: padDash + m2[2] };
  }
  return { label: null, rest: line.trimStart() };
}

export function extractSongMetadata(
  rawText: string
): { title?: string; artist?: string } {
  if (!rawText || !rawText.trim()) return {};

  // 1. Check raw HTML <title> tag before stripping
  const htmlTitleMatch = rawText.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (htmlTitleMatch) {
    const rawHtmlTitle = htmlTitleMatch[1]
      .replace(/\s*\|\s*(?:Ultimate Guitar|Songsterr|SongBPM|Tabs).*$/i, '')
      .trim();
    const ugMatch = rawHtmlTitle.match(
      /^(.+?)\s+(?:chords|tabs|guitar\s+tab)\s+by\s+(.+?)(?:\s*[-|].*)?$/i
    );
    if (ugMatch) {
      return { title: ugMatch[1].trim(), artist: ugMatch[2].trim() };
    }
  }

  const cleaned = stripHTMLToText(rawText);
  const lines = cleaned.split('\n').slice(0, 22);

  let title: string | undefined;
  let artist: string | undefined;
  let lastCleanCandidate: string | undefined;

  for (const rawLine of lines) {
    const l = rawLine.trim();
    if (!l || l.length > 90) continue;
    if (isTabLine(l)) break;

    const tMatch = l.match(/^(?:title|song(?:\s*name)?)\s*[:=]\s*(.+)$/i);
    if (tMatch && !title) {
      title = tMatch[1].trim();
      continue;
    }

    const aMatch = l.match(/^(?:artist|band|performed\s+by|written\s+by)\s*[:=]\s*(.+)$/i);
    if (aMatch && !artist) {
      artist = aMatch[1].trim();
      continue;
    }

    // Ignore administrative / metadata / horizontal rule divider lines
    if (
      /^(?:tabbed\s+by|e-?mail|tuning|capo|tempo|bpm|time(?:\s*signature)?|key|difficulty|http|---+|===+|\[.*\])$/i.test(
        l
      ) ||
      /^[-=_*~]{3,}$/.test(l) ||
      /tabbed\s+by\s*:/i.test(l) ||
      /@/.test(l)
    ) {
      continue;
    }

    // Skip lines that look like chords, pure track lines, or parentheses-only album notes
    if (l.startsWith('[') || /^\(from\s+the\b/i.test(l)) continue;

    // Pattern: "As recorded by Eric Johnson" / "Performed by ..." following a title line
    const recByMatch = l.match(
      /^(?:as\s+recorded|recorded|performed|originally(?:\s+performed)?|cover(?:ed)?)\s+by\s+(.+)$/i
    );
    if (recByMatch) {
      artist = artist || recByMatch[1].trim();
      if (!title && lastCleanCandidate) {
        title = lastCleanCandidate;
      }
      continue;
    }

    // Pattern: "Song Title - Artist" or "Artist - Song Title"
    const dashMatch = l.match(/^#*\s*([^-\n|]{2,55}?)\s+[-–—]\s+([^-\n|]{2,55})$/);
    if (dashMatch && !title) {
      title = dashMatch[1].trim();
      artist = artist || dashMatch[2].trim();
      continue;
    }

    // Pattern: "Song Title by Artist"
    const byMatch = l.match(/^#*\s*["']?([^"'\n]{2,55})["']?\s+by\s+([A-Z][^,\n]{1,45})$/);
    if (byMatch && !title && !/tabbed\s+by/i.test(l)) {
      title = byMatch[1].trim();
      artist = artist || byMatch[2].trim();
      continue;
    }

    if (!/^(?:tuning|capo|gtr|guitar|bass|free\s+time|fast\s+shuffle|\d+\/\d+)/i.test(l)) {
      lastCleanCandidate = l;
    }
  }

  return { title, artist };
}

interface TrackHint {
  trackKey: string;
  trackName: string;
  instrument: TonePreset;
  isExplicitTrack: boolean;
  isToneSection: boolean;
  rightHand?: RightHandStyle;
}

function detectInstrumentFromText(text: string): TonePreset | null {
  const s = text.toLowerCase();
  if (/\b(?:bass(?:\s*guitar)?|slap\s*bass|synth\s*bass|fretless)\b/.test(s)) return 'bass';
  if (/\b(?:nylon|classical|spanish\s*guitar|flamenco)\b/.test(s)) return 'nylon';
  if (/\b(?:acoustic(?:\s*(?:steel|guitar))?|12-?string)\b/.test(s)) return 'acoustic';
  if (/\b(?:jazz(?:\s*guitar)?|hollow\s*body)\b/.test(s)) return 'jazz';
  if (/\b(?:clean(?:\s*(?:elec|guitar|tone))?|chorus\s*guitar)\b/.test(s)) return 'clean';
  if (/\b(?:overdrive|crunch|slight\s*dist(?:ortion)?|blues\s*guitar)\b/.test(s)) return 'crunch';
  if (/\b(?:distortion|distorted|heavy|metal|lead\s*guitar|solo\s*guitar|electric(?:\s*guitar)?|\bdist\b)\b/.test(s)) return 'rock';
  if (/\b(?:rhodes|electric\s*piano|e-?piano|wurlitzer|keys|keyboard)\b/.test(s)) return 'epiano';
  if (/\b(?:piano|grand\s*piano)\b/.test(s)) return 'piano';
  if (/\b(?:harp)\b/.test(s)) return 'harp';
  if (/\b(?:sax|saxophone)\b/.test(s)) return 'saxophone';
  if (/\b(?:strings|violin|viola|cello|orchestra)\b/.test(s)) return 'strings';
  return null;
}

function detectTrackHintFromContext(
  contextLines: string[],
  isBassBlock: boolean,
  defaultGuitarTone: TonePreset
): TrackHint {
  const joined = contextLines.join(' ').trim();
  const isProseSentence = (s: string) =>
    s.length > 42 ||
    /\b(?:isn't|aren't|doesn't|shouldn't|actually|instead|because|really|probably|recording|video|youtube|comment|thumb)\b/i.test(
      s
    );

  // Extract explicit track header like "Guitar 1 (Rhythm)", "[Lead Guitar]", "Track 2 - Bass"
  // Never treat song-form section headers like "Intro", "Verse", "Solo thingy", "Guitar solo" as separate tracks.
  for (let i = contextLines.length - 1; i >= 0; i--) {
    const line = contextLines[i].trim().replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
    if (!line || isProseSentence(line)) continue;
    const isSongFormSection =
      /\b(?:intro|verse|pre-?chorus|chorus|bridge|outro|interlude|breakdown|ending|solo(?:\s+(?:thingy|bit|part|section))?|guitar\s+solo)\b/i.test(
        line
      ) &&
      !/\b(?:guitar\s*[1-4]|gtr\s*[1-4]|track\s*\d+|part\s*\d+|rhythm\s*guitar|lead\s*guitar)\b/i.test(
        line
      );

    const explicitInst = detectInstrumentFromText(line);
    const hasTrackMarker =
      !isSongFormSection &&
      /\b(?:guitar\s*[1-4]|gtr\s*[1-4]|track\s*\d+|part\s*\d+|rhythm\s*(?:guitar|gtr)|lead\s*(?:guitar|gtr)|acoustic\s*(?:guitar|gtr)|electric\s*(?:guitar|gtr)|bass(?:\s*guitar)?|piano|e-?piano|keyboard|keys|strings|violin|saxophone|sax|harp)\b/i.test(
        line
      );

    if (hasTrackMarker) {
      const cleanName = line.replace(/\s+/g, ' ').trim();
      const safeDefault6 = defaultGuitarTone === 'bass' ? 'acoustic' : defaultGuitarTone;
      const inst = isBassBlock
        ? 'bass'
        : explicitInst && explicitInst !== 'bass'
          ? explicitInst
          : safeDefault6;
      const isLeadOrSolo = /\b(?:lead|solo)\b/i.test(line);
      const trackKey = isBassBlock
        ? 'bass_4'
        : `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_6`;
      return {
        trackKey,
        trackName: cleanName,
        instrument: isLeadOrSolo && (!explicitInst || explicitInst === 'bass') ? 'rock' : inst,
        isExplicitTrack: true,
        isToneSection: false,
        rightHand: /\b(?:fingerstyle|fingerpick|arpeggio|acoustic|nylon)\b/i.test(line)
          ? 'fingerstyle'
          : undefined
      };
    }

    if (explicitInst && explicitInst !== 'bass' && /\b(?:intro|verse|pre-?chorus|chorus|bridge|outro|interlude|breakdown|solo|clean|acoustic|distorted|distortion|overdrive|crunch)\b/i.test(line)) {
      return {
        trackKey: isBassBlock ? 'bass_4' : 'main_6',
        trackName: isBassBlock ? 'Bass' : 'Guitar',
        instrument: isBassBlock ? 'bass' : explicitInst,
        isExplicitTrack: false,
        isToneSection: true
      };
    }
  }

  void joined;
  if (isBassBlock) {
    return {
      trackKey: 'bass_4',
      trackName: 'Bass',
      instrument: 'bass',
      isExplicitTrack: true,
      isToneSection: false
    };
  }

  return {
    trackKey: 'main_6',
    trackName: 'Guitar',
    instrument: defaultGuitarTone,
    isExplicitTrack: false,
    isToneSection: false
  };
}

function isLikelyBass4Block(lines: string[], contextText: string): boolean {
  if (lines.length !== 4) return false;
  const prefixes = lines.map((l) => extractPrefix(l).label);
  const normLabels = prefixes.map((lbl) => (lbl ? normalizeNoteToken(lbl) : null));
  const sig = normLabels.join(',');
  // Standard / Drop D / Half-step down / 4-string bass labels
  if (
    sig === 'G,D,A,E' ||
    sig === 'G,D,A,D' ||
    sig === 'F#,C#,G#,D#' ||
    sig === 'Gb,Db,Ab,Eb' ||
    sig === 'F,C,G,D' ||
    sig === 'G,D,A,C'
  ) {
    return true;
  }
  if (/\bbass\b/i.test(contextText)) return true;
  return false;
}

export function parseTabOrChordsFromRaw(
  rawText: string,
  chordStyle: ChordStyle = 'strumBallad',
  overrideTimeSig?: { num: number; den: number }
): ParsedTab | null {
  const cleaned = stripHTMLToText(rawText);
  const rawLines = cleaned.split('\n');
  const meta = extractSongMetadata(rawText);

  let detectedBpm: number | null = null;
  const bpmMatch = cleaned.match(
    /(?:tempo|bpm|♩|quarter)\s*[:=]?\s*(\d{2,3})|(\d{2,3})\s*bpm|\bQ\s*=\s*(\d{2,3})\b/i
  );
  if (bpmMatch) {
    const val = parseInt(bpmMatch[1] || bpmMatch[2] || bpmMatch[3], 10);
    if (val >= 40 && val <= 240) detectedBpm = val;
  }

  let timeSigNum = overrideTimeSig?.num ?? 4;
  let timeSigDen = overrideTimeSig?.den ?? 4;
  const nonTabHeader = rawLines
    .filter((l) => !isTabLine(l))
    .slice(0, 35)
    .join('\n');

  if (!overrideTimeSig) {
    const tsExplicit = nonTabHeader.match(
      /time(?:\s*signature)?\s*[:=]?\s*([2-9]|1[0-2])\/(4|8)\b/i
    );
    const tsStandalone = nonTabHeader.match(
      /(?:^|\s)([2-9]|1[0-2])\/(4|8)(?=\s|$|[,.])/m
    );
    const tsMatch = tsExplicit || tsStandalone;
    if (tsMatch) {
      timeSigNum = parseInt(tsMatch[1], 10);
      timeSigDen = parseInt(tsMatch[2], 10);
    }
  }

  let capoFret = 0;
  const capoMatch = nonTabHeader.match(
    /capo\s*[:=]?\s*(?:on\s*(?:fret\s*)?)?(\d{1,2})(?:st|nd|rd|th)?\b/i
  );
  if (capoMatch) {
    const c = parseInt(capoMatch[1], 10);
    if (c >= 1 && c <= 9) capoFret = c;
  }

  const headerTuning = detectTuningFromHeaderText(cleaned);
  const mentionsFingerstyle = /\b(?:finger\s*pick(?:ing)?|fingerstyle|pima|thumb\s+and\s+fingers)\b/i.test(
    nonTabHeader
  );
  const isShuffle = /\b(?:shuffle|swing|8\s*=\s*s8|swung)\b|\(\s*8\s*=\s*s8\s*\)/i.test(
    cleaned.slice(0, 2000)
  );
  const firstTabIdx = rawLines.findIndex((l) => isTabLine(l));
  const songMetaHeader = (firstTabIdx > 0 ? rawLines.slice(0, Math.min(firstTabIdx, 20)) : rawLines.slice(0, 20))
    .filter((l) => !isTabLine(l) && !/^\[.*\]$/.test(l.trim()))
    .join('\n');
  const detectedHeaderInst = detectInstrumentFromText(songMetaHeader);
  const defaultGlobalInstrument: TonePreset =
    detectedHeaderInst && detectedHeaderInst !== 'bass' ? detectedHeaderInst : 'acoustic';

  interface FoundTabBlock {
    startIdx: number;
    endIdx: number;
    lines: string[];
    stringCount: 6 | 4;
    labelLineAbove: string | null;
    pmLineAbove: string | null;
    rhythmLineAbove: string | null;
    artLineAbove: string | null;
    chordLineAbove: string | null;
    trackHint: TrackHint;
  }

  const foundBlocks: FoundTabBlock[] = [];
  let i = 0;
  let lastBlockEnd = 0;
  while (i <= rawLines.length - 4) {
    if (!isTabLine(rawLines[i])) {
      i++;
      continue;
    }
    const candidate: string[] = [];
    let j = i;
    while (j < rawLines.length && candidate.length < 6) {
      if (isTabLine(rawLines[j])) {
        candidate.push(rawLines[j]);
        j++;
      } else if (
        rawLines[j].trim() === '' &&
        candidate.length > 0 &&
        candidate.length < 6
      ) {
        if (j + 1 < rawLines.length && isTabLine(rawLines[j + 1])) j++;
        else break;
      } else {
        break;
      }
    }

    const contextStart = Math.max(lastBlockEnd, i - 6);
    const contextSlice = rawLines.slice(contextStart, i);

    const isSix = candidate.length === 6;
    const isFourBass = !isSix && candidate.length === 4 && isLikelyBass4Block(candidate, contextSlice.join('\n'));

    if (isSix || isFourBass) {
      let labelAbove: string | null = null;
      let pmAbove: string | null = null;
      let rhythmAbove: string | null = null;
      let artAbove: string | null = null;
      let chordAbove: string | null = null;

      for (let k = i - 1; k >= Math.max(lastBlockEnd, i - 4); k--) {
        const ln = rawLines[k];
        const tr = ln.trim();
        if (!tr) continue;
        if (!labelAbove) labelAbove = ln;
        if (!pmAbove && /\bP\.?\s*M\.?\b/i.test(tr)) {
          pmAbove = ln;
        } else if (!artAbove && isArticulationLine(tr)) {
          artAbove = ln;
        } else if (!rhythmAbove && isRhythmAnnotationLine(tr)) {
          rhythmAbove = ln;
        } else if (!chordAbove && isChordLine(tr)) {
          chordAbove = ln;
        }
      }

      const trackHint = detectTrackHintFromContext(contextSlice, isFourBass, defaultGlobalInstrument);

      foundBlocks.push({
        startIdx: i,
        endIdx: j,
        lines: candidate,
        stringCount: isFourBass ? 4 : 6,
        labelLineAbove: labelAbove,
        pmLineAbove: pmAbove,
        rhythmLineAbove: rhythmAbove,
        artLineAbove: artAbove,
        chordLineAbove: chordAbove,
        trackHint
      });
      lastBlockEnd = j;
      i = j;
    } else {
      i++;
    }
  }

  // Build line-range exclusions for tab blocks & extract any custom chord voicing diagrams
  const mergedCustomVoicings: Record<string, ChordVoicing> = {};
  const legendBlockSet = new Set<FoundTabBlock>();

  const tabLineMask = new Uint8Array(rawLines.length);
  foundBlocks.forEach((b) => {
    for (let k = b.startIdx; k < b.endIdx; k++) tabLineMask[k] = 1;
    // Mask attached annotation lines directly above this tab block (chords, rhythm, articulations, palm mute)
    // so they are not miscounted as standalone chord-sheet sections or double-played in Case 3
    for (let k = Math.max(0, b.startIdx - 4); k < b.startIdx; k++) {
      if (
        (b.chordLineAbove && rawLines[k] === b.chordLineAbove) ||
        (b.rhythmLineAbove && rawLines[k] === b.rhythmLineAbove) ||
        (b.artLineAbove && rawLines[k] === b.artLineAbove) ||
        (b.pmLineAbove && rawLines[k] === b.pmLineAbove)
      ) {
        tabLineMask[k] = 1;
      }
    }
  });
  let nonTabChordLineCount = 0;
  rawLines.forEach((ln, idx) => {
    if (!tabLineMask[idx] && isChordLine(ln)) nonTabChordLineCount++;
  });

  for (const blk of foundBlocks) {
    if (blk.stringCount !== 6) continue;
    const { customVoicings, isVoicingLegend } = extractChordVoicingsFromTabBlock(
      blk.lines,
      blk.chordLineAbove || blk.labelLineAbove
    );
    Object.assign(mergedCustomVoicings, customVoicings);
    if (isVoicingLegend && nonTabChordLineCount >= 2) {
      legendBlockSet.add(blk);
      if (blk.chordLineAbove || blk.labelLineAbove) {
        const targetLbl = blk.chordLineAbove || blk.labelLineAbove;
        for (let k = blk.startIdx - 1; k >= Math.max(0, blk.startIdx - 3); k--) {
          if (rawLines[k] === targetLbl) tabLineMask[k] = 1;
        }
      }
    }
  }

  // Ensure any chordLineAbove right above an ASCII tab block does NOT trigger Case 3 mixed mode
  // unless there are non-tab chord-over-lyrics lines separate from tab blocks!
  const nonTabStandaloneChordLines = rawLines.filter((ln, idx) => {
    if (tabLineMask[idx] || !isChordLine(ln)) return false;
    for (let k = idx + 1; k < Math.min(rawLines.length, idx + 4); k++) {
      if (tabLineMask[k]) return false;
      const tr = rawLines[k].trim();
      if (tr && !isRhythmAnnotationLine(tr) && !/\bP\.?\s*M\.?\b/i.test(tr)) break;
    }
    return true;
  }).length;

  const playableTabBlocks = foundBlocks.filter((b) => !legendBlockSet.has(b));

  const parseTabBlockSubset = (subset: FoundTabBlock[]): ParsedTab => {
    const strCount = subset[0].stringCount;
    let tuningMidi =
      strCount === 4
        ? [...BASS_STANDARD_MIDI]
        : headerTuning
          ? [...headerTuning.midi]
          : [...STANDARD_TUNING_MIDI];
    let tuningLabels =
      strCount === 4
        ? [...BASS_STANDARD_LABELS]
        : headerTuning
          ? [...headerTuning.labels]
          : [...STANDARD_LABELS];
    let detectedTuningId: string | undefined =
      strCount === 4 ? 'bass-standard' : headerTuning?.id;

    const firstExtracted = subset[0].lines.map(extractPrefix);
    const labeledCount = firstExtracted.filter((x) => x.label && normalizeNoteToken(x.label)).length;

    if (strCount === 4 && labeledCount >= 3) {
      const norms = firstExtracted.map((item) => (item.label ? normalizeNoteToken(item.label) : null));
      const baseMidi = [...BASS_STANDARD_MIDI];
      const baseLbl = [...BASS_STANDARD_LABELS];
      norms.forEach((norm, idx) => {
        if (norm) {
          baseLbl[idx] = norm;
          const stdPc = ((BASS_STANDARD_MIDI[idx] % 12) + 12) % 12;
          let diff = NOTE_MAP[norm] - stdPc;
          if (diff > 6) diff -= 12;
          if (diff < -6) diff += 12;
          baseMidi[idx] = BASS_STANDARD_MIDI[idx] + diff;
        }
      });
      tuningMidi = baseMidi;
      tuningLabels = baseLbl;
      detectedTuningId = norms[3] === 'D' ? 'bass-drop-d' : 'bass-standard';
    } else if (strCount === 6 && labeledCount >= 4) {
      const parsedNorms = firstExtracted.map((item) =>
        item.label ? normalizeNoteToken(item.label) : null
      );
      const parsedPcs = parsedNorms.map((norm, idx) =>
        norm ? NOTE_MAP[norm] : ((STANDARD_TUNING_MIDI[idx] % 12) + 12) % 12
      );

      const matchedPreset = matchPresetByPitchClasses(parsedPcs);
      if (headerTuning) {
        tuningMidi = [...headerTuning.midi];
        tuningLabels = [...headerTuning.labels];
        detectedTuningId = headerTuning.id;
      } else if (matchedPreset) {
        tuningMidi = [...matchedPreset.midi];
        tuningLabels = [...matchedPreset.labels];
        detectedTuningId = matchedPreset.id;
      } else {
        detectedTuningId = 'custom-detected';
        parsedNorms.forEach((norm, idx) => {
          const item = firstExtracted[idx];
          if (norm && item.label) {
            tuningLabels[idx] = idx === 0 && item.label === 'e' ? 'e' : norm;
            const stdPc = ((STANDARD_TUNING_MIDI[idx] % 12) + 12) % 12;
            let diff = NOTE_MAP[norm] - stdPc;
            if (diff > 6) diff -= 12;
            if (diff < -6) diff += 12;
            tuningMidi[idx] = STANDARD_TUNING_MIDI[idx] + diff;
          }
        });
      }
    } else if (!detectedTuningId) {
      detectedTuningId = 'standard';
    }

    const combinedLines = Array.from({ length: strCount }, () => '');
    let combinedPmLine = '';
    let combinedArtLine = '';
    let combinedChordLine = '';
    const rhythmAnchors: { col: number; beats: number; tied?: boolean }[] = [];
    const blockStartCols: number[] = [];
    const blockEndCols: number[] = [];

    subset.forEach((blk, bIdx) => {
      const parsed = blk.lines.map(extractPrefix);
      let maxLen = 0;
      const bodies = parsed.map((p) => {
        const r = p.rest.trimEnd();
        maxLen = Math.max(maxLen, r.length);
        return r;
      });
      const firstLine = blk.lines[0] || '';
      const bodyOffset = Math.max(0, firstLine.indexOf(bodies[0] || ''));

      const pmBody = (() => {
        const pmSrc = blk.pmLineAbove || (blk.labelLineAbove && /\bP\.?\s*M\.?\b/i.test(blk.labelLineAbove) ? blk.labelLineAbove : null);
        if (!pmSrc) return ' '.repeat(maxLen);
        return pmSrc.length > bodyOffset
          ? pmSrc.slice(bodyOffset).padEnd(maxLen, ' ').slice(0, maxLen)
          : extractPrefix(pmSrc).rest.padEnd(maxLen, ' ').slice(0, maxLen);
      })();

      const artBody = (() => {
        if (!blk.artLineAbove) return ' '.repeat(maxLen);
        return blk.artLineAbove.length > bodyOffset
          ? blk.artLineAbove.slice(bodyOffset).padEnd(maxLen, ' ').slice(0, maxLen)
          : ' '.repeat(maxLen);
      })();

      const chordBody = (() => {
        if (!blk.chordLineAbove) return ' '.repeat(maxLen);
        return blk.chordLineAbove.length > bodyOffset
          ? blk.chordLineAbove.slice(bodyOffset).padEnd(maxLen, ' ').slice(0, maxLen)
          : blk.chordLineAbove.padEnd(maxLen, ' ').slice(0, maxLen);
      })();

      let separatorWidth = 0;
      bodies.forEach((r, s) => {
        const padded = r.padEnd(maxLen, '-');
        if (bIdx > 0) {
          const prevEndsBar = combinedLines[s].endsWith('|');
          const nextStartsBar = padded.startsWith('|');
          if (!prevEndsBar && !nextStartsBar) {
            combinedLines[s] += '|';
            if (s === 0) {
              combinedPmLine += ' ';
              combinedArtLine += ' ';
              combinedChordLine += ' ';
              separatorWidth = 1;
            }
          } else if (prevEndsBar && nextStartsBar) {
            combinedLines[s] = combinedLines[s].slice(0, -1);
            if (s === 0) {
              if (combinedPmLine.length > 0) combinedPmLine = combinedPmLine.slice(0, -1);
              if (combinedArtLine.length > 0) combinedArtLine = combinedArtLine.slice(0, -1);
              if (combinedChordLine.length > 0) combinedChordLine = combinedChordLine.slice(0, -1);
              separatorWidth = -1;
            }
          }
        }
        combinedLines[s] += padded;
      });
      void separatorWidth;

      const blkStartCol = combinedLines[0].length - maxLen;
      blockStartCols.push(blkStartCol);
      blockEndCols.push(combinedLines[0].length);

      if (blk.rhythmLineAbove) {
        const markers = parseRhythmMarkersLine(blk.rhythmLineAbove, bodyOffset);
        markers.forEach((mk) => {
          rhythmAnchors.push({ col: blkStartCol + mk.col, beats: mk.beats, tied: mk.tied });
        });
      }

      combinedPmLine += pmBody;
      combinedArtLine += artBody;
      combinedChordLine += chordBody;
    });

    const totalCols = Math.max(...combinedLines.map((l) => l.length));
    for (let s = 0; s < strCount; s++) combinedLines[s] = combinedLines[s].padEnd(totalCols, '-');
    combinedPmLine = combinedPmLine.padEnd(totalCols, ' ');
    combinedArtLine = combinedArtLine.padEnd(totalCols, ' ');
    combinedChordLine = combinedChordLine.padEnd(totalCols, ' ');
    const artTokens = combinedArtLine.trim() ? extractArtTokens(combinedArtLine) : [];
    const usedArtTokens = new Set<number>();

    const pmMask = new Uint8Array(totalCols);
    {
      let inPm = false;
      for (let c = 0; c < totalCols; c++) {
        const ch = combinedPmLine[c];
        if (ch === 'P' && /^P\.?\s*M/i.test(combinedPmLine.slice(c, c + 4))) {
          inPm = true;
        }
        if (inPm) {
          if (ch === ' ' && c + 1 < totalCols && combinedPmLine[c + 1] === ' ') {
            inPm = false;
          } else if (ch === '|') {
            inPm = false;
          } else {
            pmMask[c] = 1;
          }
        }
      }
    }

    const barCols: number[] = [];
    const events: TabEvent[] = [];
    const consumed = Array.from({ length: strCount }, () => new Uint8Array(totalCols));
    const pendingTech: (NoteTech | null)[] = new Array(strCount).fill(null);
    const pendingFromMidi: (number | undefined)[] = new Array(strCount).fill(undefined);

    const readFretAt = (s: number, idx: number, skipParen = false): { fret: number; startIdx: number; endIdx: number } | null => {
      let cur = idx;
      if (skipParen) {
        while (cur < totalCols && (combinedLines[s][cur] === '(' || combinedLines[s][cur] === '[')) cur++;
      }
      if (cur < 0 || cur >= totalCols) return null;
      const c0 = combinedLines[s][cur];
      if (c0 < '0' || c0 > '9') return null;
      let val = parseInt(c0, 10);
      let endIdx = cur;
      if (cur + 1 < totalCols) {
        const c1 = combinedLines[s][cur + 1];
        if (c1 >= '0' && c1 <= '9') {
          const two = val * 10 + parseInt(c1, 10);
          if (two <= 24) {
            val = two;
            endIdx = cur + 1;
          }
        }
      }
      if (skipParen) {
        while (
          endIdx + 1 < totalCols &&
          (combinedLines[s][endIdx + 1] === ')' || combinedLines[s][endIdx + 1] === ']')
        ) {
          endIdx++;
        }
      }
      return { fret: val, startIdx: cur, endIdx };
    };

    const hasUpcomingDigit = (s: number, startIdx: number, maxLook = 5, allowChars?: string): boolean => {
      for (let k = startIdx; k < Math.min(totalCols, startIdx + maxLook); k++) {
        const ch = combinedLines[s][k];
        if (ch >= '0' && ch <= '9') return true;
        if (ch === '|' && (!allowChars || !allowChars.includes('|'))) return false;
        if (ch === ' ') return false;
        if (allowChars && !allowChars.includes(ch) && ch !== '-' && ch !== '(' && ch !== '[') return false;
      }
      return false;
    };

    const findLastFretBefore = (s: number, beforeIdx: number, allowBar = false): number | null => {
      for (let k = beforeIdx; k >= Math.max(0, beforeIdx - 10); k--) {
        const ch = combinedLines[s][k];
        if (ch >= '0' && ch <= '9') {
          const prevDigit = k > 0 ? combinedLines[s][k - 1] : '';
          const start = prevDigit >= '0' && prevDigit <= '9' ? k - 1 : k;
          const res = readFretAt(s, start);
          return res ? res.fret : null;
        }
        if ((ch === '|' && !allowBar) || ch === ' ') break;
      }
      return null;
    };

    for (let col = 0; col < totalCols; col++) {
      let pipeCount = 0;
      let colonCount = 0;
      for (let s = 0; s < strCount; s++) {
        if (combinedLines[s][col] === '|') pipeCount++;
        else if (combinedLines[s][col] === ':') colonCount++;
      }
      if (pipeCount >= Math.max(3, strCount - 2) || pipeCount + colonCount >= Math.max(4, strCount - 1)) {
        barCols.push(col);
      }

      for (let s = 0; s < strCount; s++) {
        if (consumed[s][col]) continue;
        const ch = combinedLines[s][col];
        if (ch === 'x' || ch === 'X') {
          // Guard against repeat notation like "x4", "x2", "(x3)" or "5x"
          const nextCh = col + 1 < totalCols ? combinedLines[s][col + 1] : '-';
          const prevCh = col > 0 ? combinedLines[s][col - 1] : '-';
          if ((nextCh >= '0' && nextCh <= '9') || (prevCh >= '0' && prevCh <= '9') || prevCh === '(') {
            continue;
          }
          events.push({ col, stringIdx: s, fret: 0, tech: 'mute', midi: tuningMidi[s] });
          pendingTech[s] = null;
          pendingFromMidi[s] = undefined;
          continue;
        }
        if (ch >= '0' && ch <= '9') {
          const parsedFret = readFretAt(s, col)!;
          const fret = parsedFret.fret;
          const endIdx = parsedFret.endIdx;
          if (endIdx > col) consumed[s][endIdx] = 1;
          const midi = tuningMidi[s] + fret;

          const prev1 = col > 0 ? combinedLines[s][col - 1] : '-';
          const prev2 = col > 1 ? combinedLines[s][col - 2] : '-';
          const prev3 = col > 2 ? combinedLines[s][col - 3] : '-';
          const afterFret = endIdx + 1 < totalCols ? combinedLines[s][endIdx + 1] : '-';
          const afterFret2 = endIdx + 2 < totalCols ? combinedLines[s][endIdx + 2] : '-';
          const isBracketedHarmonic = prev1 === '[' && afterFret === ']';
          const isParenGhost =
            (prev1 === '(' && afterFret === ')') ||
            (prev2 === '(' && prev1 === '[' && afterFret === ']' && afterFret2 === ')');
          const isHarmonicPrefix = prev1 === '+' || prev1 === '<' || prev1 === '*';
          const isHarmonicSuffix = afterFret === '>' || afterFret === '*';
          const hasVibPrefix = prev1 === '~' || prev1 === 'v' || prev1 === 'V';
          const isPreBendPrefix =
            prev2.toLowerCase() === 'p' && prev1.toLowerCase() === 'b';

          // Guitar Pro tied sustain inside "(15)" / "([18])" after '=' or 'r' (e.g. "15b17==(15)b18====(15)r")
          // should ring smoothly rather than re-picking as a new ghost note.
          let isTiedSustain = false;
          if (isParenGhost) {
            const openParenCol = prev2 === '(' && prev1 === '[' ? col - 2 : col - 1;
            const beforeParen = openParenCol > 0 ? combinedLines[s][openParenCol - 1] : '-';
            if (beforeParen === '=' || beforeParen === 'r') {
              isTiedSustain = true;
            } else {
              // Also check tied barline/dash carry on same fret: e.g. "15-(15)" or "15-:|-(15)"
              for (let rev = openParenCol - 1; rev >= Math.max(0, openParenCol - 16); rev--) {
                const rc = combinedLines[s][rev];
                if (rc >= '0' && rc <= '9') {
                  const prevStart = rev > 0 && combinedLines[s][rev - 1] >= '0' && combinedLines[s][rev - 1] <= '9' ? rev - 1 : rev;
                  const prevRes = readFretAt(s, prevStart);
                  if (prevRes && prevRes.fret === fret) {
                    isTiedSustain = true;
                  }
                  break;
                }
                if (rc !== '-' && rc !== '=' && rc !== '|' && rc !== ':' && rc !== '(' && rc !== ')' && rc !== '[' && rc !== ']') {
                  break;
                }
              }
            }
          }

          let tech: NoteTech = pendingTech[s] || 'pick';
          let fromMidi: number | undefined = pendingFromMidi[s];
          let bendSemitones: number | undefined;
          let bendRelease: boolean | undefined;
          let trillMidi: number | undefined;
          let whammySemitones: number | undefined;
          let hasVibrato = hasVibPrefix;

          pendingTech[s] = null;
          pendingFromMidi[s] = undefined;

          if (isPreBendPrefix) {
            tech = 'preBend';
            bendSemitones = 2;
          } else if (isHarmonicPrefix || isHarmonicSuffix) {
            tech = 'harmonic';
          } else if (pmMask[col] && tech === 'pick') {
            tech = 'palmMute';
          }

          // Find any unused above-staff articulation token aligned with this note column (e.g. h, p, s, brp, br, rb, rbp, b, ub)
          let aboveArt: string | null = null;
          if (artTokens.length > 0) {
            let bestIdx = -1;
            let bestDist = Infinity;
            for (let ti = 0; ti < artTokens.length; ti++) {
              if (usedArtTokens.has(ti)) continue;
              const tk = artTokens[ti];
              if (tk.start <= endIdx && tk.end >= col) {
                bestIdx = ti;
                bestDist = 0;
                break;
              }
              if (tk.start <= endIdx + 1 && tk.end >= col - 1) {
                const isMultiBend =
                  tk.token === 'brp' || tk.token === 'br' || tk.token === 'rbp' || tk.token === 'rb';
                // Do not let multi-char bend tokens (e.g. brp) spill onto a following note to the right
                if (isMultiBend && tk.end < col) continue;
                const dist = tk.end < col ? col - tk.end : tk.start - endIdx;
                if (dist < bestDist) {
                  bestDist = dist;
                  bestIdx = ti;
                }
              }
            }
            if (bestIdx >= 0) {
              aboveArt = artTokens[bestIdx].token;
              usedArtTokens.add(bestIdx);
            }
          }
          // Also check floating cross-string articulation markers (e.g. `e|---p--p---|` above `B|-15-13-12-|`)
          if (!aboveArt && s > 0) {
            for (let up = 0; up < s; up++) {
              let foundChar: string | null = null;
              for (let cScan = col; cScan <= endIdx; cScan++) {
                const fc = isFloatingStringArtChar(combinedLines[up], cScan);
                if (fc) {
                  foundChar = fc;
                  break;
                }
              }
              if (!foundChar && col > 0) {
                foundChar = isFloatingStringArtChar(combinedLines[up], col - 1);
              }
              if (foundChar) {
                aboveArt = foundChar;
                break;
              }
            }
          }

          // Fallback prefix articulation check (including "(0)h2", "2////4", "12\13", "|-\17", and Guitar Pro "8s10")
          if (tech === 'pick' && prev1 === '/') {
            const originFret = findLastFretBefore(s, col - 2);
            if (originFret !== null) {
              tech = fret >= originFret ? 'slideUp' : 'slideDown';
              fromMidi = tuningMidi[s] + originFret;
            } else {
              tech = 'slideFromBelow';
              fromMidi = midi - 3;
            }
          } else if (tech === 'pick' && prev1 === '\\') {
            const originFret = findLastFretBefore(s, col - 2);
            if (originFret !== null) {
              // Respect actual pitch direction (e.g. `12\13` goes UP from 12 to 13!)
              tech = fret > originFret ? 'slideUp' : 'slideDown';
              fromMidi = tuningMidi[s] + originFret;
            } else if (aboveArt === 's' || aboveArt === 'sl' || aboveArt === '/') {
              // Tab uses `\17` with `s` above to denote slide UP into 17 (e.g. In Dulci Jubilo)
              tech = 'slideFromBelow';
              fromMidi = midi - 3;
            } else {
              tech = 'slideDown';
              fromMidi = midi + 2;
            }
          } else if (
            tech === 'pick' &&
            (prev1.toLowerCase() === 's' ||
              (prev1 === '=' && prev2 === '|' && prev3.toLowerCase() === 's'))
          ) {
            const originFret = findLastFretBefore(s, col - 2, true);
            if (originFret !== null) {
              tech = fret >= originFret ? 'slideUp' : 'slideDown';
              fromMidi = tuningMidi[s] + originFret;
            }
          } else if (
            tech === 'pick' &&
            prev1.toLowerCase() === 'h' &&
            ((prev2 >= '0' && prev2 <= '9') || prev2 === ')' || (prev2 === '-' && prev3 >= '0' && prev3 <= '9'))
          ) {
            tech = 'hammer';
          } else if (
            tech === 'pick' &&
            prev1.toLowerCase() === 'p' &&
            ((prev2 >= '0' && prev2 <= '9') || prev2 === ')' || (prev2 === '-' && prev3 >= '0' && prev3 <= '9'))
          ) {
            tech = 'pull';
          } else if (tech === 'pick' && prev1.toLowerCase() === 't' && prev2.toLowerCase() !== 'r') {
            tech = 'tap';
          }

          if (tech === 'slideUp' && fromMidi !== undefined && midi < fromMidi) {
            tech = 'slideDown';
          } else if (tech === 'slideDown' && fromMidi !== undefined && midi > fromMidi) {
            tech = 'slideUp';
          }

          // Scan trailing articulations right after the fret (even on tied "(n)" so trailing h/p/b still propagate!)
          let scanIdx = endIdx + 1;
          while (scanIdx < totalCols) {
            const post = combinedLines[s][scanIdx];
            const postLow = post.toLowerCase();
            const postNext = scanIdx + 1 < totalCols ? combinedLines[s][scanIdx + 1].toLowerCase() : '';

            if (post === '~' || postLow === 'v') {
              hasVibrato = true;
              if (tech === 'pick') tech = 'vibrato';
              scanIdx++;
              continue;
            }
            if (postLow === 'w') {
              tech = 'whammy';
              whammySemitones = 3;
              scanIdx++;
              continue;
            }
            if (post === '>' || post === '*' || post === ')' || post === ']') {
              scanIdx++;
              continue;
            }
            if (postLow === 't' && postNext === 'r') {
              tech = 'tremolo';
              const target = readFretAt(s, scanIdx + 2, true);
              if (target) {
                trillMidi = tuningMidi[s] + target.fret;
                for (let k = scanIdx + 2; k <= target.endIdx; k++) consumed[s][k] = 1;
              }
              break;
            }
            if (postLow === 'h') {
              if (hasUpcomingDigit(s, scanIdx + 1, 5)) {
                pendingTech[s] = 'hammer';
                pendingFromMidi[s] = midi;
              }
              break;
            }
            if (postLow === 'p' && postNext === 'b') {
              tech = 'preBend';
              const target = readFretAt(s, scanIdx + 2, true);
              if (target) {
                const diff = target.fret - fret;
                if (diff > 0 && diff <= 4) bendSemitones = diff;
                for (let k = scanIdx + 2; k <= target.endIdx; k++) consumed[s][k] = 1;
                const afterTarget = target.endIdx + 1;
                if (afterTarget < totalCols && combinedLines[s][afterTarget].toLowerCase() === 'r') {
                  bendRelease = true;
                  const relTarget = readFretAt(s, afterTarget + 1, true);
                  if (relTarget) {
                    for (let k = afterTarget + 1; k <= relTarget.endIdx; k++) consumed[s][k] = 1;
                  }
                }
              } else {
                bendSemitones = 2;
              }
              break;
            }
            if (postLow === 'p') {
              if (hasUpcomingDigit(s, scanIdx + 1, 5)) {
                pendingTech[s] = 'pull';
                pendingFromMidi[s] = midi;
              }
              break;
            }
            if (postLow === 't') {
              if (hasUpcomingDigit(s, scanIdx + 1, 4)) {
                pendingTech[s] = 'tap';
                pendingFromMidi[s] = midi;
              } else {
                tech = 'tremolo';
              }
              break;
            }
            if (post === '/') {
              if (hasUpcomingDigit(s, scanIdx + 1, 9, '/')) {
                pendingTech[s] = 'slideUp';
                pendingFromMidi[s] = midi;
              } else {
                tech = 'slideUpOut';
              }
              break;
            }
            if (post === '\\') {
              if (hasUpcomingDigit(s, scanIdx + 1, 9, '\\')) {
                pendingTech[s] = 'slideDown';
                pendingFromMidi[s] = midi;
              } else {
                tech = 'slideDownOut';
              }
              break;
            }
            if (postLow === 's') {
              if (hasUpcomingDigit(s, scanIdx + 1, 9, 'sS=|')) {
                pendingTech[s] = 'slideUp';
                pendingFromMidi[s] = midi;
              }
              break;
            }
            if (postLow === 'b' || post === '^') {
              tech = 'bend';
              const target = readFretAt(s, scanIdx + 1, true);
              if (target) {
                let frac = 0;
                let curEnd = target.endIdx;
                if (
                  curEnd + 2 < totalCols &&
                  combinedLines[s][curEnd + 1] === '.' &&
                  combinedLines[s][curEnd + 2] >= '0' &&
                  combinedLines[s][curEnd + 2] <= '9'
                ) {
                  frac = parseInt(combinedLines[s][curEnd + 2], 10) / 10;
                  consumed[s][curEnd + 1] = 1;
                  consumed[s][curEnd + 2] = 1;
                  curEnd += 2;
                }
                const diff = target.fret + frac - fret;
                if (diff > 0 && diff <= 4) {
                  bendSemitones = diff;
                  for (let k = scanIdx + 1; k <= curEnd; k++) consumed[s][k] = 1;
                  const afterTarget = curEnd + 1;
                  if (afterTarget < totalCols && combinedLines[s][afterTarget].toLowerCase() === 'r') {
                    bendRelease = true;
                    const relTarget = readFretAt(s, afterTarget + 1, true);
                    if (relTarget) {
                      for (let k = afterTarget + 1; k <= relTarget.endIdx; k++) consumed[s][k] = 1;
                    }
                  }
                } else if (diff === 0) {
                  for (let k = scanIdx + 1; k <= curEnd; k++) consumed[s][k] = 1;
                }
              } else {
                bendSemitones = post === '^' ? 1 : 2;
                if (scanIdx + 1 < totalCols && combinedLines[s][scanIdx + 1].toLowerCase() === 'r') {
                  bendRelease = true;
                }
              }
              // Allow trailing '~' vibrato after bend like "9b11~"
              const tailIdx = target ? target.endIdx + 1 : scanIdx + 1;
              if (tailIdx < totalCols && combinedLines[s][tailIdx] === '~') {
                hasVibrato = true;
              }
              break;
            }
            break;
          }

          if (isTiedSustain) {
            continue;
          }
          if (isBracketedHarmonic && tech === 'pick') {
            tech = 'harmonic';
          }

          // Apply above-staff or floating cross-string articulations when no stronger inline tech took precedence
          if (aboveArt) {
            const prevSameStrFret = findLastFretBefore(s, col - 1, false);
            if (aboveArt === 'brp' || aboveArt === 'br') {
              tech = 'bend';
              bendSemitones = bendSemitones ?? 2;
              bendRelease = true;
              if (aboveArt === 'brp' && !pendingTech[s]) {
                pendingTech[s] = 'pull';
                pendingFromMidi[s] = midi;
              }
            } else if (aboveArt === 'rbp' || aboveArt === 'rb') {
              tech = 'preBend';
              bendSemitones = bendSemitones ?? 2;
              bendRelease = true;
              if (aboveArt === 'rbp' && !pendingTech[s]) {
                pendingTech[s] = 'pull';
                pendingFromMidi[s] = midi;
              }
            } else if (aboveArt === 'pb') {
              tech = 'preBend';
              bendSemitones = bendSemitones ?? 2;
            } else if ((aboveArt === 'b' || aboveArt === 'ub' || aboveArt === '^') && (tech === 'pick' || tech === 'palmMute')) {
              tech = 'bend';
              bendSemitones = bendSemitones ?? 2;
            } else if (aboveArt === 'h' && (tech === 'pick' || tech === 'palmMute')) {
              tech = 'hammer';
              if (fromMidi === undefined && prevSameStrFret !== null) {
                fromMidi = tuningMidi[s] + prevSameStrFret;
              }
            } else if (aboveArt === 'p' && (tech === 'pick' || tech === 'palmMute')) {
              tech = 'pull';
              if (fromMidi === undefined && prevSameStrFret !== null) {
                fromMidi = tuningMidi[s] + prevSameStrFret;
              }
            } else if ((aboveArt === 's' || aboveArt === 'sl') && tech === 'pick') {
              if (prevSameStrFret !== null && prevSameStrFret !== fret) {
                tech = fret >= prevSameStrFret ? 'slideUp' : 'slideDown';
                fromMidi = tuningMidi[s] + prevSameStrFret;
              } else {
                tech = 'slideFromBelow';
                fromMidi = midi - 3;
              }
            } else if (aboveArt === 't' && tech === 'pick') {
              tech = 'tap';
            } else if (aboveArt === 'v' || aboveArt.startsWith('~')) {
              hasVibrato = true;
              if (tech === 'pick') tech = 'vibrato';
            }
          }

          const vel = isParenGhost
            ? 0.48
            : tech === 'palmMute'
              ? 0.68
              : tech === 'harmonic'
                ? 0.78
                : undefined;
          events.push({
            col,
            stringIdx: s,
            fret,
            tech,
            midi,
            ...(fromMidi !== undefined ? { fromMidi } : {}),
            ...(bendSemitones !== undefined ? { bendSemitones } : {}),
            ...(bendRelease ? { bendRelease: true } : {}),
            ...(trillMidi !== undefined ? { trillMidi } : {}),
            ...(whammySemitones !== undefined ? { whammySemitones } : {}),
            ...(isParenGhost ? { isGhost: true } : {}),
            ...(hasVibrato ? { hasVibrato: true } : {}),
            ...(vel !== undefined ? { vel } : {})
          });
        }
      }
    }

    // Match any W/H/Q/E/S rhythm markers to the nearest tab note columns within +-2 cols,
    // merging tied "+Dur" continuation markers whose tied "(n)" note wasn't re-plucked.
    if (rhythmAnchors.length > 0 && events.length > 0) {
      let lastMatchedCol = -1;
      for (const mk of rhythmAnchors) {
        let bestDist = 3;
        let matchedCol = -1;
        for (const ev of events) {
          const d = Math.abs(ev.col - mk.col);
          if (d < bestDist) {
            bestDist = d;
            matchedCol = ev.col;
          }
        }
        if (matchedCol !== -1) {
          if (mk.tied && matchedCol === lastMatchedCol) {
            for (const ev of events) {
              if (ev.col === lastMatchedCol) ev.durBeats = (ev.durBeats || 0) + mk.beats;
            }
          } else {
            for (const ev of events) {
              if (ev.col === matchedCol) ev.durBeats = mk.beats;
            }
            lastMatchedCol = matchedCol;
          }
        } else if (mk.tied && lastMatchedCol !== -1) {
          for (const ev of events) {
            if (ev.col === lastMatchedCol) ev.durBeats = (ev.durBeats || 0) + mk.beats;
          }
        }
      }
    }

    // Auto-build instrument regions if sequential song-form blocks changed tone (e.g. Intro Clean -> Chorus Distortion)
    const parsedOut: ParsedTab = {
      isChordSheet: false,
      stringCount: strCount,
      lines: combinedLines,
      chordRulerText: combinedChordLine.trim() ? combinedChordLine : '',
      totalCols,
      barCols,
      events,
      lyricMap: [],
      tuningMidi,
      tuningLabels,
      detectedTuningId,
      blocksFound: subset.length,
      detectedBpm,
      detectedTitle: meta.title,
      detectedArtist: meta.artist,
      timeSigNum,
      timeSigDen,
      detectedCapo: capoFret || undefined,
      isShuffle: isShuffle || undefined,
      recommendedRightHand:
        strCount === 4
          ? 'fingerstyle'
          : mentionsFingerstyle
            ? 'fingerstyle'
            : undefined,
      recommendedTone:
        strCount === 4
          ? 'bass'
          : defaultGlobalInstrument !== 'acoustic'
            ? defaultGlobalInstrument
            : undefined
    };

    const toneChanges = subset.filter((b) => b.trackHint.isToneSection);
    if (toneChanges.length > 0 && subset.length >= 2) {
      const tmQuick = buildTimingMap(parsedOut, {
        mode: 'auto',
        colsPerBeat: 4,
        maxGapBeats: 9,
        beatsPerBar: timeSigDen === 8 ? Math.max(2, timeSigNum / 2) : timeSigNum
      });
      const autoRegs: TabRegion[] = [];
      let colorCounter = 0;
      subset.forEach((blk, idx) => {
        if (!blk.trackHint.isToneSection) return;
        const c0 = Math.min(totalCols, blockStartCols[idx]);
        const c1 = Math.min(totalCols, blockEndCols[idx]);
        const b0 = Number(tmQuick.colBeat[c0].toFixed(2));
        const b1 = Number(tmQuick.colBeat[c1].toFixed(2));
        if (b1 > b0 + 0.25) {
          const prevReg = autoRegs[autoRegs.length - 1];
          if (
            prevReg &&
            prevReg.instrument === blk.trackHint.instrument &&
            Math.abs(prevReg.endBeat - b0) < 0.5
          ) {
            prevReg.endBeat = b1;
          } else {
            autoRegs.push({
              id: `auto_reg_${idx}`,
              startBeat: b0,
              endBeat: b1,
              instrument: blk.trackHint.instrument,
              colorIdx: colorCounter++
            });
          }
        }
      });
      if (autoRegs.length > 0) {
        parsedOut.autoRegions = autoRegs;
        if (autoRegs[0].instrument) parsedOut.recommendedTone = autoRegs[0].instrument;
      }
    }

    return parsedOut;
  };

  // Case 1: Pure ASCII Tab (Single Track OR Multi-Track Songsterr-style Arrangement)
  if (playableTabBlocks.length > 0 && nonTabStandaloneChordLines === 0) {
    // Group blocks by explicit multi-instrument trackKey
    const trackOrder: string[] = [];
    const trackMap = new Map<string, FoundTabBlock[]>();
    for (const blk of playableTabBlocks) {
      const key = blk.trackHint.trackKey;
      if (!trackMap.has(key)) {
        trackOrder.push(key);
        trackMap.set(key, []);
      }
      trackMap.get(key)!.push(blk);
    }

    // If a single-guitar tab only printed a header like "Gtr I" above block 0 (leaving the rest as "main_6"),
    // keep the entire song unified in one continuous guitar track instead of splitting block 0 off!
    const explicit6Keys = trackOrder.filter(
      (k) => k !== 'main_6' && trackMap.get(k)!.some((b) => b.stringCount === 6 && b.trackHint.isExplicitTrack)
    );
    if (explicit6Keys.length === 1 && trackMap.has('main_6')) {
      const targetKey = explicit6Keys[0];
      const merged = [...trackMap.get(targetKey)!, ...trackMap.get('main_6')!].sort(
        (a, b) => a.startIdx - b.startIdx
      );
      trackMap.set(targetKey, merged);
      trackMap.delete('main_6');
      const mainIdx = trackOrder.indexOf('main_6');
      if (mainIdx !== -1) trackOrder.splice(mainIdx, 1);
    }

    const explicitTrackCount = trackOrder.filter((k) =>
      trackMap.get(k)!.some((b) => b.trackHint.isExplicitTrack)
    ).length;
    const hasBassOrDistinctInst = trackOrder.some((k) =>
      trackMap.get(k)!.some(
        (b) => b.stringCount === 4 || ['piano', 'epiano', 'harp', 'saxophone', 'strings', 'bass'].includes(b.trackHint.instrument)
      )
    );
    const hasMultipleTracks =
      trackOrder.length >= 2 && (explicitTrackCount >= 2 || hasBassOrDistinctInst);

    if (!hasMultipleTracks) {
      const single = parseTabBlockSubset(playableTabBlocks);
      const topHint = playableTabBlocks[0]?.trackHint;
      if (topHint?.isExplicitTrack && !single.recommendedTone) {
        single.recommendedTone = topHint.instrument;
      }
      return single;
    }

    // Build Songsterr-style multi-track stack
    const tracks: TabTrack[] = trackOrder.map((key, idx) => {
      const blks = trackMap.get(key)!;
      const hint = blks[0].trackHint;
      const parsedTrack = parseTabBlockSubset(blks);
      return {
        id: `trk_${idx}_${key}`,
        name: hint.trackName || (blks[0].stringCount === 4 ? 'Bass' : `Guitar ${idx + 1}`),
        instrument: parsedTrack.recommendedTone ?? hint.instrument,
        isBass: blks[0].stringCount === 4,
        rightHand: hint.rightHand ?? parsedTrack.recommendedRightHand,
        muted: false,
        solo: false,
        volume: blks[0].stringCount === 4 ? 0.9 : 0.85,
        parsed: parsedTrack
      };
    });

    // Pick primary track: first 6-string track if available (prefer Lead/Acoustic), else track 0
    const primaryTrack =
      tracks.find((t) => !t.isBass && /\b(?:lead|solo|melody)\b/i.test(t.name)) ||
      tracks.find((t) => !t.isBass) ||
      tracks[0];

    return {
      ...primaryTrack.parsed,
      recommendedTone: primaryTrack.instrument,
      recommendedRightHand: primaryTrack.rightHand ?? primaryTrack.parsed.recommendedRightHand,
      tracks
    };
  }

  // Case 2: Pure Chord Sheet OR Voicing Diagram Legend + Chord Sheet
  if (playableTabBlocks.length === 0 && nonTabChordLineCount > 0) {
    const chordOnlyText = rawLines
      .filter((_, idx) => !tabLineMask[idx])
      .join('\n');
    const chordData = parseChordSheetToData(
      chordOnlyText,
      chordStyle,
      headerTuning,
      Object.keys(mergedCustomVoicings).length > 0 ? mergedCustomVoicings : undefined,
      timeSigNum
    );
    if (chordData) {
      chordData.detectedBpm = detectedBpm;
      chordData.detectedTitle = meta.title;
      chordData.detectedArtist = meta.artist;
      chordData.timeSigNum = timeSigNum;
      chordData.timeSigDen = timeSigDen;
      chordData.detectedCapo = capoFret || undefined;
      if (mentionsFingerstyle) chordData.recommendedRightHand = 'fingerstyle';
      return chordData;
    }
  }

  // Case 3: Mixed Playable Tab Blocks AND Chord-Over-Lyrics Sections in one listing!
  if (playableTabBlocks.length > 0 && nonTabStandaloneChordLines > 0) {
    type Segment =
      | { kind: 'tab'; block: FoundTabBlock }
      | { kind: 'chords'; text: string };
    const segments: Segment[] = [];
    const blockByStart = new Map(playableTabBlocks.map((b) => [b.startIdx, b]));
    let textBuf: string[] = [];

    for (let idx = 0; idx < rawLines.length; idx++) {
      const blk = blockByStart.get(idx);
      if (blk) {
        if (textBuf.some((l) => isChordLine(l))) {
          segments.push({ kind: 'chords', text: textBuf.join('\n') });
        }
        textBuf = [];
        segments.push({ kind: 'tab', block: blk });
        idx = blk.endIdx - 1;
      } else if (!tabLineMask[idx]) {
        textBuf.push(rawLines[idx]);
      }
    }
    if (textBuf.some((l) => isChordLine(l))) {
      segments.push({ kind: 'chords', text: textBuf.join('\n') });
    }

    const stitchedLines = ['', '', '', '', '', ''];
    let stitchedRuler = '';
    const stitchedBars: number[] = [];
    const stitchedEvents: TabEvent[] = [];
    const stitchedLyrics: LyricCue[] = [];
    const stitchedChordEntries: ChordEntry[] = [];
    let colOffset = 0;
    let beatOffset = 0;
    let activeTuningMidi = headerTuning ? [...headerTuning.midi] : [...STANDARD_TUNING_MIDI];
    let activeTuningLabels = headerTuning ? [...headerTuning.labels] : [...STANDARD_LABELS];
    let detectedTuningId = headerTuning?.id;

    for (const seg of segments) {
      if (seg.kind === 'tab') {
        const parsedSeg = parseTabBlockSubset([seg.block]);
        // Normalize 4-string bass snippet cleanly onto bottom 4 strings if mixed inside 6-string sheet
        const paddedSegLines =
          parsedSeg.lines.length === 4
            ? [
                '-'.repeat(parsedSeg.totalCols),
                '-'.repeat(parsedSeg.totalCols),
                ...parsedSeg.lines
              ]
            : parsedSeg.lines;
        if (parsedSeg.lines.length === 6) {
          activeTuningMidi = parsedSeg.tuningMidi;
          activeTuningLabels = parsedSeg.tuningLabels;
          detectedTuningId = parsedSeg.detectedTuningId;
        }

        const tm = buildTimingMap(parsedSeg, {
          mode: 'auto',
          colsPerBeat: 4,
          maxGapBeats: 4,
          beatsPerBar: timeSigDen === 8 ? Math.max(2, timeSigNum / 2) : timeSigNum,
          trimStartGaps: true
        });

        for (let s = 0; s < 6; s++) stitchedLines[s] += paddedSegLines[s];
        const segRuler = parsedSeg.chordRulerText
          ? parsedSeg.chordRulerText.slice(0, parsedSeg.totalCols).padEnd(parsedSeg.totalCols, ' ')
          : '[Tab]'.slice(0, parsedSeg.totalCols).padEnd(parsedSeg.totalCols, ' ');
        stitchedRuler += segRuler;
        parsedSeg.barCols.forEach((bc) => stitchedBars.push(colOffset + bc));
        tm.events.forEach((ev) => {
          stitchedEvents.push({
            ...ev,
            stringIdx: parsedSeg.lines.length === 4 ? ev.stringIdx + 2 : ev.stringIdx,
            col: colOffset + ev.col,
            beat: beatOffset + ev.beat
          });
        });

        colOffset += parsedSeg.totalCols;
        beatOffset += tm.totalBeats;
      } else {
        const chordSeg = parseChordSheetToData(
          seg.text,
          chordStyle,
          headerTuning,
          Object.keys(mergedCustomVoicings).length > 0 ? mergedCustomVoicings : undefined,
          timeSigNum
        );
        if (!chordSeg) continue;
        for (let s = 0; s < 6; s++) stitchedLines[s] += chordSeg.lines[s];
        stitchedRuler += chordSeg.chordRulerText.slice(0, chordSeg.totalCols).padEnd(chordSeg.totalCols, ' ');
        chordSeg.barCols.forEach((bc) => stitchedBars.push(colOffset + bc));
        chordSeg.events.forEach((ev) => {
          stitchedEvents.push({
            ...ev,
            col: colOffset + ev.col,
            beat: beatOffset + (ev.beat ?? 0)
          });
        });
        chordSeg.lyricMap.forEach((ly) =>
          stitchedLyrics.push({ beat: beatOffset + ly.beat, text: ly.text })
        );
        (chordSeg.chordEntries || []).forEach((ce) =>
          stitchedChordEntries.push({ ...ce, beat: beatOffset + ce.beat })
        );

        colOffset += chordSeg.totalCols;
        beatOffset += chordSeg.totalBeats || 0;
      }
    }

    if (stitchedEvents.length > 0) {
      return {
        isChordSheet: true,
        stringCount: 6,
        lines: stitchedLines,
        chordRulerText: stitchedRuler,
        totalCols: colOffset,
        barCols: stitchedBars,
        events: stitchedEvents,
        chordEntries: stitchedChordEntries,
        lyricMap: stitchedLyrics,
        tuningMidi: activeTuningMidi,
        tuningLabels: activeTuningLabels,
        detectedTuningId,
        blocksFound: segments.length,
        detectedBpm,
        detectedTitle: meta.title,
        detectedArtist: meta.artist,
        timeSigNum,
        timeSigDen,
        detectedCapo: capoFret || undefined,
        totalBeats: beatOffset,
        recommendedRightHand:
          chordStyle === 'pickArpeggio' || chordStyle === 'pickWaltz' ? 'fingerstyle' : 'pick'
      };
    }
  }

  // Fallback: chord sheet scan on full text
  const chordData = parseChordSheetToData(
    cleaned,
    chordStyle,
    headerTuning,
    mergedCustomVoicings,
    timeSigNum
  );
  if (chordData) {
    chordData.detectedBpm = detectedBpm;
    chordData.detectedTitle = meta.title;
    chordData.detectedArtist = meta.artist;
    chordData.timeSigNum = timeSigNum;
    chordData.timeSigDen = timeSigDen;
    chordData.detectedCapo = capoFret || undefined;
    if (mentionsFingerstyle) chordData.recommendedRightHand = 'fingerstyle';
    return chordData;
  }

  return null;
}

/**
 * Computes per-column musical time weights so ASCII notation padding
 * (e.g. 2nd digit of fret `12`, inline `h`/`p`/`b`/`r`/`~`/`(`,`)`)
 * does not stretch beats unevenly relative to single-digit notes.
 */
function buildMusicalColWeights(parsed: ParsedTab): Float64Array {
  const { totalCols, lines, events } = parsed;
  const weights = new Float64Array(totalCols + 1).fill(1.0);
  const noteCols = new Set(events.map((e) => e.col));

  for (let c = 0; c < totalCols; c++) {
    if (noteCols.has(c)) {
      weights[c] = 1.0;
      continue;
    }
    let hasDashOrPipe = false;
    let hasSyntaxOnly = false;
    for (let s = 0; s < lines.length; s++) {
      const ch = lines[s][c] || '-';
      if (ch === '-' || ch === '|' || ch === ':') {
        hasDashOrPipe = true;
      } else if (
        (ch >= '0' && ch <= '9') || // 2nd digit of a 2-digit fret (not a note start col)
        ch === 'h' ||
        ch === 'H' ||
        ch === 'p' ||
        ch === 'P' ||
        ch === 'b' ||
        ch === 'B' ||
        ch === 'r' ||
        ch === 'R' ||
        ch === 's' ||
        ch === 'S' ||
        ch === '=' ||
        ch === '^' ||
        ch === '~' ||
        ch === '(' ||
        ch === ')' ||
        ch === '[' ||
        ch === ']' ||
        ch === '<' ||
        ch === '>' ||
        ch === '*' ||
        ch === 'o' ||
        ch === 'w' ||
        ch === 'W'
      ) {
        hasSyntaxOnly = true;
      }
    }
    if (hasSyntaxOnly && !hasDashOrPipe) {
      weights[c] = 0.16;
    } else if (hasSyntaxOnly) {
      // Mixed syntax on one string and '-' on other strings (very common for `12h14`): lightly compress
      weights[c] = 0.35;
    }
  }
  return weights;
}

export function buildTimingMap(
  parsed: ParsedTab,
  options: {
    mode: SpacingMode;
    colsPerBeat: number;
    maxGapBeats: number;
    beatsPerBar?: number;
    trimStartGaps?: boolean;
  }
): TimingMap {
  const { totalCols, barCols, events } = parsed;

  if (parsed.isChordSheet) {
    const colBeat = new Float64Array(totalCols + 1);
    const cpb = 4;
    const timedEvents = events.map((ev) => ({
      ...ev,
      beat: ev.beat ?? Math.max(0, (ev.col - 1) / cpb)
    }));

    const byCol = new Map<number, (TabEvent & { beat: number })[]>();
    for (const ev of timedEvents) {
      if (!byCol.has(ev.col)) byCol.set(ev.col, []);
      byCol.get(ev.col)!.push(ev);
    }
    const sortedCols = [...byCol.keys()].sort((a, b) => a - b);

    const anchors: { col: number; beat: number }[] = [{ col: 0, beat: 0 }];
    for (const c of sortedCols) {
      const b = byCol.get(c)![0].beat;
      const last = anchors[anchors.length - 1];
      if (c > last.col && b >= last.beat) {
        anchors.push({ col: c, beat: b });
      }
    }
    const totalB = parsed.totalBeats || (anchors[anchors.length - 1]?.beat ?? 4) + 1;
    if (totalCols > anchors[anchors.length - 1].col) {
      anchors.push({ col: totalCols, beat: totalB });
    }
    let aIdx = 0;
    for (let c = 0; c <= totalCols; c++) {
      while (aIdx + 1 < anchors.length - 1 && c > anchors[aIdx + 1].col) {
        aIdx++;
      }
      const a0 = anchors[aIdx];
      const a1 = anchors[aIdx + 1];
      if (!a1 || a1.col === a0.col) {
        colBeat[c] = a0.beat;
      } else {
        const t = (c - a0.col) / (a1.col - a0.col);
        colBeat[c] = a0.beat + t * (a1.beat - a0.beat);
      }
    }

    const slices: TimeSlice[] = sortedCols.map((c) => ({
      col: c,
      beat: byCol.get(c)![0].beat,
      notes: byCol.get(c)!
    }));

    return {
      colBeat,
      events: timedEvents,
      slices,
      totalBeats: parsed.totalBeats || 4
    };
  }

  const defaultBeatsPerBar =
    parsed.timeSigDen === 8
      ? Math.max(2, (parsed.timeSigNum || 6) / 2)
      : parsed.timeSigNum || 4;
  const {
    mode,
    colsPerBeat,
    maxGapBeats,
    beatsPerBar = defaultBeatsPerBar,
    trimStartGaps = false
  } = options;
  const rawColBeat = new Float64Array(totalCols + 1);
  const colWeights = buildMusicalColWeights(parsed);

  let fallbackCpb = colsPerBeat;
  if (mode === 'auto' && events.length > 2) {
    const colEvents = new Map<number, TabEvent[]>();
    for (const ev of events) {
      if (!colEvents.has(ev.col)) colEvents.set(ev.col, []);
      colEvents.get(ev.col)!.push(ev);
    }
    const uniqueCols = [...colEvents.keys()].sort((a, b) => a - b);
    const rhythmicDeltas: number[] = [];
    for (let i = 1; i < uniqueCols.length; i++) {
      const cPrev = uniqueCols[i - 1];
      const cCur = uniqueCols[i];
      let weightedD = 0;
      for (let c = cPrev; c < cCur; c++) weightedD += colWeights[c];
      const curEvs = colEvents.get(cCur)!;
      const isTightLegato =
        cCur - cPrev <= 3 &&
        curEvs.every(
          (e) =>
            e.tech === 'hammer' ||
            e.tech === 'pull' ||
            e.tech === 'tap' ||
            e.tech === 'slideUp' ||
            e.tech === 'slideDown'
        );
      if (!isTightLegato && weightedD > 0.2 && weightedD <= 20) rhythmicDeltas.push(weightedD);
    }
    if (rhythmicDeltas.length) {
      rhythmicDeltas.sort((a, b) => a - b);
      const q30 = rhythmicDeltas[Math.floor(rhythmicDeltas.length * 0.30)];
      const q60 = rhythmicDeltas[Math.floor(rhythmicDeltas.length * 0.60)];
      const med = rhythmicDeltas[Math.floor(rhythmicDeltas.length * 0.50)];
      // Use both the denser (q30) and median spacing so sparse chord intros don't crawl
      // and tight 16th-note runs don't play 2x too fast.
      if (med <= 2.4) {
        // Dense 16th-like or tightly packed 8th-note tab: 2 cols ≈ half-beat (4 cols/beat)
        fallbackCpb = 4;
      } else if (q30 <= 2.3 && q60 <= 4.5) {
        // Classic UG spacing: 2 cols = 8th, 4 cols = quarter -> 4 cols/beat
        fallbackCpb = 4;
      } else if (q30 <= 3.3 && q60 <= 7.0) {
        // Medium-wide spacing: roughly 5–6 cols/beat
        fallbackCpb = Math.max(4.5, Math.min(6.2, (q30 + q60) * 0.95));
      } else if (med <= 6.5) {
        fallbackCpb = Math.max(4.0, Math.min(6.5, med));
      } else {
        // Very wide spaced chord/ballad tab (e.g. 8–14 dashes between chord hits)
        fallbackCpb = Math.max(4.5, Math.min(8.0, med * 0.72));
      }
    }
  }

  // Build barline segments when bars exist
  const segments: { start: number; end: number; isFullBar: boolean }[] = [];
  if (barCols.length >= 2) {
    if (barCols[0] > 0) segments.push({ start: 0, end: barCols[0], isFullBar: barCols[0] >= 8 });
    for (let i = 0; i < barCols.length - 1; i++) {
      const w = barCols[i + 1] - barCols[i];
      // Preserve zero/1-col double-barline gaps (`||`, `||o`, `o||`, `:|`) as non-full segments
      // so every column in rawColBeat gets assigned monotonically instead of defaulting to 0.
      if (w <= 1) {
        segments.push({ start: barCols[i], end: barCols[i + 1], isFullBar: false });
        continue;
      }
      segments.push({ start: barCols[i], end: barCols[i + 1], isFullBar: w >= 6 });
    }
    if (barCols[barCols.length - 1] < totalCols) {
      const tailW = totalCols - barCols[barCols.length - 1];
      segments.push({
        start: barCols[barCols.length - 1],
        end: totalCols,
        isFullBar: tailW >= 8
      });
    }
  }

  const fullSegs = segments.filter((s) => s.isFullBar);
  const fullWidths = fullSegs.map((s) => s.end - s.start).sort((a, b) => a - b);
  const medianBarW = fullWidths.length
    ? fullWidths[Math.floor(fullWidths.length / 2)]
    : fallbackCpb * beatsPerBar;

  // Detect unbarred multi-bar UG-style ASCII lines (e.g. 60-90 cols with only outer '|' pipes
  // and 10+ note slices packed inside a single line). Those span multiple bars, NOT 1 bar!
  const fullSliceCounts = fullSegs
    .map((s) => {
      const cols = new Set<number>();
      for (const ev of events) {
        if (ev.col >= s.start && ev.col < s.end) cols.add(ev.col);
      }
      return cols.size;
    })
    .sort((a, b) => a - b);
  const medianSlicesPerBar = fullSliceCounts.length
    ? fullSliceCounts[Math.floor(fullSliceCounts.length / 2)]
    : 0;
  const hasRealInternalBars =
    fullSegs.length > Math.max(2, Math.round(parsed.blocksFound * 1.45)) ||
    (medianBarW <= 42 && medianSlicesPerBar <= 10);

  // Support wide Guitar Pro / Songsterr ASCII bars only when segments truly represent single bars
  const useBarAligned =
    mode === 'auto' &&
    fullSegs.length >= 2 &&
    medianBarW <= 96 &&
    (medianBarW <= 42 || (hasRealInternalBars && medianSlicesPerBar <= 14));

  if (useBarAligned) {
    const medianCpb = Math.max(0.5, medianBarW / beatsPerBar);
    let currentBeat = 0;

    for (const seg of segments) {
      const segRawW = seg.end - seg.start;
      // Double barlines / repeat markers (`||`, `||o`, `:|`): pin cleanly to currentBeat
      if (segRawW <= 1) {
        for (let c = seg.start; c <= seg.end; c++) rawColBeat[c] = currentBeat;
        continue;
      }

      const segEvents = events.filter((e) => e.col >= seg.start && e.col < seg.end);
      const hasNotes = segEvents.length > 0;

      if (!hasNotes && (segRawW <= 4 || (trimStartGaps && seg.start === 0))) {
        for (let c = seg.start; c <= seg.end; c++) rawColBeat[c] = currentBeat;
        continue;
      }

      const firstEvCol = hasNotes ? Math.min(...segEvents.map((e) => e.col)) : seg.start;
      const firstOffset = firstEvCol - seg.start;
      const padCap = Math.max(2, Math.min(4, Math.floor(segRawW / (beatsPerBar * 3))));
      const isPipePadding = hasNotes && firstOffset >= 1 && firstOffset <= padCap;
      const effectiveStart = trimStartGaps && hasNotes
        ? firstEvCol
        : isPipePadding
          ? firstEvCol
          : hasNotes
            ? seg.start + 1
            : seg.start;

      for (let c = seg.start; c < effectiveStart; c++) {
        rawColBeat[c] = currentBeat;
      }

      // Check if explicit rhythm markers (W H Q E S) exist on notes in this bar
      const segUniqueCols = new Set(segEvents.map((e) => e.col)).size;
      const barColsWithDur = [...new Set(segEvents.filter((e) => e.durBeats).map((e) => e.col))].sort(
        (a, b) => a - b
      );
      const durCoverage = segUniqueCols > 0 ? barColsWithDur.length / segUniqueCols : 0;
      if (barColsWithDur.length >= 2 && durCoverage >= 0.55) {
        const anchors: { col: number; beatOffset: number }[] = [];
        let acc = 0;
        for (const c of barColsWithDur) {
          const ev = segEvents.find((e) => e.col === c && e.durBeats)!;
          anchors.push({ col: c, beatOffset: acc });
          acc += ev.durBeats!;
        }
        // Honor genuine meter changes (e.g. a 5/4, 3/4, or 2/4 bar inside a 4/4 Guitar Pro tab)
        // when the explicit rhythm durations cleanly sum to a musical beat count (within ±0.05..20).
        const roundedAcc = Math.round(acc * 2) / 2;
        const looksRealMeter =
          acc >= 1.5 &&
          acc <= 12 &&
          Math.abs(acc - roundedAcc) <= 0.15;
        const totalBarDur = looksRealMeter
          ? acc
          : seg.isFullBar
            ? beatsPerBar
            : Math.max(0.5, acc);
        const scale = acc > 0 ? totalBarDur / acc : 1;
        anchors.unshift({ col: effectiveStart, beatOffset: 0 });
        anchors.push({ col: seg.end, beatOffset: acc });

        let aIdx = 0;
        for (let c = effectiveStart; c <= seg.end; c++) {
          while (aIdx + 1 < anchors.length - 1 && c > anchors[aIdx + 1].col) aIdx++;
          const a0 = anchors[aIdx];
          const a1 = anchors[aIdx + 1];
          const t = a1.col > a0.col ? (c - a0.col) / (a1.col - a0.col) : 0;
          rawColBeat[c] = currentBeat + (a0.beatOffset + t * (a1.beatOffset - a0.beatOffset)) * scale;
        }
        currentBeat += totalBarDur;
        continue;
      }

      // Otherwise use weighted musical column spacing inside the bar
      let totalSegWeight = 0;
      for (let c = effectiveStart; c < seg.end; c++) {
        totalSegWeight += colWeights[c];
      }
      totalSegWeight = Math.max(1, totalSegWeight);

      const segSlicesCount = segUniqueCols;
      const looksUnbarredMultiBar =
        segRawW >= 44 && (segRawW >= medianBarW * 1.75 || segSlicesCount >= beatsPerBar * 2.5);
      let segBeats =
        seg.isFullBar && hasNotes && !looksUnbarredMultiBar
          ? beatsPerBar
          : totalSegWeight / medianCpb;
      if (!hasNotes && maxGapBeats < 9 && segBeats > maxGapBeats) segBeats = maxGapBeats;

      let cumW = 0;
      for (let c = effectiveStart; c <= seg.end; c++) {
        rawColBeat[c] = currentBeat + (cumW / totalSegWeight) * segBeats;
        if (c < seg.end) cumW += colWeights[c];
      }
      currentBeat += segBeats;
    }
  } else {
    const uniqueNoteCols = [...new Set(events.map((e) => e.col))].sort((a, b) => a - b);
    const activeCpb = mode === 'fixed' ? colsPerBeat : fallbackCpb;

    let currentBeat = 0;
    let prevCol = 0;
    let lastMusicalBeats = 1.0;

    for (let idx = 0; idx < uniqueNoteCols.length; idx++) {
      const nc = uniqueNoteCols[idx];
      let effectiveStart = prevCol;

      if (idx === 0 && (trimStartGaps || (mode === 'auto' && nc <= 6))) {
        effectiveStart = nc;
      } else if (trimStartGaps) {
        let lastBarBeforeNc = -1;
        for (const bc of barCols) {
          if (bc > prevCol && bc < nc) lastBarBeforeNc = bc;
        }
        if (lastBarBeforeNc !== -1) {
          const preSpan = Math.max(0, lastBarBeforeNc - prevCol);
          let preBeats = Math.min(lastMusicalBeats, preSpan / activeCpb);
          if (preBeats <= 0) preBeats = lastMusicalBeats;
          if (maxGapBeats < 9 && preBeats > maxGapBeats) preBeats = maxGapBeats;
          for (let c = prevCol; c <= nc; c++) {
            rawColBeat[c] =
              c <= lastBarBeforeNc && preSpan > 0
                ? currentBeat + ((c - prevCol) / preSpan) * preBeats
                : currentBeat + preBeats;
          }
          currentBeat += preBeats;
          prevCol = nc;
          continue;
        }
      }

      let weightedSpan = 0;
      for (let c = effectiveStart; c < nc; c++) weightedSpan += colWeights[c];
      const rawSpan = nc - effectiveStart;

      const ncEvents = events.filter((e) => e.col === nc);
      const isLegatoStep =
        rawSpan > 0 &&
        rawSpan <= 4 &&
        ncEvents.length > 0 &&
        ncEvents.every(
          (e) =>
            e.tech === 'hammer' ||
            e.tech === 'pull' ||
            e.tech === 'tap' ||
            e.tech === 'slideUp' ||
            e.tech === 'slideDown'
        );

      const prevEvents = events.filter((e) => e.col === prevCol && e.durBeats);
      const explicitPrevDur = prevEvents.length > 0 ? prevEvents[0].durBeats : undefined;

      let deltaBeats = explicitPrevDur
        ? explicitPrevDur
        : isLegatoStep
          ? Math.min(0.28, (weightedSpan / activeCpb) * 0.65)
          : weightedSpan / activeCpb;

      const crossesBar = barCols.some((bc) => bc > effectiveStart && bc < nc);
      if (crossesBar && mode === 'auto' && !explicitPrevDur) {
        let firstBarAfterPrev = -1;
        for (const bc of barCols) {
          if (bc > effectiveStart && bc < nc) {
            firstBarAfterPrev = bc;
            break;
          }
        }
        let preBarWeight = 0;
        for (let c = effectiveStart; c < (firstBarAfterPrev !== -1 ? firstBarAfterPrev : nc); c++) {
          preBarWeight += colWeights[c];
        }
        const preBarRawCols = firstBarAfterPrev !== -1 ? firstBarAfterPrev - effectiveStart : rawSpan;
        if (preBarRawCols <= 6 && deltaBeats > Math.max(1.25, lastMusicalBeats * 1.35)) {
          // Short trailing pipe padding: don't insert an awkward multi-beat pause
          deltaBeats = Math.max(0.75, Math.min(1.5, lastMusicalBeats * 1.15));
        } else if (preBarRawCols >= 8) {
          // Genuine drawn ring-out dashes before '|': preserve natural musical hold up to 1 full bar
          const leadInWeight = Math.max(0, weightedSpan - preBarWeight);
          const preBarBeats = Math.min(beatsPerBar, preBarWeight / activeCpb);
          const leadInBeats = Math.min(1.5, leadInWeight / activeCpb);
          deltaBeats = Math.max(lastMusicalBeats, preBarBeats + leadInBeats);
        }
      } else if (!crossesBar && !isLegatoStep && deltaBeats > 0 && deltaBeats <= 2.5) {
        lastMusicalBeats = deltaBeats;
      }
      if (maxGapBeats < 9 && deltaBeats > maxGapBeats) deltaBeats = maxGapBeats;

      let cumW = 0;
      const denomW = Math.max(0.05, weightedSpan);
      for (let c = prevCol; c <= nc; c++) {
        if (c < effectiveStart || rawSpan === 0) {
          rawColBeat[c] = currentBeat;
        } else {
          rawColBeat[c] = currentBeat + (cumW / denomW) * deltaBeats;
          if (c < nc) cumW += colWeights[c];
        }
      }
      currentBeat += deltaBeats;
      prevCol = nc;
    }

    const tailCols = Math.max(0, totalCols - prevCol);
    const tailBeats = Math.min(Math.max(0.75, lastMusicalBeats), tailCols / Math.max(1, activeCpb));
    const tailSpan = Math.max(1, tailCols);
    for (let c = prevCol; c <= totalCols; c++) {
      rawColBeat[c] = currentBeat + ((c - prevCol) / tailSpan) * tailBeats;
    }
  }

  // Guarantee strict non-decreasing monotonicity across every column so binary-search
  // playhead positioning, loop regions, and active-row scrolling can never jump backward.
  for (let c = 1; c <= totalCols; c++) {
    const val = rawColBeat[c];
    if (!Number.isFinite(val) || val < rawColBeat[c - 1]) {
      rawColBeat[c] = rawColBeat[c - 1];
    }
  }

  const byCol = new Map<number, (TabEvent & { beat: number })[]>();
  const timedEvents = events.map((ev) => ({ ...ev, beat: rawColBeat[ev.col] }));
  for (const ev of timedEvents) {
    if (!byCol.has(ev.col)) byCol.set(ev.col, []);
    byCol.get(ev.col)!.push(ev);
  }
  const sortedCols = [...byCol.keys()].sort((a, b) => a - b);
  const slices: TimeSlice[] = sortedCols.map((c) => {
    const notes = byCol.get(c)!;
    if (notes.length >= 3 && !notes[0].strumDir) {
      const sorted = [...notes].sort((a, b) => b.stringIdx - a.stringIdx);
      sorted.forEach((n, idx) => {
        n.strumDir = 'D';
        n.strumOrder = idx;
        n.strumCount = sorted.length;
      });
    }
    return { col: c, beat: rawColBeat[c], notes };
  });

  return {
    colBeat: rawColBeat,
    events: timedEvents,
    slices,
    totalBeats: Math.max(1, rawColBeat[totalCols] + 0.25)
  };
}

// Exact open chord shapes keyed by "stringIdx:fret|..." for instant real-world tab fingering
const EXACT_OPEN_SHAPES: Record<string, Record<number, number>> = {
  '2:2|1:3|0:2': { 2: 1, 1: 3, 0: 2 }, // D major (G2, B3, e2)
  '2:2|1:3|0:1': { 2: 2, 1: 3, 0: 1 }, // Dm (G2, B3, e1)
  '3:2|2:2|1:2': { 3: 1, 2: 2, 1: 3 }, // A major (D2, G2, B2)
  '3:2|2:2|1:1': { 3: 2, 2: 3, 1: 1 }, // Am (D2, G2, B1)
  '4:2|3:2|2:1': { 4: 2, 3: 3, 2: 1 }, // E major (A2, D2, G1)
  '4:2|3:2': { 4: 2, 3: 3 },           // Em (A2, D2)
  '4:3|3:2|1:1': { 4: 3, 3: 2, 1: 1 }, // C major (A3, D2, B1)
  '5:3|4:2|0:3': { 5: 2, 4: 1, 0: 3 }, // G major (E3, A2, e3)
  '5:3|4:2|1:3|0:3': { 5: 2, 4: 1, 1: 3, 0: 4 }, // 4-finger G / Cadd9 variant
  '4:3|3:2|1:3|0:3': { 4: 2, 3: 1, 1: 3, 0: 4 }, // Cadd9 (A3, D2, B3, e3)
  '4:2|3:1|2:2|0:2': { 4: 2, 3: 1, 2: 3, 0: 4 }, // B7 (A2, D1, G2, e2)
  '3:3|2:2|1:1': { 3: 3, 2: 2, 1: 1 }  // Fmaj7 (D3, G2, B1)
};

export function solveFingering(
  slices: TimeSlice[],
  tuningMidi: number[] = STANDARD_TUNING_MIDI
): SolvedSlice[] {
  let handBaseFret = 1;
  const isFourStringBass = tuningMidi.length === 4;

  return slices.map((slice, sliceIdx) => {
    const firstWithVoicing = slice.notes.find((n) => n.chordVoicing);
    if (firstWithVoicing && firstWithVoicing.chordVoicing) {
      const v = firstWithVoicing.chordVoicing;
      const shapeNotes: TabEvent[] = [];
      const assignments: FingerAssignment[] = [];
      let minFret = 99;

      for (let s = 0; s < 6; s++) {
        const fVal = v.f[5 - s];
        const fin = v.fin[5 - s];
        if (fVal >= 0) {
          const nObj: TabEvent = {
            col: slice.col,
            stringIdx: s,
            fret: fVal,
            tech: 'pick',
            midi: (tuningMidi[s] ?? STANDARD_TUNING_MIDI[s]) + fVal
          };
          shapeNotes.push(nObj);
          if (fVal > 0 && fin > 0) {
            minFret = Math.min(minFret, fVal);
            assignments.push({ note: nObj, finger: fin, barre: false });
          }
        }
      }

      for (let fingerId = 1; fingerId <= 4; fingerId++) {
        const sameF = assignments.filter((a) => a.finger === fingerId);
        if (sameF.length >= 2) {
          const f0 = sameF[0].note.fret;
          if (sameF.every((a) => a.note.fret === f0)) {
            sameF.forEach((a) => (a.barre = true));
          }
        }
      }

      handBaseFret = minFret < 99 ? minFret : 1;
      return {
        ...slice,
        chordName: firstWithVoicing.chordName,
        handBaseFret,
        isBarre: assignments.some((a) => a.barre),
        displayNotes: shapeNotes,
        assignments
      };
    }

    const fretted = slice.notes.filter((n) => n.fret > 0 && n.tech !== 'mute');
    if (fretted.length === 0) {
      return {
        ...slice,
        handBaseFret,
        isBarre: false,
        displayNotes: slice.notes,
        assignments: []
      };
    }

    const frets = fretted.map((n) => n.fret);
    const minFret = Math.min(...frets);
    const maxFret = Math.max(...frets);

    // 1. Check exact open-chord pattern dictionary for 6-string guitar chords
    if (!isFourStringBass) {
      const shapeKey = [...fretted]
        .sort((a, b) => b.stringIdx - a.stringIdx)
        .map((n) => `${n.stringIdx}:${n.fret}`)
        .join('|');
      const exactShape = EXACT_OPEN_SHAPES[shapeKey];
      if (exactShape) {
        handBaseFret = 1;
        const assignments: FingerAssignment[] = fretted.map((note) => ({
          note,
          finger: exactShape[note.stringIdx] || 1,
          barre: false
        }));
        return {
          ...slice,
          handBaseFret,
          isBarre: false,
          displayNotes: slice.notes,
          assignments
        };
      }
    }

    // 2. Rolling 6-slice lookahead for natural position stability
    const lookaheadFrets: number[] = [];
    for (let k = sliceIdx; k < Math.min(slices.length, sliceIdx + 6); k++) {
      for (const n of slices[k].notes) {
        if (n.fret > 0 && n.tech !== 'mute') lookaheadFrets.push(n.fret);
      }
    }
    const winMin = lookaheadFrets.length ? Math.min(...lookaheadFrets) : minFret;
    const winMax = lookaheadFrets.length ? Math.max(...lookaheadFrets) : maxFret;
    const hasOpenNearby = slices
      .slice(sliceIdx, Math.min(slices.length, sliceIdx + 4))
      .some((sl) => sl.notes.some((n) => n.fret === 0));

    if (minFret < handBaseFret || maxFret > handBaseFret + 3) {
      if (fretted.length >= 2) {
        if (maxFret <= 4 && (minFret <= 2 || hasOpenNearby)) {
          handBaseFret = 1;
        } else {
          handBaseFret = Math.max(1, minFret);
        }
      } else {
        if (maxFret <= 4 && (winMin === 1 || (hasOpenNearby && winMax <= 4))) {
          handBaseFret = 1;
        } else if (winMax - minFret <= 3 && winMin <= minFret && minFret - winMin <= 2) {
          handBaseFret = Math.max(1, Math.min(minFret, winMin));
        } else {
          handBaseFret = Math.max(1, Math.min(minFret, Math.max(1, maxFret - 3)));
        }
      }
    } else if (handBaseFret > 1 && maxFret <= 4 && winMin <= 1) {
      handBaseFret = 1;
    } else if (fretted.length >= 2 && minFret > handBaseFret && maxFret - handBaseFret >= 3) {
      handBaseFret = Math.max(1, minFret);
    }

    // 3. Accurate Barre vs Stacked-Fingers Detection
    const onMin = fretted.filter((n) => n.fret === minFret);
    const minStrIdx = onMin.length ? Math.min(...onMin.map((n) => n.stringIdx)) : 0;
    const maxStrIdx = onMin.length ? Math.max(...onMin.map((n) => n.stringIdx)) : 0;
    const spanOnMin = maxStrIdx - minStrIdx;
    const needsBarre =
      !isFourStringBass &&
      onMin.length >= 2 &&
      maxFret > minFret &&
      (fretted.length > 4 ||
        spanOnMin >= 3 ||
        (minFret === 1 && spanOnMin === 1 && minStrIdx <= 1 && fretted.length <= 3));

    const sorted = [...fretted].sort((a, b) => a.fret - b.fret || b.stringIdx - a.stringIdx);
    const usedFingers = new Set<number>();
    const assignments: FingerAssignment[] = [];

    for (const note of sorted) {
      if (needsBarre && note.fret === minFret) {
        assignments.push({ note, finger: 1, barre: true });
        usedFingers.add(1);
        continue;
      }
      let ideal = Math.min(4, Math.max(1, note.fret - handBaseFret + 1));
      if (usedFingers.has(ideal)) {
        const preferUp = note.fret > handBaseFret;
        const order = preferUp
          ? [ideal + 1, ideal - 1, ideal + 2, ideal - 2, ideal + 3, ideal - 3]
          : [ideal - 1, ideal + 1, ideal - 2, ideal + 2, ideal - 3, ideal + 3];
        const candidate = order.find((f) => f >= 1 && f <= 4 && !usedFingers.has(f));
        if (candidate !== undefined) ideal = candidate;
      }
      usedFingers.add(ideal);
      assignments.push({ note, finger: ideal, barre: false });
    }

    return {
      ...slice,
      handBaseFret,
      isBarre: needsBarre,
      displayNotes: slice.notes,
      assignments
    };
  });
}

import {
  BASS_STANDARD_LABELS,
  BASS_STANDARD_MIDI,
  buildTimingMap,
  getChordVoicing,
  STANDARD_LABELS,
  STANDARD_TUNING_MIDI
} from './tabParser';
import {
  NoteTech,
  ParsedTab,
  RightHandStyle,
  TabEvent,
  TabTrack,
  TonePreset
} from '../types/guitar';

export interface EditableNote {
  fret: number;
  isMute?: boolean;
  tech: NoteTech;
  bendSemitones?: number;
  bendRelease?: boolean;
  trillFret?: number;
  whammySemitones?: number;
  hasVibrato?: boolean;
  isGhost?: boolean;
}

export interface EditableStep {
  id: string;
  durBeats: number;
  chordName?: string;
  notes: Record<number, EditableNote>;
}

export interface EditableBar {
  id: string;
  label?: string;
  steps: EditableStep[];
}

export interface EditableTrack {
  id: string;
  name: string;
  instrument: TonePreset;
  stringCount: 6 | 4;
  tuningMidi: number[];
  tuningLabels: string[];
  rightHand: RightHandStyle;
  muted?: boolean;
  solo?: boolean;
  volume?: number;
  bars: EditableBar[];
}

export interface EditableScore {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  capo: number;
  timeSigNum: number;
  timeSigDen: number;
  tracks: EditableTrack[];
  updatedAt: number;
}

export const DURATION_OPTIONS: { code: string; label: string; beats: number }[] = [
  { code: 'W', label: 'Whole (4)', beats: 4 },
  { code: 'H', label: 'Half (2)', beats: 2 },
  { code: 'Q.', label: 'Dotted Q (1.5)', beats: 1.5 },
  { code: 'Q', label: 'Quarter (1)', beats: 1 },
  { code: 'E', label: 'Eighth (1/2)', beats: 0.5 },
  { code: 'S', label: '16th (1/4)', beats: 0.25 }
];

export const QUICK_CHORD_NAMES = [
  'E', 'Em', 'Em7', 'A', 'Am', 'Am7', 'D', 'Dm', 'D7', 'G', 'G7', 'C', 'Cmaj7', 'F', 'Bm', 'F#m'
];

const SAVED_SONGS_STORAGE_KEY = 'aether-saved-songs-v1';

export function makeEditorId(prefix = 'ed'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function durBeatsToCode(dur: number): string {
  if (dur >= 3.75) return 'W';
  if (dur >= 2.75) return 'H.';
  if (dur >= 1.75) return 'H';
  if (dur >= 1.25) return 'Q.';
  if (dur >= 0.85) return 'Q';
  if (dur >= 0.65) return 'E.';
  if (dur >= 0.35) return 'E';
  return 'S';
}

function quantizeDeltaToBeats(delta: number): number {
  const candidates = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
  let best = 1;
  let bestErr = Infinity;
  for (const c of candidates) {
    const err = Math.abs(delta - c);
    if (err < bestErr) {
      bestErr = err;
      best = c;
    }
  }
  return best;
}

export function formatEditableNoteToken(
  note: EditableNote,
  prevHasLinkToMe?: boolean
): string {
  if (note.isMute) return 'x';
  const fStr = String(note.fret);

  let prefix = '';
  if (prevHasLinkToMe) {
    if (note.tech === 'hammer') prefix = 'h';
    else if (note.tech === 'pull') prefix = 'p';
    else if (note.tech === 'slideUp') prefix = '/';
    else if (note.tech === 'slideDown') prefix = '\\';
    else if (note.tech === 'tap') prefix = 't';
  } else {
    if (note.tech === 'slideFromBelow') prefix = '/';
    else if (note.tech === 'harmonic') prefix = '<';
  }

  let suffix = '';
  if (note.tech === 'bend') {
    const target = note.fret + (note.bendSemitones ?? 2);
    suffix += `b${target}${note.bendRelease ? `r${note.fret}` : ''}`;
  } else if (note.tech === 'preBend') {
    const target = note.fret + (note.bendSemitones ?? 2);
    suffix += `pb${target}${note.bendRelease ? `r${note.fret}` : ''}`;
  } else if (note.tech === 'tremolo') {
    suffix += note.trillFret !== undefined ? `tr${note.trillFret}` : 't';
  } else if (note.tech === 'whammy') {
    suffix += 'w';
  } else if (note.tech === 'harmonic') {
    suffix += '>';
  } else if (note.tech === 'slideUpOut') {
    suffix += '/';
  } else if (note.tech === 'slideDownOut') {
    suffix += '\\';
  } else if (note.tech === 'vibrato') {
    suffix += '~';
  }

  if (note.hasVibrato && note.tech !== 'vibrato') {
    suffix += '~';
  }

  if (note.isGhost) {
    return `${prefix}(${fStr})${suffix}`;
  }
  return `${prefix}${fStr}${suffix}`;
}

export function createBlankBar(timeSigNum = 4, timeSigDen = 4, defaultStepDur?: number): EditableBar {
  const stepDur = defaultStepDur ?? (timeSigDen === 8 ? 0.5 : 1);
  const count =
    timeSigDen === 8
      ? Math.max(2, Math.min(12, timeSigNum))
      : Math.max(2, Math.min(16, Math.round(timeSigNum / stepDur)));
  return {
    id: makeEditorId('bar'),
    steps: Array.from({ length: count }, () => ({
      id: makeEditorId('st'),
      durBeats: stepDur,
      notes: {}
    }))
  };
}

export function createBlankScore(opts?: {
  title?: string;
  artist?: string;
  bpm?: number;
  capo?: number;
  timeSigNum?: number;
  timeSigDen?: number;
  stringCount?: 6 | 4;
  instrument?: TonePreset;
  barsCount?: number;
}): EditableScore {
  const stringCount = opts?.stringCount ?? 6;
  const timeSigNum = opts?.timeSigNum ?? 4;
  const timeSigDen = opts?.timeSigDen ?? 4;
  const barsCount = opts?.barsCount ?? 4;
  const instrument = opts?.instrument ?? (stringCount === 4 ? 'bass' : 'acoustic');

  const track: EditableTrack = {
    id: makeEditorId('trk'),
    name: stringCount === 4 ? 'Bass' : 'Guitar 1',
    instrument,
    stringCount,
    tuningMidi: stringCount === 4 ? [...BASS_STANDARD_MIDI] : [...STANDARD_TUNING_MIDI],
    tuningLabels: stringCount === 4 ? [...BASS_STANDARD_LABELS] : [...STANDARD_LABELS],
    rightHand: instrument === 'nylon' || stringCount === 4 ? 'fingerstyle' : 'pick',
    muted: false,
    solo: false,
    volume: 1,
    bars: Array.from({ length: barsCount }, (_, i) => {
      const b = createBlankBar(timeSigNum, timeSigDen);
      if (i === 0) b.label = 'Intro';
      return b;
    })
  };

  return {
    id: makeEditorId('song'),
    title: opts?.title || 'Untitled Song',
    artist: opts?.artist || '',
    bpm: opts?.bpm ?? 96,
    capo: opts?.capo ?? 0,
    timeSigNum,
    timeSigDen,
    tracks: [track],
    updatedAt: Date.now()
  };
}

export function createEmptyEditableTrack(
  name: string,
  instrument: TonePreset,
  stringCount: 6 | 4,
  barsTemplate: EditableBar[],
  timeSigNum = 4,
  timeSigDen = 4
): EditableTrack {
  return {
    id: makeEditorId('trk'),
    name,
    instrument,
    stringCount,
    tuningMidi: stringCount === 4 ? [...BASS_STANDARD_MIDI] : [...STANDARD_TUNING_MIDI],
    tuningLabels: stringCount === 4 ? [...BASS_STANDARD_LABELS] : [...STANDARD_LABELS],
    rightHand: instrument === 'nylon' || stringCount === 4 ? 'fingerstyle' : 'pick',
    muted: false,
    solo: false,
    volume: stringCount === 4 ? 0.9 : 0.85,
    bars: barsTemplate.map((b) => ({
      id: makeEditorId('bar'),
      label: b.label,
      steps:
        b.steps.length > 0
          ? b.steps.map((s) => ({
              id: makeEditorId('st'),
              durBeats: s.durBeats,
              notes: {}
            }))
          : createBlankBar(timeSigNum, timeSigDen).steps
    }))
  };
}

function parsedTrackToEditableTrack(
  parsed: ParsedTab,
  trackMeta?: Partial<TabTrack>
): EditableTrack {
  const strCount: 6 | 4 = parsed.stringCount === 4 ? 4 : 6;
  const timing = buildTimingMap(parsed, {
    mode: 'auto',
    colsPerBeat: 4,
    maxGapBeats: 4,
    beatsPerBar:
      parsed.timeSigDen === 8
        ? Math.max(2, (parsed.timeSigNum || 6) / 2)
        : parsed.timeSigNum || 4,
    trimStartGaps: false
  });

  const slices = timing.slices;
  if (slices.length === 0) {
    return {
      id: trackMeta?.id || makeEditorId('trk'),
      name: trackMeta?.name || (strCount === 4 ? 'Bass' : 'Guitar 1'),
      instrument: trackMeta?.instrument || parsed.recommendedTone || (strCount === 4 ? 'bass' : 'acoustic'),
      stringCount: strCount,
      tuningMidi: [...parsed.tuningMidi],
      tuningLabels: [...parsed.tuningLabels],
      rightHand: trackMeta?.rightHand || parsed.recommendedRightHand || 'pick',
      muted: trackMeta?.muted ?? false,
      solo: trackMeta?.solo ?? false,
      volume: trackMeta?.volume ?? 1,
      bars: [createBlankBar(parsed.timeSigNum || 4, parsed.timeSigDen || 4)]
    };
  }

  // Group slices cleanly into bars either by existing barCols or ~4-beat chunks
  const bars: EditableBar[] = [];
  const barCols = parsed.barCols;
  const beatsPerBar =
    parsed.timeSigDen === 8 ? Math.max(2, (parsed.timeSigNum || 6) / 2) : parsed.timeSigNum || 4;

  let currentSteps: EditableStep[] = [];
  let currentBarBeatAcc = 0;

  const flushBar = () => {
    if (currentSteps.length === 0) return;
    bars.push({
      id: makeEditorId('bar'),
      steps: currentSteps
    });
    currentSteps = [];
    currentBarBeatAcc = 0;
  };

  for (let i = 0; i < slices.length; i++) {
    const sl = slices[i];
    const nextSl = slices[i + 1];
    const explicitDur = sl.notes.find((n) => n.durBeats)?.durBeats;
    const rawDelta = nextSl ? Math.max(0.25, nextSl.beat - sl.beat) : 1;
    const durBeats = explicitDur ?? quantizeDeltaToBeats(Math.min(4, rawDelta));

    const notesMap: Record<number, EditableNote> = {};
    for (const ev of sl.notes) {
      if (ev.stringIdx < 0 || ev.stringIdx >= strCount) continue;
      notesMap[ev.stringIdx] = {
        fret: ev.fret,
        isMute: ev.tech === 'mute',
        tech: ev.tech,
        bendSemitones: ev.bendSemitones,
        bendRelease: ev.bendRelease,
        trillFret:
          ev.trillMidi !== undefined
            ? Math.max(0, ev.trillMidi - parsed.tuningMidi[ev.stringIdx])
            : undefined,
        whammySemitones: ev.whammySemitones,
        hasVibrato: ev.hasVibrato,
        isGhost: ev.isGhost
      };
    }

    const chordName = sl.notes.find((n) => n.chordName)?.chordName;
    currentSteps.push({
      id: makeEditorId('st'),
      durBeats,
      chordName,
      notes: notesMap
    });
    currentBarBeatAcc += durBeats;

    if (nextSl) {
      const crossedBarLine = barCols.some((bc) => bc > sl.col && bc < nextSl.col);
      if ((crossedBarLine && currentSteps.length >= 2) || currentBarBeatAcc >= beatsPerBar - 0.01) {
        flushBar();
      }
    }
  }
  flushBar();

  if (bars.length === 0) {
    bars.push(createBlankBar(parsed.timeSigNum || 4, parsed.timeSigDen || 4));
  }

  return {
    id: trackMeta?.id || makeEditorId('trk'),
    name: trackMeta?.name || (strCount === 4 ? 'Bass' : 'Guitar 1'),
    instrument: trackMeta?.instrument || parsed.recommendedTone || (strCount === 4 ? 'bass' : 'acoustic'),
    stringCount: strCount,
    tuningMidi: [...parsed.tuningMidi],
    tuningLabels: [...parsed.tuningLabels],
    rightHand: trackMeta?.rightHand || parsed.recommendedRightHand || 'pick',
    muted: trackMeta?.muted ?? false,
    solo: trackMeta?.solo ?? false,
    volume: trackMeta?.volume ?? 1,
    bars
  };
}

export function parsedTabToEditableScore(
  parsed: ParsedTab | null,
  tracks: TabTrack[],
  meta: {
    title?: string;
    artist?: string;
    bpm: number;
    capo: number;
    tone: TonePreset;
    rightHand: RightHandStyle;
  }
): EditableScore {
  if (!parsed) {
    return createBlankScore({
      title: meta.title || 'My Custom Song',
      artist: meta.artist || '',
      bpm: meta.bpm,
      capo: meta.capo,
      instrument: meta.tone
    });
  }

  const edTracks: EditableTrack[] =
    tracks.length > 0
      ? tracks.map((tr) => parsedTrackToEditableTrack(tr.parsed, tr))
      : [
          parsedTrackToEditableTrack(parsed, {
            id: 'track-0',
            name: parsed.stringCount === 4 ? 'Bass' : 'Guitar 1',
            instrument: meta.tone,
            rightHand: meta.rightHand
          })
        ];

  return {
    id: makeEditorId('song'),
    title: meta.title || parsed.detectedTitle || 'Edited Song',
    artist: meta.artist || parsed.detectedArtist || '',
    bpm: parsed.detectedBpm ?? meta.bpm,
    capo: parsed.detectedCapo ?? meta.capo,
    timeSigNum: parsed.timeSigNum ?? 4,
    timeSigDen: parsed.timeSigDen ?? 4,
    tracks: edTracks,
    updatedAt: Date.now()
  };
}

export interface CompiledTrackGrid {
  stepMap: {
    barIdx: number;
    stepIdx: number;
    colStart: number;
    colWidth: number;
    beat: number;
    durBeats: number;
  }[];
  parsed: ParsedTab;
}

export function compileEditableTrack(
  score: EditableScore,
  track: EditableTrack
): CompiledTrackGrid {
  const strCount = track.stringCount;
  const lineChars: string[][] = Array.from({ length: strCount }, () => []);
  const chordChars: string[] = [];
  const barCols: number[] = [];
  const events: TabEvent[] = [];
  const stepMap: CompiledTrackGrid['stepMap'] = [];

  const pushDashCol = (charPerString: string, chordChar = ' ') => {
    for (let s = 0; s < strCount; s++) lineChars[s].push(charPerString);
    chordChars.push(chordChar);
  };

  pushDashCol('|', ' ');
  barCols.push(0);

  let curBeat = 0;
  const lastMidiByString: (number | undefined)[] = new Array(strCount).fill(undefined);

  track.bars.forEach((bar) => {
    pushDashCol('-', ' ');
    bar.steps.forEach((step) => {
      const colStart = lineChars[0].length;
      const tokens: Record<number, string> = {};
      let maxTokenLen = 1;

      for (let s = 0; s < strCount; s++) {
        const note = step.notes[s];
        if (!note) continue;
        const tok = formatEditableNoteToken(note, true);
        tokens[s] = tok;
        if (tok.length > maxTokenLen) maxTokenLen = tok.length;
      }

      const chordStr = step.chordName?.trim() || '';
      const visualWidth = Math.max(maxTokenLen, step.durBeats >= 2 ? 4 : step.durBeats >= 1 ? 3 : 2);

      // Write tokens into the string arrays cleanly aligned at colStart
      for (let offset = 0; offset < visualWidth; offset++) {
        for (let s = 0; s < strCount; s++) {
          const tok = tokens[s];
          const ch = tok && offset < tok.length ? tok[offset] : '-';
          lineChars[s].push(ch);
        }
        const cCh = offset < chordStr.length ? chordStr[offset] : ' ';
        chordChars.push(cCh);
      }
      // Trailing separator dash
      pushDashCol('-', chordStr.length > visualWidth ? chordStr[visualWidth] || ' ' : ' ');

      const stepEntries = Object.entries(step.notes)
        .map(([sKey, note]) => ({ sIdx: Number(sKey), note }))
        .filter((x) => x.sIdx >= 0 && x.sIdx < strCount);

      const shouldStrum = stepEntries.length >= 3;
      const sortedEntries = [...stepEntries].sort((a, b) => b.sIdx - a.sIdx);

      sortedEntries.forEach(({ sIdx, note }, orderIdx) => {
        const tok = tokens[sIdx] || '';
        const prefixLen = tok.startsWith('h') || tok.startsWith('p') || tok.startsWith('/') || tok.startsWith('\\') || tok.startsWith('<') || tok.startsWith('t') ? 1 : 0;
        const noteCol = colStart + prefixLen;
        const midi = note.isMute ? track.tuningMidi[sIdx] : track.tuningMidi[sIdx] + note.fret;

        const isLegato =
          note.tech === 'hammer' ||
          note.tech === 'pull' ||
          note.tech === 'tap' ||
          note.tech === 'slideUp' ||
          note.tech === 'slideDown';

        const fromMidi = isLegato
          ? lastMidiByString[sIdx] ?? (note.tech === 'slideDown' ? midi + 2 : midi - 2)
          : note.tech === 'slideFromBelow'
            ? midi - 2
            : undefined;

        events.push({
          col: noteCol,
          beat: curBeat,
          durBeats: step.durBeats,
          stringIdx: sIdx,
          fret: note.isMute ? 0 : note.fret,
          tech: note.isMute ? 'mute' : note.tech,
          midi,
          fromMidi,
          bendSemitones: note.bendSemitones,
          bendRelease: note.bendRelease,
          trillMidi:
            note.trillFret !== undefined ? track.tuningMidi[sIdx] + note.trillFret : undefined,
          whammySemitones: note.whammySemitones,
          hasVibrato: note.hasVibrato,
          isGhost: note.isGhost,
          chordName: step.chordName,
          strumDir: shouldStrum ? 'D' : undefined,
          strumOrder: shouldStrum ? orderIdx : undefined,
          strumCount: shouldStrum ? sortedEntries.length : undefined,
          vel: note.isGhost ? 0.35 : note.tech === 'palmMute' ? 0.65 : 0.78
        });

        if (!note.isMute) lastMidiByString[sIdx] = midi;
      });

      stepMap.push({
        barIdx: track.bars.indexOf(bar),
        stepIdx: bar.steps.indexOf(step),
        colStart,
        colWidth: visualWidth + 1,
        beat: curBeat,
        durBeats: step.durBeats
      });

      curBeat += step.durBeats;
    });

    barCols.push(lineChars[0].length);
    pushDashCol('|', ' ');
  });

  const lines = lineChars.map((arr) => arr.join(''));
  const totalCols = lines[0]?.length ?? 0;

  const parsed: ParsedTab = {
    isChordSheet: false,
    stringCount: strCount,
    lines,
    chordRulerText: chordChars.join(''),
    totalCols,
    barCols,
    events,
    lyricMap: [],
    tuningMidi: [...track.tuningMidi],
    tuningLabels: [...track.tuningLabels],
    blocksFound: track.bars.length,
    detectedBpm: score.bpm,
    detectedTitle: score.title,
    detectedArtist: score.artist,
    timeSigNum: score.timeSigNum,
    timeSigDen: score.timeSigDen,
    detectedCapo: score.capo || undefined,
    totalBeats: Math.max(1, curBeat),
    recommendedTone: track.instrument,
    recommendedRightHand: track.rightHand
  };

  return { stepMap, parsed };
}

export function compileEditableScoreToParsed(score: EditableScore): ParsedTab {
  const compiledTracks: { track: EditableTrack; compiled: CompiledTrackGrid }[] = score.tracks.map(
    (tr) => ({
      track: tr,
      compiled: compileEditableTrack(score, tr)
    })
  );

  const tabTracks: TabTrack[] = compiledTracks.map(({ track, compiled }) => ({
    id: track.id,
    name: track.name,
    instrument: track.instrument,
    isBass: track.stringCount === 4,
    rightHand: track.rightHand,
    muted: track.muted,
    solo: track.solo,
    volume: track.volume ?? 1,
    parsed: compiled.parsed
  }));

  const primary = compiledTracks[0].compiled.parsed;
  return {
    ...primary,
    tracks: tabTracks.length >= 2 ? tabTracks : undefined
  };
}

export function compileEditableScoreToRawText(score: EditableScore): string {
  const out: string[] = [];
  if (score.title) {
    out.push(score.artist ? `${score.title} - ${score.artist}` : score.title);
  }
  out.push(`Tempo: ${score.bpm} BPM`);
  out.push(`Time: ${score.timeSigNum}/${score.timeSigDen}`);
  if (score.capo > 0) out.push(`Capo: ${score.capo}`);
  if (score.tracks[0]) {
    out.push(`Tuning: ${[...score.tracks[0].tuningLabels].reverse().join(' ')}`);
  }
  out.push('');

  for (const tr of score.tracks) {
    if (score.tracks.length >= 2) {
      out.push(`[${tr.name}]`);
    }

    const { parsed, stepMap } = compileEditableTrack(score, tr);
    // Chunk into bars of ~4 bars per staff system so ASCII export looks clean & readable
    const barEdges = parsed.barCols;
    const barsPerRow = 4;
    for (let b = 0; b < tr.bars.length; b += barsPerRow) {
      const startCol = barEdges[b] ?? 0;
      const endBarIdx = Math.min(tr.bars.length, b + barsPerRow);
      const endCol = (barEdges[endBarIdx] ?? parsed.totalCols - 1) + 1;
      const width = endCol - startCol;

      const label = tr.bars[b]?.label;
      if (label) out.push(`[${label}]`);

      const chordSlice = parsed.chordRulerText.slice(startCol, endCol).padEnd(width, ' ');
      if (chordSlice.trim()) {
        out.push(`  ${chordSlice.trimEnd()}`);
      }

      const rhythmArr = new Array(width).fill(' ');
      stepMap.forEach((st) => {
        if (st.colStart >= startCol && st.colStart < endCol) {
          const code = durBeatsToCode(st.durBeats);
          const localIdx = st.colStart - startCol;
          for (let k = 0; k < code.length && localIdx + k < width; k++) {
            rhythmArr[localIdx + k] = code[k];
          }
        }
      });
      out.push(`  ${rhythmArr.join('').trimEnd()}`);

      for (let s = 0; s < tr.stringCount; s++) {
        const lbl = tr.tuningLabels[s] || '-';
        out.push(`${lbl}${parsed.lines[s].slice(startCol, endCol)}`);
      }
      out.push('');
    }
  }

  return out.join('\n').trim() + '\n';
}

export function buildChordNotesForTrack(
  chordSymbol: string,
  stringCount: 6 | 4
): Record<number, EditableNote> | null {
  const voicing = getChordVoicing(chordSymbol);
  if (!voicing) return null;
  const res: Record<number, EditableNote> = {};
  if (stringCount === 6) {
    for (let s = 0; s < 6; s++) {
      const f = voicing.f[5 - s];
      if (f >= 0) {
        res[s] = { fret: f, tech: 'pick' };
      }
    }
  } else {
    // Bass: take the lowest root note in voicing
    for (let lowIdx = 0; lowIdx < 4; lowIdx++) {
      const f = voicing.f[lowIdx];
      if (f >= 0) {
        res[3 - lowIdx] = { fret: f, tech: 'pick' };
        break;
      }
    }
  }
  return res;
}

export function loadSavedSongs(): EditableScore[] {
  try {
    const raw = localStorage.getItem(SAVED_SONGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is EditableScore => s && typeof s.id === 'string' && Array.isArray(s.tracks)
    );
  } catch {
    return [];
  }
}

export function saveSongToLibrary(score: EditableScore): EditableScore[] {
  const list = loadSavedSongs();
  const nextItem: EditableScore = { ...score, updatedAt: Date.now() };
  const idx = list.findIndex((s) => s.id === nextItem.id);
  const next = idx >= 0 ? list.map((s, i) => (i === idx ? nextItem : s)) : [nextItem, ...list];
  try {
    localStorage.setItem(SAVED_SONGS_STORAGE_KEY, JSON.stringify(next.slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteSavedSong(songId: string): EditableScore[] {
  const next = loadSavedSongs().filter((s) => s.id !== songId);
  try {
    localStorage.setItem(SAVED_SONGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

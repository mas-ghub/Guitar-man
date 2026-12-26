export type DrumGrooveId =
  | 'auto'
  | 'rock'
  | 'shuffle'
  | 'ballad'
  | 'folk'
  | 'acoustic'
  | 'jazz'
  | 'waltz'
  | 'sixEight'
  | 'funk'
  | 'metal';

export type TonePreset =
  | 'acoustic'
  | 'nylon'
  | 'clean'
  | 'jazz'
  | 'crunch'
  | 'rock'
  | 'piano'
  | 'epiano'
  | 'harp'
  | 'saxophone'
  | 'strings'
  | 'bass';

export interface InstrumentOption {
  id: TonePreset;
  label: string;
  shortLabel: string;
  category: 'Guitar' | 'Keys & Harp' | 'Winds & Strings' | 'Bass';
}

export interface TabRegion {
  id: string;
  startBeat: number;
  endBeat: number;
  bpm?: number;
  instrument?: TonePreset;
  colorIdx?: number;
}

export type ChordStyle =
  | 'strumBallad'
  | 'strumFolk'
  | 'strumDrive'
  | 'strumWaltz'
  | 'strumJazz'
  | 'strumPower'
  | 'pickArpeggio'
  | 'pickWaltz'
  | 'strumSimple';

export type SpacingMode = 'auto' | 'fixed';

export type CameraPreset = 'angle' | 'closeup' | 'both' | 'front' | 'player';

export type RightHandStyle = 'pick' | 'fingerstyle';

export type Handedness = 'right' | 'left';

export type StudioViewMode = 'split' | 'tab' | 'stage';

export type NoteTech =
  | 'pick'
  | 'mute'
  | 'palmMute'
  | 'hammer'
  | 'pull'
  | 'tap'
  | 'slideUp'
  | 'slideDown'
  | 'slideFromBelow'
  | 'slideDownOut'
  | 'slideUpOut'
  | 'bend'
  | 'preBend'
  | 'vibrato'
  | 'tremolo'
  | 'whammy'
  | 'harmonic';

export interface GuitarTuning {
  id: string;
  name: string;
  category: 'Standard' | 'Drop' | 'Lowered' | 'Open' | 'Modal & Alt' | 'Custom';
  /** MIDI note numbers ordered [string 0 (high 1st), ..., lowest string] */
  midi: number[];
  /** Display labels ordered [string 0 (high 1st), ..., lowest string] */
  labels: string[];
  isCustom?: boolean;
}

export interface ChordVoicing {
  f: number[];   // 6 values [E2, A2, D3, G3, B3, e4], -1 = muted, 0 = open
  fin: number[]; // 6 finger numbers (0 = none/open, 1..4 = index..pinky)
}

export interface TabEvent {
  col: number;
  beat?: number;
  /** Optional explicit note duration in beats when parsed from rhythm notation (W H Q E S) or chord entries */
  durBeats?: number;
  stringIdx: number; // 0 = highest string, 5 (or 3 for 4-string bass) = lowest string
  fret: number;
  explicitFinger?: number;
  tech: NoteTech;
  midi: number;
  /** Origin MIDI pitch for legato hammer-ons, pull-offs, and linked slides (e.g. 4/6, 5h7, 7p5) */
  fromMidi?: number;
  /** Exact bend interval in semitones (default 2 = full step) */
  bendSemitones?: number;
  /** True when bend releases back down to base pitch (e.g. 9b11r9 or 9pb11r9) */
  bendRelease?: boolean;
  /** Secondary MIDI pitch for trills (e.g. 5tr7) */
  trillMidi?: number;
  /** Whammy bar dive/dip semitones */
  whammySemitones?: number;
  /** True for parenthesized ghost notes like (9) */
  isGhost?: boolean;
  /** Optional vibrato flag so bends/slides/hammers can also carry vibrato (e.g. 7h9~) */
  hasVibrato?: boolean;
  strumDir?: 'D' | 'U' | null;
  strumOrder?: number;
  strumCount?: number;
  vel?: number;
  chordName?: string;
  chordVoicing?: ChordVoicing;
}

export interface ChordEntry {
  symbol: string;
  voicing: ChordVoicing;
  beat: number;
  durBeats: number;
  lyric: string;
}

export interface LyricCue {
  beat: number;
  text: string;
}

export interface TabTrack {
  id: string;
  name: string;
  instrument: TonePreset;
  isBass?: boolean;
  rightHand?: RightHandStyle;
  muted?: boolean;
  solo?: boolean;
  volume?: number;
  parsed: ParsedTab;
}

export interface ParsedTab {
  isChordSheet: boolean;
  stringCount?: number;
  lines: string[];
  chordRulerText: string;
  totalCols: number;
  barCols: number[];
  events: TabEvent[];
  chordEntries?: ChordEntry[];
  lyricMap: LyricCue[];
  tuningMidi: number[];
  tuningLabels: string[];
  detectedTuningId?: string;
  blocksFound: number;
  detectedBpm: number | null;
  detectedTitle?: string;
  detectedArtist?: string;
  timeSigNum?: number;
  timeSigDen?: number;
  detectedCapo?: number;
  isShuffle?: boolean;
  totalBeats?: number;
  recommendedRightHand?: RightHandStyle;
  recommendedTone?: TonePreset;
  tracks?: TabTrack[];
  autoRegions?: TabRegion[];
}

export interface BpmLookupResult {
  title: string;
  artist: string;
  bpm: number;
  halfBpm?: number;
  doubleBpm?: number;
  recommendedBpm?: number;
  key?: string;
  mode?: 'major' | 'minor';
  timeSigNum?: number;
  timeSigDen?: number;
  duration?: string;
  mood?: string;
  energy?: 'low' | 'average' | 'high';
  danceability?: 'low' | 'medium' | 'high';
  genre?: string;
  tags?: string[];
  releaseYear?: string;
  previewUrl?: string;
  recommendedTone?: TonePreset;
  recommendedChordStyle?: ChordStyle;
  recommendedRightHand?: RightHandStyle;
  profileSummary?: string;
  source: 'SongBPM' | 'Deezer' | 'iTunes' | 'MusicBrainz';
  url?: string;
}

export type TabSearchTypeFilter = 'all' | 'chords' | 'tab' | 'bass';

export interface TabSearchResult {
  id: string;
  title: string;
  artist: string;
  type: 'Chords' | 'Tab' | 'Bass';
  rating?: number;
  votes?: number;
  tuning?: string;
  capo?: number;
  version?: number;
  source: 'Ultimate Guitar' | 'Guitaretab';
  url: string;
}

export interface TabFetchResponse {
  title: string;
  artist: string;
  type: 'Chords' | 'Tab' | 'Bass';
  tuning?: string;
  capo?: number;
  key?: string;
  bpm?: number;
  genre?: string;
  strumPattern?: string;
  content: string;
  source: 'Ultimate Guitar' | 'Guitaretab';
}

export interface TabLoadConfig {
  rawText: string;
  titleQuery: string;
  meta: TabFetchResponse;
  songProfile?: BpmLookupResult;
  bpm?: number;
  capo?: number;
  tone?: TonePreset;
  chordStyle?: ChordStyle;
  rightHand?: RightHandStyle;
  bpmResults?: BpmLookupResult[];
}

export interface LoadedSongInfo {
  title: string;
  artist?: string;
  type?: 'Chords' | 'Tab' | 'Bass';
  source?: string;
  tuningLabel?: string;
  capo?: number;
  key?: string;
  bpm: number;
  timeSigNum?: number;
  timeSigDen?: number;
  tone: TonePreset;
  chordStyle?: ChordStyle;
  rightHand?: RightHandStyle;
  previewUrl?: string;
  profile?: BpmLookupResult;
  bpmResults?: BpmLookupResult[];
}

export interface TimeSlice {
  col: number;
  beat: number;
  notes: TabEvent[];
}

export interface TimingMap {
  colBeat: Float64Array;
  events: (TabEvent & { beat: number })[];
  slices: TimeSlice[];
  totalBeats: number;
}

export interface FingerAssignment {
  note: TabEvent;
  finger: number; // 1..4
  barre: boolean;
}

export interface SolvedSlice extends TimeSlice {
  chordName?: string;
  handBaseFret: number;
  isBarre: boolean;
  displayNotes: TabEvent[];
  assignments: FingerAssignment[];
}

export interface PresetSong {
  id: string;
  label: string;
  bpm: number;
  tone: TonePreset;
  style?: ChordStyle;
  rightHand?: RightHandStyle;
  tuningId?: string;
  timeSigNum?: number;
  timeSigDen?: number;
  text: string;
}

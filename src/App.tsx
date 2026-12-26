import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Columns2,
  FileText,
  Menu,
  Mic,
  MicOff,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  SlidersHorizontal,
  Square,
  Sun,
  X
} from 'lucide-react';
import {
  buildDrumBarPattern,
  DRUM_GROOVE_OPTIONS,
  DrumEngine,
  getGrooveLabel,
  resolveDrumGroove
} from './audio/DrumEngine';
import { KarplusStrongEngine } from './audio/KarplusStrongEngine';
import { BpmLookupModal } from './components/BpmLookupModal';
import { ImportModal } from './components/ImportModal';
import { TabEditorView } from './components/TabEditorView';
import { TabSearchModal } from './components/TabSearchModal';
import { TabSequencer } from './components/TabSequencer';
import { TuningModal } from './components/TuningModal';
import {
  compileEditableScoreToParsed,
  compileEditableTrack,
  EditableNote,
  EditableScore,
  parsedTabToEditableScore
} from './music/tabEditor';
import {
  applyTuningToParsedTab,
  buildTimingMap,
  formatTuningDisplay,
  getInstrumentOption,
  INSTRUMENT_OPTIONS,
  loadCustomTunings,
  midiToName,
  PRESET_SONGS,
  parseTabOrChordsFromRaw,
  saveCustomTunings,
  solveFingering,
  TUNING_PRESETS
} from './music/tabParser';
import { GuitarScene } from './three/GuitarScene';
import {
  BpmLookupResult,
  CameraPreset,
  ChordStyle,
  DrumGrooveId,
  GuitarTuning,
  Handedness,
  LoadedSongInfo,
  ParsedTab,
  RightHandStyle,
  SolvedSlice,
  SpacingMode,
  StudioViewMode,
  TabLoadConfig,
  TabRegion,
  TabTrack,
  TimingMap,
  TonePreset
} from './types/guitar';

function getRegionAtBeat(regions: TabRegion[], beat: number): TabRegion | undefined {
  for (let i = regions.length - 1; i >= 0; i--) {
    const r = regions[i];
    if (beat >= r.startBeat - 1e-6 && beat < r.endBeat - 1e-6) return r;
  }
  return undefined;
}

function advanceBeatsWithRegions(
  startBeat: number,
  dtSec: number,
  baseBpm: number,
  speed: number,
  regions: TabRegion[]
): number {
  let b = startBeat;
  let remSec = dtSec;
  let guard = 0;
  while (remSec > 1e-7 && guard++ < 24) {
    const active = getRegionAtBeat(regions, b);
    const curBps = ((active?.bpm ?? baseBpm) * speed) / 60;
    if (curBps <= 0) break;
    let nextBoundary = Infinity;
    for (const r of regions) {
      if (r.startBeat > b + 1e-6 && r.startBeat < nextBoundary) nextBoundary = r.startBeat;
      if (r.endBeat > b + 1e-6 && r.endBeat < nextBoundary) nextBoundary = r.endBeat;
    }
    const maxBeats = remSec * curBps;
    if (!Number.isFinite(nextBoundary) || b + maxBeats <= nextBoundary) {
      b += maxBeats;
      remSec = 0;
    } else {
      const segBeats = nextBoundary - b;
      remSec -= segBeats / curBps;
      b = nextBoundary + 1e-7;
    }
  }
  return b;
}

function beatsRangeToSec(
  fromBeat: number,
  toBeat: number,
  baseBpm: number,
  speed: number,
  regions: TabRegion[]
): number {
  if (toBeat <= fromBeat) return 0;
  let b = fromBeat;
  let sec = 0;
  let guard = 0;
  while (b < toBeat - 1e-6 && guard++ < 24) {
    const active = getRegionAtBeat(regions, b);
    const curBps = ((active?.bpm ?? baseBpm) * speed) / 60;
    let nextBoundary = toBeat;
    for (const r of regions) {
      if (r.startBeat > b + 1e-6 && r.startBeat < nextBoundary) nextBoundary = r.startBeat;
      if (r.endBeat > b + 1e-6 && r.endBeat < nextBoundary) nextBoundary = r.endBeat;
    }
    sec += (nextBoundary - b) / Math.max(0.05, curBps);
    b = nextBoundary + 1e-7;
  }
  return sec;
}

function getTotalAudioLatencySec(ctx: AudioContext): number {
  const ext = ctx as AudioContext & { outputLatency?: number; baseLatency?: number };
  const outLat = typeof ext.outputLatency === 'number' && Number.isFinite(ext.outputLatency) ? ext.outputLatency : 0;
  const baseLat = typeof ext.baseLatency === 'number' && Number.isFinite(ext.baseLatency) ? ext.baseLatency : 0;
  return Math.min(0.22, Math.max(0, outLat + baseLat));
}

const FINGER_LEGEND = [
  { id: 1, label: '1 Index', color: '#14b8a6' },
  { id: 2, label: '2 Middle', color: '#10b981' },
  { id: 3, label: '3 Ring', color: '#f59e0b' },
  { id: 4, label: '4 Pinky', color: '#ec4899' },
  { id: 0, label: '0 Open', color: '#94a3b8' }
];

const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'angle', label: 'Studio Angle' },
  { id: 'closeup', label: 'Hand Close-Up' },
  { id: 'both', label: 'Both Hands' },
  { id: 'front', label: 'Front Neck' },
  { id: 'player', label: 'Player POV' }
];

export default function App() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GuitarScene | null>(null);
  const audioRef = useRef<KarplusStrongEngine | null>(null);
  const drumsRef = useRef<DrumEngine | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('aether-theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  const [handedness, setHandedness] = useState<Handedness>(() => {
    try {
      const saved = localStorage.getItem('aether-handedness');
      return saved === 'left' ? 'left' : 'right';
    } catch {
      return 'right';
    }
  });
  const [viewMode, setViewMode] = useState<StudioViewMode>('split');
  const [trimStartGaps, setTrimStartGaps] = useState<boolean>(false);

  const [presetId, setPresetId] = useState<string>('romance');
  const [tone, setTone] = useState<TonePreset>('nylon');
  const [rightHandStyle, setRightHandStyle] = useState<RightHandStyle>('fingerstyle');
  const [chordStyle, setChordStyle] = useState<ChordStyle>('strumBallad');
  const [bpm, setBpm] = useState<number>(96);
  const [speed, setSpeed] = useState<number>(1.0);
  const [spacingMode, setSpacingMode] = useState<SpacingMode>('auto');
  const [colsPerBeat, setColsPerBeat] = useState<number>(4.0);
  const [maxGapBeats, setMaxGapBeats] = useState<number>(9.0);
  const [reverb, setReverb] = useState<number>(0.32);
  const [volume, setVolume] = useState<number>(0.85);

  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [countInEnabled, setCountInEnabled] = useState(false);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [drumsEnabled, setDrumsEnabled] = useState(false);
  const [drumGroove, setDrumGroove] = useState<DrumGrooveId>('auto');
  const [drumVolume, setDrumVolume] = useState(0.62);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  const [activeCam, setActiveCam] = useState<CameraPreset>('angle');
  const [contextLost, setContextLost] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [tabSearchOpen, setTabSearchOpen] = useState(false);
  const [tuningModalOpen, setTuningModalOpen] = useState(false);
  const [bpmLookupOpen, setBpmLookupOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileTuneOpen, setMobileTuneOpen] = useState(false);
  const [songTitleQuery, setSongTitleQuery] = useState<string>('Spanish Romance');
  const [loadedRawText, setLoadedRawText] = useState<string>(PRESET_SONGS[0].text);
  const [loadedSongInfo, setLoadedSongInfo] = useState<LoadedSongInfo | null>(null);

  const [customTunings, setCustomTunings] = useState<GuitarTuning[]>(() => loadCustomTunings());
  const [activeTuning, setActiveTuning] = useState<GuitarTuning>(TUNING_PRESETS[0]);
  const [capoFret, setCapoFret] = useState<number>(0);

  const [parsedTab, setParsedTab] = useState<ParsedTab | null>(null);
  const [timed, setTimed] = useState<TimingMap | null>(null);
  const [tracks, setTracks] = useState<TabTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string>('track-0');
  const [currentBeat, setCurrentBeat] = useState(0);
  const [loopStartBeat, setLoopStartBeat] = useState<number | null>(null);
  const [loopEndBeat, setLoopEndBeat] = useState<number | null>(null);

  const [regions, setRegions] = useState<TabRegion[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [isEditingTab, setIsEditingTab] = useState(false);
  const [editorScore, setEditorScore] = useState<EditableScore | null>(null);

  const [hudMain, setHudMain] = useState('Ready');
  const [hudDetail, setHudDetail] = useState('Press Space or Play · Tuning: E A D G B e');
  const [activeLyric, setActiveLyric] = useState('');
  const [activeFingers, setActiveFingers] = useState<Set<number>>(new Set());

  const playRef = useRef({
    lastRawInput: PRESET_SONGS[0].text,
    parsedTab: null as ParsedTab | null,
    timed: null as TimingMap | null,
    solvedSlices: [] as SolvedSlice[],
    tracks: [] as TabTrack[],
    activeTrackId: 'track-0',
    trackTimings: {} as Record<string, TimingMap>,
    trackNextEventIdx: {} as Record<string, number>,
    totalSongBeats: 4,
    tuningMidi: [64, 59, 55, 50, 45, 40],
    capoFret: 0,
    trimStartGaps: false,
    tone: 'nylon' as TonePreset,
    regions: [] as TabRegion[],
    bpm: 96,
    speed: 1.0,
    isPlaying: false,
    loopEnabled: false,
    countInEnabled: false,
    metronomeEnabled: false,
    drumsEnabled: false,
    drumGroove: 'auto' as DrumGrooveId,
    drumVolume: 0.62,
    drumLastScheduledBeat: -1,
    chordStyle: 'strumBallad' as ChordStyle,
    genre: '' as string,
    currentBeat: 0,
    visualBeat: 0,
    loopStartBeat: null as number | null,
    loopEndBeat: null as number | null,
    audioStartTime: 0,
    lastAudioClockTime: 0,
    beatOffsetAtStart: 0,
    nextEventIdx: 0,
    nextSliceIdx: 0,
    nextMetroBeat: 0
  });

  const tapTimesRef = useRef<number[]>([]);
  const lastStageToneRef = useRef<TonePreset>('nylon');

  // Sync Tailwind dark class + Three.js 3D stage lighting/backdrop
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('aether-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in restricted contexts
    }
    sceneRef.current?.setTheme(isDark);
  }, [isDark]);

  // Sync Left/Right handedness
  useEffect(() => {
    try {
      localStorage.setItem('aether-handedness', handedness);
    } catch {
      // Ignore storage errors
    }
    sceneRef.current?.setHandedness(handedness);
  }, [handedness]);

  // Sync drum/song context refs so audio scheduler never reads stale closure state
  useEffect(() => {
    playRef.current.chordStyle = chordStyle;
  }, [chordStyle]);

  useEffect(() => {
    playRef.current.genre = loadedSongInfo?.profile?.genre || '';
  }, [loadedSongInfo?.profile?.genre]);

  // Resize WebGL viewport when switching between Split, Tab View, and 3D Stage
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      sceneRef.current?.resize();
    });
    return () => cancelAnimationFrame(id);
  }, [viewMode]);

  const effectiveBpm = useCallback(
    () => playRef.current.bpm * playRef.current.speed,
    []
  );
  const beatsToSec = useCallback(
    (b: number) => (b * 60) / effectiveBpm(),
    [effectiveBpm]
  );
  const secToBeats = useCallback(
    (s: number) => (s * effectiveBpm()) / 60,
    [effectiveBpm]
  );

  const updateHUDForSlice = useCallback((slice: SolvedSlice | undefined) => {
    if (!slice) return;
    if (slice.chordName) {
      setHudMain(slice.chordName);
      const fretsStr =
        slice.notes[0]?.chordVoicing?.f.map((v) => (v < 0 ? 'x' : v)).join(' ') || '';
      const strumTag = slice.notes[0]?.strumDir
        ? slice.notes[0].strumDir === 'D'
          ? ' · Strum ↓'
          : ' · Strum ↑'
        : ' · Pick';
      setHudDetail(`Shape: ${fretsStr}${strumTag}`);
      return;
    }
    if (!slice.notes || slice.notes.length === 0) return;
    const names = slice.notes.map((n) => (n.tech === 'mute' ? 'X' : midiToName(n.midi)));
    setHudMain(names.slice(0, 3).join(' · ') + (names.length > 3 ? '…' : ''));
    const details = slice.notes.map((n) => {
      const fAssign = slice.assignments.find((a) => a.note === n);
      const fStr = n.fret === 0 ? 'Open' : fAssign ? `F${fAssign.finger}` : '';
      const tStr = n.tech !== 'pick' ? ` [${n.tech}]` : '';
      return `S${n.stringIdx + 1}:fr${n.fret}${fStr ? `(${fStr})` : ''}${tStr}`;
    });
    setHudDetail(details.slice(0, 4).join('  '));
  }, []);

  const updateLyricForBeat = useCallback((beat: number) => {
    const map = playRef.current.parsedTab?.lyricMap;
    if (!map || map.length === 0) {
      setActiveLyric('');
      return;
    }
    let txt = '';
    for (const l of map) {
      if (l.beat <= beat + 0.1) txt = l.text;
      else break;
    }
    setActiveLyric(txt);
  }, []);

  const seekToBeat = useCallback(
    (beat: number, audition = false) => {
      const t = playRef.current.timed;
      if (!t) return;
      const totalSongBeats = Math.max(t.totalBeats, playRef.current.totalSongBeats || t.totalBeats);
      const clamped = Math.max(0, Math.min(Math.max(0.05, totalSongBeats - 0.02), beat));
      playRef.current.currentBeat = clamped;
      playRef.current.visualBeat = clamped;
      setCurrentBeat(clamped);

      let ne = t.events.findIndex((e) => e.beat >= clamped - 0.001);
      if (ne === -1) ne = t.events.length;
      playRef.current.nextEventIdx = ne;

      const trackNext: Record<string, number> = {};
      for (const tr of playRef.current.tracks) {
        const tm = playRef.current.trackTimings[tr.id];
        if (!tm) continue;
        const idx = tm.events.findIndex((e) => e.beat >= clamped - 0.001);
        trackNext[tr.id] = idx === -1 ? tm.events.length : idx;
      }
      playRef.current.trackNextEventIdx = trackNext;

      const slices = playRef.current.solvedSlices;
      let ns = slices.findIndex((sl) => sl.beat >= clamped - 0.001);
      if (ns === -1) ns = slices.length;
      playRef.current.nextSliceIdx = ns;

      playRef.current.nextMetroBeat = Math.ceil(clamped);
      playRef.current.drumLastScheduledBeat = clamped - 0.0005;

      if (playRef.current.isPlaying && audioRef.current?.ctx) {
        const now = audioRef.current.ctx.currentTime + 0.03;
        playRef.current.beatOffsetAtStart = clamped;
        playRef.current.audioStartTime = now;
        playRef.current.lastAudioClockTime = now;
        audioRef.current.stopAll();
      }

      // Snap hand pose onto the clicked/nearest slice rather than lagging behind on ns - 1
      let targetSlice: SolvedSlice | undefined;
      let upcomingSlice: SolvedSlice | undefined;
      if (slices.length > 0) {
        const nextSl = slices[ns];
        const prevSl = slices[Math.max(0, ns - 1)];
        if (nextSl && prevSl) {
          targetSlice =
            Math.abs(nextSl.beat - clamped) <= Math.abs(clamped - prevSl.beat)
              ? nextSl
              : prevSl;
        } else {
          targetSlice = nextSl ?? prevSl;
        }
        upcomingSlice = slices[Math.min(slices.length - 1, ns)];
      }

      if (targetSlice && sceneRef.current) {
        const activeSeekTone =
          getRegionAtBeat(playRef.current.regions, clamped)?.instrument ?? playRef.current.tone;
        if (activeSeekTone !== lastStageToneRef.current) {
          lastStageToneRef.current = activeSeekTone;
          sceneRef.current.setInstrumentModel(activeSeekTone);
        }
        sceneRef.current.setTargetPose(targetSlice, upcomingSlice ?? null, 0);
        updateHUDForSlice(targetSlice);
        if (audition && !playRef.current.isPlaying && audioRef.current) {
          audioRef.current.init();
          const sDir = targetSlice.notes[0]?.strumDir || null;
          const activeTone =
            getRegionAtBeat(playRef.current.regions, targetSlice.beat)?.instrument ??
            playRef.current.tone;
          const curTrack = playRef.current.tracks.find((tr) => tr.id === playRef.current.activeTrackId);
          targetSlice.notes.forEach((n, idx) => {
            const delay = sDir ? idx * 0.012 : idx * 0.003;
            const when = (audioRef.current?.ctx?.currentTime || 0) + delay;
            audioRef.current?.pluck(
              n.midi + playRef.current.capoFret,
              n.stringIdx,
              when,
              n.tech,
              n.vel || 0.72,
              activeTone,
              {
                voiceKey: `${playRef.current.activeTrackId}:${n.stringIdx}`,
                isBassPitch: curTrack?.isBass ?? playRef.current.parsedTab?.stringCount === 4,
                fromMidi:
                  n.fromMidi !== undefined ? n.fromMidi + playRef.current.capoFret : undefined,
                bendSemitones: n.bendSemitones,
                bendRelease: n.bendRelease,
                hasVibrato: n.hasVibrato,
                trillMidi:
                  n.trillMidi !== undefined ? n.trillMidi + playRef.current.capoFret : undefined
              }
            );
            sceneRef.current?.triggerString(n.stringIdx, n.fret, sDir, n.tech, n.vel ?? 0.72);
          });
        }
      }
      updateLyricForBeat(clamped);
    },
    [updateHUDForSlice, updateLyricForBeat]
  );

  const stepSlice = useCallback(
    (dir: -1 | 1) => {
      const slices = playRef.current.solvedSlices;
      if (!slices.length) return;
      const cur = playRef.current.currentBeat;
      let idx = slices.findIndex((s) => s.beat >= cur - 0.02);
      if (idx === -1) idx = slices.length - 1;
      const nextIdx =
        dir > 0
          ? slices[idx].beat <= cur + 0.02
            ? Math.min(slices.length - 1, idx + 1)
            : idx
          : slices[idx].beat >= cur - 0.02
            ? Math.max(0, idx - 1)
            : idx;
      seekToBeat(slices[nextIdx].beat, true);
    },
    [seekToBeat]
  );

  const pausePlayback = useCallback(() => {
    playRef.current.isPlaying = false;
    setIsPlaying(false);
    audioRef.current?.stopAll();
  }, []);

  const stopPlayback = useCallback(() => {
    pausePlayback();
    seekToBeat(0);
    setHudMain('Ready');
    const labels = playRef.current.parsedTab?.tuningLabels ?? ['e', 'B', 'G', 'D', 'A', 'E'];
    setHudDetail(`Press Space or Play · Tuning: ${[...labels].reverse().join(' ')}`);
    setActiveLyric('');
    // Hold opening hand shape over fretboard so hand never floats vertically when stopped
    const firstSlice = playRef.current.solvedSlices[0] ?? null;
    sceneRef.current?.setTargetPose(firstSlice);
  }, [pausePlayback, seekToBeat]);

  const startPlayback = useCallback(() => {
    const t = playRef.current.timed;
    const audio = audioRef.current;
    if (!t || !audio) return;
    audio.init();
    if (audio.ctx && drumsRef.current) {
      const dest = audio.getMixDestination();
      if (dest) {
        drumsRef.current.attach(audio.ctx, dest);
        drumsRef.current.setVolume(playRef.current.drumVolume);
      }
    }
    playRef.current.isPlaying = true;
    setIsPlaying(true);

    if (playRef.current.currentBeat >= t.totalBeats - 0.1) {
      playRef.current.currentBeat = 0;
    }

    if (playRef.current.countInEnabled && audio.ctx) {
      const pt = playRef.current.parsedTab;
      const bpb = Math.max(
        2,
        Math.round(pt?.timeSigDen === 8 ? Math.max(2, (pt.timeSigNum || 6) / 2) : pt?.timeSigNum || 4)
      );
      const startBpm =
        getRegionAtBeat(playRef.current.regions, playRef.current.currentBeat)?.bpm ??
        playRef.current.bpm;
      const beatSec = 60 / (startBpm * playRef.current.speed);
      const now = audio.ctx.currentTime + 0.05;
      for (let i = 0; i < bpb; i++) {
        audio.playMetronomeClick(now + i * beatSec, i === 0);
      }
      playRef.current.beatOffsetAtStart = playRef.current.currentBeat;
      seekToBeat(playRef.current.currentBeat);
      playRef.current.audioStartTime = now + bpb * beatSec;
      playRef.current.lastAudioClockTime = now + bpb * beatSec;
      setHudMain('Count-In');
      setHudDetail(Array.from({ length: bpb }, (_, idx) => idx + 1).join(' - '));
      return;
    } else if (audio.ctx) {
      const startNow = audio.ctx.currentTime + 0.04;
      playRef.current.audioStartTime = startNow;
      playRef.current.lastAudioClockTime = startNow;
    }

    playRef.current.beatOffsetAtStart = playRef.current.currentBeat;
    seekToBeat(playRef.current.currentBeat);
  }, [seekToBeat]);

  const recomputeTiming = useCallback(
    (
      parsed: ParsedTab,
      mode: SpacingMode,
      cpb: number,
      maxGap: number,
      preserveBeat = false,
      trimGaps = playRef.current.trimStartGaps,
      trackList: TabTrack[] = playRef.current.tracks,
      focusTrackId: string = playRef.current.activeTrackId
    ) => {
      const savedBeat = playRef.current.currentBeat;
      const trackTimings: Record<string, TimingMap> = {};
      let maxBeats = 0;

      if (trackList.length > 0) {
        for (const tr of trackList) {
          const tm = buildTimingMap(tr.parsed, {
            mode,
            colsPerBeat: cpb,
            maxGapBeats: maxGap,
            trimStartGaps: trimGaps
          });
          trackTimings[tr.id] = tm;
          if (tm.totalBeats > maxBeats) maxBeats = tm.totalBeats;
        }
      }

      const activeTiming =
        (focusTrackId && trackTimings[focusTrackId]) ||
        buildTimingMap(parsed, {
          mode,
          colsPerBeat: cpb,
          maxGapBeats: maxGap,
          trimStartGaps: trimGaps
        });
      maxBeats = Math.max(maxBeats, activeTiming.totalBeats);

      const solved = solveFingering(activeTiming.slices, parsed.tuningMidi);
      playRef.current.timed = activeTiming;
      playRef.current.trackTimings = trackTimings;
      playRef.current.totalSongBeats = maxBeats;
      playRef.current.solvedSlices = solved;
      setTimed(activeTiming);
      sceneRef.current?.setStringCount(parsed.stringCount === 4 ? 4 : 6);

      if (preserveBeat) {
        seekToBeat(Math.min(savedBeat, Math.max(0, maxBeats - 0.05)));
      } else {
        seekToBeat(0);
      }
    },
    [seekToBeat]
  );

  const resolveTuningFromParsed = useCallback(
    (parsed: ParsedTab): GuitarTuning => {
      const all = [...TUNING_PRESETS, ...customTunings];
      if (parsed.detectedTuningId) {
        const byId = all.find((t) => t.id === parsed.detectedTuningId);
        if (byId) return byId;
      }
      const byMidi = all.find(
        (t) =>
          t.midi.length === parsed.tuningMidi.length &&
          t.midi.every((m, idx) => m === parsed.tuningMidi[idx])
      );
      if (byMidi) return byMidi;
      return {
        id: parsed.detectedTuningId || 'custom-detected',
        name: `Alt (${formatTuningDisplay(parsed.tuningLabels)})`,
        category: 'Custom',
        midi: [...parsed.tuningMidi],
        labels: [...parsed.tuningLabels],
        isCustom: true
      };
    },
    [customTunings]
  );

  const handleApplyTuning = useCallback(
    (nextTuning: GuitarTuning) => {
      setActiveTuning(nextTuning);
      playRef.current.tuningMidi = [...nextTuning.midi];

      if (playRef.current.parsedTab) {
        const updated = applyTuningToParsedTab(playRef.current.parsedTab, nextTuning);
        playRef.current.parsedTab = updated;
        const updatedTracks = playRef.current.tracks.map((tr) =>
          tr.id === playRef.current.activeTrackId ? { ...tr, parsed: updated } : tr
        );
        playRef.current.tracks = updatedTracks;
        setTracks(updatedTracks);
        setParsedTab(updated);
        recomputeTiming(
          updated,
          spacingMode,
          colsPerBeat,
          maxGapBeats,
          true,
          playRef.current.trimStartGaps,
          updatedTracks,
          playRef.current.activeTrackId
        );
        if (!playRef.current.isPlaying) {
          setHudMain('Ready');
          setHudDetail(`Press Space or Play · Tuning: ${formatTuningDisplay(nextTuning.labels)}`);
        }
        setLoadedSongInfo((prev) =>
          prev ? { ...prev, tuningLabel: formatTuningDisplay(nextTuning.labels) } : prev
        );
        if (isEditingTab && editorScore) {
          setEditorScore({
            ...editorScore,
            tracks: editorScore.tracks.map((tr) =>
              tr.id === playRef.current.activeTrackId
                ? {
                    ...tr,
                    tuningMidi: nextTuning.midi.slice(-tr.stringCount),
                    tuningLabels: nextTuning.labels.slice(-tr.stringCount)
                  }
                : tr
            )
          });
        }
      }
    },
    [colsPerBeat, editorScore, isEditingTab, maxGapBeats, recomputeTiming, spacingMode]
  );

  const loadRawSong = useCallback(
    (
      rawText: string,
      overrideBpm?: number,
      overrideTone?: TonePreset,
      overrideStyle?: ChordStyle,
      overrideRightHand?: RightHandStyle,
      titleQueryOverride?: string,
      overrideTimeSig?: { num: number; den: number },
      overrideCapo?: number
    ): boolean => {
      const activeStyle = overrideStyle ?? chordStyle;
      if (overrideStyle) setChordStyle(overrideStyle);

      const parsed = parseTabOrChordsFromRaw(rawText, activeStyle, overrideTimeSig);
      if (!parsed) return false;

      pausePlayback();
      setIsEditingTab(false);
      playRef.current.lastRawInput = rawText;
      setLoadedRawText(rawText);

      const initialTracks: TabTrack[] =
        parsed.tracks && parsed.tracks.length > 0
          ? parsed.tracks.map((tr) => ({ ...tr }))
          : [
              {
                id: 'track-0',
                name: parsed.stringCount === 4 ? 'Bass' : 'Guitar 1',
                instrument:
                  overrideTone ?? parsed.recommendedTone ?? (parsed.stringCount === 4 ? 'bass' : 'acoustic'),
                isBass: parsed.stringCount === 4,
                rightHand: overrideRightHand ?? parsed.recommendedRightHand,
                muted: false,
                solo: false,
                volume: 1.0,
                parsed
              }
            ];

      if (overrideTone && initialTracks.length === 1) {
        initialTracks[0].instrument = overrideTone;
      }

      const firstTrack =
        initialTracks.find((t) => !t.isBass && /\b(?:lead|solo|melody)\b/i.test(t.name)) ||
        initialTracks.find((t) => !t.isBass && t.parsed.events.length > 0) ||
        initialTracks.slice().sort((a, b) => b.parsed.events.length - a.parsed.events.length)[0] ||
        initialTracks[0];
      const activeParsed = firstTrack.parsed;
      const effectiveTone =
        overrideTone ?? parsed.recommendedTone ?? firstTrack.instrument ?? playRef.current.tone;

      playRef.current.tracks = initialTracks;
      playRef.current.activeTrackId = firstTrack.id;
      playRef.current.parsedTab = activeParsed;
      playRef.current.tuningMidi = activeParsed.tuningMidi;
      playRef.current.loopStartBeat = null;
      playRef.current.loopEndBeat = null;
      setTracks(initialTracks);
      setActiveTrackId(firstTrack.id);
      setParsedTab(activeParsed);
      setActiveTuning(resolveTuningFromParsed(activeParsed));
      setLoopStartBeat(null);
      setLoopEndBeat(null);

      const detectedName = [parsed.detectedTitle, parsed.detectedArtist]
        .filter(Boolean)
        .join(' ')
        .trim();
      setSongTitleQuery(titleQueryOverride || detectedName || '');

      const nextCapo = overrideCapo !== undefined ? overrideCapo : (parsed.detectedCapo ?? 0);
      playRef.current.capoFret = nextCapo;
      setCapoFret(nextCapo);
      sceneRef.current?.setCapo(nextCapo);
      sceneRef.current?.setStringCount(activeParsed.stringCount === 4 ? 4 : 6);

      const nextBpm = overrideBpm ?? parsed.detectedBpm;
      if (nextBpm) {
        playRef.current.bpm = nextBpm;
        setBpm(nextBpm);
      }

      setTone(effectiveTone);
      playRef.current.tone = effectiveTone;
      audioRef.current?.setTone(effectiveTone);
      lastStageToneRef.current = effectiveTone;
      sceneRef.current?.setInstrumentModel(effectiveTone);

      if (!overrideStyle) {
        const autoRegs = parsed.autoRegions ? parsed.autoRegions.map((r) => ({ ...r })) : [];
        playRef.current.regions = autoRegs;
        setRegions(autoRegs);
        setSelectedRegionId(null);
      }

      const rh: RightHandStyle =
        overrideRightHand ??
        firstTrack.rightHand ??
        parsed.recommendedRightHand ??
        (effectiveTone === 'nylon' ? 'fingerstyle' : 'pick');
      setRightHandStyle(rh);
      sceneRef.current?.setRightHandStyle(rh);

      recomputeTiming(
        activeParsed,
        spacingMode,
        colsPerBeat,
        maxGapBeats,
        false,
        playRef.current.trimStartGaps,
        initialTracks,
        firstTrack.id
      );

      setHudMain('Ready');
      const capoTag = nextCapo > 0 ? ` · Capo ${nextCapo}` : '';
      const trackTag = initialTracks.length >= 2 ? ` · ${initialTracks.length} Tracks` : '';
      setHudDetail(
        `Press Space or Play · Tuning: ${formatTuningDisplay(activeParsed.tuningLabels)}${capoTag}${trackTag}`
      );
      setActiveLyric('');
      setLoadedSongInfo({
        title: parsed.detectedTitle || titleQueryOverride || 'Loaded Tab',
        artist: parsed.detectedArtist,
        type: parsed.isChordSheet ? 'Chords' : activeParsed.stringCount === 4 ? 'Bass' : 'Tab',
        tuningLabel: formatTuningDisplay(activeParsed.tuningLabels),
        capo: nextCapo,
        bpm: nextBpm ?? playRef.current.bpm,
        timeSigNum: parsed.timeSigNum,
        timeSigDen: parsed.timeSigDen,
        tone: effectiveTone,
        chordStyle: parsed.isChordSheet ? activeStyle : undefined,
        rightHand: rh
      });
      return true;
    },
    [
      chordStyle,
      colsPerBeat,
      maxGapBeats,
      pausePlayback,
      recomputeTiming,
      resolveTuningFromParsed,
      spacingMode
    ]
  );

  const handleSelectTrack = useCallback(
    (trackId: string) => {
      const tr = playRef.current.tracks.find((item) => item.id === trackId);
      if (!tr) return;
      const curBeat = playRef.current.currentBeat;
      playRef.current.activeTrackId = tr.id;
      playRef.current.parsedTab = tr.parsed;
      playRef.current.tuningMidi = tr.parsed.tuningMidi;
      playRef.current.tone = tr.instrument;
      setActiveTrackId(tr.id);
      setParsedTab(tr.parsed);
      setActiveTuning(resolveTuningFromParsed(tr.parsed));
      setTone(tr.instrument);
      audioRef.current?.setTone(tr.instrument);
      lastStageToneRef.current = tr.instrument;
      sceneRef.current?.setInstrumentModel(tr.instrument);
      sceneRef.current?.setStringCount(tr.parsed.stringCount === 4 ? 4 : 6);
      if (tr.rightHand) {
        setRightHandStyle(tr.rightHand);
        sceneRef.current?.setRightHandStyle(tr.rightHand);
      }

      const tm = playRef.current.trackTimings[tr.id] ?? buildTimingMap(tr.parsed, {
        mode: spacingMode,
        colsPerBeat,
        maxGapBeats,
        trimStartGaps: playRef.current.trimStartGaps
      });
      const solved = solveFingering(tm.slices, tr.parsed.tuningMidi);
      playRef.current.timed = tm;
      playRef.current.solvedSlices = solved;
      setTimed(tm);

      let ns = solved.findIndex((sl) => sl.beat >= curBeat - 0.001);
      if (ns === -1) ns = solved.length;
      playRef.current.nextSliceIdx = ns;
      const curSl = solved[Math.max(0, ns - 1)] ?? solved[0] ?? null;
      const nextSl = solved[ns] ?? null;
      sceneRef.current?.setTargetPose(curSl, nextSl, 0);
      if (curSl) updateHUDForSlice(curSl);
    },
    [colsPerBeat, maxGapBeats, resolveTuningFromParsed, spacingMode, updateHUDForSlice]
  );

  const handleToggleTrackMute = useCallback((trackId: string) => {
    const next = playRef.current.tracks.map((tr) =>
      tr.id === trackId ? { ...tr, muted: !tr.muted } : tr
    );
    playRef.current.tracks = next;
    setTracks(next);
    const updated = next.find((t) => t.id === trackId);
    if (updated?.muted) audioRef.current?.stopTrack(trackId);
  }, []);

  const handleToggleTrackSolo = useCallback((trackId: string) => {
    const next = playRef.current.tracks.map((tr) =>
      tr.id === trackId ? { ...tr, solo: !tr.solo } : tr
    );
    playRef.current.tracks = next;
    setTracks(next);
    const anySolo = next.some((t) => t.solo);
    if (anySolo) {
      next.forEach((t) => {
        if (!t.solo) audioRef.current?.stopTrack(t.id);
      });
    }
  }, []);

  const handleChangeTrackInstrument = useCallback((trackId: string, inst: TonePreset) => {
    const next = playRef.current.tracks.map((tr) =>
      tr.id === trackId ? { ...tr, instrument: inst } : tr
    );
    playRef.current.tracks = next;
    setTracks(next);
    if (isEditingTab && editorScore) {
      setEditorScore({
        ...editorScore,
        tracks: editorScore.tracks.map((tr) =>
          tr.id === trackId ? { ...tr, instrument: inst, stringCount: inst === 'bass' ? 4 : tr.stringCount } : tr
        )
      });
    }
    if (trackId === playRef.current.activeTrackId) {
      setTone(inst);
      playRef.current.tone = inst;
      audioRef.current?.setTone(inst);
      lastStageToneRef.current = inst;
      sceneRef.current?.setInstrumentModel(inst);
    }
  }, [editorScore, isEditingTab]);

  const handleOpenTabEditor = useCallback(() => {
    const score = parsedTabToEditableScore(playRef.current.parsedTab, playRef.current.tracks, {
      title: loadedSongInfo?.title || songTitleQuery || 'My Song',
      artist: loadedSongInfo?.artist,
      bpm: playRef.current.bpm,
      capo: playRef.current.capoFret,
      tone: playRef.current.tone,
      rightHand: rightHandStyle
    });
    if (playRef.current.tracks.length > 0 && score.tracks[0]) {
      // Align first track id with activeTrackId if currently focused
      const activeIdx = playRef.current.tracks.findIndex((t) => t.id === playRef.current.activeTrackId);
      if (activeIdx >= 0 && score.tracks[activeIdx]) {
        setActiveTrackId(score.tracks[activeIdx].id);
        playRef.current.activeTrackId = score.tracks[activeIdx].id;
      }
    }
    setEditorScore(score);
    setIsEditingTab(true);
    if (viewMode === 'stage') setViewMode('split');
  }, [loadedSongInfo?.artist, loadedSongInfo?.title, rightHandStyle, songTitleQuery, viewMode]);

  const handleEditorScoreChange = useCallback(
    (
      nextScore: EditableScore,
      audition?: { stringIdx: number; note: EditableNote; trackId: string }
    ) => {
      setEditorScore(nextScore);
      const compiledAll = compileEditableScoreToParsed(nextScore);
      const compiledTracks: TabTrack[] = nextScore.tracks.map((tr) => ({
        id: tr.id,
        name: tr.name,
        instrument: tr.instrument,
        isBass: tr.stringCount === 4,
        rightHand: tr.rightHand,
        muted: tr.muted,
        solo: tr.solo,
        volume: tr.volume ?? 1,
        parsed: compileEditableTrack(nextScore, tr).parsed
      }));

      const curTrack =
        compiledTracks.find((t) => t.id === playRef.current.activeTrackId) || compiledTracks[0];
      const activeParsed = curTrack ? curTrack.parsed : compiledAll;

      playRef.current.tracks = compiledTracks;
      playRef.current.activeTrackId = curTrack?.id || 'track-0';
      playRef.current.parsedTab = activeParsed;
      playRef.current.tuningMidi = activeParsed.tuningMidi;
      setTracks(compiledTracks);
      setActiveTrackId(curTrack?.id || 'track-0');
      setParsedTab(activeParsed);
      setActiveTuning(resolveTuningFromParsed(activeParsed));
      setPresetId('__loaded__');
      setLoadedSongInfo((prev) => ({
        ...(prev || { bpm: nextScore.bpm, tone: curTrack?.instrument || tone }),
        title: nextScore.title || 'Edited Song',
        artist: nextScore.artist,
        bpm: nextScore.bpm,
        capo: nextScore.capo,
        tone: curTrack?.instrument || tone
      }));

      recomputeTiming(
        activeParsed,
        spacingMode,
        colsPerBeat,
        maxGapBeats,
        true,
        playRef.current.trimStartGaps,
        compiledTracks,
        curTrack?.id
      );

      if (audition) {
        const audTr = compiledTracks.find((t) => t.id === audition.trackId) || curTrack;
        const tMidi = audTr?.parsed.tuningMidi ?? activeParsed.tuningMidi;
        const strIdx = audition.stringIdx;
        const note = audition.note;
        const fret = note.isMute ? 0 : note.fret;
        const midi = tMidi[strIdx] + fret;
        const capoShift = audTr?.isBass ? 0 : playRef.current.capoFret;
        audioRef.current?.pluck(
          midi + capoShift,
          strIdx,
          0,
          note.isMute ? 'mute' : note.tech,
          0.8,
          audTr?.instrument || tone,
          {
            isBassPitch: audTr?.isBass,
            bendSemitones: note.bendSemitones,
            bendRelease: note.bendRelease,
            hasVibrato: note.hasVibrato,
            trillMidi: note.trillFret !== undefined ? tMidi[strIdx] + note.trillFret + capoShift : undefined
          }
        );
        sceneRef.current?.triggerString(strIdx, fret);
        sceneRef.current?.setTargetPose({
          col: 0,
          beat: 0,
          handBaseFret: Math.max(1, fret - 1),
          isBarre: false,
          displayNotes: [
            {
              col: 0,
              stringIdx: strIdx,
              fret,
              tech: note.isMute ? 'mute' : note.tech,
              midi,
              bendSemitones: note.bendSemitones,
              hasVibrato: note.hasVibrato
            }
          ],
          notes: [{ col: 0, stringIdx: strIdx, fret, tech: note.isMute ? 'mute' : note.tech, midi }],
          assignments:
            fret > 0
              ? [
                  {
                    note: {
                      col: 0,
                      stringIdx: strIdx,
                      fret,
                      tech: note.isMute ? 'mute' : note.tech,
                      midi,
                      bendSemitones: note.bendSemitones,
                      hasVibrato: note.hasVibrato
                    },
                    finger: 1,
                    barre: false
                  }
                ]
              : []
        });
        setHudMain(note.isMute ? 'X' : midiToName(midi + capoShift));
        setHudDetail(
          `String ${strIdx + 1} · ${note.isMute ? 'Muted' : `Fret ${fret}`}${
            note.tech !== 'pick' ? ` (${note.tech})` : ''
          }`
        );
      }
    },
    [colsPerBeat, maxGapBeats, recomputeTiming, resolveTuningFromParsed, spacingMode, tone]
  );

  const applySongProfile = useCallback(
    (profile: BpmLookupResult, bpmChosen: number, queryUsed: string) => {
      const nextBpm = Math.max(40, Math.min(220, bpmChosen));
      const wasPlaying = playRef.current.isPlaying;
      const curBeat = playRef.current.currentBeat;

      setSongTitleQuery(queryUsed);

      if (profile.recommendedTone) {
        const recTone = profile.recommendedTone;
        setTone(recTone);
        playRef.current.tone = recTone;
        audioRef.current?.setTone(recTone);
        lastStageToneRef.current = recTone;
        sceneRef.current?.setInstrumentModel(recTone);
        const syncedTracks = playRef.current.tracks.map((tr) =>
          tr.id === playRef.current.activeTrackId ? { ...tr, instrument: recTone } : tr
        );
        playRef.current.tracks = syncedTracks;
        setTracks(syncedTracks);
      }

      if (profile.recommendedRightHand) {
        setRightHandStyle(profile.recommendedRightHand);
        sceneRef.current?.setRightHandStyle(profile.recommendedRightHand);
      }

      if (profile.recommendedChordStyle) {
        setChordStyle(profile.recommendedChordStyle);
      }

      const overrideTimeSig = profile.timeSigNum
        ? { num: profile.timeSigNum, den: profile.timeSigDen || 4 }
        : undefined;

      const curParsed = playRef.current.parsedTab;
      if (curParsed?.isChordSheet && playRef.current.lastRawInput) {
        loadRawSong(
          playRef.current.lastRawInput,
          nextBpm,
          profile.recommendedTone,
          profile.recommendedChordStyle ?? chordStyle,
          profile.recommendedRightHand,
          queryUsed,
          overrideTimeSig
        );
        seekToBeat(Math.min(curBeat, playRef.current.timed?.totalBeats ?? curBeat));
        if (wasPlaying) startPlayback();
      } else {
        playRef.current.bpm = nextBpm;
        setBpm(nextBpm);
        if (curParsed) {
          const updatedParsed: ParsedTab = overrideTimeSig
            ? {
                ...curParsed,
                timeSigNum: overrideTimeSig.num,
                timeSigDen: overrideTimeSig.den
              }
            : curParsed;
          playRef.current.parsedTab = updatedParsed;
          setParsedTab(updatedParsed);
          recomputeTiming(updatedParsed, spacingMode, colsPerBeat, maxGapBeats, true);
        }
        if (wasPlaying) seekToBeat(playRef.current.currentBeat);
      }

      setLoadedSongInfo((prev) => ({
        ...(prev || {
          title: profile.title,
          artist: profile.artist,
          tuningLabel: formatTuningDisplay(activeTuning.labels),
          capo: playRef.current.capoFret,
          tone: playRef.current.tone,
          bpm: nextBpm
        }),
        title: profile.title || prev?.title || queryUsed,
        artist: profile.artist || prev?.artist,
        key: profile.key || prev?.key,
        bpm: nextBpm,
        timeSigNum: overrideTimeSig?.num ?? prev?.timeSigNum,
        timeSigDen: overrideTimeSig?.den ?? prev?.timeSigDen,
        tone: profile.recommendedTone ?? prev?.tone ?? playRef.current.tone,
        chordStyle: profile.recommendedChordStyle ?? prev?.chordStyle,
        rightHand: profile.recommendedRightHand ?? prev?.rightHand,
        previewUrl: profile.previewUrl ?? prev?.previewUrl,
        profile
      }));

      const summaryParts: string[] = [];
      if (profile.key) summaryParts.push(`Key ${profile.key}`);
      if (profile.timeSigNum) summaryParts.push(`${profile.timeSigNum}/${profile.timeSigDen || 4}`);
      summaryParts.push(`${nextBpm} BPM`);
      if (profile.recommendedTone) {
        summaryParts.push(getInstrumentOption(profile.recommendedTone).shortLabel);
      }
      setHudMain(profile.title);
      setHudDetail(`Matched Profile · ${summaryParts.join(' · ')}`);
    },
    [
      chordStyle,
      colsPerBeat,
      loadRawSong,
      maxGapBeats,
      recomputeTiming,
      seekToBeat,
      spacingMode,
      startPlayback
    ]
  );

  // Initialize Audio + Three.js Scene once
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const audio = new KarplusStrongEngine();
    audioRef.current = audio;
    const drums = new DrumEngine();
    drums.setVolume(playRef.current.drumVolume);
    drumsRef.current = drums;

    let scene: GuitarScene | null = null;
    try {
      scene = new GuitarScene(
        container,
        (stringIdx, fret) => {
          const midi = playRef.current.tuningMidi[stringIdx] + fret + playRef.current.capoFret;
          audio.pluck(midi, stringIdx, 0, 'pick');
          scene?.triggerString(stringIdx, fret);
          scene?.setTargetPose({
            col: 0,
            beat: 0,
            handBaseFret: Math.max(1, fret),
            isBarre: false,
            displayNotes: [{ col: 0, stringIdx, fret, tech: 'pick', midi }],
            notes: [{ col: 0, stringIdx, fret, tech: 'pick', midi }],
            assignments:
              fret > 0
                ? [{ note: { col: 0, stringIdx, fret, tech: 'pick', midi }, finger: 1, barre: false }]
                : []
          });
          setHudMain(midiToName(midi));
          const capoNote = playRef.current.capoFret > 0 ? ` (Capo ${playRef.current.capoFret})` : '';
          setHudDetail(`Play-Along · S${stringIdx + 1} Fret ${fret}${capoNote}`);
        },
        (fingers) => setActiveFingers(new Set(fingers)),
        (lost) => setContextLost(lost)
      );
      scene.setTheme(isDark);
      scene.setHandedness(handedness);
      sceneRef.current = scene;
      setContextLost(false);
    } catch {
      scene = null;
      sceneRef.current = null;
      setContextLost(true);
    }

    // Load initial preset
    const initial = PRESET_SONGS[0];
    loadRawSong(
      initial.text,
      initial.bpm,
      initial.tone,
      initial.style,
      initial.rightHand,
      initial.label.replace(/\s*\([^)]*\)\s*$/, '').trim(),
      initial.timeSigNum ? { num: initial.timeSigNum, den: initial.timeSigDen || 4 } : undefined
    );

    const onResize = () => scene?.resize();
    window.addEventListener('resize', onResize);
    const resizeObs =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => scene?.resize())
        : null;
    resizeObs?.observe(container);

    // Decoupled 25ms Precision Audio Scheduler + Latency-Compensated Visual Loop
    let frameId = 0;
    let lastTime = performance.now();
    let cancelled = false;
    const isSoftGl = scene ? scene.getIsSoftwareGl() : false;

    const advanceAndScheduleAudio = () => {
      if (cancelled) return;
      const pr = playRef.current;
      if (!pr.isPlaying || !audio.ctx || !pr.timed) return;

      const nowAudio = audio.ctx.currentTime;
      if (nowAudio < pr.lastAudioClockTime) return;

      const dtAudio = Math.min(0.2, nowAudio - pr.lastAudioClockTime);
      pr.lastAudioClockTime = nowAudio;
      const playBeat = advanceBeatsWithRegions(
        pr.currentBeat,
        dtAudio,
        pr.bpm,
        pr.speed,
        pr.regions
      );

      const lStart = pr.loopEnabled && pr.loopStartBeat !== null ? pr.loopStartBeat : 0;
      const maxTotalBeats = Math.max(pr.timed.totalBeats, pr.totalSongBeats || pr.timed.totalBeats);
      const lEnd =
        pr.loopEnabled && pr.loopEndBeat !== null && pr.loopEndBeat > lStart
          ? pr.loopEndBeat
          : maxTotalBeats;

      if (playBeat >= lEnd) {
        if (pr.loopEnabled) {
          seekToBeat(lStart);
        } else {
          stopPlayback();
        }
        return;
      }

      pr.currentBeat = playBeat;
      const outLatSec = getTotalAudioLatencySec(audio.ctx);
      const curRegion = getRegionAtBeat(pr.regions, playBeat);
      const curRegionBpm = curRegion?.bpm ?? pr.bpm;
      const visualBeat = Math.max(0, playBeat - (outLatSec * curRegionBpm * pr.speed) / 60);
      pr.visualBeat = visualBeat;

      const lookaheadBeats = (0.18 * curRegionBpm * pr.speed) / 60;
      const horizonBeat = Math.min(lEnd, playBeat + lookaheadBeats);

      // Schedule events across all audible tracks independently (Songsterr multi-track)
      if (pr.tracks.length > 0) {
        const anySolo = pr.tracks.some((tr) => tr.solo);
        for (const tr of pr.tracks) {
          const isAudible = anySolo ? tr.solo : !tr.muted;
          const tm = pr.trackTimings[tr.id];
          if (!tm) continue;
          let idx = pr.trackNextEventIdx[tr.id] ?? 0;
          const trackCapo = tr.id === pr.activeTrackId ? pr.capoFret : (tr.parsed.detectedCapo ?? 0);

          while (idx < tm.events.length) {
            const ev = tm.events[idx];
            if (ev.beat > horizonBeat) break;
            if (isAudible) {
              const strumDelay = ev.strumDir
                ? (ev.strumOrder || 0) * (ev.strumDir === 'D' ? 0.0085 : 0.0065)
                : 0;
              const evTime =
                nowAudio +
                beatsRangeToSec(playBeat, ev.beat, pr.bpm, pr.speed, pr.regions) +
                strumDelay;
              const regInst =
                tr.id === pr.activeTrackId ? getRegionAtBeat(pr.regions, ev.beat)?.instrument : undefined;
              const evTone = regInst ?? tr.instrument;
              if (evTime >= nowAudio - 0.18) {
                audio.pluck(
                  ev.midi + trackCapo,
                  ev.stringIdx,
                  Math.max(nowAudio, evTime),
                  ev.tech,
                  (ev.vel || 0.72) * (tr.volume ?? 1),
                  evTone,
                  {
                    voiceKey: `${tr.id}:${ev.stringIdx}`,
                    isBassPitch: tr.isBass,
                    fromMidi: ev.fromMidi !== undefined ? ev.fromMidi + trackCapo : undefined,
                    bendSemitones: ev.bendSemitones,
                    bendRelease: ev.bendRelease,
                    hasVibrato: ev.hasVibrato,
                    trillMidi: ev.trillMidi !== undefined ? ev.trillMidi + trackCapo : undefined
                  }
                );
              }
            }
            idx++;
          }
          pr.trackNextEventIdx[tr.id] = idx;
        }
      } else {
        while (pr.nextEventIdx < pr.timed.events.length) {
          const ev = pr.timed.events[pr.nextEventIdx];
          if (ev.beat > horizonBeat) break;
          const strumDelay = ev.strumDir
            ? (ev.strumOrder || 0) * (ev.strumDir === 'D' ? 0.0085 : 0.0065)
            : 0;
          const evTime =
            nowAudio +
            beatsRangeToSec(playBeat, ev.beat, pr.bpm, pr.speed, pr.regions) +
            strumDelay;
          const evTone = getRegionAtBeat(pr.regions, ev.beat)?.instrument ?? pr.tone;
          if (evTime >= nowAudio - 0.18) {
            audio.pluck(
              ev.midi + pr.capoFret,
              ev.stringIdx,
              Math.max(nowAudio, evTime),
              ev.tech,
              ev.vel || 0.72,
              evTone,
              {
                voiceKey: `main:${ev.stringIdx}`,
                isBassPitch: pr.parsedTab?.stringCount === 4,
                fromMidi: ev.fromMidi !== undefined ? ev.fromMidi + pr.capoFret : undefined,
                bendSemitones: ev.bendSemitones,
                bendRelease: ev.bendRelease,
                hasVibrato: ev.hasVibrato,
                trillMidi: ev.trillMidi !== undefined ? ev.trillMidi + pr.capoFret : undefined
              }
            );
          }
          pr.nextEventIdx++;
        }
      }

      if (pr.metronomeEnabled) {
        const bpb = Math.max(
          2,
          Math.round(
            pr.parsedTab?.timeSigDen === 8
              ? Math.max(2, (pr.parsedTab.timeSigNum || 6) / 2)
              : pr.parsedTab?.timeSigNum || 4
          )
        );
        while (pr.nextMetroBeat <= horizonBeat) {
          const mTime =
            nowAudio +
            beatsRangeToSec(playBeat, pr.nextMetroBeat, pr.bpm, pr.speed, pr.regions);
          if (mTime >= nowAudio - 0.02) {
            audio.playMetronomeClick(
              Math.max(nowAudio, mTime),
              pr.nextMetroBeat % bpb === 0
            );
          }
          pr.nextMetroBeat++;
        }
      }

      // Smart style/meter/energy-adaptive drum accompaniment synced to the exact same Web Audio clock
      if (pr.drumsEnabled && drumsRef.current && audio.ctx) {
        const dest = audio.getMixDestination();
        if (dest) {
          drumsRef.current.attach(audio.ctx, dest);
        }
        const pt = pr.parsedTab;
        const bpb = Math.max(
          2,
          pt?.timeSigDen === 8
            ? Math.max(2, (pt.timeSigNum || 6) / 2)
            : pt?.timeSigNum || 4
        );
        const startBar = Math.max(0, Math.floor(Math.max(playBeat, pr.drumLastScheduledBeat + 0.0001) / bpb));
        const endBar = Math.floor(horizonBeat / bpb);
        for (let barIdx = startBar; barIdx <= endBar; barIdx++) {
          const barStart = barIdx * bpb;
          const barEnd = barStart + bpb;
          const barTone = getRegionAtBeat(pr.regions, barStart)?.instrument ?? pr.tone;
          const barBpm = getRegionAtBeat(pr.regions, barStart)?.bpm ?? pr.bpm;
          const resolved = resolveDrumGroove(pr.drumGroove, {
            tone: barTone,
            chordStyle: pr.chordStyle,
            timeSigNum: pt?.timeSigNum,
            timeSigDen: pt?.timeSigDen,
            bpm: barBpm,
            isShuffle: pt?.isShuffle,
            genre: pr.genre
          });

          // Estimate musical energy from note density in this bar so quiet intros stay delicate
          let noteCount = 0;
          const evs = pr.timed.events;
          for (let ei = 0; ei < evs.length; ei++) {
            const eb = evs[ei].beat;
            if (eb >= barStart && eb < barEnd) noteCount++;
            else if (eb >= barEnd) break;
          }
          const barEnergy =
            noteCount === 0
              ? 0.5
              : Math.min(1.05, Math.max(0.58, 0.55 + noteCount / (bpb * 3.8)));

          const barHits = buildDrumBarPattern(resolved, barIdx, bpb, barEnergy);
          for (const hit of barHits) {
            const hitBeat = barStart + hit.beatOffset;
            if (hitBeat <= pr.drumLastScheduledBeat + 0.0001 || hitBeat > horizonBeat) continue;
            if (hitBeat < playBeat - 0.025) continue;
            const humanJitter = hit.voice === 'kick' ? 0 : (Math.random() - 0.5) * 0.006;
            const dTime =
              nowAudio +
              beatsRangeToSec(playBeat, hitBeat, pr.bpm, pr.speed, pr.regions) +
              humanJitter;
            if (dTime >= nowAudio - 0.02) {
              drumsRef.current.trigger(hit.voice, Math.max(nowAudio, dTime), hit.vel);
            }
            if (hitBeat > pr.drumLastScheduledBeat) {
              pr.drumLastScheduledBeat = hitBeat;
            }
          }
        }
      }
    };

    const audioTimerId = window.setInterval(advanceAndScheduleAudio, 25);

    const afterDraw = (cb: () => void) => {
      if (!scene) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const gl = scene.getGlContext();
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (cancelled) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (cancelled) return;
      const nowMs = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
      lastTime = nowMs;

      const pr = playRef.current;
      if (pr.isPlaying && audio.ctx && pr.timed) {
        // Re-sample audio clock cleanly for buttery 60fps UI cursor, locked to speaker latency
        advanceAndScheduleAudio();
        const visualBeat = pr.visualBeat;
        setCurrentBeat(visualBeat);
        updateLyricForBeat(visualBeat);

        const curStageTone = getRegionAtBeat(pr.regions, visualBeat)?.instrument ?? pr.tone;
        if (curStageTone !== lastStageToneRef.current) {
          lastStageToneRef.current = curStageTone;
          scene?.setInstrumentModel(curStageTone);
        }

        let triggered = false;
        while (pr.nextSliceIdx < pr.solvedSlices.length) {
          const sl = pr.solvedSlices[pr.nextSliceIdx];
          if (sl.beat > visualBeat + 0.01) break;
          const nextSl = pr.solvedSlices[pr.nextSliceIdx + 1] ?? null;
          scene?.setTargetPose(sl, nextSl, 0);
          const sDir = sl.notes[0]?.strumDir || null;
          for (const n of sl.notes) {
            scene?.triggerString(n.stringIdx, n.fret, sDir, n.tech, n.vel ?? 0.72);
          }
          updateHUDForSlice(sl);
          pr.nextSliceIdx++;
          triggered = true;
        }

        // Smooth anticipation right before the next chord/position change
        if (!triggered && pr.nextSliceIdx > 0 && pr.nextSliceIdx < pr.solvedSlices.length) {
          const curSl = pr.solvedSlices[pr.nextSliceIdx - 1];
          const nextSl = pr.solvedSlices[pr.nextSliceIdx];
          const dist = nextSl.beat - visualBeat;
          if (dist > 0 && dist < 0.28) {
            const blend = 1 - dist / 0.28;
            scene?.setTargetPose(curSl, nextSl, blend);
          }
        }
      }

      if (audio.micAnalyser) {
        setMicLevel(audio.getMicLevel());
      }

      scene?.update(dt, nowMs / 1000);

      if (isSoftGl && scene) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.clearInterval(audioTimerId);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      resizeObs?.disconnect();
      scene?.dispose();
      audio.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard play-along, note stepping & Space transport
  useEffect(() => {
    const JAM_KEYS: Record<string, number> = {
      a: 0,
      s: 2,
      d: 4,
      f: 5,
      g: 7,
      h: 9,
      j: 11,
      k: 12,
      l: 14
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (importOpen || tabSearchOpen || tuningModalOpen || bpmLookupOpen || isEditingTab) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (playRef.current.isPlaying) pausePlayback();
        else startPlayback();
        return;
      }

      if (e.code === 'ArrowRight') {
        e.preventDefault();
        stepSlice(1);
        return;
      }
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        stepSlice(-1);
        return;
      }

      if (e.key >= '1' && e.key <= '6') {
        const s = parseInt(e.key, 10) - 1;
        const midi = playRef.current.tuningMidi[s] + playRef.current.capoFret;
        audioRef.current?.pluck(midi, s, 0, 'pick');
        sceneRef.current?.triggerString(s, 0);
        setHudMain(midiToName(midi));
        const capoNote = playRef.current.capoFret > 0 ? ` · Capo ${playRef.current.capoFret}` : '';
        setHudDetail(`Jam String ${s + 1} · Open${capoNote}`);
        return;
      }

      const k = e.key.toLowerCase();
      if (JAM_KEYS[k] !== undefined) {
        const fret = JAM_KEYS[k];
        const s = fret > 9 ? 0 : 1;
        const midi = playRef.current.tuningMidi[s] + fret + playRef.current.capoFret;
        audioRef.current?.pluck(midi, s, 0, 'pick');
        sceneRef.current?.triggerString(s, fret);
        sceneRef.current?.setTargetPose({
          col: 0,
          beat: 0,
          handBaseFret: Math.max(1, fret - 1),
          isBarre: false,
          displayNotes: [{ col: 0, stringIdx: s, fret, tech: 'pick', midi }],
          notes: [{ col: 0, stringIdx: s, fret, tech: 'pick', midi }],
          assignments:
            fret > 0
              ? [{ note: { col: 0, stringIdx: s, fret, tech: 'pick', midi }, finger: 1, barre: false }]
              : []
        });
        setHudMain(midiToName(midi));
        setHudDetail(`Jam String ${s + 1} · Fret ${fret}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [importOpen, tabSearchOpen, tuningModalOpen, bpmLookupOpen, isEditingTab, pausePlayback, startPlayback, stepSlice]);

  const handlePresetChange = (id: string) => {
    setPresetId(id);
    const p = PRESET_SONGS.find((s) => s.id === id);
    if (p) {
      const cleanTitle = p.label.replace(/\s*\([^)]*\)\s*$/, '').trim();
      loadRawSong(
        p.text,
        p.bpm,
        p.tone,
        p.style,
        p.rightHand,
        cleanTitle,
        p.timeSigNum ? { num: p.timeSigNum, den: p.timeSigDen || 4 } : undefined
      );
    }
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const list = tapTimesRef.current.filter((t) => now - t < 2000);
    list.push(now);
    tapTimesRef.current = list;
    if (list.length >= 2) {
      let sum = 0;
      for (let i = 1; i < list.length; i++) sum += list[i] - list[i - 1];
      const nextBpm = Math.max(40, Math.min(220, Math.round(60000 / (sum / (list.length - 1)))));
      playRef.current.bpm = nextBpm;
      setBpm(nextBpm);
      if (playRef.current.isPlaying) seekToBeat(playRef.current.currentBeat);
    }
  };

  const handleToggleMic = async () => {
    if (!audioRef.current) return;
    try {
      const on = await audioRef.current.toggleMic();
      setMicActive(on);
      if (!on) setMicLevel(0);
    } catch (err) {
      setHudDetail(err instanceof Error ? err.message : 'Microphone unavailable');
    }
  };

  return (
    <div className="flex flex-col w-full h-[100dvh] bg-[#edf1f7] text-slate-900 dark:bg-[#080a0f] dark:text-slate-100 overflow-hidden transition-colors">
      {/* Studio Header */}
      <header className="px-2.5 sm:px-3.5 py-1.5 bg-white dark:bg-[#0d111a] border-b border-slate-200 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 z-20 transition-colors shrink-0">
        {/* Top Row: Brand + Mobile Quick Actions */}
        <div className="flex items-center justify-between gap-2 min-h-[38px] lg:shrink-0">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <div className="w-7 h-7 rounded-lg bg-teal-600 dark:bg-teal-400 text-white dark:text-slate-950 font-bold text-sm grid place-items-center shadow-sm">
              A
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              <span className="sm:hidden">AETHER</span>
              <span className="hidden sm:inline">AETHER Guitar Studio</span>
            </span>
          </div>

          {/* Mobile Quick Controls */}
          <div className="flex items-center gap-1.5 lg:hidden">
            <button
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>

            <button
              onClick={() => setTabSearchOpen(true)}
              aria-label="Search tabs online"
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-teal-700 dark:text-teal-300 border border-slate-200 dark:border-white/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Find</span>
            </button>

            <button
              onClick={() => (isEditingTab ? setIsEditingTab(false) : handleOpenTabEditor())}
              aria-label="Toggle GP8 Tab Editor"
              className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isEditingTab
                  ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-400/20 dark:border-amber-400/45 dark:text-amber-300'
                  : 'bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">{isEditingTab ? 'Done' : 'Edit'}</span>
            </button>

            <button
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Import
            </button>

            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle studio controls"
              aria-expanded={mobileMenuOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mobileMenuOpen
                  ? 'bg-teal-50 border-teal-300 text-teal-700 dark:bg-teal-400/15 dark:border-teal-400/40 dark:text-teal-300'
                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] dark:border-white/10 dark:text-slate-200'
              }`}
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span className="hidden xs:inline">Controls</span>
            </button>
          </div>
        </div>

        {/* Full Controls Strip (Inline on desktop, collapsible drawer on mobile/tablet) */}
        <div
          className={`${
            mobileMenuOpen ? 'flex' : 'hidden'
          } lg:flex min-w-0 items-center gap-1.5 flex-wrap flex-1 pt-1.5 border-t border-slate-200/80 dark:border-white/[0.06] lg:pt-0 lg:border-t-0 max-h-[42dvh] overflow-y-auto lg:max-h-none lg:overflow-visible`}
        >
          <select
            value={presetId}
            onChange={(e) => {
              if (e.target.value === '__loaded__') return;
              handlePresetChange(e.target.value);
            }}
            aria-label="Select Song Preset"
            className="flex-1 sm:flex-initial min-w-[140px] max-w-full sm:max-w-[190px] bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-2 lg:py-1.5 outline-none cursor-pointer"
          >
            {presetId === '__loaded__' && loadedSongInfo && (
              <option value="__loaded__">
                Loaded: {loadedSongInfo.title}
                {loadedSongInfo.artist ? ` — ${loadedSongInfo.artist}` : ''}
              </option>
            )}
            {PRESET_SONGS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 shrink-0 max-w-full">
            <select
              value={activeTuning.id}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__custom_modal__') {
                  setTuningModalOpen(true);
                  return;
                }
                const found = [...TUNING_PRESETS, ...customTunings].find((t) => t.id === val);
                if (found) handleApplyTuning(found);
              }}
              aria-label="Guitar Tuning"
              className="max-w-[165px] sm:max-w-[175px] bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-2 lg:py-1.5 outline-none cursor-pointer"
            >
              {activeTuning.id === 'custom-detected' && (
                <option value="custom-detected">
                  {activeTuning.name}
                </option>
              )}
              {(['Standard', 'Open', 'Drop', 'Lowered', 'Modal & Alt'] as const).map((cat) => (
                <optgroup key={cat} label={cat}>
                  {TUNING_PRESETS.filter((t) => t.category === cat).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({formatTuningDisplay(t.labels)})
                    </option>
                  ))}
                </optgroup>
              ))}
              {customTunings.length > 0 && (
                <optgroup label="Custom">
                  {customTunings.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({formatTuningDisplay(t.labels)})
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="__custom_modal__">+ Custom / Alt Tuning...</option>
            </select>

            <button
              onClick={() => setTuningModalOpen(true)}
              aria-label="Open Custom Alt Tuning Editor"
              title="Custom / Alt Tunings"
              className="p-2 lg:p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            <select
              value={capoFret}
              onChange={(e) => {
                const next = parseInt(e.target.value, 10);
                setCapoFret(next);
                playRef.current.capoFret = next;
                sceneRef.current?.setCapo(next);
                setHudMain(next > 0 ? `Capo ${next}` : 'Capo Off');
                const base = formatTuningDisplay(activeTuning.labels);
                const transposed = formatTuningDisplay(
                  activeTuning.midi.map((m) => midiToName(m + next).replace(/\d+$/, ''))
                );
                setHudDetail(
                  next > 0 ? `Transposed +${next} semitones · ${transposed}` : `Standard pitch · ${base}`
                );
                setLoadedSongInfo((prev) => (prev ? { ...prev, capo: next } : prev));
              }}
              aria-label="Capo Fret"
              title="Clamp a 3D capo on the fretboard and transpose pitch live"
              className={`bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-xs font-medium border rounded-lg px-2 py-2 lg:py-1.5 outline-none cursor-pointer shrink-0 ${
                capoFret > 0
                  ? 'border-teal-400 text-teal-700 dark:border-teal-400/50 dark:text-teal-300'
                  : 'border-slate-200 text-slate-800 dark:border-white/10 dark:text-slate-100'
              }`}
            >
              <option value={0}>Capo: Off</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((f) => (
                <option key={f} value={f}>
                  Capo {f}
                </option>
              ))}
            </select>
          </div>

          <select
            value={tone}
            onChange={(e) => {
              const t = e.target.value as TonePreset;
              setTone(t);
              playRef.current.tone = t;
              audioRef.current?.setTone(t);
              lastStageToneRef.current = t;
              sceneRef.current?.setInstrumentModel(t);
              const nextTracks = playRef.current.tracks.map((tr) =>
                tr.id === playRef.current.activeTrackId ? { ...tr, instrument: t } : tr
              );
              playRef.current.tracks = nextTracks;
              setTracks(nextTracks);
              setLoadedSongInfo((prev) => (prev ? { ...prev, tone: t } : prev));
            }}
            aria-label="Instrument & Tone"
            className="flex-1 sm:flex-initial min-w-[150px] max-w-full sm:max-w-[190px] bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-2 lg:py-1.5 outline-none cursor-pointer"
          >
            {(['Guitar', 'Keys & Harp', 'Winds & Strings', 'Bass'] as const).map((cat) => (
              <optgroup key={cat} label={cat}>
                {INSTRUMENT_OPTIONS.filter((opt) => opt.category === cat).map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-[#131926] border border-slate-200 dark:border-white/10 rounded-lg shrink-0">
            <button
              onClick={() => {
                setViewMode('split');
                setMobileMenuOpen(false);
              }}
              title="Split 3D Stage + Tab Sequencer"
              className={`inline-flex items-center gap-1 px-2.5 lg:px-2 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'split'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Split
            </button>
            <button
              onClick={() => {
                setViewMode('tab');
                setMobileMenuOpen(false);
              }}
              title="Full Tab Sheet + Live 3D Hands & Note View"
              className={`inline-flex items-center gap-1 px-2.5 lg:px-2 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'tab'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Tab View
            </button>
            <button
              onClick={() => {
                setViewMode('stage');
                setMobileMenuOpen(false);
              }}
              title="Full 3D Stage Only"
              className={`inline-flex items-center gap-1 px-2.5 lg:px-2 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'stage'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              3D Stage
            </button>
          </div>

          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-[#131926] border border-slate-200 dark:border-white/10 rounded-lg shrink-0">
            <button
              onClick={() => setHandedness('right')}
              title="Right-Handed Guitarist"
              className={`px-2.5 lg:px-2 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                handedness === 'right'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              RH
            </button>
            <button
              onClick={() => setHandedness('left')}
              title="Left-Handed Guitarist (Mirrored Guitar & Hands)"
              className={`px-2.5 lg:px-2 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                handedness === 'left'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              LH
            </button>
          </div>

          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-[#131926] border border-slate-200 dark:border-white/10 rounded-lg shrink-0">
            <button
              onClick={() => {
                setRightHandStyle('fingerstyle');
                sceneRef.current?.setRightHandStyle('fingerstyle');
              }}
              className={`px-2.5 lg:px-2 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                rightHandStyle === 'fingerstyle'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Fingerstyle
            </button>
            <button
              onClick={() => {
                setRightHandStyle('pick');
                sceneRef.current?.setRightHandStyle('pick');
              }}
              className={`px-2.5 lg:px-2 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                rightHandStyle === 'pick'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Pick / Strum
            </button>
          </div>

          <button
            onClick={() => {
              const next = !metronomeEnabled;
              playRef.current.metronomeEnabled = next;
              if (next) playRef.current.nextMetroBeat = Math.ceil(playRef.current.currentBeat);
              setMetronomeEnabled(next);
            }}
            className={`px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              metronomeEnabled
                ? 'bg-teal-50 border-teal-300 text-teal-700 dark:bg-teal-400/15 dark:border-teal-400/40 dark:text-teal-300'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] dark:border-white/10 dark:text-slate-200'
            }`}
          >
            Metronome
          </button>

          <button
            onClick={handleToggleMic}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 lg:py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              micActive
                ? 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-500/15 dark:border-rose-400/45 dark:text-rose-300'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] dark:border-white/10 dark:text-slate-200'
            }`}
          >
            {micActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            {micActive ? 'Mic Live' : 'Mic'}
          </button>
        </div>

        {/* Desktop Right Actions */}
        <div className="hidden lg:flex items-center gap-2 shrink-0 ml-auto">
          <button
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDark ? 'Light Mode' : 'Dark Mode'}
            className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>

          <button
            onClick={() => setTabSearchOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-teal-700 dark:text-teal-300 border border-slate-200 dark:border-white/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            Search Tabs
          </button>

          <button
            onClick={() => (isEditingTab ? setIsEditingTab(false) : handleOpenTabEditor())}
            title="Open GP8-style Tab Editor to write notes, bends, slides, chords, or compose a full song"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isEditingTab
                ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-400/20 dark:border-amber-400/45 dark:text-amber-300'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            {isEditingTab ? 'Viewing Editor' : 'Edit / Write Tab'}
          </button>

          <button
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Import Tab / Chords
          </button>
        </div>
      </header>

      {/* 3D Guitar & Hand Stage (compact Live Hands preview in Tab View, full stage otherwise) */}
      <div
        className={`relative bg-[#edf1f7] dark:bg-[#080a0f] overflow-hidden transition-colors ${
          viewMode === 'tab'
            ? 'h-[192px] sm:h-[236px] min-h-[168px] shrink-0 border-b border-slate-200 dark:border-white/[0.08]'
            : 'flex-1 min-h-[200px]'
        }`}
      >
        {/* Isolated WebGL Mount (never apply backdrop-blur over WebGL) */}
        <div ref={viewportRef} className="w-full h-full touch-none" />

        {contextLost && (
          <div className="absolute inset-0 bg-white/95 dark:bg-[#080a0f]/95 flex items-center justify-center text-sm text-slate-700 dark:text-slate-300 z-30">
            WebGL context paused — restoring 3D guitar stage...
          </div>
        )}

        {/* Top-Left Readout (solid translucent surface, zero backdrop-blur) */}
        <div className="absolute top-2.5 left-2.5 right-2.5 sm:right-auto sm:top-3.5 sm:left-4 flex flex-col gap-1.5 sm:gap-2 pointer-events-none sm:max-w-[440px] z-10">
          <div className="bg-white/95 dark:bg-[#0d111a]/92 border border-slate-200/90 dark:border-white/10 rounded-xl px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex items-center gap-2.5 sm:gap-3.5 shadow-sm dark:shadow-lg w-fit max-w-full">
            <div className="text-sm sm:text-lg font-bold tracking-tight text-teal-600 dark:text-teal-400 min-w-[48px] sm:min-w-[68px] whitespace-nowrap">
              {hudMain}
            </div>
            <div className="text-[10.5px] sm:text-[11.5px] text-slate-600 dark:text-slate-300 font-mono-tab leading-snug truncate">
              {hudDetail}
            </div>
          </div>

          {activeLyric && (
            <div className="bg-white/95 dark:bg-[#0d111a]/92 border border-sky-200 dark:border-sky-400/25 rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 text-[12px] sm:text-[13px] font-medium text-sky-900 dark:text-sky-100 shadow-xs w-fit max-w-full truncate">
              {activeLyric}
            </div>
          )}

          <div className="hidden sm:flex items-center gap-3 px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-white/90 dark:bg-[#0d111a]/85 rounded-lg border border-slate-200/80 dark:border-white/[0.06] w-fit shadow-xs">
            {FINGER_LEGEND.map((f) => {
              const lit = activeFingers.has(f.id);
              return (
                <span
                  key={f.id}
                  className={`inline-flex items-center gap-1.5 transition-colors ${
                    lit ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: f.color, opacity: lit ? 1 : 0.55 }}
                  />
                  {f.label}
                </span>
              );
            })}
          </div>
        </div>

        {/* Camera Presets (bottom-left scrollable strip on phones, top-right on desktop) */}
        <div className="absolute bottom-2 left-2 right-2 sm:bottom-auto sm:left-auto sm:top-3.5 sm:right-4 flex items-center gap-1.5 flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar z-10 pb-0.5 sm:pb-0">
          {CAMERA_PRESETS.map((cam) => (
            <button
              key={cam.id}
              onClick={() => {
                setActiveCam(cam.id);
                sceneRef.current?.setCameraPreset(cam.id);
              }}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shadow-xs shrink-0 ${
                activeCam === cam.id
                  ? 'bg-teal-50 border-teal-300 text-teal-800 dark:bg-teal-400/20 dark:border-teal-400/45 dark:text-teal-200'
                  : 'bg-white/92 hover:bg-slate-50 border-slate-200 text-slate-700 dark:bg-[#0d111a]/88 dark:hover:bg-[#171f30] dark:border-white/10 dark:text-slate-300'
              }`}
            >
              {cam.label}
            </button>
          ))}
        </div>

        {/* Subtle Bottom-Right Stage Hint & Mic Meter (kept clear of 3D Left Hand) */}
        <div className="hidden md:flex absolute bottom-2.5 right-4 left-4 items-center justify-end gap-3 pointer-events-none text-[11px] text-slate-500 dark:text-slate-400 z-10">
          {micActive && (
            <div className="flex items-center gap-2 bg-white/92 dark:bg-[#0d111a]/92 border border-slate-200 dark:border-white/10 px-2.5 py-1 rounded-lg shadow-xs">
              <span className="font-mono-tab text-[10px] text-slate-600 dark:text-slate-300">MIC IN</span>
              <div className="w-16 h-1.5 bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                <div
                  className="h-full bg-emerald-500 dark:bg-emerald-400 transition-[width] duration-75"
                  style={{ width: `${Math.round(micLevel * 100)}%` }}
                />
              </div>
            </div>
          )}
          {viewMode !== 'tab' && (
            <div className="bg-white/85 dark:bg-[#0d111a]/80 border border-slate-200/80 dark:border-white/[0.06] px-2.5 py-1 rounded-lg shadow-xs">
              Click fretboard or press keys <strong className="text-slate-800 dark:text-slate-200">1–6</strong> /{' '}
              <strong className="text-slate-800 dark:text-slate-200">A–L</strong> · <strong className="text-slate-800 dark:text-slate-200">←/→</strong> Step notes · Drag to orbit
            </div>
          )}
        </div>
      </div>

      {/* Transport & Calibration Bar */}
      <div className="w-full bg-white dark:bg-[#0d111a] border-t border-slate-200 dark:border-white/[0.08] px-2.5 sm:px-4 py-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 z-15 transition-colors shrink-0">
        <div className="min-w-0 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar lg:flex-wrap lg:overflow-visible pb-0.5 lg:pb-0">
          <button
            onClick={() => (isPlaying ? pausePlayback() : startPlayback())}
            className="inline-flex items-center justify-center gap-1.5 min-w-[78px] sm:min-w-[84px] min-h-[34px] px-3 sm:px-3.5 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg transition-colors cursor-pointer shadow-xs shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            onClick={stopPlayback}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 sm:px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer shrink-0"
          >
            <Square className="w-3 h-3" />
            <span className="hidden sm:inline">Stop</span>
          </button>

          <button
            onClick={() => {
              const next = !loopEnabled;
              playRef.current.loopEnabled = next;
              setLoopEnabled(next);
            }}
            className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer shrink-0 ${
              loopEnabled
                ? 'bg-teal-50 border-teal-300 text-teal-700 dark:bg-teal-400/15 dark:border-teal-400/40 dark:text-teal-300'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] dark:border-white/10 dark:text-slate-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Loop</span>
          </button>

          <button
            onClick={() => {
              const next = !countInEnabled;
              playRef.current.countInEnabled = next;
              setCountInEnabled(next);
            }}
            className={`min-h-[34px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap shrink-0 ${
              countInEnabled
                ? 'bg-teal-50 border-teal-300 text-teal-700 dark:bg-teal-400/15 dark:border-teal-400/40 dark:text-teal-300'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] dark:border-white/10 dark:text-slate-200'
            }`}
          >
            Count-In
          </button>

          <button
            onClick={() => {
              const next = !drumsEnabled;
              playRef.current.drumsEnabled = next;
              if (next) {
                playRef.current.drumLastScheduledBeat = playRef.current.currentBeat - 0.0005;
                if (audioRef.current) {
                  audioRef.current.init();
                  const dest = audioRef.current.getMixDestination();
                  if (audioRef.current.ctx && dest && drumsRef.current) {
                    drumsRef.current.attach(audioRef.current.ctx, dest);
                    drumsRef.current.setVolume(playRef.current.drumVolume);
                  }
                }
              }
              setDrumsEnabled(next);
            }}
            title="Smart adaptive drum accompaniment matched to this song's meter, tempo & style"
            className={`min-h-[34px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap shrink-0 ${
              drumsEnabled
                ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-400/20 dark:border-amber-400/45 dark:text-amber-300'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] dark:border-white/10 dark:text-slate-200'
            }`}
          >
            Drums
          </button>

          <div className="w-px h-5 bg-slate-200 dark:bg-white/10 mx-0.5 shrink-0" />

          <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <span>BPM</span>
            <input
              type="range"
              min={40}
              max={220}
              step={1}
              value={bpm}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                playRef.current.bpm = v;
                setBpm(v);
                setLoadedSongInfo((prev) => (prev ? { ...prev, bpm: v } : prev));
                if (playRef.current.isPlaying) seekToBeat(playRef.current.currentBeat);
              }}
              className="studio-slider w-16 sm:w-20"
            />
            <strong className="font-mono-tab tabular-nums text-slate-900 dark:text-slate-100 min-w-[28px] text-right">
              {getRegionAtBeat(regions, currentBeat)?.bpm ?? bpm}
            </strong>
            <div className="inline-flex items-center border border-slate-200 dark:border-white/10 rounded-md overflow-hidden">
              <button
                type="button"
                title="Halve BPM feel (÷2)"
                onClick={() => {
                  const v = Math.max(40, Math.round(bpm / 2));
                  playRef.current.bpm = v;
                  setBpm(v);
                  setLoadedSongInfo((prev) => (prev ? { ...prev, bpm: v } : prev));
                  if (playRef.current.isPlaying) seekToBeat(playRef.current.currentBeat);
                }}
                className="px-1.5 py-0.5 text-[10.5px] font-medium bg-slate-50 hover:bg-slate-200/70 dark:bg-[#151c2b] dark:hover:bg-[#1e2940] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                ÷2
              </button>
              <button
                type="button"
                title="Double BPM feel (×2)"
                onClick={() => {
                  const v = Math.min(220, Math.round(bpm * 2));
                  playRef.current.bpm = v;
                  setBpm(v);
                  setLoadedSongInfo((prev) => (prev ? { ...prev, bpm: v } : prev));
                  if (playRef.current.isPlaying) seekToBeat(playRef.current.currentBeat);
                }}
                className="px-1.5 py-0.5 text-[10.5px] font-medium bg-slate-50 hover:bg-slate-200/70 dark:bg-[#151c2b] dark:hover:bg-[#1e2940] text-slate-600 dark:text-slate-300 border-l border-slate-200 dark:border-white/10 cursor-pointer"
              >
                ×2
              </button>
            </div>
            {getRegionAtBeat(regions, currentBeat) && (
              <span className="text-[10.5px] font-medium text-amber-600 dark:text-amber-300 whitespace-nowrap">
                ({getInstrumentOption(getRegionAtBeat(regions, currentBeat)?.instrument ?? tone).shortLabel})
              </span>
            )}
          </div>

          <button
            onClick={handleTapTempo}
            className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer shrink-0"
          >
            Tap
          </button>

          <button
            onClick={() => setBpmLookupOpen(true)}
            title="Search SongBPM, Deezer, iTunes & MusicBrainz for BPM, Key, Meter, Genre & Groove"
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] text-teal-700 dark:text-teal-300 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Search className="w-3 h-3" />
            Song Info
          </button>

          <select
            value={speed}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              playRef.current.speed = v;
              setSpeed(v);
              if (playRef.current.isPlaying) seekToBeat(playRef.current.currentBeat);
            }}
            aria-label="Speed Multiplier"
            className="min-h-[34px] bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1.5 outline-none cursor-pointer shrink-0"
          >
            <option value={0.5}>0.50x</option>
            <option value={0.75}>0.75x</option>
            <option value={1}>1.00x</option>
            <option value={1.25}>1.25x</option>
            <option value={1.5}>1.50x</option>
          </select>

          <select
            value={chordStyle}
            onChange={(e) => {
              const st = e.target.value as ChordStyle;
              setChordStyle(st);
              if (playRef.current.parsedTab?.isChordSheet && playRef.current.lastRawInput) {
                const wasPlaying = playRef.current.isPlaying;
                const curBeat = playRef.current.currentBeat;
                const pt = playRef.current.parsedTab;
                loadRawSong(
                  playRef.current.lastRawInput,
                  undefined,
                  undefined,
                  st,
                  undefined,
                  undefined,
                  pt.timeSigNum ? { num: pt.timeSigNum, den: pt.timeSigDen || 4 } : undefined
                );
                seekToBeat(curBeat);
                if (wasPlaying) startPlayback();
              }
            }}
            aria-label="Chord Strumming or Picking Style"
            className="min-h-[34px] bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1.5 outline-none cursor-pointer shrink-0"
          >
            <option value="strumBallad">Strum: Ballad (D D U U D U)</option>
            <option value="strumFolk">Strum: Folk Groove (D D U D U)</option>
            <option value="strumDrive">Strum: Acoustic Drive (Alt Rock)</option>
            <option value="strumWaltz">Strum: Waltz (3/4)</option>
            <option value="strumJazz">Strum: Jazz Swing</option>
            <option value="strumPower">Strum: Rock Power (8ths)</option>
            <option value="pickArpeggio">Picking: Fingerpicking</option>
            <option value="pickWaltz">Picking: 3/4 · 6/8 Arpeggio</option>
            <option value="strumSimple">Strum: 1 Strum / Beat</option>
          </select>

          <button
            onClick={() => setMobileTuneOpen((v) => !v)}
            aria-label="Toggle mix and timing calibration sliders"
            className={`lg:hidden inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap shrink-0 ${
              mobileTuneOpen
                ? 'bg-teal-50 border-teal-300 text-teal-700 dark:bg-teal-400/15 dark:border-teal-400/40 dark:text-teal-300'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#151c2b] dark:hover:bg-[#1b2437] dark:border-white/10 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Tune
          </button>
        </div>

        <div
          className={`${
            mobileTuneOpen ? 'flex' : 'hidden'
          } lg:flex min-w-0 items-center gap-2.5 flex-wrap text-xs text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-200/80 dark:border-white/[0.06] lg:pt-0 lg:border-t-0`}
        >
          <div className="flex items-center gap-1.5">
            <span>Spacing</span>
            <select
              value={spacingMode}
              onChange={(e) => {
                const m = e.target.value as SpacingMode;
                setSpacingMode(m);
                if (playRef.current.parsedTab) {
                  recomputeTiming(playRef.current.parsedTab, m, colsPerBeat, maxGapBeats, true);
                }
              }}
              className="bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1 outline-none cursor-pointer"
            >
              <option value="auto">Auto (Bar-Aligned)</option>
              <option value="fixed">Fixed Cols/Beat</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span>Cols/Beat</span>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={colsPerBeat}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setColsPerBeat(v);
                if (playRef.current.parsedTab) {
                  recomputeTiming(playRef.current.parsedTab, spacingMode, v, maxGapBeats, true);
                }
              }}
              className="studio-slider w-16"
            />
            <strong className="font-mono-tab tabular-nums text-slate-900 dark:text-slate-100 min-w-[26px]">
              {colsPerBeat.toFixed(1)}
            </strong>
          </div>

          <div className="flex items-center gap-1.5">
            <span>Max Gap</span>
            <input
              type="range"
              min={1}
              max={9}
              step={0.5}
              value={maxGapBeats}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setMaxGapBeats(v);
                if (playRef.current.parsedTab) {
                  recomputeTiming(playRef.current.parsedTab, spacingMode, colsPerBeat, v, true);
                }
              }}
              className="studio-slider w-16"
            />
            <strong className="font-mono-tab tabular-nums text-slate-900 dark:text-slate-100 min-w-[20px]">
              {maxGapBeats >= 9 ? '∞' : maxGapBeats.toFixed(1)}
            </strong>
          </div>

          <div className="hidden lg:block w-px h-5 bg-slate-200 dark:bg-white/10" />

          <div className="flex items-center gap-1.5">
            <span>Groove</span>
            <select
              value={drumGroove}
              onChange={(e) => {
                const g = e.target.value as DrumGrooveId;
                playRef.current.drumGroove = g;
                setDrumGroove(g);
              }}
              aria-label="Drum Groove Style"
              className="bg-slate-50 hover:bg-slate-100 dark:bg-[#151c2b] text-xs font-medium text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1 outline-none cursor-pointer"
            >
              {DRUM_GROOVE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.id === 'auto'
                    ? `Auto (${getGrooveLabel(
                        resolveDrumGroove('auto', {
                          tone,
                          chordStyle,
                          timeSigNum: parsedTab?.timeSigNum,
                          timeSigDen: parsedTab?.timeSigDen,
                          bpm,
                          isShuffle: parsedTab?.isShuffle,
                          genre: loadedSongInfo?.profile?.genre
                        })
                      )})`
                    : opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span>Drums</span>
            <input
              type="range"
              min={0}
              max={1.2}
              step={0.05}
              value={drumVolume}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                playRef.current.drumVolume = v;
                setDrumVolume(v);
                drumsRef.current?.setVolume(v);
              }}
              className="studio-slider w-14"
            />
          </div>

          <div className="hidden lg:block w-px h-5 bg-slate-200 dark:bg-white/10" />

          <div className="flex items-center gap-1.5">
            <span>Reverb</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={reverb}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setReverb(v);
                audioRef.current?.setReverb(v);
              }}
              className="studio-slider w-14"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span>Vol</span>
            <input
              type="range"
              min={0}
              max={1.2}
              step={0.05}
              value={volume}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setVolume(v);
                audioRef.current?.setVolume(v);
              }}
              className="studio-slider w-14"
            />
          </div>
        </div>
      </div>

      {/* Bottom / Expanded Interactive Tab Sequencer OR GP8 Tab Editor */}
      {isEditingTab && editorScore && viewMode !== 'stage' ? (
        <TabEditorView
          score={editorScore}
          activeTrackId={activeTrackId}
          currentBeat={currentBeat}
          isPlaying={isPlaying}
          viewMode={viewMode}
          onChangeScore={handleEditorScoreChange}
          onSelectTrack={handleSelectTrack}
          onTogglePlay={() => (playRef.current.isPlaying ? pausePlayback() : startPlayback())}
          onDoneEditing={() => setIsEditingTab(false)}
        />
      ) : (
        <TabSequencer
          parsedTab={parsedTab}
          timed={timed}
          tracks={tracks}
          activeTrackId={activeTrackId}
          currentBeat={currentBeat}
          isPlaying={isPlaying}
          loopStartBeat={loopStartBeat}
          loopEndBeat={loopEndBeat}
          viewMode={viewMode}
          trimStartGaps={trimStartGaps}
          regions={regions}
          selectedRegionId={selectedRegionId}
          globalBpm={bpm}
          globalTone={tone}
          onSelectTrack={handleSelectTrack}
          onToggleTrackMute={handleToggleTrackMute}
          onToggleTrackSolo={handleToggleTrackSolo}
          onChangeTrackInstrument={handleChangeTrackInstrument}
          onSelectRegion={setSelectedRegionId}
          onCreateRegion={(startBeat, endBeat, regionBpm, instrument) => {
            const newRegion: TabRegion = {
              id: `reg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              startBeat,
              endBeat,
              bpm: regionBpm,
              instrument,
              colorIdx: regions.length
            };
            const next = [...regions, newRegion];
            playRef.current.regions = next;
            setRegions(next);
            setSelectedRegionId(newRegion.id);
          }}
          onUpdateRegion={(id, patch) => {
            const next = regions.map((r) => (r.id === id ? { ...r, ...patch } : r));
            playRef.current.regions = next;
            setRegions(next);
          }}
          onDeleteRegion={(id) => {
            const next = regions.filter((r) => r.id !== id);
            playRef.current.regions = next;
            setRegions(next);
            if (selectedRegionId === id) setSelectedRegionId(null);
          }}
          onClearRegions={() => {
            playRef.current.regions = [];
            setRegions([]);
            setSelectedRegionId(null);
          }}
          onToggleTrimStartGaps={() => {
            const next = !trimStartGaps;
            playRef.current.trimStartGaps = next;
            setTrimStartGaps(next);
            if (playRef.current.parsedTab) {
              recomputeTiming(playRef.current.parsedTab, spacingMode, colsPerBeat, maxGapBeats, true, next);
            }
          }}
          onSeekBeat={seekToBeat}
          onStepSlice={stepSlice}
          onSetLoopA={() => {
            const t = playRef.current.timed;
            if (!t) return;
            const a = playRef.current.currentBeat;
            let b = playRef.current.loopEndBeat;
            if (b === null || b <= a) b = Math.min(t.totalBeats, a + 4);
            playRef.current.loopStartBeat = a;
            playRef.current.loopEndBeat = b;
            playRef.current.loopEnabled = true;
            setLoopStartBeat(a);
            setLoopEndBeat(b);
            setLoopEnabled(true);
          }}
          onSetLoopB={() => {
            const a = playRef.current.loopStartBeat ?? 0;
            const b = playRef.current.currentBeat;
            if (b > a) {
              playRef.current.loopStartBeat = a;
              playRef.current.loopEndBeat = b;
              playRef.current.loopEnabled = true;
              setLoopStartBeat(a);
              setLoopEndBeat(b);
              setLoopEnabled(true);
            }
          }}
          onClearLoop={() => {
            playRef.current.loopStartBeat = null;
            playRef.current.loopEndBeat = null;
            setLoopStartBeat(null);
            setLoopEndBeat(null);
          }}
          onOpenEditor={handleOpenTabEditor}
        />
      )}

      <ImportModal
        open={importOpen}
        chordStyle={chordStyle}
        initialRawText={loadedRawText}
        initialQuery={songTitleQuery}
        initialProfile={loadedSongInfo?.profile}
        initialBpm={loadedSongInfo?.bpm ?? bpm}
        onClose={() => setImportOpen(false)}
        onOpenTabSearch={() => {
          setImportOpen(false);
          setTabSearchOpen(true);
        }}
        onLoadRaw={(raw, overrideBpm, titleQuery, songProfile) => {
          const ok = loadRawSong(
            raw,
            overrideBpm,
            songProfile?.recommendedTone,
            songProfile?.recommendedChordStyle,
            songProfile?.recommendedRightHand,
            titleQuery,
            songProfile?.timeSigNum
              ? { num: songProfile.timeSigNum, den: songProfile.timeSigDen || 4 }
              : undefined
          );
          if (ok) {
            setPresetId('__loaded__');
            setLoadedSongInfo((prev) =>
              prev
                ? {
                    ...prev,
                    title: songProfile?.title || titleQuery || prev.title,
                    artist: songProfile?.artist || prev.artist,
                    key: songProfile?.key || prev.key,
                    previewUrl: songProfile?.previewUrl || prev.previewUrl,
                    profile: songProfile ?? prev.profile
                  }
                : prev
            );
          }
          return ok;
        }}
      />

      <TabSearchModal
        open={tabSearchOpen}
        initialQuery={songTitleQuery}
        currentBpm={bpm}
        currentChordStyle={chordStyle}
        onClose={() => setTabSearchOpen(false)}
        onLoadTab={(cfg: TabLoadConfig) => {
          const { rawText, titleQuery, meta, songProfile, bpmResults } = cfg;
          const overrideTone: TonePreset | undefined =
            cfg.tone ?? (meta.type === 'Bass' ? 'bass' : songProfile?.recommendedTone);
          const overrideBpm =
            cfg.bpm ??
            songProfile?.recommendedBpm ??
            (songProfile?.bpm && songProfile.bpm >= 40 ? songProfile.bpm : undefined);
          const overrideCapo = cfg.capo !== undefined ? cfg.capo : meta.capo;
          const ok = loadRawSong(
            rawText,
            overrideBpm,
            overrideTone,
            cfg.chordStyle ?? songProfile?.recommendedChordStyle,
            cfg.rightHand ?? songProfile?.recommendedRightHand,
            titleQuery,
            songProfile?.timeSigNum
              ? { num: songProfile.timeSigNum, den: songProfile.timeSigDen || 4 }
              : undefined,
            overrideCapo
          );
          if (ok) {
            setPresetId('__loaded__');
            const finalTuning =
              meta.tuning ||
              (playRef.current.parsedTab
                ? formatTuningDisplay(playRef.current.parsedTab.tuningLabels)
                : undefined);
            const finalCapo = playRef.current.capoFret;
            const finalBpm = overrideBpm ?? playRef.current.bpm;
            setLoadedSongInfo({
              title: meta.title,
              artist: meta.artist,
              type: meta.type,
              source: meta.source,
              tuningLabel: finalTuning,
              capo: finalCapo,
              key: songProfile?.key || meta.key,
              bpm: finalBpm,
              timeSigNum: songProfile?.timeSigNum ?? playRef.current.parsedTab?.timeSigNum,
              timeSigDen: songProfile?.timeSigDen ?? playRef.current.parsedTab?.timeSigDen,
              tone: overrideTone ?? playRef.current.tone,
              chordStyle: cfg.chordStyle ?? songProfile?.recommendedChordStyle,
              rightHand: cfg.rightHand ?? songProfile?.recommendedRightHand,
              previewUrl: songProfile?.previewUrl,
              profile: songProfile,
              bpmResults
            });
            const parts = [meta.artist, meta.type];
            if (finalCapo > 0) parts.push(`Capo ${finalCapo}`);
            if (finalBpm) parts.push(`${finalBpm} BPM`);
            setHudMain(meta.title);
            setHudDetail(`${parts.join(' · ')} · ${meta.source}`);
          }
          return ok;
        }}
      />

      <BpmLookupModal
        open={bpmLookupOpen}
        initialQuery={songTitleQuery}
        currentBpm={bpm}
        loadedSong={loadedSongInfo}
        onClose={() => setBpmLookupOpen(false)}
        onApplySongProfile={applySongProfile}
      />

      <TuningModal
        open={tuningModalOpen}
        currentTuning={activeTuning}
        customTunings={customTunings}
        onClose={() => setTuningModalOpen(false)}
        onApplyTuning={handleApplyTuning}
        onSaveCustomTuning={(custom) => {
          const next = [custom, ...customTunings.filter((t) => t.id !== custom.id)];
          setCustomTunings(next);
          saveCustomTunings(next);
        }}
        onDeleteCustomTuning={(id) => {
          const next = customTunings.filter((t) => t.id !== id);
          setCustomTunings(next);
          saveCustomTunings(next);
        }}
        onPreviewString={(midi, stringIdx) => {
          audioRef.current?.pluck(midi, stringIdx, 0, 'pick');
          sceneRef.current?.triggerString(stringIdx, 0);
        }}
      />
    </div>
  );
}

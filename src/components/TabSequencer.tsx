import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  MousePointer,
  Paintbrush,
  Pencil,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { getInstrumentOption, INSTRUMENT_OPTIONS } from '../music/tabParser';
import { ParsedTab, StudioViewMode, TabRegion, TabTrack, TimingMap, TonePreset } from '../types/guitar';

interface TabSequencerProps {
  parsedTab: ParsedTab | null;
  timed: TimingMap | null;
  tracks: TabTrack[];
  activeTrackId: string;
  currentBeat: number;
  isPlaying: boolean;
  loopStartBeat: number | null;
  loopEndBeat: number | null;
  viewMode: StudioViewMode;
  trimStartGaps: boolean;
  regions: TabRegion[];
  selectedRegionId: string | null;
  globalBpm: number;
  globalTone: TonePreset;
  onSelectTrack: (trackId: string) => void;
  onToggleTrackMute: (trackId: string) => void;
  onToggleTrackSolo: (trackId: string) => void;
  onChangeTrackInstrument: (trackId: string, instrument: TonePreset) => void;
  onSelectRegion: (id: string | null) => void;
  onCreateRegion: (startBeat: number, endBeat: number, bpm?: number, instrument?: TonePreset) => void;
  onUpdateRegion: (id: string, patch: Partial<TabRegion>) => void;
  onDeleteRegion: (id: string) => void;
  onClearRegions: () => void;
  onToggleTrimStartGaps: () => void;
  onSeekBeat: (beat: number, audition?: boolean) => void;
  onStepSlice: (dir: -1 | 1) => void;
  onSetLoopA: () => void;
  onSetLoopB: () => void;
  onClearLoop: () => void;
  onOpenEditor: () => void;
}

interface RulerToken {
  col: number;
  text: string;
}

interface TabRowChunk {
  startCol: number;
  endCol: number;
  chordTokens: RulerToken[];
  beatTokens: RulerToken[];
  lineSlices: string[];
}

const LEFT_PAD = 14;

const REGION_PALETTE = [
  {
    bg: 'bg-amber-500/12 dark:bg-amber-400/14',
    border: 'border-amber-500/60 dark:border-amber-400/55',
    badge: 'bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-950'
  },
  {
    bg: 'bg-violet-500/12 dark:bg-violet-400/15',
    border: 'border-violet-500/60 dark:border-violet-400/55',
    badge: 'bg-violet-600 text-white dark:bg-violet-400 dark:text-slate-950'
  },
  {
    bg: 'bg-emerald-500/12 dark:bg-emerald-400/14',
    border: 'border-emerald-500/60 dark:border-emerald-400/55',
    badge: 'bg-emerald-600 text-white dark:bg-emerald-400 dark:text-slate-950'
  },
  {
    bg: 'bg-rose-500/12 dark:bg-rose-400/14',
    border: 'border-rose-500/60 dark:border-rose-400/55',
    badge: 'bg-rose-600 text-white dark:bg-rose-400 dark:text-slate-950'
  }
];

function formatRegionBadge(region: TabRegion): string {
  const parts: string[] = [];
  if (region.instrument) parts.push(getInstrumentOption(region.instrument).shortLabel);
  if (region.bpm) parts.push(`${region.bpm} BPM`);
  return parts.length ? parts.join(' · ') : 'Section';
}

function extractRulerTokens(text: string): RulerToken[] {
  const tokens: RulerToken[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === ' ') {
      i++;
      continue;
    }
    const start = i;
    while (i < text.length && text[i] !== ' ') i++;
    tokens.push({ col: start, text: text.slice(start, i) });
  }
  return tokens;
}

export const TabSequencer: React.FC<TabSequencerProps> = ({
  parsedTab,
  timed,
  tracks,
  activeTrackId,
  currentBeat,
  isPlaying,
  loopStartBeat,
  loopEndBeat,
  viewMode,
  trimStartGaps,
  regions,
  selectedRegionId,
  globalBpm,
  globalTone,
  onSelectTrack,
  onToggleTrackMute,
  onToggleTrackSolo,
  onChangeTrackInstrument,
  onSelectRegion,
  onCreateRegion,
  onUpdateRegion,
  onDeleteRegion,
  onClearRegions,
  onToggleTrimStartGaps,
  onSeekBeat,
  onStepSlice,
  onSetLoopA,
  onSetLoopB,
  onClearLoop,
  onOpenEditor
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const sheetScrollRef = useRef<HTMLDivElement>(null);
  const activeRowRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const scrubbingRef = useRef(false);
  const paintDragRef = useRef<{ active: boolean; anchorBeat: number; currentBeat: number }>({
    active: false,
    anchorBeat: 0,
    currentBeat: 0
  });

  const [charWidth, setCharWidth] = useState(9.03);
  const [toolMode, setToolMode] = useState<'seek' | 'paint'>('seek');
  const [paintPreview, setPaintPreview] = useState<{ startBeat: number; endBeat: number } | null>(
    null
  );
  const [splitViewport, setSplitViewport] = useState<{ startX: number; endX: number }>({
    startX: 0,
    endX: 2800
  });
  const lastScrolledRowRef = useRef<number>(-1);

  // Brush defaults for newly painted areas
  const [brushBpmEnabled, setBrushBpmEnabled] = useState(true);
  const [brushBpm, setBrushBpm] = useState(128);
  const [brushInstrument, setBrushInstrument] = useState<TonePreset | ''>('rock');

  useEffect(() => {
    const measure = () => {
      if (!measureRef.current) return;
      const w = measureRef.current.getBoundingClientRect().width;
      if (w > 20) setCharWidth(Math.max(5.5, w / 100));
    };
    measure();
    if (document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }
    const ro =
      typeof ResizeObserver !== 'undefined' && measureRef.current
        ? new ResizeObserver(measure)
        : null;
    if (measureRef.current && ro) ro.observe(measureRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const beatToCol = useCallback(
    (beat: number): number => {
      if (!timed) return 0;
      const arr = timed.colBeat;
      let lo = 0;
      let hi = arr.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (arr[mid] < beat) lo = mid + 1;
        else hi = mid;
      }
      if (lo === 0) return 0;
      const b0 = arr[lo - 1];
      const b1 = arr[lo];
      const frac = b1 > b0 ? (beat - b0) / (b1 - b0) : 0;
      return lo - 1 + frac;
    },
    [timed]
  );

  const colFloatToBeat = useCallback(
    (colFloat: number): number => {
      if (!timed || !parsedTab) return 0;
      const colIdx = Math.max(0, Math.min(parsedTab.totalCols - 1, Math.round(colFloat)));
      return timed.colBeat[colIdx] ?? 0;
    },
    [timed, parsedTab]
  );

  useEffect(() => {
    const stopAllDrags = () => {
      scrubbingRef.current = false;
      if (paintDragRef.current.active) {
        const a = paintDragRef.current.anchorBeat;
        const b = paintDragRef.current.currentBeat;
        paintDragRef.current.active = false;
        setPaintPreview(null);
        const startBeat = Math.min(a, b);
        let endBeat = Math.max(a, b);
        if (endBeat - startBeat < 0.35 && timed) {
          endBeat = Math.min(timed.totalBeats, startBeat + 2.0);
        }
        if (endBeat > startBeat + 0.1) {
          onCreateRegion(
            Number(startBeat.toFixed(2)),
            Number(endBeat.toFixed(2)),
            brushBpmEnabled ? brushBpm : undefined,
            brushInstrument || undefined
          );
        }
      }
    };
    window.addEventListener('pointerup', stopAllDrags);
    return () => window.removeEventListener('pointerup', stopAllDrags);
  }, [brushBpm, brushBpmEnabled, brushInstrument, onCreateRegion, timed]);

  const chordTokens = useMemo(
    () => extractRulerTokens(parsedTab?.chordRulerText || ''),
    [parsedTab]
  );

  const beatTokens = useMemo((): RulerToken[] => {
    if (!parsedTab || !timed) return [];
    const tokens: RulerToken[] = [];
    const maxBeat = Math.floor(timed.totalBeats);
    let lastEndCol = -10;
    for (let b = 0; b <= maxBeat; b += 2) {
      const c = Math.round(beatToCol(b));
      if (c >= 0 && c < parsedTab.totalCols && c > lastEndCol) {
        const text = b % 4 === 0 ? `|${Math.floor(b / 4) + 1}` : '·';
        tokens.push({ col: c, text });
        lastEndCol = c + text.length;
      }
    }
    return tokens;
  }, [parsedTab, timed, beatToCol]);

  const playheadCol = beatToCol(currentBeat);
  const playheadX = playheadCol * charWidth;

  // Compute wrapped row chunks for full Tab View mode with exact column-anchored chord/beat tokens
  const wrappedRows = useMemo((): TabRowChunk[] => {
    if (!parsedTab) return [];
    const total = parsedTab.totalCols;
    const maxRowCols = 94;
    const rows: TabRowChunk[] = [];
    const bars = parsedTab.barCols;

    let cursor = 0;
    while (cursor < total) {
      let end = Math.min(total, cursor + maxRowCols);
      if (end < total) {
        let bestBar = -1;
        for (const bc of bars) {
          if (bc > cursor + 28 && bc <= cursor + maxRowCols) bestBar = bc + 1;
        }
        if (bestBar > cursor) end = bestBar;
      }
      const rowChordTokens = chordTokens
        .filter((t) => t.col >= cursor && t.col < end)
        .map((t) => ({ col: t.col - cursor, text: t.text }));
      const rowBeatTokens = beatTokens
        .filter((t) => t.col >= cursor && t.col < end)
        .map((t) => ({ col: t.col - cursor, text: t.text }));

      rows.push({
        startCol: cursor,
        endCol: end,
        chordTokens: rowChordTokens,
        beatTokens: rowBeatTokens,
        lineSlices: parsedTab.lines.map((l) => l.slice(cursor, end))
      });
      cursor = end;
    }
    return rows;
  }, [parsedTab, chordTokens, beatTokens]);

  // Split horizontal lines into <= 120-col tiles so 4,000+ col tabs never hit browser 16k/32k glyph texture limits
  const splitChunks = useMemo((): { start: number; end: number }[] => {
    const total = parsedTab?.totalCols ?? 0;
    const chunks: { start: number; end: number }[] = [];
    for (let start = 0; start < total; start += 120) {
      chunks.push({ start, end: Math.min(total, start + 120) });
    }
    return chunks;
  }, [parsedTab]);

  const activeRowIdx = useMemo(() => {
    if (!wrappedRows.length) return 0;
    for (let i = 0; i < wrappedRows.length; i++) {
      const r = wrappedRows[i];
      if (playheadCol >= r.startCol && (playheadCol < r.endCol || i === wrappedRows.length - 1)) {
        return i;
      }
    }
    return 0;
  }, [wrappedRows, playheadCol]);

  // Keep visible Split View chunk window synced to horizontal scroll & playhead
  const updateSplitViewport = useCallback(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    const left = sc.scrollLeft;
    const width = Math.max(800, sc.clientWidth);
    const pad = 900;
    setSplitViewport((prev) => {
      const nextStart = Math.max(0, left - pad);
      const nextEnd = left + width + pad;
      if (Math.abs(prev.startX - nextStart) < 220 && Math.abs(prev.endX - nextEnd) < 220) {
        return prev;
      }
      return { startX: nextStart, endX: nextEnd };
    });
  }, []);

  useEffect(() => {
    if (viewMode !== 'split') return;
    updateSplitViewport();
    const sc = scrollRef.current;
    if (!sc) return;
    const onScroll = () => updateSplitViewport();
    sc.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      sc.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [viewMode, parsedTab, updateSplitViewport]);

  // Horizontal sequencer auto-scroll (Split mode)
  useEffect(() => {
    if (viewMode !== 'split' || !isPlaying || !scrollRef.current) return;
    const sc = scrollRef.current;
    const viewW = sc.clientWidth;
    const scrollL = sc.scrollLeft;
    const absX = LEFT_PAD + playheadX;
    if (absX > scrollL + viewW * 0.72 || absX < scrollL + 20) {
      sc.scrollLeft = Math.max(0, absX - viewW * 0.25);
      updateSplitViewport();
    }
  }, [viewMode, isPlaying, playheadX, updateSplitViewport]);

  // Vertical multi-row auto-scroll (Tab View mode) — only fires on row change, never every frame
  useEffect(() => {
    if (viewMode !== 'tab' || !isPlaying || !activeRowRef.current) return;
    if (lastScrolledRowRef.current === activeRowIdx) return;
    lastScrolledRowRef.current = activeRowIdx;
    activeRowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [viewMode, isPlaying, activeRowIdx]);

  useEffect(() => {
    if (!isPlaying) lastScrolledRowRef.current = -1;
  }, [isPlaying, parsedTab]);

  useEffect(() => {
    if (currentBeat === 0 && scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
      updateSplitViewport();
    }
    if (currentBeat === 0 && sheetScrollRef.current) {
      sheetScrollRef.current.scrollTop = 0;
      lastScrolledRowRef.current = -1;
    }
  }, [currentBeat, parsedTab, updateSplitViewport]);

  const handleHorizontalPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!innerRef.current) return;
    const rect = innerRef.current.getBoundingClientRect();
    const beat = colFloatToBeat((e.clientX - rect.left - LEFT_PAD) / charWidth);
    if (toolMode === 'paint') {
      paintDragRef.current = { active: true, anchorBeat: beat, currentBeat: beat };
      setPaintPreview({ startBeat: beat, endBeat: beat });
    } else {
      scrubbingRef.current = true;
      onSeekBeat(beat, true);
    }
  };

  const handleHorizontalPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!innerRef.current) return;
    const rect = innerRef.current.getBoundingClientRect();
    const beat = colFloatToBeat((e.clientX - rect.left - LEFT_PAD) / charWidth);
    if (toolMode === 'paint' && paintDragRef.current.active) {
      paintDragRef.current.currentBeat = beat;
      setPaintPreview({
        startBeat: Math.min(paintDragRef.current.anchorBeat, beat),
        endBeat: Math.max(paintDragRef.current.anchorBeat, beat)
      });
    } else if (scrubbingRef.current) {
      onSeekBeat(beat, false);
    }
  };

  const handleRowPointerDown = (e: React.PointerEvent<HTMLDivElement>, row: TabRowChunk) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const localCol = Math.max(
      0,
      Math.min(row.endCol - row.startCol - 1, (e.clientX - rect.left - LEFT_PAD) / charWidth)
    );
    const beat = colFloatToBeat(row.startCol + localCol);
    if (toolMode === 'paint') {
      paintDragRef.current = { active: true, anchorBeat: beat, currentBeat: beat };
      setPaintPreview({ startBeat: beat, endBeat: beat });
    } else {
      scrubbingRef.current = true;
      onSeekBeat(beat, true);
    }
  };

  const handleRowPointerMove = (e: React.PointerEvent<HTMLDivElement>, row: TabRowChunk) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const localCol = Math.max(
      0,
      Math.min(row.endCol - row.startCol - 1, (e.clientX - rect.left - LEFT_PAD) / charWidth)
    );
    const beat = colFloatToBeat(row.startCol + localCol);
    if (toolMode === 'paint' && paintDragRef.current.active) {
      paintDragRef.current.currentBeat = beat;
      setPaintPreview({
        startBeat: Math.min(paintDragRef.current.anchorBeat, beat),
        endBeat: Math.max(paintDragRef.current.anchorBeat, beat)
      });
    } else if (scrubbingRef.current) {
      onSeekBeat(beat, false);
    }
  };

  const loopBox = useMemo(() => {
    if (loopStartBeat === null || loopEndBeat === null || loopEndBeat <= loopStartBeat) {
      return null;
    }
    const c0 = beatToCol(loopStartBeat);
    const c1 = beatToCol(loopEndBeat);
    return {
      startCol: c0,
      endCol: c1,
      left: LEFT_PAD + c0 * charWidth,
      width: Math.max(4, (c1 - c0) * charWidth)
    };
  }, [loopStartBeat, loopEndBeat, beatToCol, charWidth]);

  const regionBoxes = useMemo(() => {
    return regions.map((r, idx) => {
      const c0 = beatToCol(r.startBeat);
      const c1 = beatToCol(r.endBeat);
      return {
        region: r,
        palette: REGION_PALETTE[(r.colorIdx ?? idx) % REGION_PALETTE.length],
        startCol: c0,
        endCol: c1,
        left: LEFT_PAD + c0 * charWidth,
        width: Math.max(10, (c1 - c0) * charWidth)
      };
    });
  }, [regions, beatToCol, charWidth]);

  const previewCols = useMemo(() => {
    if (!paintPreview) return null;
    const c0 = beatToCol(paintPreview.startBeat);
    const c1 = beatToCol(paintPreview.endBeat);
    return {
      startCol: c0,
      endCol: c1,
      left: LEFT_PAD + c0 * charWidth,
      width: Math.max(8, (c1 - c0) * charWidth)
    };
  }, [paintPreview, beatToCol, charWidth]);

  const selectedRegion = useMemo(
    () => regions.find((r) => r.id === selectedRegionId) ?? null,
    [regions, selectedRegionId]
  );

  const defaultLabels =
    parsedTab?.stringCount === 4 ? ['G', 'D', 'A', 'E'] : ['e', 'B', 'G', 'D', 'A', 'E'];
  const tuningLabels = parsedTab?.tuningLabels ?? defaultLabels;
  const tuningDisplay = [...tuningLabels].reverse().join(' ');
  const timeSigDisplay = `${parsedTab?.timeSigNum ?? 4}/${parsedTab?.timeSigDen ?? 4}`;
  const splitMinWidth = Math.max(320, (parsedTab?.totalCols ?? 0) * charWidth + LEFT_PAD + 44);
  const anySolo = tracks.some((tr) => tr.solo);

  if (viewMode === 'stage') {
    return null;
  }

  return (
    <section
      className={`${
        viewMode === 'tab' ? 'flex-1 min-h-0' : 'h-[208px] sm:h-[246px] min-h-[186px]'
      } w-full bg-white dark:bg-[#090c13] flex flex-col border-t border-slate-200 dark:border-white/[0.08] transition-colors shrink-0`}
    >
      {/* Clean Typographic Toolbar */}
      <div className="min-h-[36px] px-2.5 sm:px-4 py-1 flex items-center justify-between gap-2 sm:gap-2.5 flex-wrap bg-slate-50 dark:bg-[#101521] border-b border-slate-200 dark:border-white/[0.07] text-xs text-slate-500 dark:text-slate-400">
        <div className="min-w-0 flex items-center gap-2 sm:gap-2.5 font-mono-tab tabular-nums whitespace-nowrap overflow-x-auto no-scrollbar">
          <span>
            Beat <strong className="text-slate-900 dark:text-slate-100 font-semibold">{currentBeat.toFixed(1)}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span>
            Notes <strong className="text-slate-900 dark:text-slate-100 font-semibold">{timed?.events.length ?? 0}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span>
            Time <strong className="text-slate-900 dark:text-slate-100 font-semibold">{timeSigDisplay}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span>
            Tuning <strong className="text-slate-900 dark:text-slate-100 font-semibold">{tuningDisplay}</strong>
          </span>
          {regions.length > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
              <span className="text-amber-600 dark:text-amber-300 font-sans font-medium">
                {regions.length} painted {regions.length === 1 ? 'area' : 'areas'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 max-w-full overflow-x-auto no-scrollbar">
          {/* Seek vs Paint Area Mode */}
          <div className="flex items-center p-0.5 bg-slate-200/70 dark:bg-[#171f30] border border-slate-200 dark:border-white/10 rounded-md">
            <button
              onClick={() => setToolMode('seek')}
              title="Seek & Audition Notes on Click/Drag"
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                toolMode === 'seek'
                  ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MousePointer className="w-3 h-3" />
              Seek
            </button>
            <button
              onClick={() => setToolMode('paint')}
              title="Drag across bars/tab to paint a BPM & Instrument area"
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                toolMode === 'paint'
                  ? 'bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Paintbrush className="w-3 h-3" />
              Paint Area
            </button>
            <button
              type="button"
              onClick={onOpenEditor}
              title="Open GP8-style Tab Editor to add notes, bends, slides, chords & tracks"
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer text-teal-700 dark:text-teal-300 hover:bg-white dark:hover:bg-teal-400/20"
            >
              <Pencil className="w-3 h-3" />
              Edit Tab
            </button>
          </div>

          <div className="flex items-center border border-slate-200 dark:border-white/10 rounded-md overflow-hidden">
            <button
              onClick={() => onStepSlice(-1)}
              className="px-1.5 py-1 bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Previous Note / Chord (Left Arrow)"
              aria-label="Previous note"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onStepSlice(1)}
              className="px-1.5 py-1 bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border-l border-slate-200 dark:border-white/10 cursor-pointer"
              title="Next Note / Chord (Right Arrow)"
              aria-label="Next note"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={onToggleTrimStartGaps}
            title="Optionally trim empty leading dashes at the start of bars so Beat 1 snaps directly to the first note"
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
              trimStartGaps
                ? 'bg-teal-50 border-teal-300 text-teal-700 dark:bg-teal-400/15 dark:border-teal-400/40 dark:text-teal-300'
                : 'bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
            }`}
          >
            <Scissors className="w-3 h-3" />
            Trim Bar Gaps
          </button>

          <button
            onClick={onSetLoopA}
            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            Loop A
          </button>
          <button
            onClick={onSetLoopB}
            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            Loop B
          </button>
          <button
            onClick={onClearLoop}
            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            Clear A–B
          </button>
        </div>
      </div>

      {/* Songsterr-Style Multi-Track Mixer Strip (visible when arrangement has 2+ tracks) */}
      {tracks.length >= 2 && (
        <div className="px-2.5 sm:px-4 py-1.5 bg-slate-100/80 dark:bg-[#0d121d] border-b border-slate-200 dark:border-white/[0.07] flex items-center gap-2 overflow-x-auto no-scrollbar text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400 shrink-0 mr-1">
            <Layers className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            Tracks
          </span>
          {tracks.map((tr) => {
            const isActive = tr.id === activeTrackId;
            const isAudible = anySolo ? tr.solo : !tr.muted;
            return (
              <div
                key={tr.id}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border transition-colors shrink-0 ${
                  isActive
                    ? 'bg-white dark:bg-[#162033] border-teal-400/70 dark:border-teal-400/55 shadow-xs'
                    : 'bg-white/60 dark:bg-[#121826] border-slate-200 dark:border-white/10 opacity-85 hover:opacity-100'
                } ${!isAudible ? 'opacity-55' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTrack(tr.id)}
                  title={`Focus ${tr.name} on tab sheet & 3D stage`}
                  className={`font-semibold cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'text-teal-700 dark:text-teal-300'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tr.name}
                </button>

                <select
                  value={tr.instrument}
                  onChange={(e) => onChangeTrackInstrument(tr.id, e.target.value as TonePreset)}
                  aria-label={`Instrument for ${tr.name}`}
                  className="bg-slate-100 dark:bg-[#0b101b] text-[10.5px] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 rounded px-1 py-0.5 outline-none cursor-pointer max-w-[110px]"
                >
                  {INSTRUMENT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => onToggleTrackMute(tr.id)}
                  title={tr.muted ? 'Unmute track' : 'Mute track'}
                  className={`w-5 h-5 inline-flex items-center justify-center rounded border text-[10px] font-bold cursor-pointer ${
                    tr.muted
                      ? 'bg-rose-500 text-white border-rose-500'
                      : 'bg-slate-50 dark:bg-[#182133] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/10 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {tr.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleTrackSolo(tr.id)}
                  title={tr.solo ? 'Unsolo track' : 'Solo track'}
                  className={`w-5 h-5 inline-flex items-center justify-center rounded border text-[10px] font-bold cursor-pointer ${
                    tr.solo
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-slate-50 dark:bg-[#182133] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/10 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  S
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Painted Area Brush / Selected Region Inspector Strip */}
      {(toolMode === 'paint' || selectedRegion) && (
        <div className="px-4 py-1.5 bg-amber-50/70 dark:bg-[#151a28] border-b border-amber-200/80 dark:border-amber-400/20 flex items-center justify-between gap-3 flex-wrap text-xs">
          {selectedRegion ? (
            <>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  Painted Area ({selectedRegion.startBeat.toFixed(1)} – {selectedRegion.endBeat.toFixed(1)} beats)
                </span>

                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={selectedRegion.bpm !== undefined}
                    onChange={(e) =>
                      onUpdateRegion(selectedRegion.id, {
                        bpm: e.target.checked ? selectedRegion.bpm ?? globalBpm : undefined
                      })
                    }
                    className="accent-amber-500 cursor-pointer"
                  />
                  <span>BPM</span>
                  <input
                    type="number"
                    min={40}
                    max={220}
                    disabled={selectedRegion.bpm === undefined}
                    value={selectedRegion.bpm ?? globalBpm}
                    onChange={(e) => {
                      const val = Math.max(40, Math.min(220, parseInt(e.target.value || '100', 10)));
                      onUpdateRegion(selectedRegion.id, { bpm: val });
                    }}
                    className="w-16 px-2 py-0.5 bg-white dark:bg-[#0c1018] border border-slate-300 dark:border-white/15 rounded text-xs font-mono-tab text-slate-900 dark:text-slate-100 disabled:opacity-45"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span>Instrument</span>
                  <select
                    value={selectedRegion.instrument ?? ''}
                    onChange={(e) =>
                      onUpdateRegion(selectedRegion.id, {
                        instrument: (e.target.value as TonePreset) || undefined
                      })
                    }
                    className="bg-white dark:bg-[#0c1018] border border-slate-300 dark:border-white/15 rounded px-2 py-0.5 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
                  >
                    <option value="">Global ({getInstrumentOption(globalTone).shortLabel})</option>
                    {(['Guitar', 'Keys & Harp', 'Winds & Strings', 'Bass'] as const).map((cat) => (
                      <optgroup key={cat} label={cat}>
                        {INSTRUMENT_OPTIONS.filter((o) => o.category === cat).map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onDeleteRegion(selectedRegion.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-400/30 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Delete Area
                </button>
                {regions.length > 1 && (
                  <button
                    onClick={onClearRegions}
                    className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 dark:bg-[#1b2234] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
                <button
                  onClick={() => {
                    onSelectRegion(null);
                    setToolMode('seek');
                  }}
                  className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300 cursor-pointer"
                  title="Close region editor & return to Seek mode"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  Paint Brush Ready — Drag across any bars below to paint BPM & Instrument
                </span>

                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={brushBpmEnabled}
                    onChange={(e) => setBrushBpmEnabled(e.target.checked)}
                    className="accent-amber-500 cursor-pointer"
                  />
                  <span>BPM</span>
                  <input
                    type="number"
                    min={40}
                    max={220}
                    disabled={!brushBpmEnabled}
                    value={brushBpm}
                    onChange={(e) =>
                      setBrushBpm(Math.max(40, Math.min(220, parseInt(e.target.value || '128', 10))))
                    }
                    className="w-16 px-2 py-0.5 bg-white dark:bg-[#0c1018] border border-slate-300 dark:border-white/15 rounded text-xs font-mono-tab text-slate-900 dark:text-slate-100 disabled:opacity-45"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span>Instrument</span>
                  <select
                    value={brushInstrument}
                    onChange={(e) => setBrushInstrument((e.target.value as TonePreset) || '')}
                    className="bg-white dark:bg-[#0c1018] border border-slate-300 dark:border-white/15 rounded px-2 py-0.5 text-xs text-slate-900 dark:text-slate-100 cursor-pointer"
                  >
                    <option value="">Global ({getInstrumentOption(globalTone).shortLabel})</option>
                    {(['Guitar', 'Keys & Harp', 'Winds & Strings', 'Bass'] as const).map((cat) => (
                      <optgroup key={cat} label={cat}>
                        {INSTRUMENT_OPTIONS.filter((o) => o.category === cat).map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                {regions.length > 0 && (
                  <button
                    onClick={onClearRegions}
                    className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 dark:bg-[#1b2234] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 cursor-pointer"
                  >
                    Clear All Areas
                  </button>
                )}
                <button
                  onClick={() => setToolMode('seek')}
                  className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 dark:bg-[#1b2234] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 cursor-pointer"
                >
                  Done Painting
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {viewMode === 'tab' ? (
        /* Full Tab View: Multi-Row Clickable & Paintable Wrapped Sheet */
        <div
          ref={sheetScrollRef}
          className="tab-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2.5 sm:px-4 py-2.5 sm:py-3 flex flex-col gap-2.5 sm:gap-3 select-none"
        >
          {wrappedRows.length === 0 ? (
            <div className="shrink-0 rounded-xl border border-dashed border-slate-300 dark:border-white/15 px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No tab notation lines loaded yet. Paste a tab, search online, or open the Tab Editor.
            </div>
          ) : (
            wrappedRows.map((row, rIdx) => {
              const hasPlayhead = rIdx === activeRowIdx;
              const localPlayheadX = Math.max(0, playheadCol - row.startCol) * charWidth;

              let rowLoopLeft = 0;
              let rowLoopWidth = 0;
              if (loopBox && loopBox.endCol > row.startCol && loopBox.startCol < row.endCol) {
                const lc0 = Math.max(row.startCol, loopBox.startCol) - row.startCol;
                const lc1 = Math.min(row.endCol, loopBox.endCol) - row.startCol;
                rowLoopLeft = LEFT_PAD + lc0 * charWidth;
                rowLoopWidth = Math.max(4, (lc1 - lc0) * charWidth);
              }

              let rowPreviewLeft = 0;
              let rowPreviewWidth = 0;
              if (previewCols && previewCols.endCol > row.startCol && previewCols.startCol < row.endCol) {
                const pc0 = Math.max(row.startCol, previewCols.startCol) - row.startCol;
                const pc1 = Math.min(row.endCol, previewCols.endCol) - row.startCol;
                rowPreviewLeft = LEFT_PAD + pc0 * charWidth;
                rowPreviewWidth = Math.max(6, (pc1 - pc0) * charWidth);
              }

              const rowMinHeight = 42 + tuningLabels.length * 22 + 12;

              return (
                <div
                  key={rIdx}
                  ref={hasPlayhead ? activeRowRef : undefined}
                  style={
                    hasPlayhead || Math.abs(rIdx - activeRowIdx) <= 3
                      ? { minHeight: `${rowMinHeight}px` }
                      : {
                          minHeight: `${rowMinHeight}px`,
                          contentVisibility: 'auto',
                          containIntrinsicSize: `0 ${rowMinHeight}px`
                        }
                  }
                  className={`shrink-0 flex rounded-xl border transition-colors ${
                    hasPlayhead
                      ? 'border-teal-400/50 dark:border-teal-400/35 bg-teal-50/35 dark:bg-[#0d1422]'
                      : 'border-slate-200/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0b0f18]'
                  }`}
                >
                  <div className="w-10 min-w-[40px] bg-slate-100/80 dark:bg-[#0d121d] border-r border-slate-200 dark:border-white/[0.07] pt-[42px] pb-2 flex flex-col font-mono-tab text-[13px] font-bold text-teal-600 dark:text-teal-400 rounded-l-xl shrink-0">
                    {tuningLabels.map((lbl, idx) => (
                      <div key={idx} className="h-[22px] leading-[22px] text-center">
                        {lbl}
                      </div>
                    ))}
                  </div>

                <div
                  onPointerDown={(e) => handleRowPointerDown(e, row)}
                  onPointerMove={(e) => handleRowPointerMove(e, row)}
                  className={`relative flex-1 overflow-x-auto pt-1 pb-2 pr-6 pl-[14px] ${
                    toolMode === 'paint' ? 'cursor-cell' : 'cursor-crosshair'
                  }`}
                >
                  {/* Painted Regions in Row */}
                  {regionBoxes.map((rb) => {
                    if (rb.endCol <= row.startCol || rb.startCol >= row.endCol) return null;
                    const rc0 = Math.max(row.startCol, rb.startCol) - row.startCol;
                    const rc1 = Math.min(row.endCol, rb.endCol) - row.startCol;
                    const rLeft = LEFT_PAD + rc0 * charWidth;
                    const rWidth = Math.max(8, (rc1 - rc0) * charWidth);
                    const isFirstSegment = rb.startCol >= row.startCol;
                    const isSelected = selectedRegionId === rb.region.id;
                    return (
                      <div
                        key={rb.region.id}
                        className={`absolute top-0 bottom-0 border-l border-r pointer-events-none z-[1] ${
                          rb.palette.bg
                        } ${rb.palette.border} ${isSelected ? 'ring-1 ring-amber-400/80' : ''}`}
                        style={{ left: `${rLeft}px`, width: `${rWidth}px` }}
                      >
                        {isFirstSegment && (
                          <button
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectRegion(rb.region.id);
                            }}
                            className={`pointer-events-auto absolute top-0 left-0 px-1.5 py-0.5 text-[10px] font-semibold rounded-br cursor-pointer shadow-xs whitespace-nowrap ${rb.palette.badge}`}
                          >
                            {formatRegionBadge(rb.region)}
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {rowPreviewWidth > 0 && (
                    <div
                      className="absolute top-0 bottom-0 bg-amber-400/25 border-l-2 border-r-2 border-amber-500 pointer-events-none z-[2]"
                      style={{ left: `${rowPreviewLeft}px`, width: `${rowPreviewWidth}px` }}
                    />
                  )}

                  {rowLoopWidth > 0 && (
                    <div
                      className="absolute top-0 bottom-0 bg-sky-500/10 dark:bg-sky-400/10 border-l border-r border-dashed border-sky-500/60 dark:border-sky-400/60 pointer-events-none z-[1]"
                      style={{ left: `${rowLoopLeft}px`, width: `${rowLoopWidth}px` }}
                    />
                  )}

                  {hasPlayhead && (
                    <>
                      <div
                        className="absolute top-[40px] bottom-2 left-[14px] bg-teal-400/18 dark:bg-teal-400/20 rounded-xs pointer-events-none z-[1] will-change-transform"
                        style={{
                          width: `${Math.max(8, charWidth)}px`,
                          transform: `translate3d(${localPlayheadX - charWidth * 0.35}px, 0, 0)`
                        }}
                      />
                      <div
                        className="absolute top-0 bottom-0 left-[14px] w-[2px] bg-teal-600 dark:bg-teal-400 shadow-[0_0_10px_rgba(13,148,136,0.45)] dark:shadow-[0_0_12px_#2dd4bf] pointer-events-none z-[4] will-change-transform"
                        style={{ transform: `translate3d(${localPlayheadX}px, 0, 0)` }}
                      >
                        <div
                          className="absolute top-0.5 -left-[5px] w-3 h-2 bg-teal-600 dark:bg-teal-400"
                          style={{ clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }}
                        />
                      </div>
                    </>
                  )}

                  {/* Exact Column-Positioned Chord & Note Letters (Zero font-width drift) */}
                  <div className="relative h-[18px] font-mono-tab text-[12px] font-bold text-sky-600 dark:text-sky-400 pointer-events-none">
                    {row.chordTokens.map((tok, i) => (
                      <span
                        key={i}
                        className="absolute top-0 leading-[18px] whitespace-nowrap"
                        style={{ left: `${tok.col * charWidth}px` }}
                      >
                        {tok.text}
                      </span>
                    ))}
                  </div>
                  <div className="relative h-[18px] font-mono-tab text-[10.5px] text-slate-400 dark:text-slate-500 pointer-events-none">
                    {row.beatTokens.map((tok, i) => (
                      <span
                        key={i}
                        className="absolute top-0 leading-[18px] whitespace-nowrap"
                        style={{ left: `${tok.col * charWidth}px` }}
                      >
                        {tok.text}
                      </span>
                    ))}
                  </div>

                  <div className="font-mono-tab text-[15px] leading-[22px] tracking-normal whitespace-pre text-slate-800 dark:text-slate-200 relative z-[2]">
                    {row.lineSlices.map((line, sIdx) => (
                      <span key={sIdx} className="block h-[22px]">
                        {line}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>
      ) : (
        /* Split Mode: Compact Single-Track Horizontal Scrolling Sequencer */
        <div className="relative flex-1 flex overflow-hidden select-none">
          <div className="w-11 min-w-[44px] bg-slate-50 dark:bg-[#0d121d] border-r border-slate-200 dark:border-white/[0.08] pt-[44px] flex flex-col font-mono-tab text-[14px] font-bold text-teal-600 dark:text-teal-400 z-10">
            {tuningLabels.map((lbl, idx) => (
              <div key={idx} className="h-[23px] leading-[23px] text-center">
                {lbl}
              </div>
            ))}
          </div>

          <div
            ref={scrollRef}
            className={`tab-scroll flex-1 overflow-x-auto overflow-y-hidden relative ${
              toolMode === 'paint' ? 'cursor-cell' : 'cursor-crosshair'
            }`}
          >
            <div
              ref={innerRef}
              onPointerDown={handleHorizontalPointerDown}
              onPointerMove={handleHorizontalPointerMove}
              style={{ minWidth: `${splitMinWidth}px` }}
              className="relative inline-block pt-1 pb-2.5 pr-10 pl-[14px]"
            >
              {/* Painted Region Bands */}
              {regionBoxes.map((rb) => {
                const isSelected = selectedRegionId === rb.region.id;
                return (
                  <div
                    key={rb.region.id}
                    className={`absolute top-0 bottom-0 border-l border-r pointer-events-none z-[1] ${
                      rb.palette.bg
                    } ${rb.palette.border} ${isSelected ? 'ring-1 ring-amber-400/80' : ''}`}
                    style={{ left: `${rb.left}px`, width: `${rb.width}px` }}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectRegion(rb.region.id);
                      }}
                      className={`pointer-events-auto absolute top-0 left-0 px-1.5 py-0.5 text-[10px] font-semibold rounded-br cursor-pointer shadow-xs whitespace-nowrap ${rb.palette.badge}`}
                    >
                      {formatRegionBadge(rb.region)}
                    </button>
                  </div>
                );
              })}

              {/* Live Paint Brush Drag Preview */}
              {previewCols && (
                <div
                  className="absolute top-0 bottom-0 bg-amber-400/25 border-l-2 border-r-2 border-amber-500 pointer-events-none z-[2]"
                  style={{ left: `${previewCols.left}px`, width: `${previewCols.width}px` }}
                />
              )}

              {loopBox && (
                <div
                  className="absolute top-0 bottom-0 bg-sky-500/10 dark:bg-sky-400/10 border-l border-r border-dashed border-sky-500/60 dark:border-sky-400/60 pointer-events-none z-[1]"
                  style={{ left: `${loopBox.left}px`, width: `${loopBox.width}px` }}
                />
              )}

              {/* Active Tab Column Highlight + GPU-composited Playhead */}
              <div
                className="absolute top-[42px] bottom-2.5 left-[14px] bg-teal-400/18 dark:bg-teal-400/20 rounded-xs pointer-events-none z-[1] will-change-transform"
                style={{
                  width: `${Math.max(8, charWidth)}px`,
                  transform: `translate3d(${playheadX - charWidth * 0.35}px, 0, 0)`
                }}
              />
              <div
                className="absolute top-0 bottom-0 left-[14px] w-[2px] bg-teal-600 dark:bg-teal-400 shadow-[0_0_10px_rgba(13,148,136,0.45)] dark:shadow-[0_0_12px_#2dd4bf] pointer-events-none z-[4] will-change-transform"
                style={{ transform: `translate3d(${playheadX}px, 0, 0)` }}
              >
                <div
                  className="absolute top-0.5 -left-[5px] w-3 h-2 bg-teal-600 dark:bg-teal-400"
                  style={{ clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }}
                />
                <div
                  className="absolute top-7 bottom-2 -left-2 w-[18px]"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent, rgba(20, 184, 166, 0.16), transparent)'
                  }}
                />
              </div>

              {/* Exact Column-Positioned Chord & Note Letters */}
              <div className="relative h-5 font-mono-tab text-[12px] font-bold text-sky-600 dark:text-sky-400 pointer-events-none">
                {chordTokens.map((tok, i) => (
                  <span
                    key={i}
                    className="absolute top-0 leading-5 whitespace-nowrap"
                    style={{ left: `${tok.col * charWidth}px` }}
                  >
                    {tok.text}
                  </span>
                ))}
              </div>
              <div className="relative h-5 font-mono-tab text-[10.5px] text-slate-400 dark:text-slate-500 pointer-events-none">
                {beatTokens.map((tok, i) => (
                  <span
                    key={i}
                    className="absolute top-0 leading-5 whitespace-nowrap"
                    style={{ left: `${tok.col * charWidth}px` }}
                  >
                    {tok.text}
                  </span>
                ))}
              </div>

              <div className="font-mono-tab text-[15px] leading-[23px] tracking-normal whitespace-pre text-slate-800 dark:text-slate-200 relative z-[2]">
                {(parsedTab?.lines ?? defaultLabels.map(() => '')).map((line, idx) => (
                  <div key={idx} className="flex h-[23px]">
                    {splitChunks.length > 0 ? (
                      splitChunks.map((ch) => {
                        const chLeft = LEFT_PAD + ch.start * charWidth;
                        const chWidth = (ch.end - ch.start) * charWidth;
                        const chRight = chLeft + chWidth;
                        const isVisible =
                          chRight >= splitViewport.startX && chLeft <= splitViewport.endX;
                        return (
                          <span
                            key={ch.start}
                            className="inline-block shrink-0 whitespace-pre"
                            style={{ width: `${chWidth}px` }}
                          >
                            {isVisible ? line.slice(ch.start, ch.end) : ''}
                          </span>
                        );
                      })
                    ) : (
                      <span className="block h-[23px]">{line}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <span
        ref={measureRef}
        aria-hidden="true"
        className="fixed invisible pointer-events-none font-mono-tab text-[15px] tracking-normal whitespace-pre"
      >
        {'0'.repeat(100)}
      </span>
    </section>
  );
};

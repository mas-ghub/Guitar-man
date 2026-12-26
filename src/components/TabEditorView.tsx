import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FolderOpen,
  Layers,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import { INSTRUMENT_OPTIONS } from '../music/tabParser';
import {
  buildChordNotesForTrack,
  compileEditableScoreToRawText,
  compileEditableTrack,
  createBlankBar,
  createBlankScore,
  createEmptyEditableTrack,
  deleteSavedSong,
  DURATION_OPTIONS,
  durBeatsToCode,
  EditableNote,
  EditableScore,
  EditableStep,
  EditableTrack,
  formatEditableNoteToken,
  loadSavedSongs,
  makeEditorId,
  QUICK_CHORD_NAMES,
  saveSongToLibrary
} from '../music/tabEditor';
import { NoteTech, StudioViewMode, TonePreset } from '../types/guitar';

interface TabEditorViewProps {
  score: EditableScore;
  activeTrackId: string;
  currentBeat: number;
  isPlaying: boolean;
  viewMode: StudioViewMode;
  onChangeScore: (nextScore: EditableScore, audition?: { stringIdx: number; note: EditableNote; trackId: string }) => void;
  onSelectTrack: (trackId: string) => void;
  onTogglePlay: () => void;
  onDoneEditing: () => void;
}

interface CursorPos {
  barIdx: number;
  stepIdx: number;
  stringIdx: number;
}

export const TabEditorView: React.FC<TabEditorViewProps> = ({
  score,
  activeTrackId,
  currentBeat,
  isPlaying,
  viewMode,
  onChangeScore,
  onSelectTrack,
  onTogglePlay,
  onDoneEditing
}) => {
  const [cursor, setCursor] = useState<CursorPos>({ barIdx: 0, stepIdx: 0, stringIdx: 0 });
  const [history, setHistory] = useState<EditableScore[]>([]);
  const [future, setFuture] = useState<EditableScore[]>([]);
  const [savedSongs, setSavedSongs] = useState<EditableScore[]>(() => loadSavedSongs());
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [addTrackOpen, setAddTrackOpen] = useState(false);
  const [newTrackType, setNewTrackType] = useState<TonePreset>('bass');
  const [copiedAscii, setCopiedAscii] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [chordInput, setChordInput] = useState('');
  const [quickFretBank, setQuickFretBank] = useState<0 | 12>(0);

  const editorRootRef = useRef<HTMLDivElement>(null);
  const multiDigitRef = useRef<{ ts: number; digits: string; barIdx: number; stepIdx: number; stringIdx: number }>({
    ts: 0,
    digits: '',
    barIdx: -1,
    stepIdx: -1,
    stringIdx: -1
  });

  const activeTrack: EditableTrack = useMemo(
    () => score.tracks.find((t) => t.id === activeTrackId) || score.tracks[0],
    [score.tracks, activeTrackId]
  );

  // Clamp cursor cleanly whenever track or bars change
  useEffect(() => {
    setCursor((prev) => {
      const b = Math.max(0, Math.min(activeTrack.bars.length - 1, prev.barIdx));
      const bar = activeTrack.bars[b];
      const st = Math.max(0, Math.min((bar?.steps.length ?? 1) - 1, prev.stepIdx));
      const str = Math.max(0, Math.min(activeTrack.stringCount - 1, prev.stringIdx));
      if (b === prev.barIdx && st === prev.stepIdx && str === prev.stringIdx) return prev;
      return { barIdx: b, stepIdx: st, stringIdx: str };
    });
  }, [activeTrack]);

  const currentBar = activeTrack.bars[cursor.barIdx] || activeTrack.bars[0];
  const currentStep: EditableStep | undefined = currentBar?.steps[cursor.stepIdx];
  const currentNote: EditableNote | undefined = currentStep?.notes[cursor.stringIdx];

  useEffect(() => {
    setChordInput(currentStep?.chordName || '');
  }, [cursor.barIdx, cursor.stepIdx, currentStep?.chordName]);

  const compiledActive = useMemo(
    () => compileEditableTrack(score, activeTrack),
    [score, activeTrack]
  );

  // Highlight whichever step is currently playing on the playhead
  const playingStepKey = useMemo(() => {
    if (!isPlaying && currentBeat <= 0.001) return null;
    for (let i = compiledActive.stepMap.length - 1; i >= 0; i--) {
      const sm = compiledActive.stepMap[i];
      if (currentBeat >= sm.beat - 0.02) {
        return `${sm.barIdx}:${sm.stepIdx}`;
      }
    }
    return null;
  }, [compiledActive.stepMap, currentBeat, isPlaying]);

  const commitScore = useCallback(
    (
      updater: (prev: EditableScore) => EditableScore,
      audition?: { stringIdx: number; note: EditableNote }
    ) => {
      setHistory((h) => [...h.slice(-45), score]);
      setFuture([]);
      const next = updater(score);
      onChangeScore(
        { ...next, updatedAt: Date.now() },
        audition ? { ...audition, trackId: activeTrack.id } : undefined
      );
    },
    [activeTrack.id, onChangeScore, score]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [score, ...f.slice(0, 45)]);
    onChangeScore(prev);
  }, [history, onChangeScore, score]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h.slice(-45), score]);
    onChangeScore(next);
  }, [future, onChangeScore, score]);

  const mutateActiveTrack = useCallback(
    (
      trackUpdater: (tr: EditableTrack) => EditableTrack,
      audition?: { stringIdx: number; note: EditableNote }
    ) => {
      commitScore(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((tr) => (tr.id === activeTrack.id ? trackUpdater(tr) : tr))
        }),
        audition
      );
    },
    [activeTrack.id, commitScore]
  );

  const setFretAtCursor = useCallback(
    (fret: number, isMute = false) => {
      const cleanFret = Math.max(0, Math.min(24, fret));
      const existing = currentStep?.notes[cursor.stringIdx];
      const nextNote: EditableNote = {
        ...(existing || { tech: 'pick' }),
        fret: isMute ? 0 : cleanFret,
        isMute,
        tech: isMute ? 'mute' : existing?.tech === 'mute' ? 'pick' : existing?.tech || 'pick'
      };
      mutateActiveTrack(
        (tr) => ({
          ...tr,
          bars: tr.bars.map((b, bIdx) =>
            bIdx !== cursor.barIdx
              ? b
              : {
                  ...b,
                  steps: b.steps.map((st, sIdx) =>
                    sIdx !== cursor.stepIdx
                      ? st
                      : { ...st, notes: { ...st.notes, [cursor.stringIdx]: nextNote } }
                  )
                }
          )
        }),
        { stringIdx: cursor.stringIdx, note: nextNote }
      );
    },
    [currentStep?.notes, cursor.barIdx, cursor.stepIdx, cursor.stringIdx, mutateActiveTrack]
  );

  const deleteNoteAtCursor = useCallback(() => {
    if (!currentStep?.notes[cursor.stringIdx]) return;
    mutateActiveTrack((tr) => ({
      ...tr,
      bars: tr.bars.map((b, bIdx) =>
        bIdx !== cursor.barIdx
          ? b
          : {
              ...b,
              steps: b.steps.map((st, sIdx) => {
                if (sIdx !== cursor.stepIdx) return st;
                const copy = { ...st.notes };
                delete copy[cursor.stringIdx];
                return { ...st, notes: copy };
              })
            }
      )
    }));
  }, [currentStep?.notes, cursor.barIdx, cursor.stepIdx, cursor.stringIdx, mutateActiveTrack]);

  const toggleTechAtCursor = useCallback(
    (techKind: 'hammer' | 'pull' | 'slideUp' | 'slideDown' | 'bend' | 'vibrato' | 'palmMute' | 'harmonic' | 'tap' | 'tremolo' | 'whammy' | 'mute') => {
      if (!currentNote) return;
      let nextNote: EditableNote = { ...currentNote };

      if (techKind === 'vibrato') {
        if (nextNote.tech === 'vibrato') {
          nextNote.tech = 'pick';
          nextNote.hasVibrato = false;
        } else if (nextNote.tech === 'pick') {
          nextNote.tech = 'vibrato';
          nextNote.hasVibrato = true;
        } else {
          nextNote.hasVibrato = !nextNote.hasVibrato;
        }
      } else if (techKind === 'bend') {
        if (nextNote.tech !== 'bend' && nextNote.tech !== 'preBend') {
          nextNote.tech = 'bend';
          nextNote.bendSemitones = 2;
          nextNote.bendRelease = false;
        } else if (nextNote.tech === 'bend' && nextNote.bendSemitones === 2 && !nextNote.bendRelease) {
          nextNote.bendSemitones = 1;
        } else if (nextNote.tech === 'bend' && nextNote.bendSemitones === 1 && !nextNote.bendRelease) {
          nextNote.bendSemitones = 2;
          nextNote.bendRelease = true;
        } else if (nextNote.tech === 'bend' && nextNote.bendRelease) {
          nextNote.tech = 'preBend';
          nextNote.bendSemitones = 2;
          nextNote.bendRelease = false;
        } else {
          nextNote.tech = 'pick';
          nextNote.bendSemitones = undefined;
          nextNote.bendRelease = undefined;
        }
      } else if (techKind === 'tremolo') {
        if (nextNote.tech === 'tremolo') {
          nextNote.tech = 'pick';
          nextNote.trillFret = undefined;
        } else {
          nextNote.tech = 'tremolo';
          nextNote.trillFret = nextNote.fret + 2;
        }
      } else if (techKind === 'whammy') {
        if (nextNote.tech === 'whammy') {
          nextNote.tech = 'pick';
          nextNote.whammySemitones = undefined;
        } else {
          nextNote.tech = 'whammy';
          nextNote.whammySemitones = 3;
        }
      } else if (techKind === 'mute') {
        const nextMute = !nextNote.isMute;
        nextNote.isMute = nextMute;
        nextNote.tech = nextMute ? 'mute' : 'pick';
      } else {
        nextNote.isMute = false;
        nextNote.tech = nextNote.tech === techKind ? 'pick' : techKind;
      }

      mutateActiveTrack(
        (tr) => ({
          ...tr,
          bars: tr.bars.map((b, bIdx) =>
            bIdx !== cursor.barIdx
              ? b
              : {
                  ...b,
                  steps: b.steps.map((st, sIdx) =>
                    sIdx !== cursor.stepIdx
                      ? st
                      : { ...st, notes: { ...st.notes, [cursor.stringIdx]: nextNote } }
                  )
                }
          )
        }),
        { stringIdx: cursor.stringIdx, note: nextNote }
      );
    },
    [currentNote, cursor.barIdx, cursor.stepIdx, cursor.stringIdx, mutateActiveTrack]
  );

  const setStepDuration = useCallback(
    (durBeats: number) => {
      mutateActiveTrack((tr) => ({
        ...tr,
        bars: tr.bars.map((b, bIdx) =>
          bIdx !== cursor.barIdx
            ? b
            : {
                ...b,
                steps: b.steps.map((st, sIdx) =>
                  sIdx !== cursor.stepIdx ? st : { ...st, durBeats }
                )
              }
        )
      }));
    },
    [cursor.barIdx, cursor.stepIdx, mutateActiveTrack]
  );

  const insertStepAfterCursor = useCallback(() => {
    const stepDur = currentStep?.durBeats ?? 1;
    mutateActiveTrack((tr) => ({
      ...tr,
      bars: tr.bars.map((b, bIdx) => {
        if (bIdx !== cursor.barIdx) return b;
        const copy = [...b.steps];
        copy.splice(cursor.stepIdx + 1, 0, {
          id: makeEditorId('st'),
          durBeats: stepDur,
          notes: {}
        });
        return { ...b, steps: copy };
      })
    }));
    setCursor((prev) => ({ ...prev, stepIdx: prev.stepIdx + 1 }));
  }, [currentStep?.durBeats, cursor.barIdx, cursor.stepIdx, mutateActiveTrack]);

  const deleteStepAtCursor = useCallback(() => {
    if (!currentBar || currentBar.steps.length <= 1) return;
    mutateActiveTrack((tr) => ({
      ...tr,
      bars: tr.bars.map((b, bIdx) => {
        if (bIdx !== cursor.barIdx) return b;
        return { ...b, steps: b.steps.filter((_, sIdx) => sIdx !== cursor.stepIdx) };
      })
    }));
    setCursor((prev) => ({
      ...prev,
      stepIdx: Math.max(0, Math.min(currentBar.steps.length - 2, prev.stepIdx))
    }));
  }, [currentBar, cursor.barIdx, cursor.stepIdx, mutateActiveTrack]);

  const addBarAfter = useCallback(() => {
    const newBar = createBlankBar(score.timeSigNum, score.timeSigDen, currentStep?.durBeats ?? 1);
    commitScore((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) => {
        const barsCopy = [...tr.bars];
        barsCopy.splice(cursor.barIdx + 1, 0, {
          ...newBar,
          id: makeEditorId('bar'),
          steps: newBar.steps.map((s) => ({ ...s, id: makeEditorId('st'), notes: {} }))
        });
        return { ...tr, bars: barsCopy };
      })
    }));
    setCursor((prev) => ({ ...prev, barIdx: prev.barIdx + 1, stepIdx: 0 }));
  }, [commitScore, currentStep?.durBeats, cursor.barIdx, score.timeSigDen, score.timeSigNum]);

  const duplicateCurrentBar = useCallback(() => {
    if (!currentBar) return;
    mutateActiveTrack((tr) => {
      const barsCopy = [...tr.bars];
      const cloned = {
        id: makeEditorId('bar'),
        label: undefined,
        steps: currentBar.steps.map((st) => ({
          id: makeEditorId('st'),
          durBeats: st.durBeats,
          chordName: st.chordName,
          notes: Object.fromEntries(
            Object.entries(st.notes).map(([k, v]) => [k, { ...v }])
          )
        }))
      };
      barsCopy.splice(cursor.barIdx + 1, 0, cloned);
      return { ...tr, bars: barsCopy };
    });
    setCursor((prev) => ({ ...prev, barIdx: prev.barIdx + 1, stepIdx: 0 }));
  }, [currentBar, cursor.barIdx, mutateActiveTrack]);

  const deleteCurrentBar = useCallback(() => {
    if (activeTrack.bars.length <= 1) return;
    commitScore((prev) => ({
      ...prev,
      tracks: prev.tracks.map((tr) =>
        tr.bars.length <= 1
          ? tr
          : { ...tr, bars: tr.bars.filter((_, idx) => idx !== cursor.barIdx) }
      )
    }));
    setCursor((prev) => ({
      ...prev,
      barIdx: Math.max(0, Math.min(activeTrack.bars.length - 2, prev.barIdx)),
      stepIdx: 0
    }));
  }, [activeTrack.bars.length, commitScore, cursor.barIdx]);

  const applyChordStamp = useCallback(
    (symbol: string, populateNotes: boolean) => {
      const clean = symbol.trim();
      const notesObj = populateNotes
        ? buildChordNotesForTrack(clean, activeTrack.stringCount)
        : null;
      mutateActiveTrack(
        (tr) => ({
          ...tr,
          bars: tr.bars.map((b, bIdx) =>
            bIdx !== cursor.barIdx
              ? b
              : {
                  ...b,
                  steps: b.steps.map((st, sIdx) =>
                    sIdx !== cursor.stepIdx
                      ? st
                      : {
                          ...st,
                          chordName: clean || undefined,
                          notes: notesObj ?? st.notes
                        }
                  )
                }
          )
        }),
        notesObj && Object.keys(notesObj).length > 0
          ? {
              stringIdx: Number(Object.keys(notesObj)[0]),
              note: notesObj[Number(Object.keys(notesObj)[0])]
            }
          : undefined
      );
    },
    [activeTrack.stringCount, cursor.barIdx, cursor.stepIdx, mutateActiveTrack]
  );

  const moveStep = useCallback(
    (delta: -1 | 1) => {
      setCursor((prev) => {
        if (delta > 0) {
          const curBar = activeTrack.bars[prev.barIdx];
          if (curBar && prev.stepIdx + 1 < curBar.steps.length) {
            return { ...prev, stepIdx: prev.stepIdx + 1 };
          }
          if (prev.barIdx + 1 < activeTrack.bars.length) {
            return { ...prev, barIdx: prev.barIdx + 1, stepIdx: 0 };
          }
          return prev;
        } else {
          if (prev.stepIdx > 0) {
            return { ...prev, stepIdx: prev.stepIdx - 1 };
          }
          if (prev.barIdx > 0) {
            const prevBar = activeTrack.bars[prev.barIdx - 1];
            return {
              ...prev,
              barIdx: prev.barIdx - 1,
              stepIdx: Math.max(0, (prevBar?.steps.length ?? 1) - 1)
            };
          }
          return prev;
        }
      });
    },
    [activeTrack.bars]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }

    if (e.key === ' ') {
      e.preventDefault();
      onTogglePlay();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((p) => ({ ...p, stringIdx: Math.max(0, p.stringIdx - 1) }));
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((p) => ({
        ...p,
        stringIdx: Math.min(activeTrack.stringCount - 1, p.stringIdx + 1)
      }));
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moveStep(-1);
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'Tab' || e.key === 'Enter') {
      e.preventDefault();
      moveStep(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      deleteNoteAtCursor();
      return;
    }
    if (e.key === '+' || e.key === 'Insert') {
      e.preventDefault();
      insertStepAfterCursor();
      return;
    }

    if (e.key >= '0' && e.key <= '9') {
      e.preventDefault();
      const now = Date.now();
      const prev = multiDigitRef.current;
      const sameCell =
        prev.barIdx === cursor.barIdx &&
        prev.stepIdx === cursor.stepIdx &&
        prev.stringIdx === cursor.stringIdx &&
        now - prev.ts < 520;
      const combined = sameCell ? prev.digits + e.key : e.key;
      const parsedVal = parseInt(combined, 10);
      const finalFret = parsedVal <= 24 ? parsedVal : parseInt(e.key, 10);
      multiDigitRef.current = {
        ts: now,
        digits: parsedVal <= 24 ? combined.slice(-2) : e.key,
        barIdx: cursor.barIdx,
        stepIdx: cursor.stepIdx,
        stringIdx: cursor.stringIdx
      };
      setFretAtCursor(finalFret, false);
      return;
    }

    const low = e.key.toLowerCase();
    if (low === 'x') {
      e.preventDefault();
      setFretAtCursor(0, true);
    } else if (low === 'h') {
      e.preventDefault();
      toggleTechAtCursor('hammer');
    } else if (low === 'p') {
      e.preventDefault();
      toggleTechAtCursor('pull');
    } else if (low === 'b') {
      e.preventDefault();
      toggleTechAtCursor('bend');
    } else if (e.key === '/' || low === 's') {
      e.preventDefault();
      toggleTechAtCursor('slideUp');
    } else if (e.key === '\\') {
      e.preventDefault();
      toggleTechAtCursor('slideDown');
    } else if (e.key === '~' || low === 'v') {
      e.preventDefault();
      toggleTechAtCursor('vibrato');
    } else if (low === 'm') {
      e.preventDefault();
      toggleTechAtCursor('palmMute');
    }
  };

  const handleSaveSong = () => {
    const updatedList = saveSongToLibrary(score);
    setSavedSongs(updatedList);
    setSaveToast('Saved');
    setTimeout(() => setSaveToast(null), 1800);
  };

  const handleCopyAscii = async () => {
    const txt = compileEditableScoreToRawText(score);
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedAscii(true);
      setTimeout(() => setCopiedAscii(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleAddTrack = () => {
    const isBass = newTrackType === 'bass';
    const baseName = isBass
      ? 'Bass'
      : newTrackType === 'piano' || newTrackType === 'epiano'
        ? 'Keys'
        : newTrackType === 'strings'
          ? 'Strings'
          : `Guitar ${score.tracks.length + 1}`;
    const tr = createEmptyEditableTrack(
      baseName,
      newTrackType,
      isBass ? 4 : 6,
      score.tracks[0]?.bars || [],
      score.timeSigNum,
      score.timeSigDen
    );
    commitScore((prev) => ({ ...prev, tracks: [...prev.tracks, tr] }));
    onSelectTrack(tr.id);
    setAddTrackOpen(false);
  };

  const handleNewBlankSong = (strCount: 6 | 4 = 6) => {
    const blank = createBlankScore({
      title: 'My New Song',
      bpm: score.bpm,
      timeSigNum: score.timeSigNum,
      timeSigDen: score.timeSigDen,
      stringCount: strCount,
      barsCount: 4
    });
    commitScore(() => blank);
    onSelectTrack(blank.tracks[0].id);
    setCursor({ barIdx: 0, stepIdx: 0, stringIdx: 0 });
  };

  const bendBtnLabel =
    currentNote?.tech === 'preBend'
      ? 'PreBend'
      : currentNote?.tech === 'bend'
        ? currentNote.bendRelease
          ? 'Bend+Rel'
          : currentNote.bendSemitones === 1
            ? 'Bend ½'
            : 'Bend Full'
        : 'Bend';

  return (
    <section
      ref={editorRootRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`${
        viewMode === 'tab' ? 'flex-1 min-h-0' : 'h-[268px] sm:h-[304px] min-h-[240px]'
      } w-full bg-white dark:bg-[#090c13] flex flex-col border-t border-slate-200 dark:border-white/[0.08] outline-none shrink-0`}
    >
      {/* Top Editor Header Strip: Song Title, Save/Library, Track & Bar Actions */}
      <div className="px-2.5 sm:px-4 py-1.5 bg-slate-50 dark:bg-[#101521] border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-2 flex-wrap text-xs">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
          <input
            type="text"
            value={score.title}
            onChange={(e) =>
              commitScore((prev) => ({ ...prev, title: e.target.value }))
            }
            placeholder="Song Title"
            aria-label="Song Title"
            className="w-32 sm:w-44 bg-white dark:bg-[#090c14] border border-slate-200 dark:border-white/10 rounded-md px-2 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500"
          />

          <div className="inline-flex items-center border border-slate-200 dark:border-white/10 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo (Ctrl+Z)"
              className="p-1 bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Redo (Ctrl+Y)"
              className="p-1 bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 border-l border-slate-200 dark:border-white/10 disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleNewBlankSong(6)}
            title="Start a blank 4-bar song from scratch"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            New Song
          </button>

          <button
            type="button"
            onClick={handleSaveSong}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-teal-700 dark:text-teal-300 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap"
          >
            {saveToast ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
            {saveToast || 'Save'}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setSavedSongs(loadSavedSongs());
                setLibraryOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-3 h-3" />
              My Songs ({savedSongs.length})
            </button>
            {libraryOpen && (
              <div className="absolute left-0 top-full mt-1 w-64 max-h-56 overflow-y-auto bg-white dark:bg-[#121826] border border-slate-200 dark:border-white/12 rounded-xl shadow-xl z-40 p-1.5 flex flex-col gap-1">
                {savedSongs.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 px-2 py-2">
                    No saved songs yet. Edit or create a song and click Save.
                  </p>
                ) : (
                  savedSongs.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          commitScore(() => s);
                          onSelectTrack(s.tracks[0]?.id || activeTrack.id);
                          setLibraryOpen(false);
                        }}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {s.title}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {s.bpm} BPM · {s.tracks.length} {s.tracks.length === 1 ? 'track' : 'tracks'}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavedSongs(deleteSavedSong(s.id))}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Delete saved song"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopyAscii}
            title="Copy formatted ASCII tab text"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap"
          >
            {copiedAscii ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            {copiedAscii ? 'Copied Tab' : 'Copy Tab'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Active Track Switcher & Add Track */}
          <div className="flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <select
              value={activeTrack.id}
              onChange={(e) => onSelectTrack(e.target.value)}
              aria-label="Editing Track"
              className="bg-white dark:bg-[#171f30] border border-slate-200 dark:border-white/10 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              {score.tracks.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.name} ({tr.stringCount}-str)
                </option>
              ))}
            </select>

            <div className="relative">
              <button
                type="button"
                onClick={() => setAddTrackOpen((v) => !v)}
                className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap"
              >
                + Track
              </button>
              {addTrackOpen && (
                <div className="absolute right-0 top-full mt-1 w-56 bg-white dark:bg-[#121826] border border-slate-200 dark:border-white/12 rounded-xl shadow-xl z-40 p-2.5 flex flex-col gap-2">
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Add Instrument Track
                  </div>
                  <select
                    value={newTrackType}
                    onChange={(e) => setNewTrackType(e.target.value as TonePreset)}
                    className="bg-slate-50 dark:bg-[#0b101b] border border-slate-200 dark:border-white/10 rounded-md px-2 py-1 text-xs text-slate-800 dark:text-slate-100"
                  >
                    {INSTRUMENT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAddTrackOpen(false)}
                      className="px-2 py-1 text-[11px] rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAddTrack}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded bg-teal-600 text-white cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="w-px h-4 bg-slate-200 dark:bg-white/10" />

          <button
            type="button"
            onClick={addBarAfter}
            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap"
          >
            + Bar
          </button>
          <button
            type="button"
            onClick={duplicateCurrentBar}
            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#202b42] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap"
          >
            Dup Bar
          </button>
          <button
            type="button"
            onClick={deleteCurrentBar}
            disabled={activeTrack.bars.length <= 1}
            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-rose-50 dark:bg-[#171f30] dark:hover:bg-rose-500/20 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 rounded-md disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            Del Bar
          </button>

          <button
            type="button"
            onClick={onDoneEditing}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <X className="w-3 h-3" />
            Done
          </button>
        </div>
      </div>

      {/* GP8 Note Duration + Articulation + Chord Stamp Palette */}
      <div className="px-2.5 sm:px-4 py-1.5 bg-slate-100/75 dark:bg-[#0d121d] border-b border-slate-200 dark:border-white/[0.07] flex items-center gap-2 overflow-x-auto no-scrollbar text-[11px]">
        {/* Duration Selector */}
        <div className="inline-flex items-center p-0.5 bg-white dark:bg-[#161e2e] border border-slate-200 dark:border-white/10 rounded-md shrink-0">
          {DURATION_OPTIONS.map((opt) => {
            const active = Math.abs((currentStep?.durBeats ?? 1) - opt.beats) < 0.06;
            return (
              <button
                key={opt.code}
                type="button"
                title={opt.label}
                onClick={() => setStepDuration(opt.beats)}
                className={`px-1.5 py-0.5 font-mono-tab font-semibold rounded cursor-pointer transition-colors ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.code}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={insertStepAfterCursor}
          title="Insert rhythmic step after cursor (+)"
          className="px-2 py-0.5 font-medium bg-white hover:bg-slate-100 dark:bg-[#161e2e] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer whitespace-nowrap shrink-0"
        >
          + Step
        </button>
        <button
          type="button"
          onClick={deleteStepAtCursor}
          disabled={!currentBar || currentBar.steps.length <= 1}
          title="Remove current step"
          className="px-2 py-0.5 font-medium bg-white hover:bg-rose-50 dark:bg-[#161e2e] dark:hover:bg-rose-500/20 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 rounded-md disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0"
        >
          - Step
        </button>

        <div className="w-px h-4 bg-slate-200 dark:bg-white/10 shrink-0" />

        {/* Articulations (GP8 Style) */}
        <div className="inline-flex items-center gap-1 shrink-0">
          {(
            [
              { id: 'hammer', label: 'H', title: 'Hammer-On (h)', active: currentNote?.tech === 'hammer' },
              { id: 'pull', label: 'P', title: 'Pull-Off (p)', active: currentNote?.tech === 'pull' },
              { id: 'slideUp', label: '/', title: 'Slide Up (/)', active: currentNote?.tech === 'slideUp' },
              { id: 'slideDown', label: '\\', title: 'Slide Down (\\)', active: currentNote?.tech === 'slideDown' },
              {
                id: 'bend',
                label: bendBtnLabel,
                title: 'Cycle Bend: Full / 1/2 / Bend+Release / Pre-Bend (b)',
                active: currentNote?.tech === 'bend' || currentNote?.tech === 'preBend'
              },
              {
                id: 'vibrato',
                label: '~',
                title: 'Vibrato (~)',
                active: currentNote?.tech === 'vibrato' || Boolean(currentNote?.hasVibrato)
              },
              { id: 'palmMute', label: 'P.M.', title: 'Palm Mute (m)', active: currentNote?.tech === 'palmMute' },
              { id: 'harmonic', label: '< >', title: 'Natural Harmonic', active: currentNote?.tech === 'harmonic' },
              { id: 'tremolo', label: 'tr', title: 'Tremolo / Trill', active: currentNote?.tech === 'tremolo' },
              { id: 'tap', label: 't', title: 'Right-Hand Tap', active: currentNote?.tech === 'tap' },
              { id: 'whammy', label: 'w', title: 'Whammy Dive', active: currentNote?.tech === 'whammy' },
              { id: 'mute', label: 'X', title: 'Dead Note (x)', active: Boolean(currentNote?.isMute) }
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={!currentNote}
              title={btn.title}
              onClick={() => toggleTechAtCursor(btn.id)}
              className={`px-1.5 py-0.5 font-mono-tab font-semibold rounded border transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                btn.active
                  ? 'bg-amber-500 border-amber-500 text-white'
                  : 'bg-white hover:bg-slate-100 dark:bg-[#161e2e] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="w-px h-4 bg-slate-200 dark:bg-white/10 shrink-0" />

        {/* Chord Label + Quick Chord Voicing Stamper */}
        <div className="inline-flex items-center gap-1 shrink-0">
          <input
            type="text"
            value={chordInput}
            onChange={(e) => {
              setChordInput(e.target.value);
              applyChordStamp(e.target.value, false);
            }}
            placeholder="Chord"
            className="w-16 bg-white dark:bg-[#090c14] border border-slate-200 dark:border-white/10 rounded px-1.5 py-0.5 text-[11px] font-semibold text-sky-600 dark:text-sky-400 outline-none"
          />
          <select
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              setChordInput(e.target.value);
              applyChordStamp(e.target.value, true);
            }}
            aria-label="Stamp Chord Voicing onto step"
            className="bg-white dark:bg-[#161e2e] border border-slate-200 dark:border-white/10 rounded px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <option value="">Stamp Chord...</option>
            {QUICK_CHORD_NAMES.map((cn) => (
              <option key={cn} value={cn}>
                {cn}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Scrollable Editable Measure Grid */}
      <div className="tab-scroll flex-1 overflow-auto px-2.5 sm:px-4 py-2.5 flex items-start gap-2.5 flex-wrap content-start select-none">
        {activeTrack.bars.map((bar, barIdx) => {
          const isBarSelected = barIdx === cursor.barIdx;
          return (
            <div
              key={bar.id}
              className={`inline-flex rounded-xl border transition-colors ${
                isBarSelected
                  ? 'border-teal-400/70 dark:border-teal-400/50 bg-teal-50/20 dark:bg-[#0d1422]'
                  : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#0b1019]'
              }`}
            >
              {/* Tuning Labels on every bar */}
              <div className="w-8 min-w-[32px] bg-slate-100/80 dark:bg-[#0e1420] border-r border-slate-200 dark:border-white/[0.07] rounded-l-xl flex flex-col">
                <div className="h-[34px] flex items-center justify-center text-[10px] font-mono-tab font-semibold text-slate-400 dark:text-slate-500 border-b border-slate-200/70 dark:border-white/[0.06]">
                  {barIdx + 1}
                </div>
                {activeTrack.tuningLabels.map((lbl, sIdx) => (
                  <div
                    key={sIdx}
                    className="h-[23px] leading-[23px] text-center font-mono-tab text-[12px] font-bold text-teal-600 dark:text-teal-400"
                  >
                    {lbl}
                  </div>
                ))}
              </div>

              {/* Steps inside Measure */}
              <div className="flex items-stretch px-1 py-0.5">
                {bar.steps.map((step, stepIdx) => {
                  const isPlayStep = playingStepKey === `${barIdx}:${stepIdx}`;
                  const isStepCursor = isBarSelected && stepIdx === cursor.stepIdx;
                  const code = durBeatsToCode(step.durBeats);

                  return (
                    <div
                      key={step.id}
                      className={`flex flex-col min-w-[34px] sm:min-w-[38px] rounded-md transition-colors ${
                        isPlayStep
                          ? 'bg-teal-400/20'
                          : isStepCursor
                            ? 'bg-sky-500/8 dark:bg-sky-400/10'
                            : ''
                      }`}
                    >
                      {/* Chord + Rhythm header */}
                      <div className="h-[34px] flex flex-col items-center justify-end pb-0.5 px-0.5 border-b border-slate-200/70 dark:border-white/[0.06]">
                        <span className="h-[15px] text-[10.5px] font-mono-tab font-bold text-sky-600 dark:text-sky-400 leading-[15px] truncate max-w-[46px]">
                          {step.chordName || ''}
                        </span>
                        <span className="h-[14px] text-[10px] font-mono-tab text-slate-400 dark:text-slate-500 leading-[14px]">
                          {code}
                        </span>
                      </div>

                      {/* String Rows */}
                      {Array.from({ length: activeTrack.stringCount }).map((_, sIdx) => {
                        const note = step.notes[sIdx];
                        const isFocused = isStepCursor && cursor.stringIdx === sIdx;
                        const tok = note ? formatEditableNoteToken(note, true) : null;

                        return (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => {
                              setCursor({ barIdx, stepIdx, stringIdx: sIdx });
                              editorRootRef.current?.focus();
                              if (note) {
                                onChangeScore(score, {
                                  stringIdx: sIdx,
                                  note,
                                  trackId: activeTrack.id
                                });
                              }
                            }}
                            className={`relative h-[23px] flex items-center justify-center font-mono-tab text-[13px] cursor-pointer outline-none ${
                              isFocused
                                ? 'bg-teal-500 text-white font-bold rounded-xs shadow-xs z-10'
                                : 'text-slate-800 dark:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-white/10'
                            }`}
                          >
                            {/* Horizontal string wire */}
                            {!isFocused && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 right-0 top-1/2 h-px bg-slate-300/80 dark:bg-white/12 pointer-events-none"
                              />
                            )}
                            {tok && (
                              <span
                                className={`relative z-[1] px-1 leading-none rounded-xs ${
                                  isFocused
                                    ? ''
                                    : 'bg-white dark:bg-[#0b1019] font-semibold'
                                }`}
                              >
                                {tok}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact Touch / Mouse Quick Fret Keypad */}
      <div className="px-2.5 sm:px-4 py-1 bg-slate-50 dark:bg-[#101521] border-t border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar text-[11px]">
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-slate-500 dark:text-slate-400 mr-1 hidden sm:inline">
            Click cell & type 0–24, Arrows to move, or tap fret:
          </span>
          <button
            type="button"
            onClick={() => setQuickFretBank((b) => (b === 0 ? 12 : 0))}
            className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#182133] text-slate-700 dark:text-slate-200 font-mono-tab font-semibold cursor-pointer"
          >
            {quickFretBank === 0 ? '0–11' : '12–23'}
          </button>
          {Array.from({ length: 12 }, (_, idx) => quickFretBank + idx).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFretAtCursor(f, false)}
              className={`w-6 h-6 rounded font-mono-tab font-semibold border cursor-pointer transition-colors ${
                currentNote && !currentNote.isMute && currentNote.fret === f
                  ? 'bg-teal-600 border-teal-600 text-white'
                  : 'bg-white hover:bg-slate-100 dark:bg-[#161e2e] dark:hover:bg-[#1f2940] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-white/10'
              }`}
            >
              {f}
            </button>
          ))}
          <button
            type="button"
            onClick={deleteNoteAtCursor}
            disabled={!currentNote}
            className="px-2 h-6 rounded font-medium bg-white hover:bg-rose-50 dark:bg-[#161e2e] dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-slate-200 dark:border-white/10 disabled:opacity-35 cursor-pointer ml-1"
          >
            Erase
          </button>
        </div>

        <span className="font-mono-tab tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0 hidden md:inline">
          Bar {cursor.barIdx + 1} · Step {cursor.stepIdx + 1} · {activeTrack.tuningLabels[cursor.stringIdx]} string
        </span>
      </div>
    </section>
  );
};

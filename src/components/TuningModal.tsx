import React, { useEffect, useState } from 'react';
import { Trash2, Volume2, X } from 'lucide-react';
import {
  formatTuningDisplay,
  midiToLabel,
  midiToName,
  NOTE_NAMES,
  TUNING_PRESETS
} from '../music/tabParser';
import { GuitarTuning } from '../types/guitar';

interface TuningModalProps {
  open: boolean;
  currentTuning: GuitarTuning;
  customTunings: GuitarTuning[];
  onClose: () => void;
  onApplyTuning: (tuning: GuitarTuning) => void;
  onSaveCustomTuning: (tuning: GuitarTuning) => void;
  onDeleteCustomTuning: (id: string) => void;
  onPreviewString: (midi: number, stringIdx: number) => void;
}

const STRING_ROLES = [
  '1st (High)',
  '2nd',
  '3rd',
  '4th',
  '5th',
  '6th (Low)'
];

export const TuningModal: React.FC<TuningModalProps> = ({
  open,
  currentTuning,
  customTunings,
  onClose,
  onApplyTuning,
  onSaveCustomTuning,
  onDeleteCustomTuning,
  onPreviewString
}) => {
  const [draftMidi, setDraftMidi] = useState<number[]>(currentTuning.midi);
  const [customName, setCustomName] = useState<string>('');

  useEffect(() => {
    if (open) {
      setDraftMidi([...currentTuning.midi]);
      setCustomName(currentTuning.isCustom ? currentTuning.name : '');
    }
  }, [open, currentTuning]);

  if (!open) return null;

  const draftLabels = draftMidi.map((m, idx) => midiToLabel(m, idx === 0));

  const updateStringMidi = (stringIdx: number, nextMidi: number) => {
    const clamped = Math.max(24, Math.min(84, nextMidi));
    setDraftMidi((prev) => {
      const next = [...prev];
      next[stringIdx] = clamped;
      return next;
    });
    onPreviewString(clamped, stringIdx);
  };

  const handleTransposeAll = (delta: number) => {
    setDraftMidi((prev) => prev.map((m) => Math.max(24, Math.min(84, m + delta))));
  };

  const handleAuditionAll = () => {
    // Strum low-to-high (stringIdx 5 down to 0)
    for (let i = 5; i >= 0; i--) {
      const delayMs = (5 - i) * 95;
      window.setTimeout(() => {
        onPreviewString(draftMidi[i], i);
      }, delayMs);
    }
  };

  const handleApplyAndSave = (saveAsPreset: boolean) => {
    const matchedPreset = [...TUNING_PRESETS, ...customTunings].find(
      (t) => t.midi.every((m, idx) => m === draftMidi[idx])
    );

    if (!saveAsPreset && matchedPreset) {
      onApplyTuning(matchedPreset);
      onClose();
      return;
    }

    const labelStr = formatTuningDisplay(draftLabels);
    const name = customName.trim() || `Custom (${labelStr})`;
    const customObj: GuitarTuning = {
      id: `custom-${Date.now()}`,
      name,
      category: 'Custom',
      midi: [...draftMidi],
      labels: draftLabels,
      isCustom: true
    };
    if (saveAsPreset) {
      onSaveCustomTuning(customObj);
    }
    onApplyTuning(customObj);
    onClose();
  };

  const categories: GuitarTuning['category'][] = [
    'Standard',
    'Open',
    'Drop',
    'Lowered',
    'Modal & Alt'
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-black/75 flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-[880px] max-h-[92dvh] bg-white dark:bg-[#0e131e] border border-slate-200 dark:border-white/12 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Guitar Tuning & Custom Alt Tunings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose an Open, Drop, or Modal tuning, or dial in and save any custom 6-string tuning.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#161e2e] dark:hover:bg-[#1e2940] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 cursor-pointer"
            aria-label="Close tuning modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 overflow-y-auto">
          {/* Left: Per-String Custom Tuning Builder */}
          <div className="md:col-span-6 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Custom Pitch Editor
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleTransposeAll(-1)}
                  className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
                  title="Tune all strings down 1 semitone"
                >
                  −1 st
                </button>
                <button
                  onClick={() => handleTransposeAll(1)}
                  className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
                  title="Tune all strings up 1 semitone"
                >
                  +1 st
                </button>
                <button
                  onClick={handleAuditionAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-teal-50 hover:bg-teal-100 dark:bg-teal-400/15 dark:hover:bg-teal-400/25 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-400/30 rounded-md cursor-pointer"
                >
                  <Volume2 className="w-3 h-3" />
                  Strum Open
                </button>
              </div>
            </div>

            {/* Strings displayed Low 6th -> High 1st (standard guitarist reading order) */}
            <div className="flex flex-col gap-1.5 bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-white/[0.08] rounded-xl p-3">
              {[5, 4, 3, 2, 1, 0].map((sIdx) => {
                const midi = draftMidi[sIdx];
                const noteIdx = ((midi % 12) + 12) % 12;
                const octave = Math.floor(midi / 12) - 1;
                return (
                  <div
                    key={sIdx}
                    className="flex items-center justify-between gap-1.5 sm:gap-2 py-1.5 px-2 rounded-lg bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-white/[0.06] flex-wrap sm:flex-nowrap"
                  >
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 w-16 sm:w-20 shrink-0">
                      {STRING_ROLES[sIdx]}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={noteIdx}
                        onChange={(e) => {
                          const nextPc = parseInt(e.target.value, 10);
                          updateStringMidi(sIdx, (octave + 1) * 12 + nextPc);
                        }}
                        aria-label={`String ${sIdx + 1} note`}
                        className="bg-slate-50 dark:bg-[#182133] text-xs font-semibold text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-md px-2 py-1 outline-none cursor-pointer"
                      >
                        {NOTE_NAMES.map((n, i) => (
                          <option key={n} value={i}>
                            {n}
                          </option>
                        ))}
                      </select>

                      <select
                        value={octave}
                        onChange={(e) => {
                          const nextOct = parseInt(e.target.value, 10);
                          updateStringMidi(sIdx, (nextOct + 1) * 12 + noteIdx);
                        }}
                        aria-label={`String ${sIdx + 1} octave`}
                        className="bg-slate-50 dark:bg-[#182133] text-xs font-mono-tab text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-md px-1.5 py-1 outline-none cursor-pointer"
                      >
                        {[1, 2, 3, 4, 5].map((oct) => (
                          <option key={oct} value={oct}>
                            Oct {oct}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateStringMidi(sIdx, midi - 1)}
                        className="w-6 h-6 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-[#182133] dark:hover:bg-[#222e46] text-slate-700 dark:text-slate-200 rounded border border-slate-200 dark:border-white/10 cursor-pointer"
                        title="Down 1 semitone"
                      >
                        −
                      </button>
                      <button
                        onClick={() => updateStringMidi(sIdx, midi + 1)}
                        className="w-6 h-6 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-[#182133] dark:hover:bg-[#222e46] text-slate-700 dark:text-slate-200 rounded border border-slate-200 dark:border-white/10 cursor-pointer"
                        title="Up 1 semitone"
                      >
                        +
                      </button>
                      <button
                        onClick={() => onPreviewString(midi, sIdx)}
                        className="px-2 h-6 text-[11px] font-mono-tab font-semibold bg-teal-50 hover:bg-teal-100 dark:bg-teal-400/15 dark:hover:bg-teal-400/25 text-teal-700 dark:text-teal-300 rounded border border-teal-200 dark:border-teal-400/30 cursor-pointer min-w-[38px]"
                        title="Pluck string"
                      >
                        {midiToName(midi)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={`Name custom tuning (e.g. ${formatTuningDisplay(draftLabels)})`}
                className="flex-1 bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-teal-500 dark:focus:border-teal-400/50"
              />
              <button
                onClick={() => handleApplyAndSave(true)}
                className="px-3.5 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Save & Apply
              </button>
            </div>
          </div>

          {/* Right: Built-in Presets & Saved Custom Tunings */}
          <div className="md:col-span-6 flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-1">
            {customTunings.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-400 mb-1.5">
                  Saved Custom Tunings
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {customTunings.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#121928] border border-slate-200 dark:border-white/10"
                    >
                      <button
                        onClick={() => {
                          setDraftMidi([...t.midi]);
                          setCustomName(t.name);
                          onApplyTuning(t);
                          onClose();
                        }}
                        className="flex-1 text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {t.name}
                        </span>
                        <span className="text-[11px] font-mono-tab text-slate-500 dark:text-slate-400">
                          {formatTuningDisplay(t.labels)}
                        </span>
                      </button>
                      <button
                        onClick={() => onDeleteCustomTuning(t.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 cursor-pointer"
                        aria-label={`Delete ${t.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {categories.map((cat) => {
              const list = TUNING_PRESETS.filter((p) => p.category === cat);
              return (
                <div key={cat}>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {cat}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {list.map((t) => {
                      const active = t.midi.every((m, idx) => m === draftMidi[idx]);
                      return (
                        <button
                          key={t.id}
                          onClick={() => {
                            setDraftMidi([...t.midi]);
                            onApplyTuning(t);
                            onClose();
                          }}
                          className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-teal-50 border-teal-300 dark:bg-teal-400/15 dark:border-teal-400/45'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200 dark:bg-[#121928] dark:hover:bg-[#192236] dark:border-white/[0.08]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {t.name}
                          </div>
                          <div className="text-[11px] font-mono-tab text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatTuningDisplay(t.labels)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tab">
            Active Preview:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {formatTuningDisplay(draftLabels)}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => handleApplyAndSave(false)}
              className="px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg cursor-pointer"
            >
              Apply Tuning
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

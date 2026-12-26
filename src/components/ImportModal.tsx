import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Play, Search, Square, X } from 'lucide-react';
import { BpmLookupResult, ChordStyle } from '../types/guitar';
import { parseTabOrChordsFromRaw } from '../music/tabParser';

interface ImportModalProps {
  open: boolean;
  chordStyle: ChordStyle;
  initialRawText?: string;
  initialQuery?: string;
  initialProfile?: BpmLookupResult;
  initialBpm?: number;
  onClose: () => void;
  onOpenTabSearch?: () => void;
  onLoadRaw: (
    rawText: string,
    overrideBpm?: number,
    titleQuery?: string,
    songProfile?: BpmLookupResult
  ) => boolean;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  chordStyle,
  initialRawText = '',
  initialQuery = '',
  initialProfile,
  initialBpm,
  onClose,
  onOpenTabSearch,
  onLoadRaw
}) => {
  const [url, setUrl] = useState('');
  const [rawText, setRawText] = useState(initialRawText);
  const [songQuery, setSongQuery] = useState(initialQuery);
  const [queryEdited, setQueryEdited] = useState(false);
  const [chosenBpm, setChosenBpm] = useState<number | undefined>(initialBpm);
  const [chosenProfile, setChosenProfile] = useState<BpmLookupResult | undefined>(initialProfile);
  const [bpmLoading, setBpmLoading] = useState(false);
  const [bpmResults, setBpmResults] = useState<BpmLookupResult[]>([]);
  const [bpmMsg, setBpmMsg] = useState<string | null>(null);
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingIdx(null);
  };

  useEffect(() => {
    if (open) {
      setRawText(initialRawText);
      setSongQuery(initialQuery);
      setQueryEdited(Boolean(initialQuery));
      setChosenBpm(initialBpm);
      setChosenProfile(initialProfile);
      setErrorMsg(null);
      setFetchMsg(null);
      setBpmMsg(null);
    } else {
      stopPreview();
    }
    return () => stopPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const preview = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseTabOrChordsFromRaw(
      rawText,
      chosenProfile?.recommendedChordStyle ?? chordStyle,
      chosenProfile?.timeSigNum
        ? { num: chosenProfile.timeSigNum, den: chosenProfile.timeSigDen || 4 }
        : undefined
    );
  }, [rawText, chordStyle, chosenProfile]);

  // Pre-populate song title/artist when detected from pasted text unless user already typed one
  useEffect(() => {
    if (queryEdited) return;
    const auto = [preview?.detectedTitle, preview?.detectedArtist].filter(Boolean).join(' ');
    if (auto) {
      setSongQuery(auto);
    }
  }, [preview?.detectedTitle, preview?.detectedArtist, queryEdited]);

  if (!open) return null;

  const togglePreview = (idx: number, previewUrl?: string) => {
    if (!previewUrl) return;
    if (playingIdx === idx) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(previewUrl);
    audio.volume = 0.65;
    audio.onended = () => setPlayingIdx(null);
    audio.onerror = () => setPlayingIdx(null);
    audioRef.current = audio;
    setPlayingIdx(idx);
    audio.play().catch(() => setPlayingIdx(null));
  };

  const handleFetchUrl = async () => {
    const cleanUrl = url.trim();
    if (!cleanUrl) return;
    setFetchMsg('Attempting to fetch URL...');
    setErrorMsg(null);
    try {
      const res = await fetch(cleanUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status} (${res.statusText})`);
      const txt = await res.text();
      setQueryEdited(false);
      setRawText(txt);
      setFetchMsg(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFetchMsg(
        `Direct fetch blocked (${msg}). Copy the page text (Ctrl+A, Ctrl+C) or HTML source and paste it below.`
      );
    }
  };

  const handleFindBpm = async () => {
    const clean = songQuery.trim();
    if (!clean) {
      setBpmMsg('Enter a song title (and artist if known) first.');
      return;
    }
    stopPreview();
    setBpmLoading(true);
    setBpmMsg(null);
    try {
      const res = await fetch(`/api/bpm?q=${encodeURIComponent(clean)}`);
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error(
          'Live BPM lookup needs the backend server (not available on static GitHub Pages). Paste your tab or chord sheet directly below.'
        );
      }
      const data = (await res.json()) as { results?: BpmLookupResult[]; error?: string };
      if (!res.ok) throw new Error(data.error || `Lookup failed (${res.status})`);
      const list = data.results || [];
      setBpmResults(list);
      if (list.length === 0) {
        setBpmMsg(`No song matches found for "${clean}". Try adding the artist name.`);
      }
    } catch (err) {
      setBpmMsg(err instanceof Error ? err.message : 'Unable to reach song lookup.');
      setBpmResults([]);
    } finally {
      setBpmLoading(false);
    }
  };

  const handleSubmit = () => {
    if (!rawText.trim()) {
      setErrorMsg('Please paste a guitar tab, chord sheet, or HTML source first.');
      return;
    }
    stopPreview();
    const ok = onLoadRaw(rawText, chosenBpm, songQuery.trim() || undefined, chosenProfile);
    if (!ok) {
      setErrorMsg(
        'Could not detect a 6-string/4-string ASCII tab (e|---0---| or G|---0---|) or a chord-over-lyrics sheet (e.g. Cmaj7 Dm7 Em7).'
      );
      return;
    }
    setErrorMsg(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-black/75 flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-[820px] max-h-[92dvh] bg-white dark:bg-[#0e131e] border border-slate-200 dark:border-white/12 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            Import Guitar Tab, Chord Sheet, or HTML
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenTabSearch && (
              <button
                type="button"
                onClick={() => {
                  stopPreview();
                  onOpenTabSearch();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-teal-50 hover:bg-teal-100 dark:bg-teal-400/15 dark:hover:bg-teal-400/25 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-400/35 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Search className="w-3 h-3" />
                Search Online
              </button>
            )}
            <button
              onClick={() => {
                stopPreview();
                onClose();
              }}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#161e2e] dark:hover:bg-[#1e2940] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 cursor-pointer shrink-0"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3.5 sm:p-5 flex flex-col gap-3 overflow-y-auto">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Optional: https://... (attempts direct fetch; if CORS blocks, paste text or HTML below)"
              className="flex-1 bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-teal-500 dark:focus:border-teal-400/50"
            />
            <button
              onClick={handleFetchUrl}
              className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#182132] dark:hover:bg-[#212d44] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Fetch URL
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Current / Pasted Tab or Chord Sheet
            </span>
            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  setSongQuery('');
                  setQueryEdited(false);
                  setChosenBpm(undefined);
                  setChosenProfile(undefined);
                  setBpmResults([]);
                  setBpmMsg(null);
                  setErrorMsg(null);
                }}
                className="text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 cursor-pointer"
              >
                Clear to paste new tab
              </button>
            )}
          </div>

          <textarea
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setQueryEdited(false);
              setChosenBpm(undefined);
              setChosenProfile(undefined);
              setBpmResults([]);
              setBpmMsg(null);
              setErrorMsg(null);
            }}
            placeholder={`Paste anything here:\n• 6-string Guitar or 4-string Bass ASCII tabs (standard, Open, Drop, DADGAD, or Songsterr multi-track exports)\n• Chord-over-lyrics sheets & combined tab+chords (Cmaj7 Dm7 Em7 ...)\n• Raw webpage HTML or Ctrl+A copied page text`}
            className="w-full min-h-[200px] bg-slate-50 dark:bg-[#07090e] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-white/10 rounded-xl p-3.5 font-mono-tab text-xs leading-relaxed resize-y outline-none focus:border-teal-500 dark:focus:border-teal-400/50"
          />

          {/* Song Title + Live Web Song Profile Lookup Row */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#121826] border border-slate-200 dark:border-white/[0.08] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Song Title &amp; Artist (auto-detected if present — search to match BPM, meter, tone &amp; groove)
              </label>
              {chosenProfile && chosenBpm && (
                <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-300 font-mono-tab truncate max-w-[340px]">
                  Matched: {chosenProfile.profileSummary || `${chosenBpm} BPM`}
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={songQuery}
                onChange={(e) => {
                  setSongQuery(e.target.value);
                  setQueryEdited(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleFindBpm();
                  }
                }}
                placeholder="e.g. Drive Incubus  or  Midnight in Harlem Tedeschi Trucks Band"
                className="flex-1 bg-white dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-teal-500 dark:focus:border-teal-400/50"
              />
              <button
                type="button"
                onClick={handleFindBpm}
                disabled={bpmLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white hover:bg-slate-100 dark:bg-[#1b2437] dark:hover:bg-[#232f48] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {bpmLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Find Song Info
              </button>
            </div>

            {bpmMsg && (
              <div className="text-[11px] text-amber-600 dark:text-amber-300">{bpmMsg}</div>
            )}

            {bpmResults.length > 0 && (
              <div className="flex flex-col gap-1.5 max-h-[168px] overflow-y-auto pt-1">
                {bpmResults.slice(0, 4).map((item, idx) => {
                  const primary = Math.max(40, Math.min(220, item.bpm));
                  const rec = Math.max(40, Math.min(220, item.recommendedBpm ?? primary));
                  const half = item.halfBpm ?? Math.round(item.bpm / 2);
                  const isSelected =
                    chosenProfile?.title === item.title && chosenProfile?.artist === item.artist;
                  const isPreviewPlaying = playingIdx === idx;

                  return (
                    <div
                      key={`${item.source}-${idx}`}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs ${
                        isSelected
                          ? 'bg-teal-50/60 dark:bg-teal-500/10 border-teal-300 dark:border-teal-400/40'
                          : 'bg-white dark:bg-[#0c111b] border-slate-200 dark:border-white/[0.06]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate">
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {item.title}
                          </span>{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            — {item.artist}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.profileSummary || `${rec} BPM · ${item.source}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.previewUrl && (
                          <button
                            type="button"
                            onClick={() => togglePreview(idx, item.previewUrl)}
                            title="Play 30s audio preview"
                            className="p-1 rounded bg-slate-50 hover:bg-slate-100 dark:bg-[#171f30] dark:hover:bg-[#212b42] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 cursor-pointer"
                          >
                            {isPreviewPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                          </button>
                        )}
                        {half >= 40 && item.bpm >= 115 && half !== rec && (
                          <button
                            type="button"
                            onClick={() => {
                              setChosenBpm(half);
                              setChosenProfile(item);
                            }}
                            className={`px-2 py-0.5 rounded text-[11px] font-mono-tab border cursor-pointer ${
                              isSelected && chosenBpm === half
                                ? 'bg-teal-600 text-white border-teal-600'
                                : 'bg-slate-50 dark:bg-[#171f30] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
                            }`}
                          >
                            ½ {half}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setChosenBpm(rec);
                            setChosenProfile(item);
                          }}
                          className={`px-2.5 py-0.5 rounded text-[11px] font-semibold font-mono-tab cursor-pointer ${
                            isSelected && chosenBpm === rec
                              ? 'bg-teal-600 text-white dark:bg-teal-400 dark:text-slate-950'
                              : 'bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-400/15 dark:text-teal-300 border border-teal-200 dark:border-teal-400/30'
                          }`}
                        >
                          Use {rec} BPM
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="text-xs rounded-lg bg-slate-50 dark:bg-[#141b29] px-3.5 py-2.5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/[0.06]">
            {errorMsg ? (
              <span className="text-rose-600 dark:text-rose-400">{errorMsg}</span>
            ) : fetchMsg ? (
              <span className="text-amber-600 dark:text-amber-300">{fetchMsg}</span>
            ) : preview ? (
              preview.isChordSheet ? (
                <span className="text-emerald-600 dark:text-emerald-400">
                  {preview.chordRulerText.includes('[Tab]')
                    ? 'Detected Combined Tab & Chords'
                    : 'Detected Chord Sheet'}{' '}
                  · {preview.chordEntries?.length ?? 0} chord changes ·{' '}
                  {preview.events.length} notes · {preview.lyricMap.length} lyric cues
                  {preview.detectedCapo ? ` · Capo ${preview.detectedCapo}` : ''}
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400">
                  Detected {preview.stringCount}-String ASCII Tab ({preview.blocksFound} block(s))
                  {preview.tracks && preview.tracks.length >= 2 ? ` · ${preview.tracks.length} tracks` : ''} ·{' '}
                  {preview.events.length} notes · {preview.barCols.length} barlines · Tuning:{' '}
                  {[...preview.tuningLabels].reverse().join(' ')}
                  {preview.detectedCapo ? ` · Capo ${preview.detectedCapo}` : ''}
                  {preview.recommendedRightHand === 'fingerstyle' ? ' · Fingerstyle' : ''}
                </span>
              )
            ) : rawText.trim() ? (
              <span className="text-amber-600 dark:text-amber-300">
                Searching for 6-string/4-string tab lines or chord lines (e.g. Cmaj7 Dm7 Em7)...
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                Auto-detects 6-string guitar tabs, 4-string bass tabs, multi-track arrangements, and chord-over-lyrics sheets.
              </span>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] flex justify-end gap-2.5">
          <button
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="px-4 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            className="px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg cursor-pointer"
          >
            Load Into Studio
          </button>
        </div>
      </div>
    </div>
  );
};

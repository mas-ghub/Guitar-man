import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Loader2,
  Music2,
  Play,
  Search,
  Square,
  Star,
  X
} from 'lucide-react';
import { formatTuningDisplay, INSTRUMENT_OPTIONS, parseTabOrChordsFromRaw } from '../music/tabParser';
import {
  BpmLookupResult,
  ChordStyle,
  RightHandStyle,
  TabFetchResponse,
  TabLoadConfig,
  TabSearchResult,
  TabSearchTypeFilter,
  TonePreset
} from '../types/guitar';

interface TabSearchModalProps {
  open: boolean;
  initialQuery?: string;
  currentBpm: number;
  currentChordStyle: ChordStyle;
  onClose: () => void;
  onLoadTab: (config: TabLoadConfig) => boolean;
}

const TYPE_FILTERS: { id: TabSearchTypeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'chords', label: 'Chords' },
  { id: 'tab', label: 'Tabs' },
  { id: 'bass', label: 'Bass' }
];

const QUICK_IDEAS = [
  'Drive Incubus',
  'Blackbird Beatles',
  'Wish You Were Here',
  'Wonderwall Oasis',
  'Blues Shuffle'
];

const STYLE_OPTIONS: { id: ChordStyle; label: string }[] = [
  { id: 'strumBallad', label: 'Ballad Strum (D D U U D U)' },
  { id: 'strumFolk', label: 'Folk Groove (D D U D U)' },
  { id: 'strumDrive', label: 'Acoustic Drive (Alt Rock)' },
  { id: 'strumWaltz', label: 'Waltz Strum (3/4)' },
  { id: 'strumJazz', label: 'Jazz Swing' },
  { id: 'strumPower', label: 'Rock Power (8ths)' },
  { id: 'pickArpeggio', label: 'Fingerpicking Arpeggio' },
  { id: 'pickWaltz', label: '3/4 · 6/8 Arpeggio' },
  { id: 'strumSimple', label: '1 Strum / Beat' }
];

function isSafeHttpsUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const TabSearchModal: React.FC<TabSearchModalProps> = ({
  open,
  initialQuery = '',
  currentBpm,
  currentChordStyle,
  onClose,
  onLoadTab
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [typeFilter, setTypeFilter] = useState<TabSearchTypeFilter>('all');
  const [loading, setLoading] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<TabSearchResult[]>([]);

  // Step 2: Review fetched tab + BPM/tuning/capo/tone details before loading
  const [selectedTab, setSelectedTab] = useState<TabFetchResponse | null>(null);
  const [selectedResultMeta, setSelectedResultMeta] = useState<TabSearchResult | null>(null);
  const [bpmQuery, setBpmQuery] = useState('');
  const [bpmLoading, setBpmLoading] = useState(false);
  const [bpmResults, setBpmResults] = useState<BpmLookupResult[]>([]);
  const [chosenProfile, setChosenProfile] = useState<BpmLookupResult | undefined>(undefined);
  const [bpmInput, setBpmInput] = useState<number>(currentBpm);
  const [capoInput, setCapoInput] = useState<number>(0);
  const [toneInput, setToneInput] = useState<TonePreset>('acoustic');
  const [styleInput, setStyleInput] = useState<ChordStyle>(currentChordStyle);
  const [rightHandInput, setRightHandInput] = useState<RightHandStyle>('pick');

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
      setErrorMsg(null);
      if (initialQuery && !query) {
        setQuery(initialQuery);
      }
    } else {
      stopPreview();
      setLoadingId(null);
    }
    return () => stopPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const parsedPreview = useMemo(() => {
    if (!selectedTab?.content) return null;
    return parseTabOrChordsFromRaw(
      selectedTab.content,
      styleInput,
      chosenProfile?.timeSigNum
        ? { num: chosenProfile.timeSigNum, den: chosenProfile.timeSigDen || 4 }
        : undefined
    );
  }, [selectedTab?.content, styleInput, chosenProfile?.timeSigNum, chosenProfile?.timeSigDen]);

  if (!open) return null;

  const togglePreview = (idx: number, previewUrl?: string) => {
    if (!previewUrl || !isSafeHttpsUrl(previewUrl)) return;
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
    audio.play().catch(() => {
      setPlayingIdx(null);
    });
  };

  const applyProfileToForm = (
    profile: BpmLookupResult | undefined,
    tabMeta: TabFetchResponse,
    bpmOverride?: number
  ) => {
    setChosenProfile(profile);
    const primary = profile ? Math.max(40, Math.min(220, profile.bpm)) : undefined;
    const rec = profile
      ? Math.max(40, Math.min(220, profile.recommendedBpm ?? primary ?? currentBpm))
      : undefined;
    if (bpmOverride !== undefined) {
      setBpmInput(Math.max(40, Math.min(220, bpmOverride)));
    } else if (rec !== undefined) {
      setBpmInput(rec);
    }
    if (tabMeta.type === 'Bass') {
      setToneInput('bass');
    } else if (profile?.recommendedTone) {
      setToneInput(profile.recommendedTone);
    }
    if (profile?.recommendedChordStyle) {
      setStyleInput(profile.recommendedChordStyle);
    }
    if (profile?.recommendedRightHand) {
      setRightHandInput(profile.recommendedRightHand);
    }
  };

  const runSearch = async (searchText?: string, nextFilter?: TabSearchTypeFilter) => {
    const clean = (searchText ?? query).trim();
    const activeFilter = nextFilter ?? typeFilter;
    if (clean.length < 2) {
      setErrorMsg('Enter a song title, artist, or style (at least 2 characters).');
      return;
    }
    stopPreview();
    setSelectedTab(null);
    setSelectedResultMeta(null);
    setLoading(true);
    setErrorMsg(null);
    setHasSearched(true);
    try {
      const res = await fetch(
        `/api/tab-search?q=${encodeURIComponent(clean)}&type=${encodeURIComponent(activeFilter)}`
      );
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error(
          'Online tab search needs the backend server (not available on static GitHub Pages). Use Paste Tab / Chord Sheet or built-in songs instead.'
        );
      }
      const data = (await res.json()) as { results?: TabSearchResult[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Search failed (${res.status})`);
      }
      setResults(data.results || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to search tab libraries.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const runBpmRefetch = async (overrideQ?: string) => {
    if (!selectedTab) return;
    const clean = (overrideQ ?? bpmQuery).trim();
    if (!clean) return;
    stopPreview();
    setBpmLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/bpm?q=${encodeURIComponent(clean)}`);
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Live BPM lookup needs the backend server (not available on static GitHub Pages).');
      }
      const data = (await res.json()) as { results?: BpmLookupResult[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Song lookup failed (${res.status})`);
      }
      const list = data.results || [];
      setBpmResults(list);
      if (list.length > 0) {
        applyProfileToForm(list[0], selectedTab);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch song BPM & details.');
    } finally {
      setBpmLoading(false);
    }
  };

  const handleSelectResult = async (item: TabSearchResult) => {
    stopPreview();
    setLoadingId(item.id);
    setErrorMsg(null);
    try {
      const lookupQuery = `${item.title} ${item.artist}`.trim();
      const tabPromise = fetch(`/api/tab-fetch?url=${encodeURIComponent(item.url)}`);
      const profilePromise = fetch(`/api/bpm?q=${encodeURIComponent(lookupQuery)}`)
        .then((r) =>
          r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : null
        )
        .catch(() => null);

      const [tabRes, bpmJson] = await Promise.all([tabPromise, profilePromise]);
      const isTabJson = (tabRes.headers.get('content-type') || '').includes('application/json');
      if (!isTabJson) {
        throw new Error('Loading online tabs needs the backend server (not available on static GitHub Pages).');
      }
      const tabData = (await tabRes.json()) as TabFetchResponse & { error?: string };
      if (!tabRes.ok || !tabData.content) {
        throw new Error(tabData.error || 'Could not load tab content from source.');
      }

      const list: BpmLookupResult[] =
        bpmJson && Array.isArray(bpmJson.results) ? (bpmJson.results as BpmLookupResult[]) : [];
      const topProfile = list.length > 0 ? list[0] : undefined;

      const parsed = parseTabOrChordsFromRaw(
        tabData.content,
        topProfile?.recommendedChordStyle ?? currentChordStyle,
        topProfile?.timeSigNum
          ? { num: topProfile.timeSigNum, den: topProfile.timeSigDen || 4 }
          : undefined
      );

      setSelectedTab(tabData);
      setSelectedResultMeta(item);
      setBpmQuery(lookupQuery);
      setBpmResults(list);
      setCapoInput(tabData.capo ?? parsed?.detectedCapo ?? 0);

      // Default tone, BPM, groove, right hand from matched profile or parsed tab
      const defaultTone: TonePreset =
        tabData.type === 'Bass'
          ? 'bass'
          : topProfile?.recommendedTone ?? (parsed?.recommendedRightHand === 'fingerstyle' ? 'nylon' : 'acoustic');
      const defaultBpm =
        tabData.bpm ??
        topProfile?.recommendedBpm ??
        (topProfile?.bpm && topProfile.bpm >= 40 ? topProfile.bpm : undefined) ??
        parsed?.detectedBpm ??
        currentBpm;

      setChosenProfile(topProfile);
      setToneInput(defaultTone);
      setBpmInput(Math.max(40, Math.min(220, defaultBpm)));
      setStyleInput(topProfile?.recommendedChordStyle ?? currentChordStyle);
      setRightHandInput(
        topProfile?.recommendedRightHand ??
          parsed?.recommendedRightHand ??
          (defaultTone === 'nylon' ? 'fingerstyle' : 'pick')
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load this tab right now. Try another result.'
      );
    } finally {
      setLoadingId(null);
    }
  };

  const handleConfirmLoad = () => {
    if (!selectedTab) return;
    stopPreview();
    const ok = onLoadTab({
      rawText: selectedTab.content,
      titleQuery: bpmQuery.trim() || `${selectedTab.title} ${selectedTab.artist}`.trim(),
      meta: selectedTab,
      songProfile: chosenProfile,
      bpm: Math.max(40, Math.min(220, Number(bpmInput) || currentBpm)),
      capo: capoInput,
      tone: toneInput,
      chordStyle: styleInput,
      rightHand: rightHandInput,
      bpmResults
    });
    if (!ok) {
      setErrorMsg(
        `This version of "${selectedTab.title}" had no recognizable chords or 6-string tab lines. Go back and pick another version.`
      );
      return;
    }
    onClose();
  };

  const typeBadgeClass = (type: TabSearchResult['type']) => {
    if (type === 'Chords') {
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-400/15 dark:text-sky-300 dark:border-sky-400/35';
    }
    if (type === 'Bass') {
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-400/15 dark:text-indigo-300 dark:border-indigo-400/35';
    }
    return 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-400/15 dark:text-teal-300 dark:border-teal-400/35';
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-black/75 flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-[780px] max-h-[92dvh] bg-white dark:bg-[#0e131e] border border-slate-200 dark:border-white/12 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {selectedTab && (
              <button
                type="button"
                onClick={() => {
                  stopPreview();
                  setErrorMsg(null);
                  setSelectedTab(null);
                  setSelectedResultMeta(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#161e2e] dark:hover:bg-[#1e2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Results</span>
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {selectedTab ? `${selectedTab.title} — ${selectedTab.artist}` : 'Search Tabs & Chords'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {selectedTab
                  ? 'Review BPM, tuning, capo & sound matched for this song before loading'
                  : 'Search by song title, artist, or style — automatically fetches BPM, tuning & capo when selected'}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#161e2e] dark:hover:bg-[#1e2940] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 cursor-pointer shrink-0"
            aria-label="Close tab search modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* STEP 1: SEARCH & RESULTS */}
        {!selectedTab ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
              className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-white/[0.06] flex flex-col gap-2.5"
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Drive Incubus, Blackbird, Blues Riff, Bass Groove..."
                  autoFocus
                  className="flex-1 bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-teal-500 dark:focus:border-teal-400/50"
                />
                <button
                  type="submit"
                  disabled={loading || loadingId !== null}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 disabled:opacity-60 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {loading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Search Tabs
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center p-0.5 bg-slate-100 dark:bg-[#131926] border border-slate-200 dark:border-white/10 rounded-lg">
                  {TYPE_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setTypeFilter(f.id);
                        if (query.trim().length >= 2) {
                          runSearch(query, f.id);
                        }
                      }}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        typeFilter === f.id
                          ? 'bg-white dark:bg-teal-400/20 text-teal-700 dark:text-teal-300 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Clicking a result fetches its tab, BPM, tuning &amp; capo so you can review it first.
                </span>
              </div>
            </form>

            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 flex flex-col gap-2">
              {errorMsg && (
                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/25 rounded-lg px-3 py-2">
                  {errorMsg}
                </div>
              )}

              {loading && (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-teal-500" />
                  Searching Ultimate Guitar &amp; Guitaretab...
                </div>
              )}

              {!loading && !hasSearched && (
                <div className="py-6 flex flex-col items-center gap-3 text-center">
                  <div className="w-10 h-10 rounded-full bg-teal-50 dark:bg-teal-400/15 text-teal-600 dark:text-teal-300 grid place-items-center">
                    <Music2 className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[390px]">
                    Search for any song, artist, or style above. Pick a version to inspect its{' '}
                    <strong>BPM, tuning, capo, key, and 30s preview</strong> before loading.
                  </p>
                  <div className="flex items-center justify-center gap-1.5 flex-wrap pt-1">
                    {QUICK_IDEAS.map((idea) => (
                      <button
                        key={idea}
                        type="button"
                        onClick={() => {
                          setQuery(idea);
                          runSearch(idea);
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium bg-slate-50 hover:bg-slate-100 dark:bg-[#151d2e] dark:hover:bg-[#1d273d] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer"
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!loading && hasSearched && results.length === 0 && !errorMsg && (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No tabs found for &ldquo;{query}&rdquo;. Try adding the artist name or switching the type filter to{' '}
                  <strong>All</strong>.
                </div>
              )}

              {!loading &&
                results.map((item) => {
                  const isBusy = loadingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#131a29] border border-slate-200/90 dark:border-white/[0.08] flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap hover:border-teal-300/70 dark:hover:border-teal-400/35 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border leading-none shrink-0 ${typeBadgeClass(
                              item.type
                            )}`}
                          >
                            {item.type}
                            {item.version && item.version > 1 ? ` v${item.version}` : ''}
                          </span>
                          {isSafeHttpsUrl(item.url) && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Open on ${item.source}`}
                              className="text-slate-400 hover:text-teal-500 shrink-0"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap mt-1">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {item.artist}
                          </span>
                          {item.rating !== undefined && (
                            <span className="inline-flex items-center gap-0.5 font-mono-tab text-amber-600 dark:text-amber-300">
                              <Star className="w-3 h-3 fill-current" />
                              {item.rating.toFixed(1)}
                              {item.votes !== undefined ? ` (${item.votes.toLocaleString()})` : ''}
                            </span>
                          )}
                          {item.tuning && <span>· {item.tuning}</span>}
                          <span>· {item.source}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={loadingId !== null}
                        onClick={() => handleSelectResult(item)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 min-h-[32px] text-xs font-semibold bg-teal-600 hover:bg-teal-500 disabled:opacity-60 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Fetching Details...
                          </>
                        ) : (
                          'Get Tab & Details'
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
          </>
        ) : (
          /* STEP 2: REVIEW TAB METADATA + BPM / TUNING / CAPO / TONE */
          <>
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 flex flex-col gap-3.5">
              {errorMsg && (
                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/25 rounded-lg px-3 py-2">
                  {errorMsg}
                </div>
              )}

              {/* Detected Tab Summary */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#131a29] border border-slate-200/90 dark:border-white/[0.08] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border leading-none ${typeBadgeClass(
                        selectedTab.type
                      )}`}
                    >
                      {selectedTab.type}
                    </span>
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      {selectedTab.source}
                    </span>
                    {selectedResultMeta?.url && isSafeHttpsUrl(selectedResultMeta.url) && (
                      <a
                        href={selectedResultMeta.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-teal-600 dark:text-teal-300 hover:underline"
                      >
                        Source <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tab">
                    {parsedPreview ? (
                      parsedPreview.isChordSheet ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {parsedPreview.chordEntries?.length ?? 0} chords · {parsedPreview.events.length} notes
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {parsedPreview.blocksFound} tab block(s) · {parsedPreview.events.length} notes
                        </span>
                      )
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400">
                        No playable tab or chords detected — try another version
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                  <div className="bg-white dark:bg-[#0b1019] border border-slate-200/80 dark:border-white/[0.06] rounded-lg px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wide">Tuning</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100 font-mono-tab truncate">
                      {selectedTab.tuning ||
                        (parsedPreview ? formatTuningDisplay(parsedPreview.tuningLabels) : 'Standard')}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#0b1019] border border-slate-200/80 dark:border-white/[0.06] rounded-lg px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wide">Capo</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100 font-mono-tab">
                      {capoInput > 0 ? `Fret ${capoInput}` : 'No capo'}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#0b1019] border border-slate-200/80 dark:border-white/[0.06] rounded-lg px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wide">Key</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100 font-mono-tab truncate">
                      {chosenProfile?.key || selectedTab.key || 'Auto'}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#0b1019] border border-slate-200/80 dark:border-white/[0.06] rounded-lg px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wide">Meter</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100 font-mono-tab">
                      {chosenProfile?.timeSigNum
                        ? `${chosenProfile.timeSigNum}/${chosenProfile.timeSigDen || 4}`
                        : parsedPreview?.timeSigNum
                          ? `${parsedPreview.timeSigNum}/${parsedPreview.timeSigDen || 4}`
                          : '4/4'}
                    </div>
                  </div>
                </div>
                {(selectedTab.genre || selectedTab.strumPattern || selectedTab.bpm) && (
                  <div className="flex items-center gap-2 flex-wrap text-[10.5px] text-teal-700 dark:text-teal-300 pt-0.5">
                    {selectedTab.bpm && <span className="font-mono-tab">Tab BPM: {selectedTab.bpm}</span>}
                    {selectedTab.genre && <span>· {selectedTab.genre}</span>}
                    {selectedTab.strumPattern && (
                      <span className="font-mono-tab">· Strum: {selectedTab.strumPattern}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Playback Settings (Editable before loading) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  BPM
                  <input
                    type="number"
                    min={40}
                    max={220}
                    value={bpmInput}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) setBpmInput(val);
                    }}
                    className="bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono-tab text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Capo
                  <select
                    value={capoInput}
                    onChange={(e) => setCapoInput(parseInt(e.target.value, 10))}
                    className="bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none cursor-pointer"
                  >
                    <option value={0}>No capo</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((f) => (
                      <option key={f} value={f}>
                        Capo {f}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  3D Guitar / Sound
                  <select
                    value={toneInput}
                    onChange={(e) => setToneInput(e.target.value as TonePreset)}
                    className="bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none cursor-pointer"
                  >
                    {INSTRUMENT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Right Hand
                  <select
                    value={rightHandInput}
                    onChange={(e) => setRightHandInput(e.target.value as RightHandStyle)}
                    className="bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none cursor-pointer"
                  >
                    <option value="pick">Pick / Strum</option>
                    <option value="fingerstyle">Fingerstyle</option>
                  </select>
                </label>
              </div>

              {parsedPreview?.isChordSheet && (
                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Chord Groove / Strumming Pattern
                  <select
                    value={styleInput}
                    onChange={(e) => setStyleInput(e.target.value as ChordStyle)}
                    className="bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none cursor-pointer"
                  >
                    {STYLE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Matched Song Profiles (BPM / Key / Meter / 30s Preview) */}
              <div className="flex flex-col gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runBpmRefetch();
                  }}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Matched BPM &amp; Song Details
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 sm:max-w-[360px]">
                    <input
                      type="text"
                      value={bpmQuery}
                      onChange={(e) => setBpmQuery(e.target.value)}
                      placeholder="Refine song / artist lookup..."
                      className="flex-1 bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500"
                    />
                    <button
                      type="submit"
                      disabled={bpmLoading}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#1a2234] dark:hover:bg-[#24304a] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer shrink-0"
                    >
                      {bpmLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                      Refresh
                    </button>
                  </div>
                </form>

                {bpmResults.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/25 text-[11px] text-amber-800 dark:text-amber-200">
                    No automatic BPM match was found for &ldquo;{bpmQuery}&rdquo;. You can refine the song title above and click <strong>Refresh</strong>, or adjust BPM manually.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {bpmResults.slice(0, 4).map((item, idx) => {
                      const primary = Math.max(40, Math.min(220, item.bpm));
                      const rec = Math.max(40, Math.min(220, item.recommendedBpm ?? primary));
                      const half = item.halfBpm ?? Math.round(item.bpm / 2);
                      const dbl = item.doubleBpm ?? Math.round(item.bpm * 2);
                      const isSelected =
                        chosenProfile?.title === item.title &&
                        chosenProfile?.artist === item.artist &&
                        chosenProfile?.source === item.source;
                      const isPreviewPlaying = playingIdx === idx;

                      return (
                        <div
                          key={`${item.source}-${idx}`}
                          className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                            isSelected
                              ? 'bg-teal-50/70 dark:bg-teal-500/10 border-teal-300 dark:border-teal-400/45'
                              : 'bg-slate-50 dark:bg-[#131a29] border-slate-200/80 dark:border-white/[0.07]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {isSelected && <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-300 shrink-0" />}
                              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {item.title}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                                — {item.artist}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                              {item.key && <span>Key {item.key}</span>}
                              {item.timeSigNum && <span>· {item.timeSigNum}/{item.timeSigDen || 4}</span>}
                              {item.genre && <span>· {item.genre}</span>}
                              {item.releaseYear && <span>· {item.releaseYear}</span>}
                              <span>· {item.source}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 flex-wrap">
                            {item.previewUrl && isSafeHttpsUrl(item.previewUrl) && (
                              <button
                                type="button"
                                onClick={() => togglePreview(idx, item.previewUrl)}
                                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border cursor-pointer ${
                                  isPreviewPlaying
                                    ? 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-400/15 dark:border-amber-400/40 dark:text-amber-300'
                                    : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#1b2336] dark:hover:bg-[#232d45] dark:border-white/10 dark:text-slate-200'
                                }`}
                              >
                                {isPreviewPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                                {isPreviewPlaying ? 'Stop' : 'Preview'}
                              </button>
                            )}
                            {half >= 40 && half <= 220 && item.bpm >= 115 && half !== rec && (
                              <button
                                type="button"
                                onClick={() => applyProfileToForm(item, selectedTab, half)}
                                className="px-2 py-1 text-[11px] font-mono-tab bg-white dark:bg-[#1b2336] border border-slate-200 dark:border-white/10 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                ½ {half}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => applyProfileToForm(item, selectedTab, rec)}
                              className={`px-2.5 py-1 text-[11px] font-semibold font-mono-tab rounded-lg cursor-pointer ${
                                isSelected && bpmInput === rec
                                  ? 'bg-teal-600 text-white dark:bg-teal-400 dark:text-slate-950'
                                  : 'bg-teal-50 hover:bg-teal-100 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300 border border-teal-200 dark:border-teal-400/35'
                              }`}
                            >
                              {rec} BPM
                            </button>
                            {rec !== primary && (
                              <button
                                type="button"
                                onClick={() => applyProfileToForm(item, selectedTab, primary)}
                                className="px-2 py-1 text-[11px] font-mono-tab bg-white dark:bg-[#1b2336] border border-slate-200 dark:border-white/10 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                Raw {primary}
                              </button>
                            )}
                            {dbl <= 220 && item.bpm <= 95 && dbl !== rec && (
                              <button
                                type="button"
                                onClick={() => applyProfileToForm(item, selectedTab, dbl)}
                                className="px-2 py-1 text-[11px] font-mono-tab bg-white dark:bg-[#1b2336] border border-slate-200 dark:border-white/10 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                2× {dbl}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  stopPreview();
                  setErrorMsg(null);
                  setSelectedTab(null);
                  setSelectedResultMeta(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-[#171f30] dark:hover:bg-[#1f2940] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Results
              </button>
              <button
                type="button"
                disabled={!parsedPreview}
                onClick={handleConfirmLoad}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 disabled:opacity-50 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg cursor-pointer shadow-xs"
              >
                Load Into Studio · {Math.max(40, Math.min(220, Number(bpmInput) || currentBpm))} BPM
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Play, Search, Square, X } from 'lucide-react';
import { BpmLookupResult, ChordStyle, LoadedSongInfo, TonePreset } from '../types/guitar';

interface BpmLookupModalProps {
  open: boolean;
  initialQuery: string;
  currentBpm: number;
  loadedSong?: LoadedSongInfo | null;
  onClose: () => void;
  onApplySongProfile: (profile: BpmLookupResult, bpmChosen: number, queryUsed: string) => void;
}

const STYLE_NAME: Record<ChordStyle, string> = {
  strumBallad: 'Ballad Strum',
  strumFolk: 'Folk Strum',
  strumDrive: 'Acoustic Drive',
  strumWaltz: 'Waltz Strum (3/4)',
  strumJazz: 'Jazz Swing',
  strumPower: 'Rock Power 8ths',
  pickArpeggio: 'Fingerpicking',
  pickWaltz: '3/4 Arpeggio',
  strumSimple: 'Quarter Strum'
};

const TONE_NAME: Record<TonePreset, string> = {
  acoustic: 'Acoustic',
  nylon: 'Nylon',
  clean: 'Clean Electric',
  jazz: 'Warm Jazz',
  crunch: 'Crunch',
  rock: 'Rock Lead',
  piano: 'Piano',
  epiano: 'Electric Piano',
  harp: 'Concert Harp',
  saxophone: 'Saxophone',
  strings: 'Strings',
  bass: 'Bass'
};

export const BpmLookupModal: React.FC<BpmLookupModalProps> = ({
  open,
  initialQuery,
  currentBpm,
  loadedSong,
  onClose,
  onApplySongProfile
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<BpmLookupResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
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
      setQuery(initialQuery);
      setErrorMsg(null);
      const cached = loadedSong?.bpmResults ?? [];
      setResults(cached);
      setHasSearched(cached.length > 0);
    } else {
      stopPreview();
    }
    return () => stopPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuery]);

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
    audio.play().catch(() => {
      setPlayingIdx(null);
    });
  };

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = query.trim();
    if (!clean) {
      setErrorMsg('Enter a song title (and artist if known) to look up its profile.');
      return;
    }
    stopPreview();
    setLoading(true);
    setErrorMsg(null);
    setHasSearched(true);
    try {
      const res = await fetch(`/api/bpm?q=${encodeURIComponent(clean)}`);
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error(
          'Live BPM lookup needs the backend server (not available on static GitHub Pages). You can still set tempo manually.'
        );
      }
      const data = (await res.json()) as { results?: BpmLookupResult[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Lookup failed (${res.status})`);
      }
      setResults(data.results || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach song lookup service.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-black/75 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-[680px] max-h-[92dvh] bg-white dark:bg-[#0e131e] border border-slate-200 dark:border-white/12 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Find Song Profile &amp; BPM
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Searches SongBPM, Deezer, iTunes &amp; MusicBrainz for tempo, key, meter, groove &amp; 30s audio preview (currently {currentBpm} BPM)
            </p>
          </div>
          <button
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#161e2e] dark:hover:bg-[#1e2940] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={runSearch} className="p-4 border-b border-slate-200 dark:border-white/[0.06]">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            Song Title &amp; Artist (pre-filled when found in tab text)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Drive Incubus  or  Midnight in Harlem Tedeschi Trucks Band"
              autoFocus
              className="flex-1 bg-slate-50 dark:bg-[#080a0f] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-teal-500 dark:focus:border-teal-400/50"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 disabled:opacity-60 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Search
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
          {loadedSong && (
            <div className="p-3 rounded-xl bg-teal-50/70 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-400/35 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                    Currently Loaded Song
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {loadedSong.title}
                    {loadedSong.artist ? (
                      <span className="font-normal text-slate-600 dark:text-slate-300">
                        {' '}
                        — {loadedSong.artist}
                      </span>
                    ) : null}
                  </div>
                </div>
                {loadedSong.previewUrl && (
                  <button
                    type="button"
                    onClick={() => togglePreview(-1, loadedSong.previewUrl)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border cursor-pointer shrink-0 ${
                      playingIdx === -1
                        ? 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-400/15 dark:border-amber-400/40 dark:text-amber-300'
                        : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#1b2336] dark:hover:bg-[#232d45] dark:border-white/10 dark:text-slate-200'
                    }`}
                  >
                    {playingIdx === -1 ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {playingIdx === -1 ? 'Stop' : 'Preview'}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-700 dark:text-slate-200 font-mono-tab">
                <span>{loadedSong.bpm} BPM</span>
                {loadedSong.tuningLabel && <span>· Tuning {loadedSong.tuningLabel}</span>}
                <span>· {loadedSong.capo && loadedSong.capo > 0 ? `Capo ${loadedSong.capo}` : 'No capo'}</span>
                {loadedSong.key && <span>· Key {loadedSong.key}</span>}
                {loadedSong.timeSigNum && (
                  <span>· {loadedSong.timeSigNum}/{loadedSong.timeSigDen || 4}</span>
                )}
                <span>· {TONE_NAME[loadedSong.tone]}</span>
                {loadedSong.chordStyle && <span>· {STYLE_NAME[loadedSong.chordStyle]}</span>}
                {loadedSong.source && <span className="text-slate-500 dark:text-slate-400">· {loadedSong.source}</span>}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-400/25 rounded-lg px-3 py-2">
              {errorMsg}
            </div>
          )}

          {loading && (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-teal-500" />
              Fetching tempo, key, time signature, genre &amp; audio preview...
            </div>
          )}

          {!loading && hasSearched && results.length === 0 && !errorMsg && (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No matches found for &ldquo;{query}&rdquo;. Try adding the artist name or simplifying the title.
            </div>
          )}

          {!loading && !hasSearched && (
            <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Enter or confirm the song title above and click <strong>Search</strong> to auto-match BPM, meter, guitar tone, and groove.
            </div>
          )}

          {!loading &&
            results.map((item, idx) => {
              const primaryClamped = Math.max(40, Math.min(220, item.bpm));
              const recBpm = Math.max(40, Math.min(220, item.recommendedBpm ?? primaryClamped));
              const halfBpm = item.halfBpm ?? Math.round(item.bpm / 2);
              const doubleBpm = item.doubleBpm ?? Math.round(item.bpm * 2);
              const isPreviewPlaying = playingIdx === idx;

              return (
                <div
                  key={`${item.source}-${item.title}-${idx}`}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#131a29] border border-slate-200/90 dark:border-white/[0.08] flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </span>
                        {item.releaseYear && (
                          <span className="text-[10.5px] text-slate-400 dark:text-slate-500 font-mono-tab">
                            ({item.releaseYear})
                          </span>
                        )}
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            title={`View on ${item.source}`}
                            className="text-slate-400 hover:text-teal-500 shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap mt-0.5">
                        <span className="font-medium text-slate-700 dark:text-slate-300">{item.artist}</span>
                        {item.key && <span>· Key {item.key}</span>}
                        {item.timeSigNum && (
                          <span>
                            · {item.timeSigNum}/{item.timeSigDen || 4}
                          </span>
                        )}
                        {item.genre && <span>· {item.genre}</span>}
                        {item.mood && <span className="capitalize">· {item.mood}</span>}
                        {item.energy && <span>· {item.energy} energy</span>}
                        {item.duration && <span>· {item.duration}</span>}
                        <span>· {item.source}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {item.previewUrl && (
                        <button
                          type="button"
                          onClick={() => togglePreview(idx, item.previewUrl)}
                          title="Listen to 30s official audio preview"
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border cursor-pointer ${
                            isPreviewPlaying
                              ? 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-400/15 dark:border-amber-400/40 dark:text-amber-300'
                              : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-[#1b2336] dark:hover:bg-[#232d45] dark:border-white/10 dark:text-slate-200'
                          }`}
                        >
                          {isPreviewPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                          {isPreviewPlaying ? 'Stop' : 'Preview'}
                        </button>
                      )}

                      {halfBpm >= 40 &&
                        halfBpm <= 220 &&
                        item.bpm >= 115 &&
                        halfBpm !== recBpm && (
                          <button
                            type="button"
                            onClick={() => {
                              stopPreview();
                              onApplySongProfile(item, halfBpm, query.trim());
                              onClose();
                            }}
                            title="Apply Song Profile at Half-Time feel"
                            className="px-2 py-1.5 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#1b2336] dark:hover:bg-[#232d45] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer font-mono-tab"
                          >
                            ½ {halfBpm}
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={() => {
                          stopPreview();
                          onApplySongProfile(item, recBpm, query.trim());
                          onClose();
                        }}
                        className="px-3 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 dark:bg-teal-400 dark:hover:bg-teal-300 text-white dark:text-slate-950 rounded-lg cursor-pointer font-mono-tab shadow-xs"
                      >
                        Apply Match · {recBpm} BPM
                      </button>

                      {recBpm !== primaryClamped && (
                        <button
                          type="button"
                          onClick={() => {
                            stopPreview();
                            onApplySongProfile(item, primaryClamped, query.trim());
                            onClose();
                          }}
                          title="Apply raw detected BPM instead of half-time feel"
                          className="px-2 py-1.5 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#1b2336] dark:hover:bg-[#232d45] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer font-mono-tab"
                        >
                          Raw {primaryClamped}
                        </button>
                      )}

                      {doubleBpm <= 220 && item.bpm <= 95 && doubleBpm !== recBpm && (
                        <button
                          type="button"
                          onClick={() => {
                            stopPreview();
                            onApplySongProfile(item, doubleBpm, query.trim());
                            onClose();
                          }}
                          title="Apply Song Profile at Double-Time feel"
                          className="px-2 py-1.5 text-[11px] font-medium bg-white hover:bg-slate-100 dark:bg-[#1b2336] dark:hover:bg-[#232d45] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-lg cursor-pointer font-mono-tab"
                        >
                          2× {doubleBpm}
                        </button>
                      )}
                    </div>
                  </div>

                  {(item.recommendedTone || item.recommendedChordStyle || item.tags?.length) && (
                    <div className="pt-1.5 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 flex-wrap text-[11px]">
                      <div className="text-teal-700 dark:text-teal-300 font-medium">
                        Auto-Setup:{' '}
                        <span className="text-slate-700 dark:text-slate-200">
                          {item.recommendedTone ? TONE_NAME[item.recommendedTone] : 'Acoustic'} ·{' '}
                          {item.recommendedChordStyle
                            ? STYLE_NAME[item.recommendedChordStyle]
                            : 'Ballad Strum'}{' '}
                          · {item.recommendedRightHand === 'fingerstyle' ? 'Fingerstyle' : 'Pick / Strum'}
                        </span>
                      </div>
                      {item.tags && item.tags.length > 0 && (
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                          {item.tags.slice(0, 3).join(' · ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
};

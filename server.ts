import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

type TonePreset =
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

type ChordStyle =
  | 'strumBallad'
  | 'strumFolk'
  | 'strumDrive'
  | 'strumWaltz'
  | 'strumJazz'
  | 'strumPower'
  | 'pickArpeggio'
  | 'pickWaltz'
  | 'strumSimple';

type RightHandStyle = 'pick' | 'fingerstyle';

interface BpmLookupResult {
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

interface TabSearchResult {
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

interface TabFetchResponse {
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

const TAB_QUERY_FILLER_RE =
  /\b(acoustic|solo|intro|outro|tab|tabs|chords?|bass|lesson|tutorial|fingerstyle|live|unplugged|cover|riff|ver(?:sion)?\s*\d*|official|pro)\b/gi;

function stripTabFillerWords(raw: string): string {
  const stripped = raw
    .replace(TAB_QUERY_FILLER_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.length >= 2 ? stripped : raw.trim();
}

const TAB_FETCH_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MAX_TAB_HTML_BYTES = 1_500_000;

function validateAllowedTabUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.port !== '' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'tabs.ultimate-guitar.com') {
      if (!/^\/tab\/[a-z0-9._/-]+$/i.test(parsed.pathname)) return null;
      return parsed;
    }
    if (host === 'www.guitaretab.com') {
      if (!/^\/[a-z0-9]\/[a-z0-9._-]+\/\d+\.html$/i.test(parsed.pathname)) return null;
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function decodeHtmlAttr(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#0*39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function cleanUgWikiContent(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\[\/?tab\]/gi, '')
    .replace(/\[\/?ch\]/gi, '')
    .trim();
}

function classifyUgType(typeStr?: string): 'Chords' | 'Tab' | 'Bass' | null {
  if (!typeStr) return null;
  const low = typeStr.toLowerCase();
  if (low === 'chords') return 'Chords';
  if (low === 'tabs' || low === 'tab') return 'Tab';
  if (low === 'bass tabs' || low === 'bass') return 'Bass';
  return null;
}

async function readTextWithLimit(res: Response, limitBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    const txt = await res.text();
    return txt.length > limitBytes ? txt.slice(0, limitBytes) : txt;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limitBytes) {
      await reader.cancel();
      throw new Error('Tab page exceeded maximum safe size.');
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const ch of chunks) {
    buf.set(ch, offset);
    offset += ch.byteLength;
  }
  return new TextDecoder('utf-8').decode(buf);
}

async function searchUltimateGuitar(
  query: string,
  typeFilter: 'all' | 'chords' | 'tab' | 'bass'
): Promise<TabSearchResult[]> {
  try {
    const typeParam =
      typeFilter === 'chords'
        ? '&type=300'
        : typeFilter === 'tab'
          ? '&type=200'
          : typeFilter === 'bass'
            ? '&type=400'
            : '';
    const ugQuery = stripTabFillerWords(query);
    const url = `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(
      ugQuery
    )}${typeParam}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': TAB_FETCH_UA,
        Accept: 'text/html'
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(9000)
    });
    if (!res.ok) return [];
    const html = await readTextWithLimit(res, MAX_TAB_HTML_BYTES);
    const m = html.match(/class="js-store"\s+data-content="([^"]+)"/);
    if (!m) return [];

    const json = JSON.parse(decodeHtmlAttr(m[1])) as {
      store?: {
        page?: {
          data?: {
            results?: Array<{
              id?: number;
              song_name?: string;
              artist_name?: string;
              type?: string;
              rating?: number;
              votes?: number;
              version?: number;
              tab_url?: string;
            }>;
          };
        };
      };
    };

    const rawResults = json?.store?.page?.data?.results || [];
    const out: TabSearchResult[] = [];
    const seen = new Set<string>();

    for (const r of rawResults) {
      const mappedType = classifyUgType(r.type);
      if (!mappedType || !r.tab_url || !r.song_name) continue;
      if (typeFilter !== 'all') {
        if (typeFilter === 'chords' && mappedType !== 'Chords') continue;
        if (typeFilter === 'tab' && mappedType !== 'Tab') continue;
        if (typeFilter === 'bass' && mappedType !== 'Bass') continue;
      }
      const validated = validateAllowedTabUrl(r.tab_url);
      if (!validated) continue;
      const href = validated.toString();
      if (seen.has(href)) continue;
      seen.add(href);

      out.push({
        id: `ug_${r.id ?? out.length}`,
        title: String(r.song_name).trim(),
        artist: String(r.artist_name || 'Unknown Artist').trim(),
        type: mappedType,
        rating: typeof r.rating === 'number' && r.rating > 0 ? Number(r.rating.toFixed(1)) : undefined,
        votes: typeof r.votes === 'number' ? r.votes : undefined,
        version: typeof r.version === 'number' ? r.version : undefined,
        source: 'Ultimate Guitar',
        url: href
      });
    }

    // Rank exact/partial song+artist relevance FIRST, then popularity/rating
    const cleanQ = stripTabFillerWords(query).toLowerCase();
    const qTokens = cleanQ.split(/\s+/).filter((t) => t.length >= 2);
    const scoreResult = (item: TabSearchResult): number => {
      const titleLow = item.title.toLowerCase();
      const artistLow = item.artist.toLowerCase();
      const combined = `${titleLow} ${artistLow}`;
      let rel = 0;
      if (cleanQ && titleLow === cleanQ) rel += 40;
      else if (cleanQ && cleanQ.includes(titleLow) && titleLow.length >= 3) rel += 26;
      else if (cleanQ && titleLow.includes(cleanQ)) rel += 20;
      if (qTokens.length > 0) {
        let hits = 0;
        let titleHits = 0;
        for (const tk of qTokens) {
          if (titleLow.includes(tk)) {
            hits++;
            titleHits++;
          } else if (artistLow.includes(tk)) {
            hits++;
          } else if (combined.includes(tk)) {
            hits += 0.5;
          }
        }
        rel += (hits / qTokens.length) * 28 + titleHits * 4;
      }
      const pop = (item.rating ?? 3.5) * Math.log10((item.votes ?? 1) + 10);
      return rel + pop;
    };

    out.sort((a, b) => scoreResult(b) - scoreResult(a));
    return out.slice(0, 14);
  } catch {
    return [];
  }
}

async function searchGuitaretab(
  query: string,
  typeFilter: 'all' | 'chords' | 'tab' | 'bass'
): Promise<TabSearchResult[]> {
  try {
    const gType = typeFilter === 'chords' ? 'chords' : typeFilter === 'bass' ? 'bass' : 'tab';
    const url = `https://www.guitaretab.com/fetch/?type=${gType}&query=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': TAB_FETCH_UA,
        Accept: 'text/html'
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return [];
    const html = await readTextWithLimit(res, MAX_TAB_HTML_BYTES);

    const out: TabSearchResult[] = [];
    const seen = new Set<string>();
    const rowRegex = /href="(\/[a-z0-9]\/([^/"]+)\/(\d+)\.html)"[^>]*>([^<]+)</gi;
    let m: RegExpExecArray | null;

    while ((m = rowRegex.exec(html)) !== null && out.length < 10) {
      const relPath = m[1];
      const artistSlug = m[2];
      const id = m[3];
      const rawTitle = decodeHtmlEntities(m[4]);
      const fullUrl = `https://www.guitaretab.com${relPath}`;
      const validated = validateAllowedTabUrl(fullUrl);
      if (!validated || seen.has(validated.toString())) continue;
      seen.add(validated.toString());

      const low = rawTitle.toLowerCase();
      let detectedType: 'Chords' | 'Tab' | 'Bass' = 'Tab';
      if (low.includes('chord')) detectedType = 'Chords';
      else if (low.includes('bass')) detectedType = 'Bass';

      if (typeFilter === 'chords' && detectedType !== 'Chords') continue;
      if (typeFilter === 'tab' && detectedType !== 'Tab') continue;
      if (typeFilter === 'bass' && detectedType !== 'Bass') continue;

      const artist = artistSlug
        .replace(/-/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      const title = rawTitle
        .replace(/\s*\(ver\s*\d+\)\s*/gi, '')
        .replace(/\s+(tab|chords|bass tab|acoustic chords)$/i, '')
        .trim();

      out.push({
        id: `gt_${id}`,
        title: title || rawTitle,
        artist,
        type: detectedType,
        source: 'Guitaretab',
        url: validated.toString()
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchUltimateGuitarTab(validUrl: URL): Promise<TabFetchResponse> {
  const res = await fetch(validUrl.toString(), {
    headers: {
      'User-Agent': TAB_FETCH_UA,
      Accept: 'text/html'
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) throw new Error(`Ultimate Guitar returned HTTP ${res.status}`);
  const html = await readTextWithLimit(res, MAX_TAB_HTML_BYTES);
  const m = html.match(/class="js-store"\s+data-content="([^"]+)"/);
  if (!m) throw new Error('Could not parse tab data from page.');

  const json = JSON.parse(decodeHtmlAttr(m[1])) as {
    store?: {
      page?: {
        data?: {
          tab?: {
            song_name?: string;
            artist_name?: string;
            type?: string;
            tonality_name?: string;
          };
          tab_view?: {
            song_genre?: string | null;
            strummings?: Array<{
              part?: string;
              bpm?: number;
              measures?: Array<{ direction?: string }>;
            }>;
            meta?: {
              tuning?: { name?: string; value?: string };
              capo?: number;
              tonality?: string;
              bpm?: number;
            };
            wiki_tab?: {
              content?: string;
            };
          };
        };
      };
    };
  };

  const tab = json?.store?.page?.data?.tab;
  const tv = json?.store?.page?.data?.tab_view;
  const rawContent = tv?.wiki_tab?.content || '';
  if (!rawContent.trim()) throw new Error('No playable tab text found on this page.');

  const tuningVal = tv?.meta?.tuning?.value;
  const capoVal = typeof tv?.meta?.capo === 'number' && tv.meta.capo > 0 ? tv.meta.capo : undefined;
  const keyVal = tv?.meta?.tonality || tab?.tonality_name || undefined;
  const genreVal = typeof tv?.song_genre === 'string' && tv.song_genre.trim() ? tv.song_genre.trim() : undefined;
  const body = cleanUgWikiContent(rawContent);

  // Pull BPM from UG metadata, UG strummings array, or explicit BPM written inside the tab text
  let bpmVal: number | undefined;
  if (typeof tv?.meta?.bpm === 'number' && tv.meta.bpm >= 40 && tv.meta.bpm <= 240) {
    bpmVal = Math.round(tv.meta.bpm);
  }
  const firstStrum = Array.isArray(tv?.strummings) && tv.strummings.length > 0 ? tv.strummings[0] : undefined;
  if (!bpmVal && typeof firstStrum?.bpm === 'number' && firstStrum.bpm >= 40 && firstStrum.bpm <= 240) {
    bpmVal = Math.round(firstStrum.bpm);
  }
  if (!bpmVal) {
    const bm = body.match(/(?:tempo|bpm|♩|quarter)\s*[:=]?\s*(\d{2,3})|(\d{2,3})\s*bpm/i);
    if (bm) {
      const n = parseInt(bm[1] || bm[2], 10);
      if (n >= 40 && n <= 240) bpmVal = n;
    }
  }
  const strumPattern =
    firstStrum?.measures && Array.isArray(firstStrum.measures)
      ? firstStrum.measures
          .map((ms) => (ms.direction === 'down' ? 'D' : ms.direction === 'up' ? 'U' : ms.direction === 'mute' ? 'X' : ''))
          .filter(Boolean)
          .join(' ')
          .slice(0, 48) || undefined
      : undefined;

  const headerLines: string[] = [];
  if (tab?.song_name && tab?.artist_name) {
    headerLines.push(`${tab.song_name} - ${tab.artist_name}`);
  }
  if (tuningVal) headerLines.push(`Tuning: ${tuningVal}`);
  if (keyVal) headerLines.push(`Key: ${keyVal}`);
  if (capoVal) headerLines.push(`Capo: ${capoVal}`);
  if (bpmVal) headerLines.push(`BPM: ${bpmVal}`);

  const fullText = headerLines.length > 0 ? `${headerLines.join('\n')}\n\n${body}` : body;

  return {
    title: String(tab?.song_name || 'Untitled').trim(),
    artist: String(tab?.artist_name || 'Unknown Artist').trim(),
    type: classifyUgType(tab?.type) || 'Tab',
    tuning: tuningVal,
    capo: capoVal,
    key: keyVal,
    bpm: bpmVal,
    genre: genreVal,
    strumPattern,
    content: fullText,
    source: 'Ultimate Guitar'
  };
}

async function fetchGuitaretabTab(validUrl: URL): Promise<TabFetchResponse> {
  const res = await fetch(validUrl.toString(), {
    headers: {
      'User-Agent': TAB_FETCH_UA,
      Accept: 'text/html'
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) throw new Error(`Guitaretab returned HTTP ${res.status}`);
  const html = await readTextWithLimit(res, MAX_TAB_HTML_BYTES);

  const preMatch = html.match(/<pre\b[^>]*>([\s\S]*?)<\/pre>/i);
  if (!preMatch) throw new Error('No tab sheet found on this page.');

  const cleaned = decodeHtmlAttr(
    preMatch[1]
      .replace(/<\/span>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();

  if (!cleaned) throw new Error('Tab sheet was empty.');

  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const heading = h1Match
    ? decodeHtmlEntities(h1Match[1].replace(/<[^>]+>/g, ' '))
    : 'Guitar Tab';
  const pathParts = validUrl.pathname.split('/');
  const artist = (pathParts[2] || 'Unknown Artist')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  const title = heading
    .replace(/\s*(tab|chords|bass tab)(\s*\(ver\s*\d+\))?$/i, '')
    .trim();

  const type: 'Chords' | 'Tab' | 'Bass' = /chord/i.test(heading)
    ? 'Chords'
    : /bass/i.test(heading)
      ? 'Bass'
      : 'Tab';

  const header = `${title || heading} - ${artist}\n\n`;
  return {
    title: title || heading,
    artist,
    type,
    content: header + cleaned,
    source: 'Guitaretab'
  };
}

interface SongBpmDetail {
  mood?: string;
  halfBpm?: number;
  doubleBpm?: number;
  key?: string;
  mode?: 'major' | 'minor';
  energy?: 'low' | 'average' | 'high';
  danceability?: 'low' | 'medium' | 'high';
  timeSigNum?: number;
  timeSigDen?: number;
}

interface ItunesCandidate {
  title: string;
  artist: string;
  genre?: string;
  releaseYear?: string;
  duration?: string;
  previewUrl?: string;
  url?: string;
}

interface MusicBrainzCandidate {
  title: string;
  artist: string;
  tags: string[];
  releaseYear?: string;
  duration?: string;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMatchText(str: string): string {
  return str
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(remastered|remaster|live|acoustic version|radio edit|album version|explicit|deluxe)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchScore(
  aTitle: string,
  aArtist: string,
  bTitle: string,
  bArtist: string
): number {
  const ntA = normalizeMatchText(aTitle);
  const ntB = normalizeMatchText(bTitle);
  const naA = normalizeMatchText(aArtist);
  const naB = normalizeMatchText(bArtist);
  if (!ntA || !ntB) return 0;

  let score = 0;
  if (ntA === ntB) score += 4;
  else if (ntA.includes(ntB) || ntB.includes(ntA)) score += 2;
  else {
    const wordsA = new Set(ntA.split(' ').filter((w) => w.length > 2));
    const wordsB = ntB.split(' ').filter((w) => w.length > 2);
    const hits = wordsB.filter((w) => wordsA.has(w)).length;
    if (hits > 0 && hits >= Math.ceil(wordsB.length * 0.6)) score += 1.5;
  }

  if (naA && naB) {
    if (naA === naB) score += 4;
    else if (naA.includes(naB) || naB.includes(naA)) score += 2.5;
    else {
      const aWords = new Set(naA.split(' ').filter((w) => w.length > 2));
      const bWords = naB.split(' ').filter((w) => w.length > 2);
      const hits = bWords.filter((w) => aWords.has(w)).length;
      if (hits > 0) score += 1.5;
    }
  }
  return score;
}

function formatDurationMs(ms?: number): string | undefined {
  if (!ms || ms <= 0) return undefined;
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatKeyLabel(key?: string, mode?: 'major' | 'minor'): string | undefined {
  if (!key) return undefined;
  const cleanKey = key.replace(/♯/g, '#').replace(/♭/g, 'b').trim();
  if (!mode) return cleanKey;
  if (mode === 'minor' && !cleanKey.toLowerCase().endsWith('m')) {
    return `${cleanKey}m`;
  }
  if (mode === 'major' && cleanKey.toLowerCase().endsWith('m') && cleanKey.length > 1) {
    return cleanKey.slice(0, -1);
  }
  return cleanKey;
}

async function fetchSongBpmDetail(url: string): Promise<SongBpmDetail> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GuitarStudio/1.0)' },
      signal: AbortSignal.timeout(5500)
    });
    if (!res.ok) return {};
    const html = await res.text();
    const text = decodeHtmlEntities(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
    );

    const moodMatch = text.match(/\bis\s+an?\s+([a-z-]+)\s+song\s+by\b/i);
    const halfMatch = text.match(/half-time\s+at\s+(\d{2,3})\s*BPM/i);
    const doubleMatch = text.match(/double-time\s+at\s+(\d{2,3})\s*BPM/i);
    const keyModeMatch = text.match(
      /with\s+an?\s+([A-G](?:#|b|♯|♭)?)\s+key\s+and\s+an?\s+(major|minor)\s+mode/i
    );
    const energyMatch = text.match(/\b(high|average|low)\s+energy\b/i);
    const danceMatch = text.match(/\b(very|somewhat|not\s+very)\s+danceable\b/i);
    const tsMatch = text.match(/time\s+signature\s+of\s+(\d+)\s+beats\s+per\s+bar/i);

    let danceability: 'low' | 'medium' | 'high' | undefined;
    if (danceMatch) {
      const d = danceMatch[1].toLowerCase();
      if (d === 'very') danceability = 'high';
      else if (d === 'somewhat') danceability = 'medium';
      else danceability = 'low';
    }

    const tsNum = tsMatch ? parseInt(tsMatch[1], 10) : undefined;
    const validTsNum = tsNum && tsNum >= 2 && tsNum <= 12 ? tsNum : undefined;

    return {
      mood: moodMatch ? moodMatch[1].toLowerCase() : undefined,
      halfBpm: halfMatch ? parseInt(halfMatch[1], 10) : undefined,
      doubleBpm: doubleMatch ? parseInt(doubleMatch[1], 10) : undefined,
      key: keyModeMatch ? keyModeMatch[1] : undefined,
      mode: keyModeMatch ? (keyModeMatch[2].toLowerCase() as 'major' | 'minor') : undefined,
      energy: energyMatch ? (energyMatch[1].toLowerCase() as 'low' | 'average' | 'high') : undefined,
      danceability,
      timeSigNum: validTsNum,
      timeSigDen: validTsNum ? (validTsNum === 6 || validTsNum === 9 || validTsNum === 12 ? 8 : 4) : undefined
    };
  } catch {
    return {};
  }
}

async function searchSongBpm(query: string): Promise<BpmLookupResult[]> {
  try {
    const postRes = await fetch('https://songbpm.com/searches', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (compatible; GuitarStudio/1.0)'
      },
      body: `query=${encodeURIComponent(query)}`,
      redirect: 'manual',
      signal: AbortSignal.timeout(9000)
    });

    const loc = postRes.headers.get('location');
    if (!loc) return [];

    const targetUrl = loc.startsWith('http') ? loc : `https://songbpm.com${loc}`;
    const pageRes = await fetch(targetUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GuitarStudio/1.0)' },
      signal: AbortSignal.timeout(9000)
    });
    if (!pageRes.ok) return [];
    const html = await pageRes.text();

    const results: BpmLookupResult[] = [];
    const seen = new Set<string>();
    const cardRegex = /<a\b[^>]*href="(\/@[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;

    while ((match = cardRegex.exec(html)) !== null && results.length < 6) {
      const href = match[1];
      const inner = match[2];

      const pMatches = [...inner.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) =>
        decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' '))
      );
      const artist = pMatches[0] || '';
      const title = pMatches[1] || '';

      const text = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' '));
      const bpmMatch = text.match(/\bBPM\s+(\d{2,3})\b/i);
      if (!bpmMatch || !title) continue;

      const bpm = parseInt(bpmMatch[1], 10);
      if (!Number.isFinite(bpm) || bpm < 30 || bpm > 280) continue;

      const keyMatch = text.match(/\bKey\s+([A-G](?:#|b|♯|♭)?m?)\b/i);
      const durMatch = text.match(/\bDuration\s+(\d{1,2}:\d{2})\b/i);

      const dedupeKey = `${artist.toLowerCase()}::${title.toLowerCase()}::${bpm}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      results.push({
        title,
        artist: artist || 'Unknown Artist',
        bpm,
        key: keyMatch ? keyMatch[1] : undefined,
        duration: durMatch ? durMatch[1] : undefined,
        source: 'SongBPM',
        url: `https://songbpm.com${href}`
      });
    }

    // Fetch rich detail profiles (mode, meter, mood, energy, half/double-time) for top 2 hits
    const topDetails: SongBpmDetail[] = await Promise.all(
      results
        .slice(0, 2)
        .map((r) => (r.url ? fetchSongBpmDetail(r.url) : Promise.resolve({} as SongBpmDetail)))
    );

    for (let i = 0; i < Math.min(2, results.length); i++) {
      const d = topDetails[i];
      const r = results[i];
      if (d.mood) r.mood = d.mood;
      if (d.halfBpm) r.halfBpm = d.halfBpm;
      if (d.doubleBpm) r.doubleBpm = d.doubleBpm;
      if (d.mode) r.mode = d.mode;
      if (d.key || d.mode) {
        r.key = formatKeyLabel(d.key || r.key, d.mode) || r.key;
      }
      if (d.energy) r.energy = d.energy;
      if (d.danceability) r.danceability = d.danceability;
      if (d.timeSigNum) {
        r.timeSigNum = d.timeSigNum;
        r.timeSigDen = d.timeSigDen || 4;
      }
    }

    return results;
  } catch {
    return [];
  }
}

async function searchDeezerBpm(query: string): Promise<BpmLookupResult[]> {
  try {
    const searchRes = await fetch(
      `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=5`,
      { signal: AbortSignal.timeout(5500) }
    );
    if (!searchRes.ok) return [];
    const searchJson = (await searchRes.json()) as {
      data?: Array<{
        id: number;
        title?: string;
        artist?: { name?: string };
        album?: { id?: number };
        preview?: string;
        link?: string;
      }>;
    };
    const candidates = (searchJson.data || []).slice(0, 4);
    if (candidates.length === 0) return [];

    const tracks = await Promise.all(
      candidates.map(async (c) => {
        try {
          const r = await fetch(`https://api.deezer.com/track/${c.id}`, {
            signal: AbortSignal.timeout(4500)
          });
          if (!r.ok) return null;
          return (await r.json()) as {
            title?: string;
            artist?: { name?: string };
            album?: { id?: number; release_date?: string };
            bpm?: number;
            duration?: number;
            preview?: string;
            release_date?: string;
            link?: string;
          };
        } catch {
          return null;
        }
      })
    );

    const uniqueAlbumIds = [
      ...new Set(tracks.map((t) => t?.album?.id).filter((id): id is number => Boolean(id)))
    ].slice(0, 2);

    const albumGenres = new Map<number, string[]>();
    await Promise.all(
      uniqueAlbumIds.map(async (albumId) => {
        try {
          const ar = await fetch(`https://api.deezer.com/album/${albumId}`, {
            signal: AbortSignal.timeout(4000)
          });
          if (!ar.ok) return;
          const aj = (await ar.json()) as {
            genres?: { data?: Array<{ name?: string }> };
          };
          const names = (aj.genres?.data || [])
            .map((g) => g.name?.trim())
            .filter((n): n is string => Boolean(n));
          if (names.length > 0) albumGenres.set(albumId, names);
        } catch {
          // ignore album genre errors
        }
      })
    );

    const out: BpmLookupResult[] = [];
    for (const tr of tracks) {
      if (!tr) continue;
      const bpm = tr.bpm && tr.bpm > 0 ? Math.round(tr.bpm) : 0;
      const mins = tr.duration ? Math.floor(tr.duration / 60) : 0;
      const secs = tr.duration ? tr.duration % 60 : 0;
      const genres = tr.album?.id ? albumGenres.get(tr.album.id) : undefined;
      const year = (tr.release_date || tr.album?.release_date)?.slice(0, 4);

      if (bpm < 30 || bpm > 280) {
        if (!tr.preview && (!genres || genres.length === 0)) continue;
      }

      out.push({
        title: tr.title || query,
        artist: tr.artist?.name || 'Unknown Artist',
        bpm: bpm >= 30 && bpm <= 280 ? bpm : 0,
        duration: tr.duration ? `${mins}:${String(secs).padStart(2, '0')}` : undefined,
        genre: genres?.[0],
        tags: genres,
        releaseYear: year,
        previewUrl: tr.preview || undefined,
        source: 'Deezer',
        url: tr.link
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchItunesMetadata(query: string): Promise<ItunesCandidate[]> {
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=5`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        primaryGenreName?: string;
        releaseDate?: string;
        trackTimeMillis?: number;
        previewUrl?: string;
        trackViewUrl?: string;
      }>;
    };
    return (json.results || [])
      .filter((item) => Boolean(item.trackName && item.artistName))
      .map((item) => ({
        title: item.trackName!,
        artist: item.artistName!,
        genre: item.primaryGenreName,
        releaseYear: item.releaseDate?.slice(0, 4),
        duration: formatDurationMs(item.trackTimeMillis),
        previewUrl: item.previewUrl,
        url: item.trackViewUrl
      }));
  } catch {
    return [];
  }
}

async function searchMusicBrainzTags(query: string): Promise<MusicBrainzCandidate[]> {
  try {
    const res = await fetch(
      `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(query)}&fmt=json&limit=4`,
      {
        headers: {
          'User-Agent': 'AetherGuitarStudio/1.0 (https://github.com/aether-guitar-studio)'
        },
        signal: AbortSignal.timeout(5000)
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      recordings?: Array<{
        title?: string;
        length?: number;
        'first-release-date'?: string;
        'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
        tags?: Array<{ name?: string; count?: number }>;
      }>;
    };
    return (json.recordings || [])
      .filter((rec) => Boolean(rec.title))
      .map((rec) => {
        const artist =
          rec['artist-credit']?.[0]?.name ||
          rec['artist-credit']?.[0]?.artist?.name ||
          'Unknown Artist';
        const tags = (rec.tags || [])
          .slice()
          .sort((a, b) => (b.count || 0) - (a.count || 0))
          .map((t) => t.name?.trim())
          .filter((n): n is string => Boolean(n))
          .slice(0, 5);
        return {
          title: rec.title!,
          artist,
          tags,
          releaseYear: rec['first-release-date']?.slice(0, 4),
          duration: formatDurationMs(rec.length)
        };
      });
  } catch {
    return [];
  }
}

const STYLE_LABELS: Record<ChordStyle, string> = {
  strumBallad: 'Ballad Strum',
  strumFolk: 'Folk Strum',
  strumDrive: 'Acoustic Drive Strum',
  strumWaltz: 'Waltz Strum (3/4)',
  strumJazz: 'Jazz Swing Strum',
  strumPower: 'Rock Power Strum',
  pickArpeggio: 'Fingerpicking Arpeggio',
  pickWaltz: 'Flowing 3/4 Arpeggio',
  strumSimple: 'Quarter Strum'
};

const TONE_LABELS: Record<TonePreset, string> = {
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

function recommendPlaybackProfile(item: BpmLookupResult): BpmLookupResult {
  const half = item.halfBpm ?? (item.bpm >= 115 ? Math.round(item.bpm / 2) : undefined);
  const dbl = item.doubleBpm ?? (item.bpm <= 95 ? Math.round(item.bpm * 2) : undefined);
  const cleanHalf = half && half >= 40 && half <= 220 ? half : undefined;
  const cleanDouble = dbl && dbl >= 40 && dbl <= 220 ? dbl : undefined;

  const bag = [item.genre || '', ...(item.tags || []), item.mood || '']
    .join(' ')
    .toLowerCase();

  const isClassicalOrNylon = /\b(classical|flamenco|bossa|spanish|nylon|fingerstyle)\b/.test(bag);
  const isJazz = /\b(jazz|swing|bebop|fusion|bossa)\b/.test(bag);
  const isHeavyRock = /\b(metal|punk|hard rock|grunge|thrash|hardcore|nu metal|post-grunge)\b/.test(bag);
  const isAltOrRock = /\b(rock|alternative|indie|britpop|blues|southern|classic rock)\b/.test(bag);
  const isFolkAcoustic = /\b(acoustic|folk|country|americana|singer-songwriter|bluegrass|unplugged|ballad|soul)\b/.test(bag);
  const isSlowMood =
    item.energy === 'low' ||
    /\b(sad|melancholic|chill|calm|mellow|romantic|slow|ethereal|emotional|dreamy|southern)\b/.test(bag);

  const isBluesOrPsychedelic = /\b(blues|soul|psychedelic|ballad|slow)\b/.test(bag);

  // Only recommend half-time BPM when a slow ballad/blues/folk track appears double-time reported;
  // do NOT halve upbeat pop, rock, metal, or fast guitar instrumentals (e.g. Cliffs of Dover @ 192 BPM).
  let recommendedBpm = Math.max(40, Math.min(220, Math.round(item.bpm)));
  const isExplicitlyFastStyle =
    isHeavyRock ||
    /\b(shred|fast|upbeat|energetic|funk|disco|dance|punk|thrash|speed|bebop|instrumental rock|guitar virtuoso)\b/.test(bag) ||
    item.energy === 'high';
  const likelyDoubleTime =
    !isExplicitlyFastStyle &&
    cleanHalf !== undefined &&
    item.bpm >= 132 &&
    cleanHalf >= 60 &&
    cleanHalf <= 96 &&
    (isSlowMood || (isBluesOrPsychedelic && item.energy !== 'high'));
  if (likelyDoubleTime && cleanHalf) {
    recommendedBpm = cleanHalf;
  }

  // Recommend tone
  let recommendedTone: TonePreset = 'acoustic';
  if (isClassicalOrNylon) recommendedTone = 'nylon';
  else if (isJazz) recommendedTone = 'jazz';
  else if (isHeavyRock) recommendedTone = 'rock';
  else if (isFolkAcoustic) recommendedTone = 'acoustic';
  else if (/\balternative\b|\bindie\b|\bacoustic\b/.test(bag)) {
    recommendedTone = item.energy === 'high' ? 'acoustic' : 'clean';
  } else if (isAltOrRock) {
    recommendedTone = item.energy === 'low' ? 'clean' : item.energy === 'high' ? 'crunch' : 'acoustic';
  } else if (/\b(pop|r&b|funk|soul|disco)\b/.test(bag)) {
    recommendedTone = 'clean';
  } else if (item.energy === 'high') {
    recommendedTone = 'crunch';
  } else if (item.energy === 'low') {
    recommendedTone = 'acoustic';
  } else {
    recommendedTone = 'clean';
  }

  // Recommend groove + right-hand picking style
  let recommendedChordStyle: ChordStyle = 'strumBallad';
  let recommendedRightHand: RightHandStyle = 'pick';

  if (item.timeSigNum === 3 || item.timeSigNum === 6) {
    if (isClassicalOrNylon || isSlowMood || isFolkAcoustic) {
      recommendedChordStyle = 'pickWaltz';
      recommendedRightHand = 'fingerstyle';
    } else {
      recommendedChordStyle = 'strumWaltz';
      recommendedRightHand = 'pick';
    }
  } else if (isClassicalOrNylon) {
    recommendedChordStyle = 'pickArpeggio';
    recommendedRightHand = 'fingerstyle';
  } else if (isJazz) {
    recommendedChordStyle = 'strumJazz';
    recommendedRightHand = 'pick';
  } else if (isHeavyRock) {
    recommendedChordStyle = 'strumPower';
    recommendedRightHand = 'pick';
  } else if (isAltOrRock && (item.energy === 'high' || item.danceability === 'high')) {
    recommendedChordStyle = 'strumDrive';
    recommendedRightHand = 'pick';
  } else if (isFolkAcoustic) {
    if (isSlowMood && item.energy === 'low') {
      recommendedChordStyle = 'pickArpeggio';
      recommendedRightHand = 'fingerstyle';
    } else {
      recommendedChordStyle = 'strumFolk';
      recommendedRightHand = 'pick';
    }
  } else if (item.energy === 'low') {
    recommendedChordStyle = 'strumBallad';
    recommendedRightHand = 'pick';
  } else if (item.energy === 'high' || item.danceability === 'high') {
    recommendedChordStyle = 'strumDrive';
    recommendedRightHand = 'pick';
  }

  const parts: string[] = [];
  if (item.genre) parts.push(item.genre);
  parts.push(`${recommendedBpm} BPM`);
  if (item.key) parts.push(item.key);
  if (item.timeSigNum) parts.push(`${item.timeSigNum}/${item.timeSigDen || 4}`);
  parts.push(`${TONE_LABELS[recommendedTone]} · ${STYLE_LABELS[recommendedChordStyle]}`);

  return {
    ...item,
    halfBpm: cleanHalf,
    doubleBpm: cleanDouble,
    recommendedBpm,
    recommendedTone,
    recommendedChordStyle,
    recommendedRightHand,
    profileSummary: parts.join(' · ')
  };
}

async function startServer() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  // Free live song profile + BPM lookup across SongBPM, Deezer, iTunes, and MusicBrainz
  app.get('/api/bpm', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.status(400).json({ error: 'Please enter a song title or artist to search.' });
      return;
    }
    const query = stripTabFillerWords(rawQ).slice(0, 140);

    try {
      const [songBpmResults, deezerResults, itunesResults, mbResults] = await Promise.all([
        searchSongBpm(query),
        searchDeezerBpm(query),
        searchItunesMetadata(query),
        searchMusicBrainzTags(query)
      ]);

      const merged: BpmLookupResult[] = [...songBpmResults];
      const seen = new Set(
        merged.map((r) => `${normalizeMatchText(r.artist)}::${normalizeMatchText(r.title)}`)
      );

      for (const dr of deezerResults) {
        if (dr.bpm < 30 || dr.bpm > 280) continue;
        const key = `${normalizeMatchText(dr.artist)}::${normalizeMatchText(dr.title)}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(dr);
        }
      }

      // Enrich every result by matching best iTunes, Deezer, and MusicBrainz records
      const enriched = merged.map((item) => {
        const copy: BpmLookupResult = { ...item, tags: item.tags ? [...item.tags] : undefined };

        // Enrich from Deezer (preview MP3, album genres, releaseYear)
        let bestDeezer: BpmLookupResult | undefined;
        let bestDzScore = 2.5;
        for (const dz of deezerResults) {
          const sc = matchScore(copy.title, copy.artist, dz.title, dz.artist);
          if (sc > bestDzScore) {
            bestDzScore = sc;
            bestDeezer = dz;
          }
        }
        if (bestDeezer) {
          if (!copy.previewUrl && bestDeezer.previewUrl) copy.previewUrl = bestDeezer.previewUrl;
          if (!copy.genre && bestDeezer.genre) copy.genre = bestDeezer.genre;
          if (!copy.releaseYear && bestDeezer.releaseYear) copy.releaseYear = bestDeezer.releaseYear;
          if (!copy.duration && bestDeezer.duration) copy.duration = bestDeezer.duration;
          if (bestDeezer.tags?.length) {
            copy.tags = [...new Set([...(copy.tags || []), ...bestDeezer.tags])];
          }
        }

        // Enrich from iTunes (official genre, 30s preview AAC, releaseYear)
        let bestItunes: ItunesCandidate | undefined;
        let bestItScore = 2.5;
        for (const it of itunesResults) {
          const sc = matchScore(copy.title, copy.artist, it.title, it.artist);
          if (sc > bestItScore) {
            bestItScore = sc;
            bestItunes = it;
          }
        }
        if (bestItunes) {
          if (!copy.genre && bestItunes.genre) copy.genre = bestItunes.genre;
          if (!copy.previewUrl && bestItunes.previewUrl) copy.previewUrl = bestItunes.previewUrl;
          if (!copy.releaseYear && bestItunes.releaseYear) copy.releaseYear = bestItunes.releaseYear;
          if (!copy.duration && bestItunes.duration) copy.duration = bestItunes.duration;
        }

        // Enrich from MusicBrainz (community genre/style tags)
        let bestMb: MusicBrainzCandidate | undefined;
        let bestMbScore = 2.5;
        for (const mb of mbResults) {
          const sc = matchScore(copy.title, copy.artist, mb.title, mb.artist);
          if (sc > bestMbScore) {
            bestMbScore = sc;
            bestMb = mb;
          }
        }
        if (bestMb && bestMb.tags.length > 0) {
          copy.tags = [...new Set([...(copy.tags || []), ...bestMb.tags])].slice(0, 5);
          if (!copy.genre && bestMb.tags[0]) copy.genre = bestMb.tags[0];
        }

        return recommendPlaybackProfile(copy);
      });

      res.json({ query, results: enriched.slice(0, 8) });
    } catch {
      res.status(502).json({ error: 'Could not reach song lookup services right now.' });
    }
  });

  // Search free public guitar tab & chord libraries (Ultimate Guitar + Guitaretab)
  app.get('/api/tab-search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawQ.length < 2) {
      res.status(400).json({ error: 'Please enter a song title, style, or artist to search.' });
      return;
    }
    const query = rawQ.slice(0, 120);
    const rawType = typeof req.query.type === 'string' ? req.query.type.toLowerCase() : 'all';
    const typeFilter: 'all' | 'chords' | 'tab' | 'bass' =
      rawType === 'chords' || rawType === 'tab' || rawType === 'bass' ? rawType : 'all';

    try {
      const [ugResults, gtResults] = await Promise.all([
        searchUltimateGuitar(query, typeFilter),
        searchGuitaretab(query, typeFilter)
      ]);
      const combined: TabSearchResult[] = [...ugResults];
      const seenUrls = new Set(combined.map((r) => r.url));
      for (const g of gtResults) {
        if (!seenUrls.has(g.url)) {
          seenUrls.add(g.url);
          combined.push(g);
        }
      }
      res.json({ query, type: typeFilter, results: combined.slice(0, 20) });
    } catch {
      res.status(502).json({ error: 'Unable to search tab libraries right now.' });
    }
  });

  // Fetch & sanitize a single allowlisted guitar tab / chord sheet
  app.get('/api/tab-fetch', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const validUrl = validateAllowedTabUrl(rawUrl);
    if (!validUrl) {
      res.status(400).json({ error: 'Only supported public guitar tab pages can be loaded.' });
      return;
    }

    try {
      const host = validUrl.hostname.toLowerCase();
      const data =
        host === 'tabs.ultimate-guitar.com'
          ? await fetchUltimateGuitarTab(validUrl)
          : await fetchGuitaretabTab(validUrl);
      res.json(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load tab from source.';
      res.status(502).json({ error: msg });
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AETHER Guitar Studio running on http://0.0.0.0:${port}`);
  });
}

startServer();

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Parser from 'rss-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SOURCES_PATH = path.resolve(__dirname, '../../data/sources.json');
export const USER_AGENT = 'GDGPauHaberBot/1.0 (+https://github.com/gdgocpau)';

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'source',
  'igshid',
]);

export const VALID_CATEGORIES = new Set(['ai', 'dev', 'gaming', 'career']);

/**
 * URL'deki takip parametrelerini (utm_*, fbclid vb.) ve fragment kismini temizler.
 * @param {string} rawUrl
 * @returns {string}
 */
export function normalizeUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    // Kok yol disindaki sondaki '/' karakterini normalize et
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return String(rawUrl || '').trim();
  }
}

/**
 * Normalize edilmis URL icin SHA-256 hash uretir.
 * @param {string} url
 * @returns {string}
 */
export function hashUrl(url) {
  return crypto.createHash('sha256').update(normalizeUrl(url)).digest('hex');
}

/**
 * HTML etiketlerini ve fazla bosluklari temizler.
 * @param {string} text
 * @param {number} [maxLength=400]
 * @returns {string}
 */
export function stripHtml(text, maxLength = 400) {
  if (!text) return '';
  const cleaned = String(text)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * sources.json dosyasini okuyup dogrular.
 * @param {string} [sourcesPath]
 * @returns {Promise<Array<{name: string, url: string, category: 'ai'|'dev'|'gaming'|'career', weight: number}>>}
 */
export async function loadSources(sourcesPath = DEFAULT_SOURCES_PATH) {
  const raw = await fs.readFile(sourcesPath, 'utf8');
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error(`Kaynak dosyasi dizi olmalidir: ${sourcesPath}`);
  }

  return parsed.map((src, index) => {
    if (!src || typeof src.name !== 'string' || typeof src.url !== 'string') {
      throw new Error(`Gecersiz kaynak kaydi (indeks ${index})`);
    }
    if (!VALID_CATEGORIES.has(src.category)) {
      throw new Error(`Gecersiz kategori "${src.category}" (${src.name})`);
    }
    const weight = typeof src.weight === 'number' && src.weight > 0 ? src.weight : 1.0;
    return {
      name: src.name.trim(),
      url: src.url.trim(),
      category: src.category,
      weight,
    };
  });
}

/**
 * Tek bir RSS beslemesini indirip ortak haber formatina donusturur.
 * @param {{name: string, url: string, category: 'ai'|'dev'|'gaming'|'career', weight: number}} source
 * @param {{timeoutMs?: number, userAgent?: string}} [options]
 */
export async function fetchSourceFeed(source, options = {}) {
  const timeoutMs = options.timeoutMs ?? 12000;
  const userAgent = options.userAgent ?? USER_AGENT;

  const response = await fetch(source.url, {
    headers: {
      'User-Agent': userAgent,
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const xml = await response.text();
  const parser = new Parser();
  const feed = await parser.parseString(xml);

  const items = [];
  for (const entry of feed.items ?? []) {
    const rawLink = entry.link || entry.guid;
    const title = stripHtml(entry.title || '', 240);
    if (!rawLink || !title) continue;

    // Gecerli HTTP(S) link kontrolu
    let normalizedUrl;
    try {
      const u = new URL(rawLink);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
      normalizedUrl = normalizeUrl(u.toString());
    } catch {
      continue;
    }

    const rawDate = entry.isoDate || entry.pubDate || entry.published || entry.updated;
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null;

    const snippet = stripHtml(
      entry.contentSnippet || entry.summary || entry.content || '',
      400,
    );

    items.push({
      id: hashUrl(normalizedUrl),
      url: normalizedUrl,
      title,
      snippet,
      publishedAt,
      source: source.name,
      category: source.category,
      weight: source.weight,
    });
  }

  return items;
}

/**
 * sources.json icindeki tum kaynaklari paralel toplar.
 * Bir kaynak hata verse dahi diger kaynaklardan gelen haberler dondurulur.
 * @param {{sourcesPath?: string, sources?: Array, timeoutMs?: number}} [options]
 */
export async function collectRssItems(options = {}) {
  const sources = options.sources ?? (await loadSources(options.sourcesPath));
  const results = await Promise.allSettled(
    sources.map((source) => fetchSourceFeed(source, { timeoutMs: options.timeoutMs })),
  );

  const seenIds = new Set();
  const items = [];
  const errors = [];
  const sourceStats = [];

  results.forEach((result, idx) => {
    const source = sources[idx];
    if (result.status === 'fulfilled') {
      let added = 0;
      for (const item of result.value) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          items.push(item);
          added += 1;
        }
      }
      sourceStats.push({
        name: source.name,
        category: source.category,
        url: source.url,
        ok: true,
        count: result.value.length,
        uniqueAdded: added,
        latestPublishedAt: result.value[0]?.publishedAt ?? null,
        sampleTitle: result.value[0]?.title ?? null,
      });
    } else {
      const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
      errors.push({ source: source.name, url: source.url, error: message });
      sourceStats.push({
        name: source.name,
        category: source.category,
        url: source.url,
        ok: false,
        count: 0,
        error: message,
      });
    }
  });

  return { items, errors, sourceStats };
}

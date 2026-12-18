export const DEFAULT_WINDOW_HOURS = 36;
export const DEFAULT_MAX_CANDIDATES = 20;
export const DEFAULT_SIMILARITY_THRESHOLD = 0.6;
export const LAST_CATEGORY_PENALTY = 0.4;

const STOPWORDS = new Set([
  // Ingilizce
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'it',
  'its', 'this', 'that', 'new', 'how', 'why', 'what', 'your', 'our', 'their',
  'into', 'over', 'about', 'after', 'before', 'now', 'out', 'up', 'more',
  // Turkce
  've', 'veya', 'ile', 'icin', 'bir', 'bu', 'su', 'da', 'de', 'ki', 'mi', 'mu',
  'ne', 'nasil', 'neden', 'yeni', 'olarak', 'daha', 'en',
]);

/**
 * Basligi karsilastirma icin normalize edip anlamli kelime kumesine donusturur.
 * @param {string} title
 * @returns {Set<string>}
 */
export function tokenizeTitle(title) {
  if (!title) return new Set();
  const normalized = String(title)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ');

  const tokens = normalized
    .split(/\s+/)
    .filter((word) => word.length >= 2 && !STOPWORDS.has(word));

  return new Set(tokens);
}

/**
 * Iki baslik arasinda Jaccard + overlap benzerligi hesaplar (0..1).
 * @param {string} titleA
 * @param {string} titleB
 * @returns {number}
 */
export function titleSimilarity(titleA, titleB) {
  const setA = tokenizeTitle(titleA);
  const setB = tokenizeTitle(titleB);

  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }

  const union = setA.size + setB.size - intersection;
  const jaccard = union === 0 ? 0 : intersection / union;

  // Kisa bir baslik uzun bir basligin neredeyse tamamen alt kumesiyse (en az 3 ortak kelime)
  const minSize = Math.min(setA.size, setB.size);
  const overlap = minSize >= 3 ? intersection / minSize : 0;

  return Math.max(jaccard, overlap >= 0.8 ? overlap : 0);
}

/**
 * Basligin verilen liste icindeki herhangi bir basliga fazla benzeyip benzemedigini kontrol eder.
 * @param {string} title
 * @param {string[]} existingTitles
 * @param {number} [threshold=DEFAULT_SIMILARITY_THRESHOLD]
 * @returns {boolean}
 */
export function isTooSimilarToAny(title, existingTitles, threshold = DEFAULT_SIMILARITY_THRESHOLD) {
  for (const existing of existingTitles) {
    if (titleSimilarity(title, existing) >= threshold) {
      return true;
    }
  }
  return false;
}

/**
 * RSS haberlerini eler, dunku kategoriye dusuk oncelik verir ve en fazla 20 aday dondurur.
 *
 * @param {Array<{id: string, url: string, title: string, snippet?: string, publishedAt: string|null, source: string, category: string, weight?: number}>} items
 * @param {object} [options]
 * @param {Date} [options.now]
 * @param {number} [options.windowHours=36]
 * @param {Array<{url_hash: string, title: string}>} [options.seenItems=[]]
 * @param {Iterable<string>} [options.excludeIds=[]]
 * @param {string|null} [options.lastCategory=null]
 * @param {number} [options.maxCandidates=20]
 * @param {number} [options.similarityThreshold=0.6]
 */
export function filterAndRankCandidates(items, options = {}) {
  const now = options.now ?? new Date();
  const windowHours = options.windowHours ?? DEFAULT_WINDOW_HOURS;
  const seenItems = options.seenItems ?? [];
  const excludeIds = new Set(options.excludeIds ?? []);
  const lastCategory = options.lastCategory ?? null;
  const maxCandidates = options.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  const similarityThreshold = options.similarityThreshold ?? DEFAULT_SIMILARITY_THRESHOLD;

  const windowMs = windowHours * 60 * 60 * 1000;
  const maxFutureSkewMs = 2 * 60 * 60 * 1000;

  const seenHashes = new Set(seenItems.map((s) => s.url_hash));
  const seenTitles = seenItems.map((s) => s.title).filter(Boolean);

  const stats = {
    total: items.length,
    droppedExcluded: 0,
    droppedOldOrNoDate: 0,
    droppedSeenUrl: 0,
    droppedSimilarSeenTitle: 0,
    droppedBatchDuplicate: 0,
    remaining: 0,
  };

  const eligible = [];

  for (const item of items) {
    if (!item || !item.id || !item.title) continue;

    if (excludeIds.has(item.id)) {
      stats.droppedExcluded += 1;
      continue;
    }

    if (!item.publishedAt) {
      stats.droppedOldOrNoDate += 1;
      continue;
    }

    const publishedMs = new Date(item.publishedAt).getTime();
    if (Number.isNaN(publishedMs)) {
      stats.droppedOldOrNoDate += 1;
      continue;
    }

    const ageMs = now.getTime() - publishedMs;
    if (ageMs > windowMs || ageMs < -maxFutureSkewMs) {
      stats.droppedOldOrNoDate += 1;
      continue;
    }

    if (seenHashes.has(item.id)) {
      stats.droppedSeenUrl += 1;
      continue;
    }

    if (isTooSimilarToAny(item.title, seenTitles, similarityThreshold)) {
      stats.droppedSimilarSeenTitle += 1;
      continue;
    }

    const ageHours = Math.max(0, ageMs / (60 * 60 * 1000));
    const recencyFactor = 1 + Math.max(0, (windowHours - ageHours) / windowHours) * 0.5;
    const categoryFactor =
      lastCategory && item.category === lastCategory ? LAST_CATEGORY_PENALTY : 1.0;
    const weight = typeof item.weight === 'number' && item.weight > 0 ? item.weight : 1.0;

    eligible.push({
      ...item,
      score: Number((weight * recencyFactor * categoryFactor).toFixed(4)),
    });
  }

  // Yuksek puandan dusuge sirala, sonra ayni gundemdeki benzer basliklari ele
  eligible.sort((a, b) => b.score - a.score);

  const deduped = [];
  const acceptedTitles = [];

  for (const item of eligible) {
    if (isTooSimilarToAny(item.title, acceptedTitles, similarityThreshold)) {
      stats.droppedBatchDuplicate += 1;
      continue;
    }
    acceptedTitles.push(item.title);
    deduped.push(item);
    if (deduped.length >= maxCandidates) break;
  }

  stats.remaining = deduped.length;

  return {
    candidates: deduped,
    stats,
  };
}

import { collectRssItems, VALID_CATEGORIES } from './rssCollector.js';
import { ContentStorage } from './storage.js';
import { filterAndRankCandidates } from './filter.js';
import { extractArticleText } from './extractor.js';
import { createLLMProvider } from './llm/provider.js';
import { buildSelectionPrompt, buildDraftPrompt } from './llm/prompts.js';
import { formatDraftText, cleanTitle, cleanQuestion } from './formatter.js';
import { validateDraft } from './validator.js';

/**
 * @typedef {{
 *   id: string,
 *   category: 'ai'|'dev'|'gaming'|'career',
 *   title: string,
 *   summary: string,
 *   question: string,
 *   url: string,
 *   source: string,
 *   text: string
 * }} Draft
 */

/**
 * Tek bir aday makaleden LLM ile taslak yazar; dogrulamadan gecmezse 1 kez yeniden dener.
 */
async function writeAndValidateCandidate({
  candidate,
  articleText,
  articleTitle,
  llm,
  isRewrite = false,
  usageTotals,
}) {
  let retryErrors = [];

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const promptConfig = buildDraftPrompt({
      articleText,
      articleTitle: articleTitle || candidate.title,
      source: candidate.source,
      category: candidate.category,
      urlLength: candidate.url.length,
      isRewrite,
      retryErrors,
    });

    const { data, usage } = await llm.generateJson({
      ...promptConfig,
      temperature: isRewrite ? 0.65 : attempt === 0 ? 0.35 : 0.2,
    });

    usageTotals.promptTokens += usage.promptTokens;
    usageTotals.outputTokens += usage.outputTokens;
    usageTotals.totalTokens += usage.totalTokens;

    const category = VALID_CATEGORIES.has(data?.category) ? data.category : candidate.category;
    const title = cleanTitle(data?.title || '');
    const summary = String(data?.summary || '').replace(/\s+/g, ' ').trim();
    const question = cleanQuestion(data?.question || '');

    const text = formatDraftText({
      category,
      title,
      summary,
      url: candidate.url,
      question,
    });

    /** @type {Draft} */
    const draft = {
      id: candidate.id,
      category,
      title,
      summary,
      question,
      url: candidate.url,
      source: candidate.source,
      text,
    };

    const validation = validateDraft(draft, articleText, {
      articleTitle: articleTitle || candidate.title,
    });

    if (validation.valid) {
      return { ok: true, draft, attempts: attempt + 1 };
    }

    retryErrors = validation.errors;
  }

  return { ok: false, errors: retryErrors };
}

/**
 * Ortak sozlesme giris noktasi (Kisi A -> Kisi B).
 *
 * @param {object} [options]
 * @param {string[]} [options.excludeIds] "Baska haber" butonu icin atlanacak haber ID'leri
 * @param {string} [options.sameItemId] "Yeniden yaz" butonu icin ayni haber ID'si
 * @param {boolean} [options.recordAsSeen=true] Uretilen haberi seen_items tablosuna kaydet
 * @param {string} [options.sourcesPath] Ozel sources.json yolu
 * @param {string} [options.dbPath] Ozel SQLite yolu
 * @param {ContentStorage} [options.storage] Disaridan enjekte edilen storage (testler icin)
 * @param {object} [options.llmProvider] Disaridan enjekte edilen LLM saglayici (testler icin)
 * @param {Function} [options.collectFn] Ozel RSS toplama fonksiyonu (testler icin)
 * @param {Function} [options.extractFn] Ozel metin cikarma fonksiyonu (testler icin)
 * @param {Function} [options.onMetrics] Token kullanimi ve secim gerekcesi loglama callback'i
 * @returns {Promise<Draft>}
 */
export async function generateDraft(options = {}) {
  const ownsStorage = !options.storage;
  const storage = options.storage ?? new ContentStorage(options.dbPath);
  const llm = options.llmProvider ?? createLLMProvider();
  const collectFn = options.collectFn ?? collectRssItems;
  const extractFn = options.extractFn ?? extractArticleText;
  const recordAsSeen = options.recordAsSeen ?? true;

  const usageTotals = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };

  try {
    // 1. "Yeniden yaz" akisi (sameItemId)
    if (options.sameItemId) {
      const cached = storage.getCachedItem(options.sameItemId);
      if (!cached) {
        throw new Error(
          `Yeniden yazilacak haber onbellekte bulunamadi (sameItemId: ${options.sameItemId}).`,
        );
      }

      let articleText = cached.articleText;
      let articleTitle = cached.title;
      if (!articleText) {
        const extracted = await extractFn(cached.url);
        if (!extracted) {
          throw new Error(`Haberin makale metni yeniden cekilemedi: ${cached.url}`);
        }
        articleText = extracted.text;
        articleTitle = extracted.title || cached.title;
        storage.cacheItem({ ...cached, articleText });
      }

      const result = await writeAndValidateCandidate({
        candidate: cached,
        articleText,
        articleTitle,
        llm,
        isRewrite: true,
        usageTotals,
      });

      if (!result.ok) {
        throw new Error(`Yeniden yazilan taslak dogrulamadan gecemedi: ${result.errors.join(' | ')}`);
      }

      options.onMetrics?.({
        mode: 'rewrite',
        selectedId: cached.id,
        source: cached.source,
        attempts: result.attempts,
        usage: usageTotals,
      });

      return result.draft;
    }

    // 2. Normal akis / "Baska haber" akisi: Topla -> Ele -> Sec -> Metni Cek -> Yaz -> Dogrula
    const { items, errors: rssErrors } = await collectFn({
      sourcesPath: options.sourcesPath,
    });

    if (!items || items.length === 0) {
      throw new Error(
        `RSS kaynaklarindan hic haber alinamadi (${rssErrors?.length ?? 0} kaynak hatasi).`,
      );
    }

    const seenItems = storage.getRecentSeenItems(14);
    const lastCategory = storage.getLastSentCategory();

    const { candidates, stats: filterStats } = filterAndRankCandidates(items, {
      seenItems,
      excludeIds: options.excludeIds ?? [],
      lastCategory,
      maxCandidates: 20,
    });

    if (candidates.length === 0) {
      throw new Error('Eleme sonrasinda uygun yeni haber adayi kalmadi.');
    }

    // 3. LLM ile en ilginc adaylari sirala
    const selectionPrompt = buildSelectionPrompt({ candidates, lastCategory });
    const selectionResp = await llm.generateJson({
      ...selectionPrompt,
      temperature: 0.2,
    });

    usageTotals.promptTokens += selectionResp.usage.promptTokens;
    usageTotals.outputTokens += selectionResp.usage.outputTokens;
    usageTotals.totalTokens += selectionResp.usage.totalTokens;

    const candidateById = new Map(candidates.map((c) => [c.id, c]));
    const orderedCandidates = [];
    const reasonById = new Map();
    const addedIds = new Set();

    const rankedList = Array.isArray(selectionResp.data?.ranked) ? selectionResp.data.ranked : [];
    for (const entry of rankedList) {
      const candidate = candidateById.get(entry?.id);
      if (candidate && !addedIds.has(candidate.id)) {
        orderedCandidates.push(candidate);
        addedIds.add(candidate.id);
        reasonById.set(candidate.id, entry.reason || '');
      }
    }

    // LLM'in sectigi ilk 5 adayin metni cekilemezse/dogrulanamazsa kalan adaylara yedek gecis
    for (const candidate of candidates) {
      if (!addedIds.has(candidate.id)) {
        orderedCandidates.push(candidate);
        addedIds.add(candidate.id);
      }
    }

    // 4. Metni cek -> Yaz -> Dogrula (basarisizsa siradaki adaya gec)
    const triedErrors = [];
    const maxCandidatesToTry = Math.min(orderedCandidates.length, 6);

    for (let i = 0; i < maxCandidatesToTry; i += 1) {
      const candidate = orderedCandidates[i];
      const extracted = await extractFn(candidate.url);
      if (!extracted) {
        triedErrors.push(`${candidate.source}: makale metni alinamadi`);
        continue;
      }

      storage.cacheItem({
        ...candidate,
        articleText: extracted.text,
      });

      const writeResult = await writeAndValidateCandidate({
        candidate,
        articleText: extracted.text,
        articleTitle: extracted.title || candidate.title,
        llm,
        isRewrite: false,
        usageTotals,
      });

      if (!writeResult.ok) {
        triedErrors.push(`${candidate.source}: ${writeResult.errors.join('; ')}`);
        continue;
      }

      if (recordAsSeen) {
        storage.markAsSent({
          id: writeResult.draft.id,
          title: candidate.title,
          source: candidate.source,
          category: writeResult.draft.category,
          publishedAt: candidate.publishedAt,
        });
      }

      storage.pruneCache(7);

      options.onMetrics?.({
        mode: 'generate',
        selectedId: writeResult.draft.id,
        source: candidate.source,
        selectionReason: reasonById.get(candidate.id) || '',
        rssErrorCount: rssErrors?.length ?? 0,
        filterStats,
        candidateRank: i + 1,
        attempts: writeResult.attempts,
        usage: usageTotals,
      });

      return writeResult.draft;
    }

    throw new Error(
      `Denenen ${maxCandidatesToTry} adaydan gecerli taslak uretilemedi: ${triedErrors.join(' | ')}`,
    );
  } finally {
    if (ownsStorage) {
      storage.close();
    }
  }
}

/**
 * Kisi B'nin "Paylasildi" butonunda veya manuel kayit gerektiginde cagirabilecegi yardimci.
 * @param {Draft} draft
 * @param {{dbPath?: string, storage?: ContentStorage}} [options]
 */
export function markDraftAsSent(draft, options = {}) {
  const ownsStorage = !options.storage;
  const storage = options.storage ?? new ContentStorage(options.dbPath);
  try {
    storage.markAsSent({
      id: draft.id,
      title: draft.title,
      source: draft.source,
      category: draft.category,
    });
  } finally {
    if (ownsStorage) {
      storage.close();
    }
  }
}

export { ContentStorage, collectRssItems, filterAndRankCandidates, extractArticleText, validateDraft, formatDraftText };

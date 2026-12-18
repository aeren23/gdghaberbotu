import { VALID_CATEGORIES } from './rssCollector.js';

export const MAX_DRAFT_LENGTH = 600;

const SCALE_MULTIPLIERS = {
  // Turkce
  bin: 1e3,
  milyon: 1e6,
  milyar: 1e9,
  trilyon: 1e12,
  // Ingilizce
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  t: 1e12,
  trillion: 1e12,
};

/**
 * Bir sayi stringini olasi sayisal degerlerine (ondalik / binlik ayrac farklari dahil) donusturur.
 * @param {string} rawNum
 * @returns {number[]}
 */
function parseNumericCandidates(rawNum) {
  const candidates = new Set();
  const s = rawNum.trim();

  // Binlik ayracli tam sayi: 1,200 | 1.200 | 1,000,000 | 1.000.000
  if (/^\d{1,3}(?:,\d{3})+$/.test(s)) {
    const val = Number(s.replace(/,/g, ''));
    if (!Number.isNaN(val)) candidates.add(val);
  }
  if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
    const asThousands = Number(s.replace(/\./g, ''));
    if (!Number.isNaN(asThousands)) candidates.add(asThousands);
    // 1.500 bazen Ingilizcede 1.5 olabilir
    const asDecimal = Number(s);
    if (!Number.isNaN(asDecimal)) candidates.add(asDecimal);
  }

  // Turkce binlik + ondalik: 1.234,56
  if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(s)) {
    const val = Number(s.replace(/\./g, '').replace(',', '.'));
    if (!Number.isNaN(val)) candidates.add(val);
  }

  // Ingilizce binlik + ondalik: 1,234.56
  if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(s)) {
    const val = Number(s.replace(/,/g, ''));
    if (!Number.isNaN(val)) candidates.add(val);
  }

  // Basit ondalik: 3,5 veya 3.5
  if (/^\d+,\d+$/.test(s)) {
    const val = Number(s.replace(',', '.'));
    if (!Number.isNaN(val)) candidates.add(val);
  }

  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const val = Number(s);
    if (!Number.isNaN(val)) candidates.add(val);
  }

  return [...candidates];
}

/**
 * Metindeki tum sayisal ifadeleri (or. %40, 3 milyar, 2027, 3.5, $20B) cikarir.
 * @param {string} text
 * @returns {Array<{raw: string, values: number[]}>}
 */
export function extractNumbers(text) {
  if (!text) return [];
  const results = [];
  const regex =
    /(?:%|[$€₺£])?\b(\d+(?:[.,]\d+)*)\s*(%|bin|milyon|milyar|trilyon|thousand|million|billion|trillion|bn\b|[kKmMbBtT]\b)?/gi;

  let match;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0].trim();
    const numPart = match[1];
    const unitPart = (match[2] || '').toLowerCase();

    const baseValues = parseNumericCandidates(numPart);
    if (baseValues.length === 0) continue;

    const allValues = new Set(baseValues);
    const mult = SCALE_MULTIPLIERS[unitPart];
    if (mult) {
      for (const v of baseValues) {
        allValues.add(v * mult);
      }
    }

    results.push({ raw, values: [...allValues] });
  }

  return results;
}

/**
 * Makale metnindeki tum sayilari hizli arama icin bir Set olarak indeksler.
 * @param {string} sourceText
 * @returns {Set<number>}
 */
export function buildSourceNumberSet(sourceText) {
  const numberSet = new Set();
  for (const entry of extractNumbers(sourceText)) {
    for (const v of entry.values) {
      numberSet.add(v);
    }
  }
  return numberSet;
}

/**
 * Uretilen taslagi proje kurallarina gore dogrular:
 * - <= 600 karakter
 * - Tum zorunlu parcalar mevcut (baslik, ozet, kaynak linki, soru)
 * - Soru '?' ile bitiyor
 * - Ozet icinde LLM'in uydurdugu ham link yok
 * - Baslik ve ozetteki her sayi kaynak makale metninde geciyor
 *
 * @param {{category: string, title: string, summary: string, question: string, url: string, text: string}} draft
 * @param {string} articleText
 * @param {{articleTitle?: string, maxLength?: number}} [options]
 * @returns {{valid: boolean, errors: string[], missingNumbers: string[]}}
 */
export function validateDraft(draft, articleText, options = {}) {
  const maxLength = options.maxLength ?? MAX_DRAFT_LENGTH;
  const errors = [];
  const missingNumbers = [];

  if (!draft || typeof draft !== 'object') {
    return { valid: false, errors: ['Taslak nesnesi gecersiz.'], missingNumbers: [] };
  }

  if (!VALID_CATEGORIES.has(draft.category)) {
    errors.push(`Gecersiz kategori: "${draft.category}".`);
  }

  if (!draft.title || !draft.title.trim()) {
    errors.push('Baslik bos olamaz.');
  }

  if (!draft.summary || !draft.summary.trim()) {
    errors.push('Ozet bos olamaz.');
  }

  if (!draft.question || !draft.question.trim()) {
    errors.push('Soru bos olamaz.');
  } else if (!draft.question.trim().endsWith('?')) {
    errors.push('Soru "?" isareti ile bitmelidir.');
  }

  if (!draft.url || !draft.url.trim()) {
    errors.push('Kaynak URL bos olamaz.');
  }

  if (!draft.text || !draft.text.trim()) {
    errors.push('Formatlanmis metin bos olamaz.');
  } else {
    if (draft.text.length > maxLength) {
      errors.push(
        `Mesaj uzunlugu ${draft.text.length} karakter; en fazla ${maxLength} karakter olmalidir (${draft.text.length - maxLength} karakter kisalt).`,
      );
    }
    if (draft.url && !draft.text.includes(`Detaylı bilgi için: ${draft.url}`)) {
      errors.push('Mesaj gercek kaynak linkini ("Detaylı bilgi için: <url>") icermelidir.');
    }
  }

  if (draft.summary && /https?:\/\//i.test(draft.summary)) {
    errors.push('Ozet icinde URL yer almamalidir; link uygulama tarafindan eklenir.');
  }

  // Sayi halüsinasyon kontrolu: baslik + ozette gecen her sayi kaynak metinde bulunmali
  const combinedSource = [options.articleTitle || '', articleText || ''].join('\n');
  const sourceNumbers = buildSourceNumberSet(combinedSource);
  const draftNumbers = extractNumbers(`${draft.title || ''}\n${draft.summary || ''}`);

  for (const item of draftNumbers) {
    const matched = item.values.some((val) => sourceNumbers.has(val));
    if (!matched) {
      missingNumbers.push(item.raw);
    }
  }

  if (missingNumbers.length > 0) {
    errors.push(
      `Kaynak metinde bulunmayan sayilar kullanildi: ${[...new Set(missingNumbers)].join(', ')}. Sadece kaynak metindeki sayilari kullan.`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    missingNumbers: [...new Set(missingNumbers)],
  };
}

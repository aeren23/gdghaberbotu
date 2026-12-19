/**
 * Aynı anda ikinci taslak üretimi istendiğinde fırlatılır (ADR-006).
 */
export class BusyError extends Error {
  /**
   * @param {string} [message]
   */
  constructor(message = 'Şu an başka bir taslak hazırlanıyor, birazdan tekrar deneyin.') {
    super(message);
    this.name = 'BusyError';
  }
}

/**
 * Taslak üretimi sert zaman sınırını (varsayılan 3 dk) aştığında fırlatılır (ADR-011).
 */
export class HardTimeoutError extends Error {
  /**
   * @param {string} [message]
   */
  constructor(message = 'Taslak 3 dakikada hazırlanamadı. Hazır olursa ayrıca gönderilecek.') {
    super(message);
    this.name = 'HardTimeoutError';
  }
}

/**
 * @typedef {{
 *   code: 'NO_FEEDS'|'NO_CANDIDATES'|'NO_VALID_DRAFT'|'CACHE_MISS'|'NO_API_KEY'|'QUOTA'|'NETWORK'|'BUSY'|'TIMEOUT'|'UNKNOWN',
 *   userMessage: string,
 *   transient: boolean
 * }} ClassifiedError
 */

const MESSAGE_RULES = [
  {
    patterns: ['rss kaynaklarindan hic haber alinamadi'],
    code: 'NO_FEEDS',
    transient: true,
    userMessage: '⚠️ Haber kaynaklarına ulaşılamadı. Biraz sonra tekrar denenecek.',
  },
  {
    patterns: ['uygun yeni haber adayi kalmadi'],
    code: 'NO_CANDIDATES',
    transient: false,
    userMessage: 'ℹ️ Son 36 saatte paylaşılmamış uygun haber kalmadı.',
  },
  {
    patterns: ['adaydan gecerli taslak uretilemedi', 'dogrulamadan gecemedi'],
    code: 'NO_VALID_DRAFT',
    transient: false,
    userMessage: '⚠️ Adayların hiçbiri doğrulamadan geçemedi. /taslak ile tekrar deneyebilirsiniz.',
  },
  {
    patterns: ['onbellekte bulunamadi'],
    code: 'CACHE_MISS',
    transient: false,
    userMessage: 'Bu haber artık önbellekte yok, "Başka haber"i deneyin.',
  },
  {
    patterns: ['gemini_api_key'],
    code: 'NO_API_KEY',
    transient: false,
    userMessage: '⚠️ Gemini API anahtarı tanımlı değil. Sunucudaki .env dosyasını kontrol edin.',
  },
];

const NETWORK_TOKENS = ['fetch failed', 'etimedout', 'econnreset'];

/**
 * Ham hatayı kullanıcı dostu Türkçe mesaja, sabit koda ve geçicilik bilgisine sınıflandırır (ADR-016, spec.md §2).
 *
 * @param {unknown} err
 * @returns {ClassifiedError}
 */
export function classifyError(err) {
  if (err instanceof BusyError) {
    return {
      code: 'BUSY',
      transient: true,
      userMessage: 'Şu an başka bir taslak hazırlanıyor, birazdan tekrar deneyin.',
    };
  }

  if (err instanceof HardTimeoutError) {
    return {
      code: 'TIMEOUT',
      transient: false,
      userMessage: '⚠️ Taslak 3 dakikada hazırlanamadı. Hazır olursa ayrıca gönderilecek.',
    };
  }

  const anyErr = /** @type {any} */ (err);
  const status = anyErr?.status;
  const message = String(anyErr?.message ?? err ?? '').toLowerCase();
  const codeText = String(anyErr?.code ?? '').toLowerCase();
  const causeCodeText = String(anyErr?.cause?.code ?? '').toLowerCase();

  for (const rule of MESSAGE_RULES) {
    if (rule.patterns.some((pattern) => message.includes(pattern))) {
      return {
        code: rule.code,
        transient: rule.transient,
        userMessage: rule.userMessage,
      };
    }
  }

  if (status === 429 || message.includes('resource_exhausted') || message.includes('429')) {
    return {
      code: 'QUOTA',
      transient: true,
      userMessage: '⚠️ Gemini kotası doldu.',
    };
  }

  const isServerError = typeof status === 'number' && status >= 500 && status <= 599;
  const isNetworkText = NETWORK_TOKENS.some(
    (token) => message.includes(token) || codeText.includes(token) || causeCodeText.includes(token),
  );
  if (isServerError || isNetworkText) {
    return {
      code: 'NETWORK',
      transient: true,
      userMessage: '⚠️ Geçici bir bağlantı sorunu oluştu.',
    };
  }

  return {
    code: 'UNKNOWN',
    transient: false,
    userMessage: '⚠️ Taslak üretilemedi. Ayrıntılar loglarda.',
  };
}

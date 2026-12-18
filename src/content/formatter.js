export const CATEGORY_EMOJI = {
  ai: '🤖',
  dev: '💻',
  gaming: '🎮',
  career: '🎓',
};

/**
 * Basliktan olasi fazla emoji veya Markdown yildizlarini temizler.
 * @param {string} title
 * @returns {string}
 */
export function cleanTitle(title) {
  return String(title || '')
    .trim()
    .replace(/^[🤖💻🎮🎓\s]+/u, '')
    .replace(/^\*+|\*+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sorudan olasi fazla baloncuk emojisini temizler.
 * @param {string} question
 * @returns {string}
 */
export function cleanQuestion(question) {
  return String(question || '')
    .trim()
    .replace(/^[💬\s]+/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Taslagi Telegram ve WhatsApp'a uygun nihai mesaj formatina donusturur.
 *
 * Ornek cikti:
 * 🤖 *Anthropic Opus 6'yi duyurdu*
 * Yeni model kodlama testlerinde...
 * 🔗 Detaylı bilgi için: https://...
 * 💬 Sizce bu fark daha yüksek maliyete değer mi?
 *
 * @param {{category: 'ai'|'dev'|'gaming'|'career', title: string, summary: string, url: string, question: string}} params
 * @returns {string}
 */
export function formatDraftText({ category, title, summary, url, question }) {
  const emoji = CATEGORY_EMOJI[category] || '💻';
  const safeTitle = cleanTitle(title);
  const safeSummary = String(summary || '').replace(/\s+/g, ' ').trim();
  const safeUrl = String(url || '').trim();
  const safeQuestion = cleanQuestion(question);

  return [
    `${emoji} *${safeTitle}*`,
    safeSummary,
    `🔗 Detaylı bilgi için: ${safeUrl}`,
    `💬 ${safeQuestion}`,
  ].join('\n');
}

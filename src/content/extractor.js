import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';
import { USER_AGENT } from './rssCollector.js';

export const DEFAULT_MIN_ARTICLE_CHARS = 350;
export const DEFAULT_MAX_ARTICLE_CHARS = 12000;

/**
 * Verilen HTML iceriginden Readability ile ana makale metnini cikarir.
 * @param {string} html
 * @param {string} url
 * @param {{minChars?: number, maxChars?: number}} [options]
 * @returns {{title: string, text: string, excerpt: string, byline: string|null, length: number}|null}
 */
export function extractFromHtml(html, url, options = {}) {
  const minChars = options.minChars ?? DEFAULT_MIN_ARTICLE_CHARS;
  const maxChars = options.maxChars ?? DEFAULT_MAX_ARTICLE_CHARS;

  if (!html || typeof html !== 'string') return null;

  // JSDOM'un gereksiz CSS parse uyarilarini sustur
  const virtualConsole = new VirtualConsole();
  const dom = new JSDOM(html, { url, virtualConsole });

  try {
    const reader = new Readability(dom.window.document);
    const article = reader.parse();
    if (!article || !article.textContent) return null;

    const cleanedText = article.textContent
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleanedText.length < minChars) {
      return null;
    }

    const text =
      cleanedText.length > maxChars
        ? `${cleanedText.slice(0, maxChars).trimEnd()}…`
        : cleanedText;

    return {
      title: (article.title || '').trim(),
      text,
      excerpt: (article.excerpt || '').trim(),
      byline: article.byline ? article.byline.trim() : null,
      length: cleanedText.length,
    };
  } finally {
    dom.window.close();
  }
}

/**
 * Haber sayfasini indirip ana makale metnini cikarir.
 * Paywall, hata veya yetersiz metin durumunda null dondurur (hatti cokertmez).
 * @param {string} url
 * @param {{timeoutMs?: number, minChars?: number, maxChars?: number, userAgent?: string}} [options]
 */
export async function extractArticleText(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 12000;
  const userAgent = options.userAgent ?? USER_AGENT;

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,tr;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType && !contentType.includes('html') && !contentType.includes('xml')) {
      return null;
    }

    const html = await response.text();
    return extractFromHtml(html, response.url || url, options);
  } catch {
    return null;
  }
}

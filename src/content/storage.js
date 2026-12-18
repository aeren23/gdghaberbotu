import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/haber-botu.sqlite');

/**
 * SQLite veritabani katmani.
 * - seen_items: Son 14 gunde gonderilen haberlerin tekrari engellenir ve kategori rotasyonu izlenir.
 * - cached_items: "Yeniden yaz" (sameItemId) ozelligi icin aday ve makale metni saklanir.
 */
export class ContentStorage {
  /**
   * @param {string} [dbPath] ':memory:' (testler icin) veya dosya yolu
   */
  constructor(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.dbPath = dbPath;
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.#initSchema();
  }

  #initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS seen_items (
        url_hash TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        source TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'dev',
        published_at TEXT,
        sent_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_seen_items_sent_at
        ON seen_items (sent_at DESC);

      CREATE TABLE IF NOT EXISTS cached_items (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        source TEXT NOT NULL,
        category TEXT NOT NULL,
        published_at TEXT,
        snippet TEXT,
        article_text TEXT,
        cached_at TEXT NOT NULL
      );
    `);
  }

  /**
   * Son N gunde gonderilmis haberleri dondurur.
   * @param {number} [days=14]
   * @param {Date} [now=new Date()]
   * @returns {Array<{url_hash: string, title: string, source: string, category: string, published_at: string|null, sent_at: string}>}
   */
  getRecentSeenItems(days = 14, now = new Date()) {
    const cutoffIso = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
    const stmt = this.db.prepare(`
      SELECT url_hash, title, source, category, published_at, sent_at
      FROM seen_items
      WHERE sent_at >= ?
      ORDER BY sent_at DESC
    `);
    return stmt.all(cutoffIso);
  }

  /**
   * En son gonderilen haberin kategorisini dondurur (dunku kategori rotasyonu icin).
   * @returns {string|null}
   */
  getLastSentCategory() {
    const row = this.db
      .prepare(`
        SELECT category
        FROM seen_items
        ORDER BY sent_at DESC
        LIMIT 1
      `)
      .get();
    return row ? row.category : null;
  }

  /**
   * Haberi gonderildi olarak isaretler (tekrar gonderimi engellemek icin).
   * @param {{id?: string, url_hash?: string, title: string, source: string, category?: string, publishedAt?: string|null, published_at?: string|null, sentAt?: string}} item
   */
  markAsSent(item) {
    const urlHash = item.url_hash || item.id;
    if (!urlHash) {
      throw new Error('markAsSent icin id veya url_hash gereklidir.');
    }
    const sentAt = item.sentAt || new Date().toISOString();
    const publishedAt = item.published_at ?? item.publishedAt ?? null;
    const category = item.category || 'dev';

    this.db
      .prepare(`
        INSERT INTO seen_items (url_hash, title, source, category, published_at, sent_at)
        VALUES (@url_hash, @title, @source, @category, @published_at, @sent_at)
        ON CONFLICT(url_hash) DO UPDATE SET
          title = excluded.title,
          source = excluded.source,
          category = excluded.category,
          published_at = excluded.published_at,
          sent_at = excluded.sent_at
      `)
      .run({
        url_hash: urlHash,
        title: item.title,
        source: item.source,
        category,
        published_at: publishedAt,
        sent_at: sentAt,
      });
  }

  /**
   * Secilen haberi ve cikarilan makale metnini "Yeniden yaz" (sameItemId) icin onbellege kaydeder.
   * @param {{id: string, url: string, title: string, source: string, category: string, publishedAt?: string|null, snippet?: string, articleText?: string}} item
   */
  cacheItem(item) {
    this.db
      .prepare(`
        INSERT INTO cached_items (id, url, title, source, category, published_at, snippet, article_text, cached_at)
        VALUES (@id, @url, @title, @source, @category, @published_at, @snippet, @article_text, @cached_at)
        ON CONFLICT(id) DO UPDATE SET
          article_text = COALESCE(excluded.article_text, cached_items.article_text),
          cached_at = excluded.cached_at
      `)
      .run({
        id: item.id,
        url: item.url,
        title: item.title,
        source: item.source,
        category: item.category,
        published_at: item.publishedAt ?? null,
        snippet: item.snippet ?? '',
        article_text: item.articleText ?? null,
        cached_at: new Date().toISOString(),
      });
  }

  /**
   * sameItemId ile onbellekten aday bilgisini getirir.
   * @param {string} id
   */
  getCachedItem(id) {
    const row = this.db
      .prepare(`
        SELECT id, url, title, source, category, published_at AS publishedAt, snippet, article_text AS articleText
        FROM cached_items
        WHERE id = ?
      `)
      .get(id);
    return row ?? null;
  }

  /**
   * Eski onbellek kayitlarini temizler (varsayilan 7 gun).
   * @param {number} [days=7]
   */
  pruneCache(days = 7) {
    const cutoffIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    this.db.prepare('DELETE FROM cached_items WHERE cached_at < ?').run(cutoffIso);
  }

  close() {
    this.db.close();
  }
}

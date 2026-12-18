import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndRankCandidates,
  titleSimilarity,
  isTooSimilarToAny,
} from '../src/content/filter.js';
import { normalizeUrl, hashUrl } from '../src/content/rssCollector.js';

describe('URL normalizasyonu ve hash', () => {
  it('utm ve takip parametrelerini temizleyip ayni hash uretir', () => {
    const a = normalizeUrl('https://example.com/news/ai-model/?utm_source=rss&utm_medium=feed#top');
    const b = normalizeUrl('https://example.com/news/ai-model');
    assert.equal(a, b);
    assert.equal(hashUrl(a), hashUrl(b));
  });
});

describe('Baslik benzerligi (titleSimilarity)', () => {
  it('ayni haberi farkli kelimelerle yazan basliklari benzer bulur', () => {
    const sim = titleSimilarity(
      'Anthropic announces Claude Opus 6 with coding benchmark leap',
      'Anthropic announces Claude Opus 6 coding benchmark improvements',
    );
    assert.ok(sim >= 0.6, `Beklenen >= 0.6, gelen: ${sim}`);
  });

  it('farkli konulardaki basliklari ayirt eder', () => {
    const sim = titleSimilarity(
      'Anthropic announces Claude Opus 6',
      'Nintendo reveals Switch 2 battery specs',
    );
    assert.ok(sim < 0.2, `Beklenen < 0.2, gelen: ${sim}`);
  });

  it('isTooSimilarToAny esik kontrolunu yapar', () => {
    assert.equal(
      isTooSimilarToAny('GitHub Copilot adds multi-file agent mode', [
        'GitHub Copilot adds multi-file agent mode for developers',
      ]),
      true,
    );
  });
});

describe('Eleme ve kategori rotasyonu (filterAndRankCandidates)', () => {
  const now = new Date('2026-12-12T09:00:00Z');
  const hoursAgo = (h) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();

  it('36 saatten eski veya tarihi olmayan haberleri eler', () => {
    const items = [
      { id: '1', url: 'https://a.com/1', title: 'Fresh AI release', publishedAt: hoursAgo(5), source: 'S1', category: 'ai', weight: 1 },
      { id: '2', url: 'https://a.com/2', title: 'Old AI release', publishedAt: hoursAgo(40), source: 'S1', category: 'ai', weight: 1 },
      { id: '3', url: 'https://a.com/3', title: 'No date item', publishedAt: null, source: 'S1', category: 'dev', weight: 1 },
    ];

    const { candidates, stats } = filterAndRankCandidates(items, { now });
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].id, '1');
    assert.equal(stats.droppedOldOrNoDate, 2);
  });

  it('son 14 gunde gonderilen URL ve cok benzer basliklari eler', () => {
    const items = [
      { id: 'seen-hash', url: 'https://a.com/1', title: 'Brand new title', publishedAt: hoursAgo(2), source: 'S1', category: 'dev', weight: 1 },
      { id: 'new-hash', url: 'https://b.com/2', title: 'OpenAI launches GPT-5 developer preview', publishedAt: hoursAgo(3), source: 'S2', category: 'ai', weight: 1 },
      { id: 'ok-hash', url: 'https://c.com/3', title: 'Rust 2.0 compiler speeds up builds', publishedAt: hoursAgo(4), source: 'S3', category: 'dev', weight: 1 },
    ];

    const seenItems = [
      { url_hash: 'seen-hash', title: 'Something else entirely' },
      { url_hash: 'other-hash', title: 'OpenAI launches GPT-5 developer preview today' },
    ];

    const { candidates, stats } = filterAndRankCandidates(items, { now, seenItems });
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].id, 'ok-hash');
    assert.equal(stats.droppedSeenUrl, 1);
    assert.equal(stats.droppedSimilarSeenTitle, 1);
  });

  it('excludeIds listesini (Baska haber) ve ayni batch icindeki benzer basliklari eler', () => {
    const items = [
      { id: 'skip-me', url: 'https://a.com/1', title: 'Skipped story', publishedAt: hoursAgo(1), source: 'S1', category: 'dev', weight: 1.5 },
      { id: 'dup-1', url: 'https://a.com/2', title: 'Google releases Android 17 beta SDK', publishedAt: hoursAgo(2), source: 'S1', category: 'dev', weight: 1.2 },
      { id: 'dup-2', url: 'https://b.com/2', title: 'Google releases Android 17 beta SDK today', publishedAt: hoursAgo(3), source: 'S2', category: 'dev', weight: 0.9 },
    ];

    const { candidates, stats } = filterAndRankCandidates(items, {
      now,
      excludeIds: ['skip-me'],
    });
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].id, 'dup-1');
    assert.equal(stats.droppedExcluded, 1);
    assert.equal(stats.droppedBatchDuplicate, 1);
  });

  it('dunku kategoriye dusuk oncelik verir', () => {
    const items = [
      { id: 'ai-1', url: 'https://a.com/ai', title: 'AI update from yesterday category', publishedAt: hoursAgo(2), source: 'S1', category: 'ai', weight: 1.2 },
      { id: 'dev-1', url: 'https://a.com/dev', title: 'Dev update from fresh category', publishedAt: hoursAgo(6), source: 'S2', category: 'dev', weight: 1.0 },
    ];

    const { candidates } = filterAndRankCandidates(items, {
      now,
      lastCategory: 'ai',
    });

    assert.equal(candidates[0].id, 'dev-1');
    assert.ok(candidates[0].score > candidates[1].score);
  });

  it('en fazla 20 aday dondurur', () => {
    const items = Array.from({ length: 30 }, (_, idx) => ({
      id: `id-${idx}`,
      url: `https://example.com/${idx}`,
      title: `Vendor${idx} launches framework${idx} version${idx} benchmark${idx}`,
      publishedAt: hoursAgo(1),
      source: 'S1',
      category: 'dev',
      weight: 1,
    }));

    const { candidates } = filterAndRankCandidates(items, { now });
    assert.equal(candidates.length, 20);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateDraft, ContentStorage } from '../src/content/index.js';
import { extractFromHtml } from '../src/content/extractor.js';

describe('Makale cikarma (extractFromHtml)', () => {
  it('HTML sayfasindan ana makale metnini cikarir', () => {
    const paragraph =
      'Node.js 24 brings significant performance improvements to the V8 engine and built-in test runner. Developers can build faster services with less boilerplate and better native tooling across platforms. ';
    const html = `
      <!doctype html>
      <html>
        <head><title>Node.js 24 Released</title></head>
        <body>
          <nav>Home | About | Login</nav>
          <article>
            <h1>Node.js 24 Released</h1>
            <p>${paragraph.repeat(4)}</p>
          </article>
          <footer>Copyright 2026</footer>
        </body>
      </html>
    `;

    const extracted = extractFromHtml(html, 'https://example.com/node-24');
    assert.ok(extracted);
    assert.equal(extracted.title, 'Node.js 24 Released');
    assert.ok(extracted.text.includes('Node.js 24 brings significant performance improvements'));
  });
});

describe('Uctan uca icerik hatti (generateDraft + SQLite + retry + sameItemId)', () => {
  it('dogrulamadan gecmeyen ilk taslagi 1 kez yeniden yazdirir ve basarili taslagi SQLite a kaydeder', async () => {
    const storage = new ContentStorage(':memory:');
    const nowIso = new Date().toISOString();

    const mockItems = [
      {
        id: 'item-1',
        url: 'https://example.com/opus-6',
        title: 'Anthropic launches Opus 6',
        snippet: 'New coding model beats benchmarks by 40%.',
        publishedAt: nowIso,
        source: 'Test AI News',
        category: 'ai',
        weight: 1.2,
      },
      {
        id: 'item-2',
        url: 'https://example.com/node-24',
        title: 'Node 24 is out',
        snippet: 'Faster runtime.',
        publishedAt: nowIso,
        source: 'Test Dev News',
        category: 'dev',
        weight: 1.0,
      },
    ];

    let draftCalls = 0;
    const mockLlm = {
      async generateJson({ prompt }) {
        // Secim istemi
        if (prompt.includes('en ilginc olan en fazla 5 haberi')) {
          return {
            data: { ranked: [{ id: 'item-1', reason: 'Kodlama performansi yuksek' }] },
            usage: { promptTokens: 100, outputTokens: 20, totalTokens: 120 },
          };
        }
        // Yazim istemi
        draftCalls += 1;
        if (draftCalls === 1) {
          // Ilk deneme: uydurma sayi (%99) -> validator yakalamali ve retry tetiklemeli
          return {
            data: {
              title: 'Anthropic Opus 6 duyuruldu',
              summary: 'Yeni model kodlamada %99 daha hizli calisiyor.',
              question: 'Siz kullanir misiniz?',
              category: 'ai',
            },
            usage: { promptTokens: 200, outputTokens: 50, totalTokens: 250 },
          };
        }
        // Ikinci deneme (retry) veya rewrite: kaynak metne sadik (%40)
        const isRewrite = prompt.includes('YENIDEN YAZIM TALIMATI');
        return {
          data: {
            title: isRewrite ? 'Opus 6 kodlama testlerinde one cikti' : "Anthropic Opus 6'yı duyurdu",
            summary:
              'Yeni model kodlama testlerinde rakibini %40 geçiyor, ancak token maliyeti daha yüksek. Şimdilik API ve Pro planda.',
            question: isRewrite
              ? 'Pro planda deneyen oldu mu, fiyat farkına değer mi?'
              : 'Sizce bu fark daha yüksek maliyete değer mi, siz kullanır mısınız?',
            category: 'ai',
          },
          usage: { promptTokens: 210, outputTokens: 55, totalTokens: 265 },
        };
      },
    };

    const mockExtract = async () => ({
      title: 'Anthropic launches Opus 6',
      text: 'Anthropic announced Opus 6. In coding tests it beats its closest rival by 40%, though per-token cost is higher. Available on API and Pro plan.',
      excerpt: '',
      byline: null,
      length: 145,
    });

    try {
      const draft = await generateDraft({
        storage,
        llmProvider: mockLlm,
        collectFn: async () => ({ items: mockItems, errors: [] }),
        extractFn: mockExtract,
      });

      assert.equal(draftCalls, 2, 'Dogrulama hatasindan sonra 1 kez yeniden yazdirilmali');
      assert.equal(draft.id, 'item-1');
      assert.equal(draft.category, 'ai');
      assert.equal(draft.url, 'https://example.com/opus-6');
      assert.ok(draft.text.length <= 600);
      assert.ok(draft.text.includes('Detaylı bilgi için: https://example.com/opus-6'));
      assert.equal(storage.getLastSentCategory(), 'ai');

      // "Yeniden yaz" (sameItemId) akisini test et
      const rewritten = await generateDraft({
        sameItemId: 'item-1',
        storage,
        llmProvider: mockLlm,
        extractFn: mockExtract,
      });

      assert.equal(rewritten.id, 'item-1');
      assert.equal(rewritten.title, 'Opus 6 kodlama testlerinde one cikti');
      assert.ok(rewritten.question.endsWith('?'));
    } finally {
      storage.close();
    }
  });
});

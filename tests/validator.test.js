import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateDraft, extractNumbers } from '../src/content/validator.js';
import { formatDraftText } from '../src/content/formatter.js';

describe('Sayi cikarma ve dogrulayici (validateDraft)', () => {
  const sampleArticle = `
    Anthropic announced Opus 6 today. In internal coding benchmarks, the new model
    beats its closest rival by 40%, while per-token pricing is higher than before.
    The company also reported 3.5 billion monthly API requests and plans wider rollout in 2027.
    For now, access is limited to the API and Pro plan.
  `;

  function buildValidDraft(overrides = {}) {
    const base = {
      category: 'ai',
      title: "Anthropic Opus 6'yı duyurdu",
      summary:
        'Yeni model kodlama testlerinde en yakın rakibini %40 geçiyor ve aylık 3,5 milyar API isteğine ulaşmış, ama token maliyeti yüksek. Şimdilik API ve Pro planda.',
      question: 'Sizce bu fark daha yüksek maliyete değer mi, siz kullanır mısınız?',
      url: 'https://example.com/anthropic-opus-6',
      ...overrides,
    };
    return {
      ...base,
      text: overrides.text ?? formatDraftText(base),
    };
  }

  it('gecerli bir taslagi onaylar (%40 <-> 40% ve 3,5 milyar <-> 3.5 billion dahil)', () => {
    const draft = buildValidDraft();
    const res = validateDraft(draft, sampleArticle);
    assert.equal(res.valid, true, `Beklenmeyen hatalar: ${res.errors.join(', ')}`);
    assert.equal(res.missingNumbers.length, 0);
  });

  it('600 karakteri asan taslagi reddeder', () => {
    const longSummary = 'Yeni model kodlama testlerinde %40 daha hizli. '.repeat(15);
    const draft = buildValidDraft({ summary: longSummary });
    assert.ok(draft.text.length > 600);

    const res = validateDraft(draft, sampleArticle);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('600')));
  });

  it('soru isareti ile bitmeyen soruyu reddeder', () => {
    const draft = buildValidDraft({ question: 'Sizce bu fark maliyete deger mi.' });
    const res = validateDraft(draft, sampleArticle);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('?')));
  });

  it('makale metninde olmayan uydurma sayiyi yakalar (halusinasyon kontrolu)', () => {
    const draft = buildValidDraft({
      summary: 'Yeni model kodlama testlerinde %85 basari sagliyor ve 2029 yilinda ucretsiz olacak.',
    });
    const res = validateDraft(draft, sampleArticle);
    assert.equal(res.valid, false);
    assert.ok(res.missingNumbers.some((n) => n.includes('85')));
    assert.ok(res.missingNumbers.some((n) => n.includes('2029')));
  });

  it('ozet icinde LLM tarafindan eklenmis URL varsa reddeder', () => {
    const draft = buildValidDraft({
      summary: 'Yeni model %40 daha hizli, detaylar https://fake.link adresinde.',
    });
    const res = validateDraft(draft, sampleArticle);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('URL')));
  });

  it('extractNumbers Turkce ve Ingilizce sayi formatlarini dogru cozumler', () => {
    const nums = extractNumbers('%40 artis, 1.200 kullanici, 3,5 milyar istek');
    const flatValues = nums.flatMap((n) => n.values);
    assert.ok(flatValues.includes(40));
    assert.ok(flatValues.includes(1200));
    assert.ok(flatValues.includes(3.5));
    assert.ok(flatValues.includes(3_500_000_000));
  });
});

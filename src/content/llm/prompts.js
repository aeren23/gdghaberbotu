export const SELECTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    ranked: {
      type: 'ARRAY',
      description: 'En ilginc haberden baslayarak sirali en fazla 5 aday',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING', description: 'Secilen adayin tam id degeri' },
          reason: { type: 'STRING', description: 'Secim gerekcesi (kisa Turkce)' },
        },
        required: ['id', 'reason'],
      },
    },
  },
  required: ['ranked'],
};

export const DRAFT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: {
      type: 'STRING',
      description: 'Kisa, net Turkce baslik. Emoji ve yildiz (*) icermemeli.',
    },
    summary: {
      type: 'STRING',
      description: '1-2 cumlelik, yalnizca kaynak metne dayanan ozet. Clickbait yok.',
    },
    question: {
      type: 'STRING',
      description: 'Topluluga yonelik, cevaplanabilir, ? ile biten tek soru.',
    },
    category: {
      type: 'STRING',
      enum: ['ai', 'dev', 'gaming', 'career'],
      description: 'Haberin kategorisi',
    },
  },
  required: ['title', 'summary', 'question', 'category'],
};

/**
 * 1. LLM Istemi: En fazla 20 aday icinden ogrenciler icin en ilginc 5 haberi siralar.
 * @param {{candidates: Array, lastCategory?: string|null}} params
 */
export function buildSelectionPrompt({ candidates, lastCategory = null }) {
  const systemInstruction = [
    'Sen bir universite teknoloji toplulugu (GDG on Campus) icin gunluk teknoloji haberi secen editorsun.',
    'Amacin yazilim, yapay zeka, oyun/teknoloji veya kariyer alaninda ogrenciler ve gelistiriciler icin gercekten ilginc, somut ve tartisilabilir haberleri secmektir.',
    'KESIN DISLAMA KURALLARI: Siyaset, din, siddet, savas, magazin, clickbait veya teknik icerigi olmayan salt borsa/hisse dedikodularini KESINLIKLE secme.',
    'Sadece sana verilen listedeki id degerlerini kullan.',
  ].join('\n');

  const compactCandidates = candidates.map((c) => ({
    id: c.id,
    category: c.category,
    source: c.source,
    title: c.title,
    snippet: c.snippet || '',
  }));

  const categoryNote = lastCategory
    ? `Not: Dun "${lastCategory}" kategorisinden haber paylasildi. Cok olaganustu bir gelisme yoksa bugun farkli bir kategoriyi one cikar.`
    : 'Not: Dunku kategori kisiti yok.';

  const prompt = [
    categoryNote,
    'Asagidaki adaylar arasindan ogrenciler icin en ilginc olan en fazla 5 haberi en iyiden baslayarak sirala ve her biri icin kisa Turkce gerekce yaz.',
    '',
    JSON.stringify(compactCandidates, null, 2),
  ].join('\n');

  return { systemInstruction, prompt, responseSchema: SELECTION_SCHEMA };
}

/**
 * 2. LLM Istemi: Verilen makale metninden kisa Turkce taslak uretir.
 * @param {{articleText: string, articleTitle: string, source: string, category: string, urlLength: number, isRewrite?: boolean, retryErrors?: string[]}} params
 */
export function buildDraftPrompt({
  articleText,
  articleTitle,
  source,
  category,
  urlLength,
  isRewrite = false,
  retryErrors = [],
}) {
  // Sabit sablon parcalari (~60 karakter + URL uzunlugu) dusuldukten sonra metin icin kalan hedef butce
  const maxBodyBudget = Math.max(240, 600 - urlLength - 65);

  const systemInstruction = [
    'Sen GDG on Campus toplulugu icin kisa, samimi ve bilgilendirici Turkce teknoloji haberi taslaklari yazan bir editorsun.',
    'KESIN HALUSINASYON KURALI:',
    '- Yalnizca sana verilen makale metnindeki bilgilere dayan.',
    '- Makale metninde gecmeyen HICBIR sayi, yuzde, tarih, fiyat, kisi/urun adi veya iddia EKLEME.',
    '- Bilgin yoksa tahmin etme; sadece metinde ne yaziyorsa onu ozetle.',
    '',
    'FORMAT VE USLUP KURALLARI:',
    '- Samimi, akici, bilgilendirici Turkce kullan; clickbait ve abarti yok.',
    '- Link yazma (linki uygulama kendi ekleyecek).',
    '- title: 1 kisa satir (max ~75 karakter), basina emoji veya yildiz (*) koyma.',
    '- summary: 1-2 cumle. Ne degisti/one cikan fark nedir, varsa artisi ve eksisi nedir?',
    '- question: Topluluga yonelik, cevaplanabilir, ? ile biten tek soru (ornegin "Sizce ... deger mi, kullanir misiniz?").',
    `- title + summary + question toplam uzunlugu ${maxBodyBudget} karakteri ASLA GECMEMELI (nihai mesaj 600 karakter sinirina sigmali).`,
    '- category degeri yalnizca "ai", "dev", "gaming" veya "career" olabilir.',
  ].join('\n');

  const extraDirectives = [];
  if (isRewrite) {
    extraDirectives.push(
      'YENIDEN YAZIM TALIMATI: Bu haber icin daha once bir taslak uretildi. Ayni kaynak metne sadik kalarak farkli bir bakis acisi, farkli bir cumle kurgusu ve farkli bir tartisma sorusu ile yeniden yaz.',
    );
  }
  if (retryErrors.length > 0) {
    extraDirectives.push(
      `ONCEKI DENEME DOGRULAMADAN GECMEDI. Su hatalari kesinlikle duzelt:\n- ${retryErrors.join('\n- ')}`,
    );
  }

  const prompt = [
    `Kaynak: ${source}`,
    `Onerilen kategori: ${category}`,
    `Orijinal baslik: ${articleTitle}`,
    ...extraDirectives,
    '',
    '=== MAKALE METNI BASLANGICI ===',
    articleText,
    '=== MAKALE METNI SONU ===',
  ].join('\n');

  return { systemInstruction, prompt, responseSchema: DRAFT_SCHEMA };
}

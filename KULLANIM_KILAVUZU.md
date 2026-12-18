# GDG Haber Botu (İçerik Hattı — Kişi A) Kullanım ve Özelleştirme Kılavuzu

Bu kılavuz; **GDG Haber Botu**'nun RSS tabanlı içerik hattını nasıl test edebileceğini, nasıl çalıştırabileceğini ve hangi dosyadan hangi içeriği/kuralı değiştirebileceğini adım adım açıklar.

---

## 1. Hızlı Başlangıç ve Kurulum

### Gereksinimler
- **Node.js 24+** (`node -v` komutu ile kontrol edebilirsin)
- **Ücretsiz Gemini API Anahtarı** (yalnızca gerçek LLM taslağı üretirken gerekir; birim testleri ve RSS kontrolü için anahtar gerekmez)

### Bağımlılıkları Yükleme
Proje klasöründe (`gdghaberbotu`) terminali aç ve bağımlılıkları yükle:

```powershell
# Windows PowerShell'de npm script izni engellenirse npm.cmd kullan:
npm.cmd install
```

### Ortam Değişkenlerini (`.env`) Hazırlama
1. Proje kökündeki `.env.example` dosyasını kopyalayıp `.env` adıyla yeni bir dosya oluştur:
   ```powershell
   Copy-Item .env.example .env
   ```
2. [Google AI Studio](https://aistudio.google.com/apikey) üzerinden ücretsiz bir **Gemini API Anahtarı** oluştur.
3. `.env` dosyasını açıp anahtarını yapıştır:
   ```env
   GEMINI_API_KEY=AIza...buraya_kendi_anahtarini_yaz...
   GEMINI_MODEL=gemini-2.5-flash
   LLM_PROVIDER=gemini
   DB_PATH=./data/haber-botu.sqlite
   ```

> **Güvenlik Notu:** `.env` dosyası yalnızca senin bilgisayarında ve sunucuda kalmalıdır; GitHub deposuna kesinlikle gönderilmemelidir.

---

## 2. Botu Nasıl Deneyebilir ve Çalıştırabilirsin?

Botu **4 farklı seviyede** adım adım deneyebilirsin. İlk iki adım API anahtarı gerektirmez.

### A. Birim Testlerini Çalıştırma (Çevrimdışı, API Anahtarı Gerekmez)
Eleme, 36 saat / 14 gün tekrar kontrolü, kategori rotasyonu, 600 karakter sınırı, sayı halüsinasyon kontrolü, HTML makale çıkarımı ve yeniden yazdırma (retry) döngüsünün tamamını test eder:

```powershell
node --test tests/filter.test.js tests/validator.test.js tests/pipeline.test.js
```
*(veya `npm.cmd test`)*

Tüm testler yeşil (`pass 17, fail 0`) dönüyorsa içerik hattı mantığı sorunsuz çalışıyor demektir.

---

### B. RSS Kaynaklarını Canlı Test Etme (API Anahtarı Gerekmez)
`data/sources.json` içindeki tüm RSS adreslerine tek tek bağlanır; hangilerinin çalıştığını, kaç haber döndürdüğünü, son haber tarihini ve örnek başlığı listeler:

```powershell
node scripts/check-sources.js
```
*(veya `npm.cmd run check-sources`)*

- `[OK]` yazan kaynaklar aktif ve kullanılabilir durumdadır.
- `[FAIL]` yazan bir kaynak görürsen URL değişmiş veya erişilemiyor demektir; o kaynağı `data/sources.json` dosyasından çıkarabilir veya güncelleyebilirsin.

---

### C. Tek Bir Haber Taslağı Üretme (Gerçek LLM Denemesi)

#### 1) Veritabanına Kaydetmeden Deneme (`--dry-run`)
Aynı gün içinde defalarca test etmek istediğinde önerilen komuttur. Haberi `seen_items` tablosuna "gönderildi" olarak işlemez:

```powershell
node --env-file-if-exists=.env scripts/run-draft.js --dry-run
```

#### 2) Gerçek Çalışma (Veritabanına Kaydederek)
Sabah 09:00 cron çalışmasını birebir simüle eder; üretilen haberi SQLite veritabanına (`seen_items`) kaydeder ve 14 gün boyunca tekrar seçilmesini engeller:

```powershell
node --env-file-if-exists=.env scripts/run-draft.js
```

Çıktıda hem nihai Telegram/WhatsApp taslağını hem de karakter sayısını, kategorisini, kaynağını ve haberin `ID` değerini görürsün:
```text
================ URETILEN TASLAK ================

🤖 *Anthropic Opus 6'yı duyurdu*
Yeni model kodlama testlerinde en yakın rakibini %40 geçiyor, ama token başına maliyeti öncekinden yüksek. Şimdilik API ve Pro planda.
🔗 Detaylı bilgi için: https://...
💬 Sizce bu fark daha yüksek maliyete değer mi, siz kullanır mısınız?

=================================================
Karakter: 274/600 | Kategori: ai | Kaynak: OpenAI News | ID: 9f8a...
```

#### 3) "Yeniden Yaz" Özelliğini Deneme (`--same=<ID>`)
Bir önceki çalıştırmada terminalde görünen `ID` değerini vererek aynı haberi farklı bir üslup ve tartışma sorusuyla yeniden yazdırabilirsin:

```powershell
node --env-file-if-exists=.env scripts/run-draft.js --same=<HABER_ID> --dry-run
```

---

### D. 10 Gerçek Örnek Taslak Üretme (`samples/` Klasörü)
Kabul kriterindeki *"ekip 10 örnek taslağın en az 8'ini paylaşılabilir buluyor"* maddesini doğrulamak için gerçek RSS haberlerinden otomatik olarak `samples/` klasörüne Markdown dosyaları üretir:

```powershell
# 10 örnek taslak üretir (sayıyı 3 veya 5 yaparak hızlı deneme yapabilirsin)
node --env-file-if-exists=.env scripts/generate-samples.js 10
```

Üretilen dosyalar `samples/sample-01-ai.md`, `samples/sample-02-dev.md` şeklinde kaydedilir.

---

### E. Kişi B ile Entegrasyon (Kod İçinden Çağırma)
Dağıtım katmanı (Telegram botu / cron / e-posta) içerik hattını `src/content/index.js` üzerinden tek bir fonksiyonla çağırır:

```javascript
import { generateDraft, markDraftAsSent } from './src/content/index.js';

// 1) Normal sabah taslağı (cron veya /taslak komutu)
const draft = await generateDraft({
  onMetrics: (m) => console.log('Token ve metrikler:', m),
});

// 2) "Başka haber" butonu (önceki haberleri atla)
const anotherDraft = await generateDraft({
  excludeIds: [draft.id],
});

// 3) "Yeniden yaz" butonu (aynı haberi farklı üslupla yaz)
const rewrittenDraft = await generateDraft({
  sameItemId: draft.id,
});

// 4) "Paylaşıldı" butonu (isteğe bağlı manuel kayıt)
markDraftAsSent(draft);
```

**Dönen `Draft` Nesnesi Yapısı:**
| Alan | Tip | Açıklama |
| :--- | :--- | :--- |
| `id` | `string` | Normalize edilmiş URL'nin SHA-256 hash'i |
| `category` | `'ai' \| 'dev' \| 'gaming' \| 'career'` | Haber kategorisi |
| `title` | `string` | Temizlenmiş Türkçe başlık |
| `summary` | `string` | Yalnızca kaynak metne dayanan 1–2 cümlelik özet |
| `question` | `string` | `?` ile biten topluluk tartışma sorusu |
| `url` | `string` | Haberin gerçek kaynak bağlantısı (kod ekler) |
| `source` | `string` | Kaynak adı (`sources.json`'daki `name`) |
| `text` | `string` | Telegram / WhatsApp'a hazır, ≤ 600 karakterlik nihai mesaj |

---

## 3. Neredeki İçerikleri Nasıl Değiştirebilirsin?

### Hızlı Referans Tablosu

| Neyi Değiştirmek İstiyorsun? | Dosya Yolu | İlgili Bölüm / Değişken |
| :--- | :--- | :--- |
| RSS kaynaklarını ekle / çıkar / ağırlık ayarla | `data/sources.json` | JSON dizisi (`name`, `url`, `category`, `weight`) |
| API anahtarı, Gemini modeli, DB yolu | `.env` | `GEMINI_API_KEY`, `GEMINI_MODEL`, `DB_PATH` |
| Haber seçim kriterleri ve yasaklı konular | `src/content/llm/prompts.js` | `buildSelectionPrompt()` |
| Yazım üslubu, ton, halüsinasyon talimatı | `src/content/llm/prompts.js` | `buildDraftPrompt()` |
| Mesaj şablonu, link metni ve emojiler | `src/content/formatter.js` | `CATEGORY_EMOJI`, `formatDraftText()` |
| 36 saat penceresi, benzerlik eşiği, kategori rotasyonu | `src/content/filter.js` | `DEFAULT_WINDOW_HOURS`, `LAST_CATEGORY_PENALTY` vb. |
| 600 karakter limiti ve doğrulama kuralları | `src/content/validator.js` | `MAX_DRAFT_LENGTH`, `validateDraft()` |
| Makale metni min/max karakter ve User-Agent | `src/content/extractor.js`, `src/content/rssCollector.js` | `DEFAULT_MIN_ARTICLE_CHARS`, `USER_AGENT` |
| Claude veya başka LLM sağlayıcısı ekleme | `src/content/llm/provider.js` | `createLLMProvider()` |
| Gönderilmiş haber geçmişini (14 gün) sıfırlama | `data/haber-botu.sqlite` | SQLite veritabanı dosyası |

---

### Detaylı Özelleştirme Rehberi

#### 1. RSS Kaynaklarını Değiştirme — `data/sources.json`
Kod değişikliği yapmadan yeni kaynak ekleyebilir veya mevcut kaynakları çıkarabilirsin. Her kaynak 4 alandan oluşur:

```json
{
  "name": "Webrazzi",
  "url": "https://webrazzi.com/feed/",
  "category": "dev",
  "weight": 1.0
}
```

- **`category`**: Sadece `ai`, `dev`, `gaming`, `career` değerlerinden biri olmalıdır.
- **`weight`**: Kaynağın öncelik çarpanıdır (varsayılan `1.0`). Daha kaliteli bulduğun kaynakları `1.2`, daha genel kaynakları `0.85` yapabilirsin.
- **Önemli:** Değişiklik yaptıktan sonra mutlaka `node scripts/check-sources.js` çalıştırıp kaynağın `[OK]` döndürdüğünü ve **tarih bilgisinin** (`son: 2026-...`) geldiğini doğrula. Tarihi olmayan RSS beslemeleri 36 saat filtresinde elenir.

---

#### 2. Yazım Üslubunu ve Seçim Kurallarını Değiştirme — `src/content/llm/prompts.js`
Botun haberleri nasıl seçtiği ve Türkçe metni nasıl yazdığı tamamen bu dosyadaki iki fonksiyonda tanımlıdır:

- **`buildSelectionPrompt()` (1. LLM İstemi — Seçim):**
  - Hedef kitleyi (ör. *"üniversite öğrencileri ve yazılımcılar"*),
  - Dışlanacak konuları (*siyaset, din, şiddet, savaş, magazin, clickbait*),
  - Dünkü kategoriden kaçınma talimatını buradan değiştirebilirsin.
- **`buildDraftPrompt()` (2. LLM İstemi — Yazım):**
  - Samimiyet düzeyini, özetin cümle sayısını, soru tarzını ve halüsinasyon engelini buradan güncelleyebilirsin.
  - *"Daha teknik olsun"* veya *"başlangıç seviyesine uygun, sade dille yazsın"* gibi ek kuralları `systemInstruction` dizisine satır olarak eklemen yeterlidir.

---

#### 3. Mesaj Formatını ve Emojileri Değiştirme — `src/content/formatter.js`
Taslağın görünümünü değiştirmek için:
- **Kategori emojileri** `CATEGORY_EMOJI` nesnesindedir:
  ```javascript
  export const CATEGORY_EMOJI = {
    ai: '🤖',
    dev: '💻',
    gaming: '🎮',
    career: '🎓',
  };
  ```
- **Satır düzeni ve sabit etiketler** `formatDraftText()` içindedir (`🔗 Detaylı bilgi için:` veya `💬` ifadelerini buradan değiştirebilirsin).
  > **Dikkat:** `Detaylı bilgi için:` metnini değiştirirsen, `src/content/validator.js` içindeki link kontrol satırını da aynı metinle güncellemelisin.

---

#### 4. Eleme ve Kategori Rotasyonunu Değiştirme — `src/content/filter.js`
Dosyanın en üstündeki sabitlerden eleme hassasiyetini ayarlayabilirsin:
- `DEFAULT_WINDOW_HOURS = 36` → Kaç saatlik haberlerin dikkate alınacağı (hafta sonu haber azsa `48` yapılabilir).
- `DEFAULT_MAX_CANDIDATES = 20` → LLM seçimine gönderilecek maksimum aday sayısı.
- `DEFAULT_SIMILARITY_THRESHOLD = 0.6` → Benzer başlık eleme eşiği (`0.5` daha katı, `0.75` daha esnek).
- `LAST_CATEGORY_PENALTY = 0.4` → Dün paylaşılan kategorinin puan çarpanı (düşürdükçe ertesi gün farklı kategori çıkma olasılığı artar).
- `STOPWORDS` → Başlık benzerliği hesabında yok sayılacak Türkçe/İngilizce dolgu kelimeleri.

---

#### 5. Doğrulama Kurallarını Değiştirme — `src/content/validator.js`
- `MAX_DRAFT_LENGTH = 600` → Maksimum mesaj karakter sınırı.
- `validateDraft()` içinde:
  - Karakter sınırı kontrolü,
  - Sorunun `?` ile bitip bitmediği,
  - Özette LLM'in uydurduğu URL olup olmadığı,
  - Başlık ve özette geçen her sayının (`%40`, `3,5 milyar`, `2027` vb.) kaynak makalede bulunup bulunmadığı denetlenir.

---

#### 6. Makale Çıkarma, Zaman Aşımı ve User-Agent — `extractor.js` & `rssCollector.js`
- `src/content/extractor.js`:
  - `DEFAULT_MIN_ARTICLE_CHARS = 350` → Bundan kısa dönen sayfalar (paywall / JS engeli) geçersiz sayılır ve sıradaki adaya geçilir.
  - `DEFAULT_MAX_ARTICLE_CHARS = 12000` → Çok uzun makaleler LLM token tasarrufu için bu sınırdan kırpılır.
- `src/content/rssCollector.js`:
  - `USER_AGENT` → Haber sitelerine gönderilen bot kimliği (`GDGPauHaberBot/1.0 (+https://github.com/gdgocpau)`).
  - `TRACKING_PARAMS` → URL'den temizlenecek takip parametreleri (`utm_*`, `fbclid`, `gclid` vb.).

---

#### 7. LLM Modelini veya Sağlayıcıyı Değiştirme — `.env` & `src/content/llm/`
- **Farklı bir Gemini modeline geçmek için:** `.env` içindeki `GEMINI_MODEL` değerini değiştir (ör. `gemini-2.5-flash` veya `gemini-2.5-flash-lite`). Kod değiştirmek gerekmez.
- **Claude'a geçmek için:**
  1. `src/content/llm/claude.js` dosyasında `generateJson({ systemInstruction, prompt, responseSchema, temperature })` metodunu uygulayan bir sınıf yaz.
  2. `src/content/llm/provider.js` içindeki `createLLMProvider()` fonksiyonuna bağla.
  3. `.env` dosyasında `LLM_PROVIDER=claude` yap.

---

#### 8. SQLite Geçmişini Sıfırlama — `data/haber-botu.sqlite`
Denemeler sırasında tüm güncel haberler `seen_items` tablosuna kaydedildiyse ve temiz bir başlangıç yapmak istiyorsan veritabanı dosyalarını silmen yeterlidir (bir sonraki çalışmada tablolar otomatik yeniden oluşturulur):

```powershell
Remove-Item data\haber-botu.sqlite* -ErrorAction SilentlyContinue
```

---

## 4. İçerik Hattının Çalışma Akışı (Özet)

```text
[1. Topla]       data/sources.json -> rssCollector.js (paralel RSS çekimi, URL temizleme)
      │
      ▼
[2. Ele]         storage.js + filter.js (son 36 saat, 14 gün tekrar engeli,
      │          benzer başlık elemesi, dünkü kategoriye düşük öncelik, maks 20 aday)
      ▼
[3. Seç]         prompts.js + gemini.js (öğrenciler için en ilginç 5 adayı sırala;
      │          siyaset/din/şiddet/clickbait dışla)
      ▼
[4. Metni Çek]   extractor.js (@mozilla/readability + jsdom; paywall varsa sıradaki aday)
      │
      ▼
[5. Yaz]         prompts.js + formatter.js (sadece metne dayalı Türkçe özet + şablon)
      │
      ▼
[6. Doğrula]     validator.js (<= 600 karakter, ? kontrolü, sayı halüsinasyon kilidi)
      │          └─ Başarısızsa 1 kez yeniden yazdır; yine geçmezse sıradaki adaya geç
      ▼
[Çıktı: Draft]   SQLite seen_items + cached_items kaydı -> Kişi B (Telegram / E-posta)
```

---

## 5. Sık Karşılaşılan Sorunlar ve Çözümleri

| Sorun / Hata Mesajı | Nedeni | Çözümü |
| :--- | :--- | :--- |
| `npm.ps1 cannot be loaded because running scripts is disabled` | Windows PowerShell güvenlik politikası `npm.ps1`'i engelliyor | Komutları `npm.cmd ...` veya doğrudan `node ...` şeklinde çalıştır. |
| `GEMINI_API_KEY ortam degiskeni tanimli degil` | `.env` dosyası yok veya komut `--env-file-if-exists=.env` olmadan çalıştırıldı | `.env.example` dosyasını `.env` olarak kopyalayıp anahtarı ekle; `node --env-file-if-exists=.env ...` kullan. |
| `Eleme sonrasinda uygun yeni haber adayi kalmadi` | Son 36 saatteki tüm haberler daha önce gönderilmiş veya `excludeIds` içinde | Test ortamındaysan `data/haber-botu.sqlite` dosyasını sil veya `--dry-run` ile dene. |
| `429 Too Many Requests` / Gemini kota hatası | Ücretsiz katman dakika başı istek limitine ulaşıldı | 1 dakika bekleyip tekrar dene; `generate-samples.js` çalıştırırken daha küçük sayı (ör. `3` veya `5`) kullan. |
| Bazı RSS kaynakları `check-sources.js`'de `[FAIL]` veriyor | Hedef site geçici kapalı veya RSS adresi değişmiş | Tek kaynağın bozulması botu çökertmez; kalıcıysa o kaydı `data/sources.json`'dan çıkar. |

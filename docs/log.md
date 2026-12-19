# Çalışma günlüğü

Yalnızca sona ekle. Biçim: `## YYYY-MM-DD — kısa başlık`, altında ne yapıldı / neden / dikkat.

---

## 2026-12-18 — Planlama ve A'nın kodunun incelenmesi

**Ne yapıldı**
- Kişi A'nın `main`'deki içerik hattı incelendi. `npm test` → 17/17 geçti.
- Sözleşme gerçek koda göre `docs/spec.md` dosyasına yazıldı.
- Mimari (`docs/architecture.md`), kararlar (ADR-001…010) ve faz planı (`docs/plan.md`) oluşturuldu.

**İncelemede çıkanlar**
- `Draft.id` 64 karakterlik SHA-256 hex. Telegram `callback_data` 64 byte sınırına sığmıyor → ADR-003 (kısa sayısal anahtar).
- `Draft.text` makale metni değil, WhatsApp biçimindeki nihai mesaj. Telegram önizlemesi alanlardan ayrıca üretilecek (ADR-001, ADR-002).
- Haber üretildiği anda `seen_items`'a yazılıyor → ADR-008 ile kabul edildi.
- Varsayılan `DB_PATH` `data/` içinde, orada `sources.json` da var → volume çakışması riski, ADR-009.
- `samples/` klasörü repoda yok; A'ya iletildi.

**Sıradaki:** F0.

---

## 2026-12-19 — Mimari review (geliştirme öncesi)

**Ne yapıldı**
- Paket koda karşı yeniden gözden geçirildi. F0–F1 için yeterliydi; F2 öncesi boşluklar kapatıldı.
- İlk tasarımdaki hata düzeltildi: 90 sn'de kesip sonucu yok saymak, `seen_items`'a yazılmış haberi sessizce yakıyordu → ADR-011.
- Kişi B ile birlikte karar verildi: ADR-011 (yavaş üretim), ADR-012 (e-posta yalnızca sabah), ADR-013 (telafi + tek tekrar), ADR-014 (günde bir haber).
- Ek düzeltmeler: chatId tek kaynak env (ADR-010 güncellendi), ADR-015 (interrupted runs), ADR-016 (hata eşleme tablosu, spec §2).
- Plan: F2 → F2a + F2b. F1'e `errors.js` eklendi. BotFather "Allow Groups" kapatma adımı README görevine eklendi.
- Akış Whiteboard'a çizildi: https://claude.ai/artifact/GJ6yt8EkBAET1asFAvTEsm

**Sıradaki:** F0.

---

## 2026-12-19 — Paket eksiği giderildi

- Paketin repo adresini içermediği fark edildi. `AGENTS.md` içine "Repo ve kurulum" bölümü (adres, `git pull` uyarısı, klon/branch/test komutları) ve `state.md` içine "Repo" bölümü eklendi.
- Repo erişimi (yazma izni mi, fork mu) açık soru olarak kaydedildi.

---

## 2026-12-19 — F0 Hazırlık ve iskelet

**Ne yapıldı**
- `toprakkilic/gdghaberbotu` (`main`, `1540f4c`) `C:\Users\alihe\gdghaberbotu` konumuna klonlandı, `feature/haber-botu-dagitim` dalı açıldı.
- Tasarım paketi kopyalandı ve commit edildi (`3802f20`).
- `grammy@1.48.0` ve `node-cron@4.6.0` kuruldu. Node v22.20.0 üzerinde `npm ci` ve `npm test` (17/17) sorunsuz geçti.
- `package.json` (`start`, `dev`), `.env.example`, `.gitignore` (`storage/`), `config.json`, `src/config/index.js`, `src/services/logger.js`, `src/bot/createBot.js`, `src/index.js`, `tests/config.test.js` eklendi.
- A'nın kodu incelendiğinde bulunan `markDraftAsSent` sorunu için **ADR-017** yazıldı; ADR-008 güncellendi, ADR-011'e `late` notu eklendi, `spec.md` §2 tablosu güncellendi.

**Dikkat**
- Yerel Node sürümü `v22.20.0` (`EBADENGINE` uyarısı normal); `Dockerfile` Node 24 kalacak.
- Docker 28.1.1 yüklü.
- Canlı `/id` denemesi token/.env hazır olunca kullanıcı tarafından yapılacak.

**Sıradaki:** F1.

---

## 2026-12-19 — F1 Render, botStorage, errors ve time

**Ne yapıldı**
- `src/services/time.js`: `Intl.DateTimeFormat('en-CA', ...)` (`formatToParts`, `hourCycle: 'h23'`) ile `getLocalDay` (`YYYY-MM-DD`) ve `getLocalTime` (`HH:MM`) yardımcıları yazıldı.
- `src/services/botStorage.js`: `BotStorage` sınıfı ve `createBotStorage` factory'si eklendi (`better-sqlite3`, ayrı bağlantı, `journal_mode = WAL`, `busy_timeout = 5000`, `:memory:` dışında üst klasör oluşturma). `drafts`/`runs` şeması ve indeksleri (`docs/architecture.md` §3) kuruldu; `saveDraft`, `getDraft` (`draft` alanı JSON parse edilmiş), `attachMessage`, `setStatus`, `pendingForDay` (`pending` ve `late` dahil, ADR-011), `chain` (döngü korumalı benzersiz `draft_id` zinciri), `startRun`, `finishRun`, `lastRun`, `hasMorningRun` (saat dilimi sınırına duyarlı), `markInterruptedRuns` (ADR-015) ve `close` uygulandı.
- `src/services/render.js`: `escapeHtml`, `renderTelegramHtml` (`CATEGORY_EMOJI` doğrudan `../content/formatter.js`'den, önizleme alanlardan ayrı, `<pre>` içinde ham `draft.text`, `sharedBy`/`sharedAt`/`closedNote`/`lateNote`/`slowNotice` destekli), `buildWhatsAppLink` ve `renderEmail` yazıldı.
- `src/services/errors.js`: `BusyError`, `HardTimeoutError` ve `classifyError` (`docs/spec.md` §2 tablosundaki tüm satırlar, küçük harf eşleme, `status`, `code`, `cause.code`, `dogrulamadan gecemedi` desteği) eklendi.
- Birim testler eklendi: `tests/time.test.js`, `tests/render.test.js`, `tests/botStorage.test.js`, `tests/errors.test.js`. `npm test` → 40/40 geçti (A'nın 17 + F0'ın 6 + F1'in 17 testi).

**Dikkat**
- `src/content/` klasörüne dokunulmadı.
- `getLocalTime` içinde gece yarısının `24:00` dönmemesi için `hourCycle: 'h23'` kullanıldı.
- `hasMorningRun`, UTC gün dönümü farkını kaçırmamak için ±1 günlük pencere sorgulayıp `getLocalDay` ile yerel güne göre filtreliyor.

**Sıradaki:** F2a.

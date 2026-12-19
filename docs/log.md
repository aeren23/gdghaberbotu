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

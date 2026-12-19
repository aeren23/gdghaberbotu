# Durum

**Son güncelleme:** 2026-12-19
**Çalışma dalı:** `feature/haber-botu-dagitim` (henüz açılmadı)
**Sıradaki faz:** F0 — Hazırlık ve iskelet
**Akış şeması (Whiteboard):** https://claude.ai/artifact/GJ6yt8EkBAET1asFAvTEsm

## Repo

- Kişi A'nın reposu: https://github.com/toprakkilic/gdghaberbotu (`main`, commit `1540f4c` "init" — 18 Aralık 2026'da incelendi).
- Kişi B'nin dalı: `feature/haber-botu-dagitim` (henüz açılmadı).
- Yazma erişimi / fork durumu: **belirsiz** (aşağıdaki açık sorulara bak).
- Not: Repo kökünde `README.md` yalnızca başlık içeriyor; F6'da gerçek README yazılacak.

## Mevcut durum

### Kişi A — içerik hattı: tamamlandı (`main`, commit `1540f4c init`)
- `generateDraft` sözleşmeye uygun: `excludeIds`, `sameItemId`, `onMetrics` (token dahil) var.
- `markDraftAsSent` yardımcı fonksiyonu var.
- 17 birim testi geçiyor (`npm test`, API anahtarı gerekmez).
- `KULLANIM_KILAVUZU.md` mevcut. Entegrasyon örneği §2.E'de.
- Eksik: `samples/` klasörü repoda yok (10 örnek taslak kabul kriteri). Script hazır: `npm run generate-samples`.
- Not: A'nın işi feature dalında değil, doğrudan `main`'de. B'nin dalı `main`'den açıldığında A'nın kodu zaten içinde olacak; mock'a gerek yok.

### Kişi B — dağıtım: başlamadı

| Faz | Durum |
|---|---|
| F0 Hazırlık ve iskelet | ⬜ |
| F1 Render ve bot storage | ⬜ |
| F2a draftService ve kanallar | ⬜ |
| F2b Telegram kanalı, yetki, /taslak | ⬜ |
| F3 Callback'ler | ⬜ |
| F4 Zamanlama, /durum, hata bildirimi | ⬜ |
| F5 E-posta kanalı | ⬜ |
| F6 Docker, compose, README | ⬜ |
| F7 Uçtan uca deneme ve teslim | ⬜ |

## Hazır olanlar / kararlaşanlar

- Telegram test grubunu Kişi B kendisi kuracak (test botu ayrı token).
- Gemini: şimdilik kişisel ücretsiz anahtar. Hangi ortak hesaptan alınacağı sonra netleşecek.
- Sunucu erişimi Kişi B'ye verilecek.

## 2026-12-19 mimari review'unda alınan kararlar

- Yavaş üretimde sonuç çöpe atılmaz: 45 sn ara durum, 3 dk sert sınır, geç sonuç yine teslim (ADR-011).
- E-posta yalnızca sabah taslağını alır (ADR-012).
- Kaçırılan sabah 12:00'ye kadar telafi edilir; cron geçici hatada 1 kez tekrar dener (ADR-013).
- Bir taslak paylaşılınca aynı günün diğer bekleyenleri kapanır (ADR-014).
- chatId yalnızca env'de (ADR-010 güncellendi); yarım kalan çalışmalar açılışta işaretlenir (ADR-015); hata mesajları eşleme tablosundan (ADR-016).
- F2 ikiye bölündü: F2a (servis, testle) ve F2b (Telegram).

## Açık sorular

0. **Repo kimin altında ilerleyecek?** (Özgün belgedeki açık soru #1.) Seçenekler: (a) A'nın reposuna yazma erişimi almak, (b) fork edip PR açmak, (c) gdgocpau organizasyonunda yeni repoya taşımak. Karar çıkana kadar (b) ile ilerlenebilir; bu F0'ı bloklamaz ama F7'deki merge adımını etkiler.

1. Bot hafta sonları da taslak üretsin mi? (Etkisi: `config.schedule` → `0 9 * * *` ya da `0 9 * * 1-5`. Varsayılan: her gün.)
2. E-posta kanalı açılacak mı, açılırsa alıcılar kim? (Varsayılan: kapalı. Açılırsa yalnızca sabah taslağı gider.)
3. Gerçek kullanım grubunun ID'si ve prod bot token'ı kimde olacak?
4. Gemini için kalıcı anahtar hangi hesaptan? (Öneri: GDG ortak hesabı.)

## Kişi A'ya sorular / notlar

- `samples/` klasöründeki 10 örnek taslağı üretip commit eder misin? Ekip değerlendirmesi (10'dan 8'i "olduğu gibi paylaşılabilir") buna bağlı.
- Bilgi: "Başka haber" ile geçilen taslaklar da `seen_items`'a yazılıyor (ADR-008). Şimdilik böyle kalıyor; deneme döneminde aday havuzu daralırsa konuşalım.

## Bilinen riskler

- `generateDraft` en kötü durumda 60 saniyeyi aşabilir → `/taslak` kriteri. ADR-011 ile ara durum gösteriliyor ve sonuç kaybolmuyor; gerçek süreler F2b'de ölçülecek.
- `wa.me` linki uzun olabilir (emoji ve Türkçe karakterler URL'de çok yer kaplar). F3'te en uzun örnek taslakla telefonda denenecek.
- Gemini ücretsiz katman kotası: örnek üretimi ve buton denemeleri kotayı hızla tüketebilir.

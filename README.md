# GDG Haber Botu

GDG on Campus PAU için geliştirilen günlük teknoloji haberi taslak botudur. Her sabah `09:00`'da (`Europe/Istanbul`) güvenilir RSS kaynaklarından tek bir teknoloji haberi seçer; başlık, kısa özet, kaynak bağlantısı ve tartışma sorusundan oluşan Türkçe bir taslak hazırlar. Taslağı yetkili Telegram grubuna (isteğe bağlı olarak sabahları e-postaya da) gönderir. Ekip beğendiği taslağı WhatsApp topluluğuna kendisi iletir. **Bot hiçbir platforma kendi başına paylaşım yapmaz.**

## Mimari özeti

Proje iki bağımsız katmandan oluşur:

| Katman | Sorumluluk | Konum |
|---|---|---|
| İçerik hattı (Kişi A) | RSS toplama, eleme, seçim, Gemini ile Türkçe taslak yazma ve doğrulama | `src/content/`, `data/sources.json`, `scripts/` |
| Dağıtım ve altyapı (Kişi B) | Telegram botu (`grammy`), inline butonlar, zamanlama (`node-cron`), e-posta (Brevo HTTP API), SQLite durum tabloları (`drafts`, `runs`), Docker | `src/bot/`, `src/channels/`, `src/services/`, `src/config/`, `src/scheduler.js`, `src/index.js` |

İçerik hattının çalışma mantığı, script'leri, doğrulama kuralları ve kaynak özelleştirme ayrıntıları için Kişi A'nın [KULLANIM_KILAVUZU.md](./KULLANIM_KILAVUZU.md) dosyasına bakın.

Önemli mimari tercihler:
- **Long polling:** Telegram bağlantısı `grammy` long polling ile yapılır; alan adı, TLS veya açık port gerekmez.
- **Tek SQLite dosyası, ayrı tablolar:** İçerik hattı ve dağıtım katmanı aynı `DB_PATH` dosyasını paylaşır; dağıtım katmanı yalnızca kendi `drafts` ve `runs` tablolarına yazar.
- **Kalıcı volume:** Docker ortamında volume `/app/storage` klasörüne bağlanır; `data/sources.json` imaj içinde kalır.

## Komutlar ve butonlar

Bot yalnızca `.env` içindeki `TELEGRAM_CHAT_ID` grubundan gelen komutları ve buton tıklamalarını işler.

### Telegram komutları

| Komut | İşlevi |
|---|---|
| `/taslak` | Anında yeni bir taslak üretir. Önce yer tutucu mesaj atar; 45 saniyeyi aşarsa *"Hâlâ hazırlanıyor…"* olarak günceller; tamamlanınca aynı mesaj taslağa dönüşür. E-posta göndermez. |
| `/durum` | Son çalışma zamanını, tetikleyicisini, sonucunu, kaynağını, toplam token sayısını, varsa hata kodunu/özetini ve bir sonraki planlı çalışma saatini gösterir. |
| `/kaynaklar` | `data/sources.json` içindeki aktif RSS kaynaklarını kategoriye göre listeler. |
| `/id` | Bulunulan sohbetin chat ID'sini döndürür. `TELEGRAM_CHAT_ID` boşken veya `NODE_ENV` `production` değilken yetkisiz sohbetlerde de çalışır; `production` ortamında `TELEGRAM_CHAT_ID` doluysa yalnızca yetkili grupta yanıt verir. |

### Taslak butonları

Her taslak tek bir Telegram mesajı olarak gelir (önizleme + kopyalanabilir `<pre>` metni + 4 buton):

| Buton | İşlevi |
|---|---|
| `📲 WhatsApp'ta paylaş` | Taslağı `https://wa.me/?text=...` linkiyle hazır metin olarak açar. Otomatik gönderim yapmaz. |
| `✍️ Yeniden yaz` | Aynı haberi Gemini ile yeniden yazar ve mevcut mesajı günceller (`rw:<key>`). |
| `🔄 Başka haber` | Aynı zincirdeki önceki haberleri dışlayarak farklı bir haber seçer ve mevcut mesajı günceller (`nx:<key>`). |
| `✅ Paylaşıldı` | Taslağı paylaşan kişi ve saat bilgisiyle işaretler, butonları kaldırır ve aynı günün diğer bekleyen/geç gelen taslaklarını kapatır (`ok:<key>`). |

> **Not:** Taslak üretimi sert zaman sınırını (`hardTimeoutMs`, varsayılan 3 dakika) aşarsa kilit serbest bırakılır; arka plandaki çağrı sonradan tamamlanırsa sonuç çöpe atılmaz, gruba *"Geç gelen taslak"* olarak ayrı mesajla gönderilir.

## Yerel kurulum

### Gereksinimler
- **Node.js 24+** (`node -v`)
- Telegram bot token'ı (yalnızca botu çalıştırırken; birim testleri için gerekmez)
- Gemini API anahtarı (yalnızca gerçek taslak üretirken; birim testleri için gerekmez)

### Adımlar

```bash
npm ci
cp .env.example .env    # Windows PowerShell: Copy-Item .env.example .env
```

`.env` dosyasını doldurduktan sonra:

```bash
npm run dev             # Geliştirme modu (--watch ve --env-file-if-exists=.env)
npm start               # Normal başlatma
npm test                # Tüm birim testleri (yerleşik node:test, API anahtarı gerekmez)
```

İçerik hattına ait yardımcı komutlar (`npm run check-sources`, `npm run generate-draft -- --dry-run`) için [KULLANIM_KILAVUZU.md](./KULLANIM_KILAVUZU.md) dosyasına bakın.

## Ortam değişkenleri (`.env`)

Gizli bilgiler ve ortama özgü değerler yalnızca `.env` dosyasında tutulur. `.env` dosyası `.gitignore` içindedir; commit etmeyin.

| Değişken | Zorunlu mu? | Varsayılan | Açıklama |
|---|---|---|---|
| `GEMINI_API_KEY` | Taslak üretimi için evet | — | Google AI Studio'dan alınan Gemini API anahtarı. |
| `GEMINI_MODEL` | Hayır | `gemini-2.5-flash` | Kullanılacak Gemini model adı. |
| `LLM_PROVIDER` | Hayır | `gemini` | İçerik hattının kullanacağı LLM sağlayıcısı. |
| `DB_PATH` | Hayır | `./storage/haber-botu.sqlite` | SQLite veritabanı yolu. Docker'da `compose.yaml` tarafından `/app/storage/haber-botu.sqlite` olarak ayarlanır. |
| `TELEGRAM_BOT_TOKEN` | Evet | — | BotFather'dan alınan Telegram bot token'ı. Eksikse bot açılışta hata verip çıkar. |
| `TELEGRAM_CHAT_ID` | Normal çalışma için evet | — | Yetkili Telegram grubunun ID'si (`-100...`). Boş bırakılırsa bot yalnızca `/id` modunda açılır (cron ve telafi çalışmaz). |
| `BREVO_API_KEY` | E-posta açıksa evet | — | Brevo HTTP API anahtarı. `channels.email.enabled: true` iken eksikse e-posta kanalı uyarıyla kapatılır. |
| `NODE_ENV` | Hayır | `development` | Çalışma ortamı (`development` veya `production`). Docker'da `compose.yaml` tarafından `production` yapılır. |
| `SCHEDULE_OVERRIDE` | Hayır | — | Geliştirmede `config.json` içindeki `schedule` değerini ezer (ör. `*/2 * * * *`). Telafi penceresini (`morningStart`–`catchUpUntil`) etkilemez. |

## Yapılandırma (`config.json`)

Gizli olmayan, ortamdan bağımsız ayarlar `config.json` dosyasında tutulur (`TELEGRAM_CHAT_ID` bilinçli olarak burada yer almaz, yalnızca `.env` dosyasındadır).

| Alan | Varsayılan | Açıklama |
|---|---|---|
| `schedule` | `"0 9 * * *"` | Günlük taslak üretimi cron ifadesi (varsayılan her gün 09:00). |
| `morningStart` | `"09:00"` | Açılış telafi penceresinin başlangıç saati (`HH:MM`). |
| `timezone` | `"Europe/Istanbul"` | Cron, telafi penceresi ve mesaj/durum saatleri için saat dilimi. |
| `slowNoticeMs` | `45000` | Yavaş üretim ara durum bildirimi süresi (ms). |
| `hardTimeoutMs` | `180000` | Taslak üretimi sert zaman sınırı (ms). |
| `catchUpUntil` | `"12:00"` | Açılış telafisi bitiş saati (`HH:MM`). Bot `morningStart` ile `catchUpUntil` arasında açılır ve bugün sabah/telafi çalışması yoksa tek bir telafi taslağı üretir. |
| `retryDelayMs` | `120000` | Cron çalışması meşgul kilide veya geçici hataya (`429`, `5xx`, ağ hatası vb.) takılırsa tek tekrar için bekleme süresi (ms). |
| `channels.telegram.enabled` | `true` | Telegram kanalının açık/kapalı durumu. |
| `channels.email.enabled` | `false` | E-posta kanalı (**varsayılan olarak kapalıdır**). Açık olduğunda **yalnızca sabah ve açılış telafisi taslaklarını** (`cron` / `startup`) gönderir; `/taslak` komutu ve buton yenilemeleri e-postaya gitmez. |
| `channels.email.from` | `""` | Brevo'da doğrulanmış gönderen e-posta adresi. `enabled: true` iken zorunludur. |
| `channels.email.to` | `[]` | Sabah taslağını alacak e-posta adresleri listesi. `enabled: true` iken en az bir adres gerekir. |

`channels.email.enabled: true` olup `BREVO_API_KEY`, `from` veya `to` değerlerinden biri eksikse bot çökmez; uyarı loglayarak e-posta kanalını kapatır.

## Test botu ve grubu kurma

Sunucudaki gerçek bot ile aynı token'ı yerelde kullanmak `409 Conflict` hatasına yol açar. Yerel geliştirme için ayrı bir **test botu** ve **test grubu** oluşturun:

1. Telegram'da `@BotFather` ile `/newbot` komutunu çalıştırıp bir test botu oluşturun. Verilen token'ı `.env` dosyasındaki `TELEGRAM_BOT_TOKEN` alanına yazın.
2. Telegram'da bir test grubu oluşturun ve test botunu gruba ekleyin.
3. Grubu **supergroup** yapın (ör. grup ayarlarından sohbet geçmişini yeni üyelere görünür yapın; böylece grubun kalıcı `-100...` ile başlayan ID'si oluşur ve sonradan değişmez).
4. `.env` dosyasında `TELEGRAM_CHAT_ID` alanını boş bırakarak botu başlatın (`npm run dev`). Bot yalnızca `/id` modunda açılır.
5. Test grubunda `/id` komutunu gönderin ve dönen `-100...` ile başlayan ID'yi `.env` dosyasındaki `TELEGRAM_CHAT_ID` alanına yazın.
6. Botu yeniden başlatın (`npm run dev`). Artık `/taslak`, `/durum`, `/kaynaklar` ve butonlar çalışacaktır.

> **Güvenlik adımı:** Bot yetkili gruba eklendikten sonra `@BotFather` → `/mybots` → botunuzu seçin → **Bot Settings** → **Allow Groups: kapalı** yapın. Böylece bot başka gruplara eklenemez.

## Kaynak ekleme

RSS kaynakları `data/sources.json` dosyasında tutulur. Alan yapısı ve canlı doğrulama komutları için [KULLANIM_KILAVUZU.md](./KULLANIM_KILAVUZU.md) dosyasına bakın.

Docker ortamında `data/sources.json` volume'dan değil, doğrudan imajın içinden okunur. Bu nedenle kaynak listesini değiştirdikten sonra imajı yeniden derlemeniz gerekir:

```bash
docker compose up -d --build
```

## Docker ve sunucuya kurulum

Container `node:24-bookworm-slim` imajı üzerinde `node` (UID/GID `1000`) kullanıcısıyla çalışır. Long polling kullanıldığı için `compose.yaml` içinde port yayını (`ports`) yoktur.

1. Sunucuda `.env` dosyasını oluşturup gerçek değerleri (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `GEMINI_API_KEY`, gerekiyorsa `BREVO_API_KEY`) doldurun.
2. Kalıcı veritabanı klasörünü oluşturun ve Linux sunucuda yazma iznini `node` kullanıcısına (`1000:1000`) verin:
   ```bash
   mkdir -p ./storage
   sudo chown -R 1000:1000 ./storage
   ```
3. Botu derleyip arka planda başlatın:
   ```bash
   docker compose up -d --build
   ```
4. Logları izlemek için:
   ```bash
   docker compose logs -f
   ```
5. Yeniden başlatmak için:
   ```bash
   docker compose restart
   ```
   SQLite veritabanı `./storage` volume'unda saklandığı için yeniden başlatma sonrasında `/durum` komutu geçmiş çalışmaları göstermeye devam eder.

Notlar:
- `compose.yaml`, `DB_PATH=/app/storage/haber-botu.sqlite`, `TZ=Europe/Istanbul` ve `NODE_ENV=production` değerlerini `environment` altında tanımlar; bu değerler `.env` içindeki aynı isimli yerel değerleri ezer.
- Log rotasyonu `json-file` sürücüsüyle `max-size: "10m"` ve `max-file: "3"` olarak ayarlıdır.

## Sık sorunlar

- **`409 Conflict` hatası:** Aynı `TELEGRAM_BOT_TOKEN` ile iki süreç aynı anda long polling yapıyordur (ör. yerelde `npm run dev` açıkken sunucuda Docker container'ı çalışıyordur). Yerel testler için ayrı bir test botu kullanın veya diğer süreci durdurun.
- **Gemini ücretsiz kota (`429` / `RESOURCE_EXHAUSTED`):** Ardışık `/taslak`, *Yeniden yaz* veya *Başka haber* denemeleri ücretsiz katman kotasını hızla tüketebilir. Zamanlanmış (cron) üretim geçici hatalarda 2 dakika sonra 1 kez tekrar dener; elle tetiklenen isteklerde biraz bekleyip tekrar deneyin veya API kotasını kontrol edin.
- **`chatId` sorunları:**
  - Bot gruptaki komutlara yanıt vermiyorsa `.env` içindeki `TELEGRAM_CHAT_ID` değerini kontrol edin; yetkisiz sohbetlerden gelen güncellemeler sessizce yok sayılır.
  - Grup normal gruptan **supergroup**'a geçtiyse grup ID'si değişmiş olur. `/id` ile güncel `-100...` ID'sini alıp `.env` dosyasını güncelleyin.
  - `TELEGRAM_CHAT_ID` boş bırakıldığında bot yalnızca `/id` modunda açılır; zamanlama, telafi ve `/taslak` devre dışıdır.
  - `NODE_ENV=production` ve `TELEGRAM_CHAT_ID` doluyken `/id` yalnızca yetkili grupta yanıt verir.
- **`storage` yazma izni hatası:** Linux sunucuda `./storage` klasörü `root` sahipliğinde kaldıysa container içindeki `node` kullanıcısı (UID `1000`) SQLite dosyasına yazamaz. `mkdir -p ./storage && sudo chown -R 1000:1000 ./storage` komutunu çalıştırın ve container'ı yeniden başlatın.
- **`DB_PATH` çakışması:** İçerik hattının kendi varsayılan yolu `data/haber-botu.sqlite` olsa da `data/` klasöründe `sources.json` da yer alır. Docker volume'u kesinlikle `/app/data` yerine `/app/storage` klasörüne bağlanmalı ve `DB_PATH=/app/storage/haber-botu.sqlite` kullanılmalıdır. `compose.yaml` bu yolu container içinde zorlar; içerik hattı script'lerini Docker dışında çalıştırıyorsanız aynı veritabanını kullanmak için `.env` içinde `DB_PATH=./storage/haber-botu.sqlite` ayarının bulunduğundan emin olun.

## Katkı ve test

- Çalışma dalı: `feature/haber-botu-dagitim` (`main` dalına doğrudan commit atılmaz; değişiklikler PR ile incelenip birleştirilir).
- Tüm birim testlerini çalıştırmak için:
  ```bash
  npm test
  ```
- Testler yerleşik `node:test` kullanır ve API anahtarı gerektirmez.
- `src/content/` klasörü Kişi A'nın sorumluluğundadır; dağıtım katmanı geliştirmelerinde bu klasöre dokunulmaz.

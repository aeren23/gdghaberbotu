import { CATEGORY_EMOJI } from '../content/formatter.js';
import { loadSources } from '../content/rssCollector.js';
import { classifyError } from '../services/errors.js';
import { log } from '../services/logger.js';
import { escapeHtml } from '../services/render.js';
import { getLocalDay, getLocalTime } from '../services/time.js';

const DEFAULT_TIME_ZONE = 'Europe/Istanbul';
const CATEGORY_ORDER = ['ai', 'dev', 'gaming', 'career'];
const CATEGORY_LABELS = {
  ai: 'Yapay Zekâ',
  dev: 'Yazılım',
  gaming: 'Oyun',
  career: 'Kariyer',
};
const TRIGGER_LABELS = {
  cron: 'Zamanlanmış (cron)',
  startup: 'Açılış telafisi (startup)',
  command: 'Komut (command)',
  button: 'Buton (button)',
};
const STATUS_LABELS = {
  ok: '✅ Başarılı (ok)',
  error: '❌ Hata (error)',
  running: '⏳ Çalışıyor (running)',
  interrupted: '⚠️ Yarıda kesildi (interrupted)',
};

/**
 * Tarih veya ISO string değerini belirtilen saat diliminde `YYYY-MM-DD HH:MM` biçimine çevirir.
 * @param {Date | string | null | undefined} value
 * @param {string} timeZone
 * @returns {string}
 */
function formatLocalDateTime(value, timeZone) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return `${getLocalDay(date, timeZone)} ${getLocalTime(date, timeZone)}`;
}

/**
 * `/durum` çıktısında ham gizli bilgilerin sızmasını önler ve hata metnini tek satıra kısaltır.
 * @param {unknown} errorText
 * @param {number} [maxLength=160]
 * @returns {string}
 */
function sanitizeShortError(errorText, maxLength = 160) {
  if (!errorText) return '';
  const cleaned = String(errorText)
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, '[REDACTED]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/((?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*)\S+/gi, '$1[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Telegram komut işleyicilerini (`/id`, `/taslak`, `/durum`, `/kaynaklar`) oluşturur.
 * Yetki kontrolü `createAuthMiddleware` tarafından tek merkezde yapılır.
 *
 * @param {{
 *   config?: { telegramChatId?: string, timezone?: string },
 *   draftService?: ReturnType<typeof import('../services/draftService.js').createDraftService>,
 *   telegramChannel?: ReturnType<typeof import('../channels/telegramChannel.js').createTelegramChannel>,
 *   storage?: import('../services/botStorage.js').BotStorage,
 *   scheduler?: { getNextRun: () => Date | null } | null,
 *   loadSourcesFn?: typeof loadSources,
 *   timezone?: string,
 *   clock?: () => Date,
 *   logger?: { info: Function, warn: Function, error: Function }
 * }} deps
 */
export function createCommandHandlers({
  config,
  draftService,
  telegramChannel,
  storage,
  scheduler,
  loadSourcesFn = loadSources,
  timezone,
  clock = () => new Date(),
  logger = log,
}) {
  const effectiveTimezone = timezone || config?.timezone || DEFAULT_TIME_ZONE;
  /**
   * Sohbet ID'sini HTML biçiminde yanıtlar.
   * @param {import('grammy').Context} ctx
   */
  async function handleId(ctx) {
    const chatId = ctx.chat?.id ?? '';
    await ctx.reply(`Bu sohbetin ID'si: <code>${escapeHtml(chatId)}</code>`, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
  }

  /**
   * Yer tutucu mesaj gönderir, `draftService` ile taslak üretir ve aynı mesajı taslağa veya hata metnine dönüştürür.
   * @param {import('grammy').Context} ctx
   */
  async function handleTaslak(ctx) {
    if (!draftService || !telegramChannel) {
      logger.error('taslak_handler_unconfigured', {});
      return;
    }

    let placeholder;
    try {
      placeholder = await telegramChannel.sendRaw('⏳ Taslak hazırlanıyor…');
    } catch (err) {
      logger.error('taslak_placeholder_failed', { error: err });
      return;
    }

    const placeholderChatId = String(placeholder.chat?.id ?? ctx.chat?.id ?? config?.telegramChatId ?? '');
    const placeholderMessageId = placeholder.message_id;

    const onSlow = async () => {
      try {
        await telegramChannel.editMessage(
          placeholderChatId,
          placeholderMessageId,
          '⏳ Hâlâ hazırlanıyor…',
        );
      } catch (err) {
        logger.warn('taslak_slow_edit_failed', {
          chatId: placeholderChatId,
          messageId: placeholderMessageId,
          error: err,
        });
      }
    };

    let result;
    try {
      result = await draftService.run({ trigger: 'command', onSlow });
    } catch (err) {
      const classified = /** @type {any} */ (err)?.classified ?? classifyError(err);
      logger.error('taslak_command_failed', { code: classified.code, error: err });
      try {
        await telegramChannel.editMessage(
          placeholderChatId,
          placeholderMessageId,
          escapeHtml(classified.userMessage),
          { replyMarkup: { inline_keyboard: [] } },
        );
      } catch (editErr) {
        logger.error('taslak_error_edit_failed', {
          chatId: placeholderChatId,
          messageId: placeholderMessageId,
          error: editErr,
        });
      }
      return;
    }

    try {
      await telegramChannel.replaceWithDraft(
        result.key,
        result.draft,
        placeholderChatId,
        placeholderMessageId,
      );
    } catch (err) {
      logger.error('taslak_replace_failed', {
        key: result.key,
        chatId: placeholderChatId,
        messageId: placeholderMessageId,
        error: err,
      });
    }
  }

  /**
   * Son çalışma kaydını ve bir sonraki planlı çalışma saatini okunur Türkçe HTML olarak yanıtlar.
   * @param {import('grammy').Context} ctx
   */
  async function handleDurum(ctx) {
    if (!storage) {
      logger.error('durum_handler_unconfigured', {});
      return;
    }

    const last = storage.lastRun();
    const nextRun = scheduler?.getNextRun?.() ?? null;
    const nextRunText = nextRun ? formatLocalDateTime(nextRun, effectiveTimezone) : 'Planlanmadı';
    const currentTimeText = formatLocalDateTime(clock(), effectiveTimezone);

    if (!last) {
      const html = [
        'ℹ️ Henüz bir çalışma kaydı yok.',
        `<b>Sonraki planlı çalışma:</b> ${escapeHtml(nextRunText)}`,
        `<i>Yerel saat (${escapeHtml(effectiveTimezone)}): ${escapeHtml(currentTimeText)}</i>`,
      ].join('\n');
      await ctx.reply(html, {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      });
      return;
    }

    const startedText = formatLocalDateTime(last.started_at, effectiveTimezone);
    const triggerLabel = TRIGGER_LABELS[last.trigger] ?? last.trigger;
    const statusLabel = STATUS_LABELS[last.status] ?? last.status;
    const sourceText = last.source ?? '-';
    const tokensText =
      last.total_tokens !== null && last.total_tokens !== undefined ? String(last.total_tokens) : '-';

    const lines = [
      '📊 <b>Bot Durumu</b>',
      `• <b>Son çalışma:</b> ${escapeHtml(startedText)}`,
      `• <b>Tetikleyici:</b> ${escapeHtml(triggerLabel)}`,
      `• <b>Deneme:</b> ${escapeHtml(last.attempt ?? 1)}`,
      `• <b>Sonuç:</b> ${escapeHtml(statusLabel)}`,
      `• <b>Kaynak:</b> ${escapeHtml(sourceText)}`,
      `• <b>Toplam token:</b> ${escapeHtml(tokensText)}`,
    ];

    if (last.error_code) {
      lines.push(`• <b>Son hata kodu:</b> <code>${escapeHtml(last.error_code)}</code>`);
    }
    const shortError = sanitizeShortError(last.error);
    if (shortError) {
      lines.push(`• <b>Son hata:</b> ${escapeHtml(shortError)}`);
    }

    lines.push(`• <b>Sonraki planlı çalışma:</b> ${escapeHtml(nextRunText)}`);
    lines.push(`<i>Yerel saat (${escapeHtml(effectiveTimezone)}): ${escapeHtml(currentTimeText)}</i>`);

    await ctx.reply(lines.join('\n'), {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
  }

  /**
   * RSS kaynaklarını kategoriye göre gruplanmış güvenli HTML listesi olarak yanıtlar.
   * @param {import('grammy').Context} ctx
   */
  async function handleKaynaklar(ctx) {
    let sources;
    try {
      sources = await loadSourcesFn();
    } catch (err) {
      logger.error('kaynaklar_command_failed', { error: err });
      await ctx.reply('⚠️ Kaynak listesi şu an okunamadı. Ayrıntılar loglarda.', {
        link_preview_options: { is_disabled: true },
      });
      return;
    }

    if (!Array.isArray(sources) || sources.length === 0) {
      await ctx.reply('ℹ️ Tanımlı haber kaynağı bulunamadı.', {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      });
      return;
    }

    /** @type {Map<string, typeof sources>} */
    const grouped = new Map();
    for (const source of sources) {
      const category = source.category || 'other';
      const list = grouped.get(category) ?? [];
      list.push(source);
      grouped.set(category, list);
    }

    const orderedCategories = [
      ...CATEGORY_ORDER.filter((cat) => grouped.has(cat)),
      ...[...grouped.keys()].filter((cat) => !CATEGORY_ORDER.includes(cat)),
    ];

    const sections = [`📰 <b>Aktif Haber Kaynakları (${sources.length})</b>`];
    for (const category of orderedCategories) {
      const items = grouped.get(category) ?? [];
      const emoji = CATEGORY_EMOJI[category] ?? '•';
      const label = CATEGORY_LABELS[category] ?? category;
      sections.push('');
      sections.push(`${emoji} <b>${escapeHtml(label)}</b>`);
      for (const item of items) {
        sections.push(`• <a href="${escapeHtml(item.url)}">${escapeHtml(item.name)}</a>`);
      }
    }

    await ctx.reply(sections.join('\n'), {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
  }

  return { handleId, handleTaslak, handleDurum, handleKaynaklar };
}

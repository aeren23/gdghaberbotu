import { classifyError } from '../services/errors.js';
import { log } from '../services/logger.js';
import { escapeHtml } from '../services/render.js';

/**
 * Telegram komut işleyicilerini (`/id`, `/taslak`) oluşturur.
 * Yetki kontrolü `createAuthMiddleware` tarafından tek merkezde yapılır.
 *
 * @param {{
 *   config?: { telegramChatId?: string },
 *   draftService?: ReturnType<typeof import('../services/draftService.js').createDraftService>,
 *   telegramChannel?: ReturnType<typeof import('../channels/telegramChannel.js').createTelegramChannel>,
 *   logger?: { info: Function, warn: Function, error: Function }
 * }} deps
 */
export function createCommandHandlers({ config, draftService, telegramChannel, logger = log }) {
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

  return { handleId, handleTaslak };
}

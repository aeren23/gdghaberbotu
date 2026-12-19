const ID_COMMAND_RE = /^\/id(?:@\w+)?(?:\s|$)/;

/**
 * Yalnızca yetkili Telegram sohbetinden gelen güncellemelerin işlenmesini sağlayan middleware.
 * İstisna: `/id` komutu yalnızca `TELEGRAM_CHAT_ID` boşken veya production dışı ortamda kabul edilir (ADR-010).
 *
 * @param {{ telegramChatId?: string, isProduction?: boolean }} config
 * @returns {import('grammy').MiddlewareFn<import('grammy').Context>}
 */
export function createAuthMiddleware(config) {
  const allowedChatId = config?.telegramChatId ? String(config.telegramChatId) : '';
  const isProduction = Boolean(config?.isProduction);

  return async (ctx, next) => {
    const chatId = ctx.chat?.id;
    const isAuthorized = Boolean(allowedChatId) && chatId !== undefined && String(chatId) === allowedChatId;
    if (isAuthorized) {
      await next();
      return;
    }

    const messageText = typeof ctx.message?.text === 'string' ? ctx.message.text : '';
    const isIdCommand = ID_COMMAND_RE.test(messageText);
    const allowUnauthId = !allowedChatId || !isProduction;

    if (isIdCommand && allowUnauthId) {
      await next();
    }
  };
}

/**
 * Komutu gönderen kullanıcının grup yöneticisi (veya yapılandırılmış ek yönetici) olup olmadığını kontrol eder.
 * API hatası veya eksik bilgi durumunda fail-closed (`false`) döner (ADR-020).
 *
 * @param {import('grammy').Context} ctx
 * @param {{ telegramAdminIds?: string[] }} [config]
 * @returns {Promise<boolean>}
 */
export async function isGroupAdmin(ctx, config) {
  const userId = ctx?.from?.id;
  if (
    userId !== undefined &&
    Array.isArray(config?.telegramAdminIds) &&
    config.telegramAdminIds.includes(String(userId))
  ) {
    return true;
  }

  // Anonim grup yöneticisi (GroupAnonymousBot, senderChat.id === chat.id)
  if (
    ctx?.from?.username === 'GroupAnonymousBot' &&
    ctx?.senderChat?.id !== undefined &&
    String(ctx.senderChat.id) === String(ctx?.chat?.id)
  ) {
    return true;
  }

  if (!ctx?.chat?.id || userId === undefined) {
    return false;
  }

  try {
    const member =
      typeof ctx.getChatMember === 'function'
        ? await ctx.getChatMember(userId)
        : ctx.api?.getChatMember
          ? await ctx.api.getChatMember(ctx.chat.id, userId)
          : null;
    const status = member?.status;
    return status === 'creator' || status === 'administrator';
  } catch {
    return false;
  }
}

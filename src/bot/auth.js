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

import { Bot } from 'grammy';

/**
 * grammY bot örneğini oluşturur.
 * Yetki kontrolü ve diğer komut/callback kayıtları sonraki fazlarda genişletilir.
 *
 * @param {{ config: Readonly<Record<string, any>>, logger: ReturnType<typeof import('../services/logger.js').createLogger> }} deps
 */
export function createBot({ config, logger }) {
  const bot = new Bot(config.telegramBotToken);

  bot.command('id', async (ctx) => {
    const chatId = ctx.chat?.id;
    const isAuthorized = Boolean(config.telegramChatId) && String(chatId) === config.telegramChatId;
    const allowUnauthId = !config.telegramChatId || !config.isProduction;

    if (!isAuthorized && !allowUnauthId) {
      return;
    }

    await ctx.reply(`Bu sohbetin ID'si: \`${chatId}\``, { parse_mode: 'Markdown' });
  });

  bot.catch((err) => {
    logger.error('bot_error', { error: err.error, updateId: err.ctx?.update?.update_id });
  });

  return bot;
}

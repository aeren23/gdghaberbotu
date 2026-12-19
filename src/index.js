import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config/index.js';
import { log } from './services/logger.js';
import { createBotStorage } from './services/botStorage.js';
import { createDraftService } from './services/draftService.js';
import { createNotifier } from './services/notifier.js';
import { createChannels } from './channels/index.js';
import { createTelegramChannel } from './channels/telegramChannel.js';
import { createBot } from './bot/createBot.js';

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    log.error('config_error', { message: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  }

  // Kişi A'nın generateDraft fonksiyonu da aynı SQLite dosyasını kullansın.
  process.env.DB_PATH = config.dbPath;
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

  for (const warning of config.warnings) {
    log.warn('config_warning', { message: warning });
  }

  if (config.idOnlyMode) {
    log.warn('id_only_mode', {
      message: 'TELEGRAM_CHAT_ID boş; bot yalnızca /id modunda çalışıyor.',
    });
  }

  const storage = createBotStorage(config.dbPath, { timeZone: config.timezone });

  /** @type {import('grammy').Bot} */
  let bot;
  const botApi = {
    sendMessage: (...args) => bot.api.sendMessage(...args),
    editMessageText: (...args) => bot.api.editMessageText(...args),
  };

  const telegramChannel = createTelegramChannel({
    api: botApi,
    chatId: config.telegramChatId,
    storage,
    timezone: config.timezone,
    logger: log,
  });

  const draftService = createDraftService({
    storage,
    config,
    logger: log,
    onLate: async ({ draft, key }) => {
      if (!config.telegramChatId) return;
      await telegramChannel.send(draft, { key, late: true });
    },
  });

  // F4 zamanlayıcı ve hata bildirimi kancalarında bağlanacak.
  const channels = createChannels({ telegram: telegramChannel, logger: log });
  const notifier = createNotifier({
    sendMessage: (text) =>
      bot.api.sendMessage(config.telegramChatId, text, {
        link_preview_options: { is_disabled: true },
      }),
    logger: log,
  });
  void channels;
  void notifier;

  bot = createBot({ config, logger: log, draftService, telegramChannel, storage });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info('bot_stopping', { signal });
    try {
      await bot.stop();
    } catch (err) {
      log.error('bot_stop_error', { error: err });
    }
    try {
      storage.close();
    } catch (err) {
      log.error('storage_close_error', { error: err });
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  log.info('bot_starting', {
    nodeEnv: config.nodeEnv,
    timezone: config.timezone,
    schedule: config.schedule,
    idOnlyMode: config.idOnlyMode,
    emailEnabled: config.channels.email.enabled,
  });

  await bot.start();
}

main().catch((err) => {
  log.error('fatal_startup_error', { error: err });
  process.exit(1);
});

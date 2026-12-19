import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONFIG_PATH = path.resolve(__dirname, '../../config.json');

/**
 * İç içe nesneleri ve dizileri özyinelemeli olarak dondurur.
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

/**
 * Boşlukları temizler; boşsa boş string döner.
 * @param {unknown} value
 * @returns {string}
 */
function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Ortam değişkenleri ve config.json içeriğini birleştirip doğrular,
 * dondurulmuş bir yapılandırma nesnesi döndürür.
 *
 * @param {{ env?: NodeJS.ProcessEnv | Record<string, string | undefined>, fileConfig?: Record<string, any> }} params
 */
export function buildConfig({ env = {}, fileConfig = {} } = {}) {
  const telegramBotToken = cleanString(env.TELEGRAM_BOT_TOKEN);
  if (!telegramBotToken) {
    throw new Error('TELEGRAM_BOT_TOKEN eksik. Lütfen .env dosyasına BotFather token değerini ekleyin.');
  }

  const telegramChatId = cleanString(env.TELEGRAM_CHAT_ID);
  const brevoApiKey = cleanString(env.BREVO_API_KEY);
  const nodeEnv = cleanString(env.NODE_ENV) || 'development';
  const isProduction = nodeEnv === 'production';
  const scheduleOverride = cleanString(env.SCHEDULE_OVERRIDE);
  const dbPath = path.resolve(cleanString(env.DB_PATH) || './storage/haber-botu.sqlite');
  const sourcesPath = path.resolve(
    cleanString(env.SOURCES_PATH) || path.join(path.dirname(dbPath), 'sources.json'),
  );
  const telegramAdminIds = cleanString(env.TELEGRAM_ADMIN_IDS)
    .split(',')
    .map(cleanString)
    .filter(Boolean);

  const baseSchedule = cleanString(fileConfig.schedule) || '0 9 * * *';
  const schedule = scheduleOverride || baseSchedule;
  const morningStart = cleanString(fileConfig.morningStart) || '09:00';
  const timezone = cleanString(fileConfig.timezone) || 'Europe/Istanbul';
  const slowNoticeMs = Number.isFinite(fileConfig.slowNoticeMs) ? fileConfig.slowNoticeMs : 45000;
  const hardTimeoutMs = Number.isFinite(fileConfig.hardTimeoutMs) ? fileConfig.hardTimeoutMs : 180000;
  const catchUpUntil = cleanString(fileConfig.catchUpUntil) || '12:00';
  const retryDelayMs = Number.isFinite(fileConfig.retryDelayMs) ? fileConfig.retryDelayMs : 120000;
  const manualCooldownMs =
    Number.isFinite(fileConfig.manualCooldownMs) && fileConfig.manualCooldownMs >= 0
      ? fileConfig.manualCooldownMs
      : 30000;
  const dailyManualLimit =
    Number.isFinite(fileConfig.dailyManualLimit) && fileConfig.dailyManualLimit >= 0
      ? fileConfig.dailyManualLimit
      : 15;

  const warnings = [];

  const fileChannels = fileConfig.channels ?? {};
  const telegramEnabled = fileChannels.telegram?.enabled !== false;

  const fileEmail = fileChannels.email ?? {};
  const emailTo = Array.isArray(fileEmail.to)
    ? fileEmail.to.map(cleanString).filter(Boolean)
    : [];
  const emailFrom = cleanString(fileEmail.from);
  let emailEnabled = fileEmail.enabled === true;

  if (emailEnabled) {
    const missing = [];
    if (!brevoApiKey) missing.push('BREVO_API_KEY');
    if (!emailFrom) missing.push('channels.email.from');
    if (emailTo.length === 0) missing.push('channels.email.to');
    if (missing.length > 0) {
      emailEnabled = false;
      warnings.push(`E-posta kanalı kapatıldı; eksik ayarlar: ${missing.join(', ')}.`);
    }
  }

  return deepFreeze({
    nodeEnv,
    isProduction,
    dbPath,
    sourcesPath,
    schedule,
    scheduleOverridden: Boolean(scheduleOverride),
    morningStart,
    timezone,
    slowNoticeMs,
    hardTimeoutMs,
    catchUpUntil,
    retryDelayMs,
    manualCooldownMs,
    dailyManualLimit,
    telegramBotToken,
    telegramChatId,
    telegramAdminIds,
    idOnlyMode: !telegramChatId,
    brevoApiKey,
    channels: {
      telegram: { enabled: telegramEnabled },
      email: {
        enabled: emailEnabled,
        to: emailTo,
        from: emailFrom,
      },
    },
    warnings,
  });
}

/**
 * Repo kökündeki config.json dosyasını okuyup process.env ile birleştirir.
 * @param {string} [configPath]
 */
export function loadConfig(configPath = DEFAULT_CONFIG_PATH) {
  const raw = fs.readFileSync(configPath, 'utf8');
  const fileConfig = JSON.parse(raw);
  return buildConfig({ env: process.env, fileConfig });
}

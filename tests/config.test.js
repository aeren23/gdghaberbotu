import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { buildConfig } from '../src/config/index.js';
import { createLogger } from '../src/services/logger.js';

const BASE_FILE_CONFIG = {
  schedule: '0 9 * * *',
  morningStart: '09:00',
  timezone: 'Europe/Istanbul',
  slowNoticeMs: 45000,
  hardTimeoutMs: 180000,
  catchUpUntil: '12:00',
  retryDelayMs: 120000,
  channels: {
    telegram: { enabled: true },
    email: { enabled: false, to: [], from: '' },
  },
};

describe('Config (buildConfig)', () => {
  it('TELEGRAM_BOT_TOKEN eksikse anlaşılır Türkçe hata fırlatır', () => {
    assert.throws(
      () => buildConfig({ env: {}, fileConfig: BASE_FILE_CONFIG }),
      /TELEGRAM_BOT_TOKEN eksik/,
    );
  });

  it('TELEGRAM_CHAT_ID boşsa idOnlyMode true olur', () => {
    const cfg = buildConfig({
      env: { TELEGRAM_BOT_TOKEN: 'dummy-token' },
      fileConfig: BASE_FILE_CONFIG,
    });
    assert.equal(cfg.idOnlyMode, true);
    assert.equal(cfg.dbPath, path.resolve('./storage/haber-botu.sqlite'));
  });

  it('SCHEDULE_OVERRIDE verilmişse schedule değerini ezer', () => {
    const cfg = buildConfig({
      env: {
        TELEGRAM_BOT_TOKEN: 'dummy-token',
        TELEGRAM_CHAT_ID: '-100123456',
        SCHEDULE_OVERRIDE: '*/2 * * * *',
      },
      fileConfig: BASE_FILE_CONFIG,
    });
    assert.equal(cfg.schedule, '*/2 * * * *');
    assert.equal(cfg.scheduleOverridden, true);
    assert.equal(cfg.idOnlyMode, false);
  });

  it('dönen nesne ve iç içe nesneler donmuştur (deep freeze)', () => {
    const cfg = buildConfig({
      env: { TELEGRAM_BOT_TOKEN: 'dummy-token' },
      fileConfig: BASE_FILE_CONFIG,
    });
    assert.equal(Object.isFrozen(cfg), true);
    assert.equal(Object.isFrozen(cfg.channels), true);
    assert.equal(Object.isFrozen(cfg.channels.email), true);
    assert.equal(Object.isFrozen(cfg.channels.email.to), true);
    assert.throws(() => {
      // @ts-expect-error test immutability
      cfg.schedule = '0 10 * * *';
    }, TypeError);
  });

  it('e-posta açık ama zorunlu ayarlar eksikse kapalı sayılır ve uyarı ekler', () => {
    const cfg = buildConfig({
      env: { TELEGRAM_BOT_TOKEN: 'dummy-token' },
      fileConfig: {
        ...BASE_FILE_CONFIG,
        channels: {
          telegram: { enabled: true },
          email: { enabled: true, to: [], from: '' },
        },
      },
    });
    assert.equal(cfg.channels.email.enabled, false);
    assert.equal(cfg.warnings.length, 1);
    assert.match(cfg.warnings[0], /BREVO_API_KEY/);
  });

  it('manualCooldownMs, dailyManualLimit, telegramAdminIds ve sourcesPath varsayılanlarını ve override değerlerini uygular', () => {
    const defaults = buildConfig({
      env: { TELEGRAM_BOT_TOKEN: 'dummy-token' },
      fileConfig: BASE_FILE_CONFIG,
    });
    assert.equal(defaults.manualCooldownMs, 30000);
    assert.equal(defaults.dailyManualLimit, 15);
    assert.deepEqual(defaults.telegramAdminIds, []);
    assert.equal(Object.isFrozen(defaults.telegramAdminIds), true);
    assert.equal(defaults.sourcesPath, path.resolve('./storage/sources.json'));

    // DB_PATH değişirse varsayılan sourcesPath aynı klasörü izler; 0 değeri korunur.
    const fromDbDir = buildConfig({
      env: {
        TELEGRAM_BOT_TOKEN: 'dummy-token',
        DB_PATH: './custom-data/bot.sqlite',
        TELEGRAM_ADMIN_IDS: ' 123 , , 456 , ',
      },
      fileConfig: {
        ...BASE_FILE_CONFIG,
        manualCooldownMs: 0,
        dailyManualLimit: 0,
      },
    });
    assert.equal(fromDbDir.manualCooldownMs, 0);
    assert.equal(fromDbDir.dailyManualLimit, 0);
    assert.deepEqual(fromDbDir.telegramAdminIds, ['123', '456']);
    assert.equal(Object.isFrozen(fromDbDir.telegramAdminIds), true);
    assert.equal(fromDbDir.sourcesPath, path.resolve('./custom-data/sources.json'));

    // SOURCES_PATH ve geçersiz sayısal değerler
    const overridden = buildConfig({
      env: {
        TELEGRAM_BOT_TOKEN: 'dummy-token',
        DB_PATH: './custom-data/bot.sqlite',
        SOURCES_PATH: './other/my-sources.json',
      },
      fileConfig: {
        ...BASE_FILE_CONFIG,
        manualCooldownMs: -5,
        dailyManualLimit: Number.NaN,
      },
    });
    assert.equal(overridden.manualCooldownMs, 30000);
    assert.equal(overridden.dailyManualLimit, 15);
    assert.equal(overridden.sourcesPath, path.resolve('./other/my-sources.json'));
  });
});

describe('Logger (createLogger)', () => {
  it('tek satır JSON üretir, Error serileştirir ve gizli alanları maskeler', () => {
    const lines = [];
    const logger = createLogger({
      writer: (line) => lines.push(line),
      errorWriter: (line) => lines.push(line),
      now: () => new Date('2026-12-19T06:00:00.000Z'),
    });

    const err = Object.assign(new Error('kota'), { status: 429, code: 'QUOTA' });
    logger.error('test_event', { error: err, apiKey: 'gizli', token: 'gizli2', ok: true });

    assert.equal(lines.length, 1);
    const parsed = JSON.parse(lines[0]);
    assert.equal(parsed.ts, '2026-12-19T06:00:00.000Z');
    assert.equal(parsed.level, 'error');
    assert.equal(parsed.event, 'test_event');
    assert.equal(parsed.error.message, 'kota');
    assert.equal(parsed.error.status, 429);
    assert.equal(parsed.apiKey, '[REDACTED]');
    assert.equal(parsed.token, '[REDACTED]');
    assert.equal(parsed.ok, true);
  });
});

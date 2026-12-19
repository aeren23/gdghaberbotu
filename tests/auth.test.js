import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthMiddleware } from '../src/bot/auth.js';

describe('createAuthMiddleware', () => {
  it('yetkili sohbetten gelen mesaj ve callback güncellemelerinde next() çağrılır', async () => {
    const middleware = createAuthMiddleware({ telegramChatId: '-100123456', isProduction: true });

    let called = 0;
    await middleware({ chat: { id: -100123456 }, message: { text: '/taslak' } }, async () => {
      called += 1;
    });
    await middleware(
      { chat: { id: -100123456 }, callbackQuery: { data: 'rw:1' } },
      async () => {
        called += 1;
      },
    );

    assert.equal(called, 2);
  });

  it('yetkisiz sohbetten gelen /taslak komutu sessizce yok sayılır', async () => {
    const middleware = createAuthMiddleware({ telegramChatId: '-100123456', isProduction: false });
    let called = false;

    await middleware({ chat: { id: -100999999 }, message: { text: '/taslak' } }, async () => {
      called = true;
    });

    assert.equal(called, false);
  });

  it('yetkisiz sohbetten gelen callback_query (mesaj /id olsa bile) yok sayılır', async () => {
    const middleware = createAuthMiddleware({ telegramChatId: '-100123456', isProduction: false });
    let called = false;

    await middleware(
      {
        chat: { id: -100999999 },
        callbackQuery: { data: 'ok:1', message: { text: '/id' } },
      },
      async () => {
        called = true;
      },
    );

    assert.equal(called, false);
  });

  it('chatId boşken (idOnlyMode) /id kabul edilir, diğer komutlar yok sayılır', async () => {
    const middleware = createAuthMiddleware({ telegramChatId: '', isProduction: true });
    let idCalled = false;
    let otherCalled = false;

    await middleware({ chat: { id: 42 }, message: { text: '/id' } }, async () => {
      idCalled = true;
    });
    await middleware({ chat: { id: 42 }, message: { text: '/taslak' } }, async () => {
      otherCalled = true;
    });

    assert.equal(idCalled, true);
    assert.equal(otherCalled, false);
  });

  it('dev ortamında chatId doluyken yetkisiz sohbetten /id kabul edilir', async () => {
    const middleware = createAuthMiddleware({ telegramChatId: '-100123456', isProduction: false });
    let called = false;

    await middleware({ chat: { id: -100999999 }, message: { text: '/id' } }, async () => {
      called = true;
    });

    assert.equal(called, true);
  });

  it('production ortamında chatId doluyken yetkisiz sohbetten /id reddedilir', async () => {
    const middleware = createAuthMiddleware({ telegramChatId: '-100123456', isProduction: true });
    let unauthCalled = false;
    let authCalled = false;

    await middleware({ chat: { id: -100999999 }, message: { text: '/id' } }, async () => {
      unauthCalled = true;
    });
    await middleware({ chat: { id: -100123456 }, message: { text: '/id' } }, async () => {
      authCalled = true;
    });

    assert.equal(unauthCalled, false);
    assert.equal(authCalled, true);
  });

  it('/id@botname varyantlarını kabul eder, benzer önekleri (/idinfo) reddeder', async () => {
    const middleware = createAuthMiddleware({ telegramChatId: '', isProduction: false });
    const results = [];

    for (const text of ['/id@gdg_test_bot', '/id@gdg_test_bot extra', '/idinfo', '/id2']) {
      let called = false;
      await middleware({ chat: { id: 10 }, message: { text } }, async () => {
        called = true;
      });
      results.push({ text, called });
    }

    assert.deepEqual(results, [
      { text: '/id@gdg_test_bot', called: true },
      { text: '/id@gdg_test_bot extra', called: true },
      { text: '/idinfo', called: false },
      { text: '/id2', called: false },
    ]);
  });
});

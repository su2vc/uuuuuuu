import test from 'node:test';
import assert from 'node:assert/strict';
import { basicAuth, httpsUrl, postFunction, transferFiles } from '../src/shared/cloud.js';
import { formatBytes } from '../src/pages/travel-journal/usage.js';

test('FC rejects insecure destinations and embedded credentials before sending', () => {
  for (const url of ['http://example.org', 'https://user@example.org', 'https://example.org/?key=x', 'https://example.org/#x']) {
    assert.throws(() => postFunction(url, {}, { send: () => assert.fail() }), /HTTPS/);
  }
  assert.throws(() => httpsUrl('http://example.org/media?x=y', { signed: true }));
});

test('only authenticated calls carry authorization, with no cookies, referrer or redirects', async () => {
  const signal = new AbortController().signal;
  for (const authorization of [undefined, basicAuth('owner', '密码')]) {
    const send = async (url, options) => {
      assert.equal(url, 'https://example.org/');
      assert.equal(options.headers.Authorization, authorization);
      assert.equal(options.cache, 'no-store');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      assert.equal(options.referrerPolicy, 'no-referrer');
      assert.equal(options.signal, signal);
      return Response.json(JSON.parse(options.body));
    };
    const result = await postFunction('https://example.org', { action: 'read' }, { authorization, signal, send });
    assert.deepEqual(await result.json(), { action: 'read' });
  }
});

test('media sizes use binary units', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.5 KiB');
  assert.equal(formatBytes(25 * 1024 ** 2), '25.0 MiB');
  assert.equal(formatBytes(2 * 1024 ** 3), '2.0 GiB');
});

test('并发上传遇到失败，等待已经开始的上传结束后才返回', async () => {
  let finish;
  const inFlight = new Promise(resolve => { finish = resolve; });
  const started = [];
  const batch = transferFiles([0, 1, 2], 2, async index => {
    started.push(index);
    if (index === 0) throw new Error('上传失败');
    await inFlight;
  });
  let settled = false;
  const rejected = assert.rejects(batch, /上传失败/).then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started, [0, 1]);
  assert.equal(settled, false);
  finish();
  await rejected;
  assert.deepEqual(started, [0, 1]);
});

test('上传重试遇到权限拒绝或已取消时立即停止', async () => {
  const { retryTransfer } = await import('../src/shared/cloud.js');
  let attempts = 0;
  const fail = async () => { attempts++; throw Object.assign(new Error('禁止'), { status: 403 }); };
  await assert.rejects(retryTransfer(fail), { status: 403 });
  await assert.rejects(retryTransfer(fail, AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(attempts, 1);
});

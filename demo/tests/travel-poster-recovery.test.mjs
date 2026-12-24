import test from 'node:test';
import assert from 'node:assert/strict';
import { cachedPoster, captureOnPlayback, posterKey, watchPoster } from '../src/pages/travel-journal/recoverPoster.js';

test('real posters are left alone and older placeholder hashes remain recoverable', () => {
  const blob = { hash: 'video-id' };
  assert.equal(posterKey({ blob, poster: { hash: 'actual-poster' } }), null);
  assert.equal(posterKey({ blob, pendingPoster: true }), blob.hash);
  assert.equal(posterKey({ blob, poster: { hash: 'e455eed02aa8d9386af3578b09ab73f178006af4e45aae4f06687be4c649b5a3' } }), blob.hash);
});

test('playback publishes the presented frame to mounted cards without opening another video', t => {
  let callback, requests = 0, displayed;
  globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
  globalThis.document = { createElement(tag) { assert.equal(tag, 'canvas'); return {
    getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,abc',
  }; } };
  t.after(() => { delete globalThis.document; delete globalThis.IntersectionObserver; });
  const key = 'draft:playback:6';
  const stop = watchPoster({}, key, { url() { requests++; } }, url => { displayed = url; });
  const video = Object.assign(new EventTarget(), { duration: 9, videoWidth: 640, videoHeight: 480, readyState: 3,
    requestVideoFrameCallback(cb) { callback = cb; return 1; }, cancelVideoFrameCallback() {} });
  const release = captureOnPlayback(video, key);
  video.dispatchEvent(new Event('playing'));
  assert.equal(displayed, undefined);
  callback(0, { mediaTime: 0 }); assert.equal(displayed, undefined);
  callback(0, { mediaTime: 4.5 }); assert.equal(displayed, 'data:image/jpeg;base64,abc'); assert.equal(cachedPoster(key), displayed);
  assert.equal(requests, 0); release(); stop();
});

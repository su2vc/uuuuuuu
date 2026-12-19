import test from 'node:test';
import assert from 'node:assert/strict';
import { watchVideoPlayback } from '../src/shared/audio/videoPlayback.js';

test('仅在最后一个视频暂停、关闭或加载失败后恢复音乐，退出清理监听', () => {
  let checkRemoved, observing = false;
  globalThis.MutationObserver = class {
    constructor(fn) { checkRemoved = fn; }
    observe() { observing = true; }
    disconnect() { observing = false; }
  };
  globalThis.HTMLVideoElement = class { isConnected = true; paused = false; };
  const first = new HTMLVideoElement(), next = new HTMLVideoElement();
  const events = new Map(), states = [];
  const root = {
    querySelectorAll: () => [first],
    addEventListener: (name, fn) => events.set(name,fn),
    removeEventListener: name => events.delete(name)
  };
  try {
    const stop = watchVideoPlayback(root, state => states.push(state));
    assert.ok(observing);
    events.get('play')({target:next});
    first.paused = true;
    events.get('pause')({target:first});
    assert.deepEqual(states,[true]);
    next.isConnected = false;
    checkRemoved();
    assert.equal(observing,false);
    first.paused = false;
    events.get('play')({target:first});
    first.error = {};
    events.get('error')({target:first});
    assert.deepEqual(states,[true,false,true,false]);
    stop();
    assert.equal(events.size,0);
    assert.equal(observing,false);
  } finally {
    delete globalThis.HTMLVideoElement;
    delete globalThis.MutationObserver;
  }
});

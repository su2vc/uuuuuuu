import assert from 'node:assert/strict';
import test from 'node:test';
import { observeVideoPreload } from '../src/pages/game-album/videoPreload.js';

function fixture() {
  let notify, options, timer, disconnects = 0, loads = 0;
  const sibling = { paused: true };
  const root = { querySelectorAll: () => [video, sibling] };
  const video = { paused: true, closest(selector) { assert.equal(selector, '.memories'); return root; } };
  class Observer {
    constructor(callback, config) { notify = callback; options = config; }
    observe(element) { assert.equal(element, video); }
    disconnect() { disconnects++; }
  }
  const clock = {
    setTimeout(fn, delay) { assert.equal(delay, 220); timer = fn; return 1; },
    clearTimeout() { timer = undefined; },
  };
  const dispose = observeVideoPreload(video, () => loads++, Observer, clock);
  return { root, dispose, sibling, options, get loads() { return loads; }, get disconnects() { return disconnects; },
    intersect: ratio => notify([{ intersectionRatio: ratio }]), tick() { timer?.(); } };
}

test('视频至少一半可见且停留后才预读一次', () => {
  const f = fixture();
  assert.equal(f.options.root, f.root);
  assert.equal(f.options.threshold, .5);
  f.intersect(.3); f.tick(); assert.equal(f.loads, 0);
  f.intersect(.6); assert.equal(f.loads, 0);
  f.tick(); assert.equal(f.loads, 1); assert.equal(f.disconnects, 1);
  f.intersect(1); f.tick(); assert.equal(f.loads, 1);
});

test('快速滚过或切游戏时取消待执行的预读', () => {
  const f = fixture();
  f.intersect(1); f.intersect(.2); f.tick(); assert.equal(f.loads, 0);
  f.intersect(.8); f.dispose(); f.tick(); f.intersect(1); f.tick();
  assert.equal(f.loads, 0); assert.equal(f.disconnects, 1);
});

test('有视频在播时不抢带宽，重新进入视口可恢复预读', () => {
  const f = fixture();
  f.intersect(1); f.sibling.paused = false; f.tick(); assert.equal(f.loads, 0);
  f.intersect(0); f.sibling.paused = true; f.intersect(.8); f.tick();
  assert.equal(f.loads, 1);
});

test('无法检测视口时留给用户点击播放', () => {
  let loads = 0;
  const dispose = observeVideoPreload({}, () => loads++, null);
  assert.equal(loads, 0); dispose();
});

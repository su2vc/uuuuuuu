import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackgroundMusic } from '../src/shared/audio/backgroundMusic.js';

import { arrange } from '../src/shared/audio/scores.js';

function fixture({ suspended = false } = {}) {
  let allowed = true, contexts = 0, starts = 0, blocked = 0, finishResume;
  const gains = [], pitches = [];
  const param = () => ({ value: 0,
    cancelScheduledValues() {},
    setValueAtTime(value) { this.value = value; },
    setTargetAtTime(value) { this.value = value; },
    linearRampToValueAtTime(value) { this.value = value; },
    exponentialRampToValueAtTime(value) { this.value = value; }
  });
  const node = () => ({ connect() { return this; }, disconnect() {}, start() { starts++; pitches.push(this.frequency.value); }, stop() {}, frequency: param() });
  const context = {
    state: suspended ? 'suspended' : 'running', currentTime: 0,
    createGain() { const gain = { ...node(), gain: param() }; gains.push(gain); return gain; },
    createOscillator: node,
    resume() {
      if (context.state === 'running') return Promise.resolve();
      return new Promise(resolve => { finishResume = () => { context.state = 'running'; resolve(); }; });
    }
  };
  const music = createBackgroundMusic({
    getContext: () => { contexts++; return context; }, canPlay: () => allowed, onBlocked: () => blocked++
  });
  return { music, gains, pitches, context, get contexts() { return contexts; }, get starts() { return starts; }, get blocked() { return blocked; },
    allow: value => allowed = value, resume: () => finishResume?.() };
}

test('仅解锁后播放，视频暂停恢复遵守手动音乐开关', async () => {
  const f = fixture();
  try {
    f.music.setEntered(false);
    f.music.retry();
    f.music.sync();
    assert.equal(f.contexts, 0);
    f.music.setEntered(true);
    await new Promise(setImmediate);
    assert(f.starts > 0);
    const master = f.gains[0].gain;
    assert.equal(master.value, .55);
    f.allow(false); f.music.sync();
    assert.equal(master.value, 0);
    f.allow(true); f.music.sync();
    await new Promise(setImmediate);
    assert.equal(master.value, .55);
    f.music.setEnabled(false);
    f.allow(false); f.music.sync(); f.allow(true); f.music.sync();
    assert.equal(master.value, 0);
    f.music.setEnabled(true);
    await new Promise(setImmediate);
    assert.equal(master.value, .55);
  } finally { f.music.dispose(); }
});

test('异步音频恢复期间退出、关音乐或开始视频不会迟到播放', async () => {
  for (const action of ['dispose', 'off', 'video']) {
    const f = fixture({ suspended: true });
    try {
      f.music.setEntered(true);
      if (action === 'dispose') f.music.dispose();
      if (action === 'off') f.music.setEnabled(false);
      if (action === 'video') f.allow(false);
      f.resume(); await new Promise(setImmediate);
      assert.equal(f.starts, 0);
      assert.equal(f.blocked, 0);
    } finally { f.music.dispose(); }
  }
});

test('四套独立曲谱的节奏、音色与循环边界有效，未知主题回退原曲', () => {
  const tracks = ['default','christmas','newYear','spring'].map(arrange);
  assert.deepEqual(arrange('unknown'), tracks[0]);
  assert.equal(new Set(tracks.map(track => track.duration)).size, 4);
  for (const {beat, duration, score} of tracks) {
    assert.equal(score[0].at,0);
    assert.ok(score.at(-1).at * beat < duration);
    assert.ok(score.every((e,i) => e.note > 0 && e.note < 128 && e.volume > 0 &&
      e.length * beat > (e.attack ?? .025) && (!i || score[i-1].at <= e.at)));
  }
});

test('更换主题后使用新曲，视频播放或手动静音时不抢播', async () => {
  const f = fixture();
  try {
    f.music.setEntered(true,'default');
    await new Promise(setImmediate);
    const first = f.pitches[0], starts = f.starts;
    f.allow(false);
    f.music.setEntered(true,'christmas');
    await new Promise(setImmediate);
    assert.equal(f.starts,starts);
    f.allow(true); f.music.sync();
    await new Promise(setImmediate);
    assert.notEqual(f.pitches[starts],first);
    const count = f.starts;
    f.music.setEnabled(false);
    f.music.setEntered(true,'newYear');
    await new Promise(setImmediate);
    assert.equal(f.starts,count);
    f.music.setEnabled(true);
    await new Promise(setImmediate);
    assert.ok(f.starts > count);
    assert.notEqual(f.pitches[count],f.pitches[starts]);
  } finally { f.music.dispose(); }
});

test('同主题跨页不重播，编辑室暂停后沿用原进度', async () => {
  const f = fixture();
  try {
    f.music.setEntered(true, 'christmas');
    await new Promise(setImmediate);
    const count = f.starts;
    f.context.currentTime = .5;
    f.music.setEntered(true, 'christmas');
    assert.equal(f.contexts, 1);
    f.music.setEntered(false);
    assert.equal(f.gains[0].gain.value, 0);
    f.context.currentTime = 10;
    f.music.setEntered(true, 'christmas');
    await new Promise(setImmediate);
    assert.equal(f.gains[0].gain.value, .55);
    assert.equal(f.starts, count, '恢复时不重放第一拍');
  } finally { f.music.dispose(); }
});

test('自动播放被拒后可通过交互启动，重复操作不重播，手动静音和编辑室不重试', async () => {
  const f = fixture({suspended:true});
  try {
    const resume = f.context.resume;
    f.context.resume = async () => { throw new DOMException('需要手势','NotAllowedError'); };
    f.music.setEntered(true);
    await new Promise(setImmediate);
    assert.equal(f.blocked,0);
    assert.equal(f.starts,0);
    f.context.resume = resume;
    f.music.retry();
    f.resume();
    await new Promise(setImmediate);
    assert.ok(f.starts > 0);
    const attempts = f.contexts;
    f.music.retry();
    f.music.setEnabled(false);
    f.music.retry();
    f.music.setEntered(false);
    f.music.setEnabled(true);
    f.music.retry();
    assert.equal(f.contexts,attempts);
  } finally { f.music.dispose(); }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the journal shows storage usage only in its private cloud session', async () => {
  const vite = await createServer({
    server: { middlewareMode: true, ws: false, watch: null, warmup: { clientFiles: [] } },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { default: Workspace } = await vite.ssrLoadModule('/src/pages/travel-journal/JournalWorkspace.jsx');
    const render = cloud => renderToStaticMarkup(createElement(Workspace, { cloud, initialRows: [] }));
    const local = render();
    assert.match(local, /临时预览/);
    assert.match(local, /刷新或退出后清空记录/);
    assert.doesNotMatch(local, /世界很大，慢慢走|选一座去过的城市|写下那天的故事/);
    assert.match(local, /选择旅行地点/);
    assert.match(local, /journal-cover.webp/);
    const { JournalGate } = await vite.ssrLoadModule('/src/pages/travel-journal/JournalGate.jsx');
    const gate = renderToStaticMarkup(createElement(JournalGate));
    assert.match(gate, /aria-label="暗号"/);
    assert.doesNotMatch(gate, /placeholder=|输入暗号/);
    assert.match(gate, /type="password"/);
    assert.match(gate, /打开手帐/);
    assert.doesNotMatch(gate, /云端|管理密码|打开我的旅程/);
    const { JournalCover } = await vite.ssrLoadModule('/src/pages/travel-journal/JournalCover.jsx');
    const picking = renderToStaticMarkup(createElement(JournalCover, { picking: true }));
    assert.match(picking, /旅程从哪里开始/);
    assert.doesNotMatch(picking, /<button/);
    const area = { place: '曼谷', country: '泰国', region: { level: 'ADM1', countryCode: 'THA' } };
    const selected = renderToStaticMarkup(createElement(JournalCover, { candidate: area }));
    assert.match(selected, /曼谷/);
    assert.match(selected, /记录这里的旅行/);
    assert.match(local, /travel-map-outline[^>]*><path d="M/);
    assert.doesNotMatch(local, /2006.01.01|示例记录/);
    assert.doesNotMatch(local, /锁定手帐|公网流量/);
    const online = render({ usage: () => ({ bytes: 1024 ** 2, files: 1 }) });
    assert.doesNotMatch(online, /锁定手帐/);
    assert.match(online, /选择旅行地点/);
    assert.match(online, /travel-map-outline/);
    assert.match(online, /1\.0 MiB/);
    assert.match(online, /导出包含全部照片和视频/);
    assert.doesNotMatch(online, /云端|公网流量|管理密码/);
    assert.doesNotMatch(online, /临时预览/);
  } finally {
    await vite.close();
  }
});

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
    assert.match(local, /仅本机/);
    assert.doesNotMatch(local, /锁定手帐|公网流量/);
    const online = render({ usage: () => ({ bytes: 1024 ** 2, files: 1 }) });
    assert.match(online, /锁定手帐/);
    assert.match(online, /1\.0 MiB/);
    assert.match(online, /公网流量/);
    assert.doesNotMatch(online, /仅本机/);
  } finally {
    await vite.close();
  }
});

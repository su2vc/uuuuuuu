// Credentials belong to FC only. Never forward them to a signed OSS URL.
export const privateRequest = Object.freeze({
  credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
});

export function httpsUrl(value, { signed = false } = {}) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || (!signed && url.search)) {
    throw new Error('请配置安全的 HTTPS 服务地址。');
  }
  return url.href;
}

export function basicAuth(user, password) {
  const bytes = new TextEncoder().encode(user + ':' + password);
  return 'Basic ' + btoa(String.fromCharCode(...bytes));
}

// Keep response codes visible to each page's own conflict and error handling.
export function postFunction(endpoint, body, { authorization, signal, send = fetch } = {}) {
  const url = httpsUrl(endpoint);
  const headers = { 'Content-Type': 'application/json' };
  if (authorization) headers.Authorization = authorization;
  return send(url, { ...privateRequest, signal, headers, method: 'POST', body: JSON.stringify(body) });
}

// Wait for in-flight work to settle before returning a failure to the editor.
export async function transferFiles(items, concurrency, transfer, signal) {
  const results = new Array(items.length);
  let next = 0;
  let failed = false;
  async function worker() {
    try {
      while (!failed && next < items.length) {
        signal?.throwIfAborted();
        const index = next++;
        results[index] = await transfer(items[index], index);
      }
    } catch (error) {
      failed = true;
      throw error;
    }
  }
  const workers = await Promise.allSettled(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  const failure = workers.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
  signal?.throwIfAborted();
  return results;
}

// Retry only repeatable operations. Version commits and multipart start/finish
// have their own recovery rules and must never be replayed here.
export async function retryTransfer(operation, signal) {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try { return await operation(); }
    catch (error) {
      const transient = error instanceof TypeError || error.name === 'TimeoutError' || [408, 429, 500, 502, 503, 504].includes(error.status);
      if (!transient || attempt >= 2 || signal?.aborted) throw error;
      await new Promise(resolve => setTimeout(resolve, 300 * 2 ** attempt));
    }
  }
}

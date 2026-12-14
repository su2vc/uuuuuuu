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

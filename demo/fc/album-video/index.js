const { timingSafeEqual, createHash } = require('node:crypto');
const hash = text => createHash('sha256').update(text).digest();

async function respond({ origin, authorization, method, data }, credentials) {
  const allowed = process.env.EDITOR_ORIGIN || 'https://7uuuuuuu.cn';
  // FC's authenticated HTTP trigger supplies CORS headers, including on failures.
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  const reply = (statusCode, value) => ({ statusCode, headers, body: JSON.stringify(value) });
  if (origin && origin !== allowed) return reply(403, { error: '来源不允许' });
  if (method === 'OPTIONS') return reply(200, {});
  if (method !== 'POST') return reply(405, { error: '请求方式错误' });
  if (data.length > 512 * 1024) return reply(413, { error: '清单太大' });
  let body;
  try { body = JSON.parse(data); } catch { return reply(400, { error: '请求格式错误' }); }
  const token = process.env.EDITOR_TOKEN;
  const publicRead = body?.action === 'published' && process.env.ALBUM_PUBLISHED === 'true';
  if (!publicRead && (!token || token.length < 24 || !timingSafeEqual(hash(authorization || ''), hash('Bearer ' + token)))) {
    return reply(401, { error: '管理口令不正确或尚未配置' });
  }
  if (!body?.action) return reply(400, { error: '缺少操作' });
  const { bucket, region, run, ClientError } = await import('./catalog.mjs');
  try {
    const OSS = require('ali-oss');
    const oss = new OSS({ bucket, region, secure: true, authorizationV4: true,
      accessKeyId: credentials.accessKeyId, accessKeySecret: credentials.accessKeySecret,
      stsToken: credentials.securityToken });
    const result = await run(oss, require('./seed.json'), publicRead ? { action: 'read' } : body);
    return reply(200, result);
  } catch (error) {
    if (error instanceof ClientError) return reply(error.status, { error: error.message });
    console.error('OSS', error.code, error.requestId);
    return reply(502, { error: '存储请求失败，请检查函数角色、目录权限和网络' });
  }
}

// Function Compute 3.0 built-in HTTP event.
exports.handler = async (event, context) => {
  const request = JSON.parse(event.toString());
  const headers = Object.fromEntries(Object.entries(request.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return respond({
    method: request.requestContext.http.method, origin: headers.origin, authorization: headers.authorization,
    data: Buffer.from(request.body || '', request.isBase64Encoded ? 'base64' : 'utf8')
  }, context.credentials);
};

// Web function on a current Node.js runtime.
if (require.main === module) {
  require('node:http').createServer(async (request, response) => {
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > 512 * 1024) return response.writeHead(413).end();
        chunks.push(chunk);
      }
      const result = await respond({ ...request.headers, method: request.method, data: Buffer.concat(chunks) }, {
        accessKeyId: request.headers['x-fc-access-key-id'] || process.env.ALIBABA_CLOUD_ACCESS_KEY_ID,
        accessKeySecret: request.headers['x-fc-access-key-secret'] || process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET,
        securityToken: request.headers['x-fc-security-token'] || process.env.ALIBABA_CLOUD_SECURITY_TOKEN
      });
      response.writeHead(result.statusCode, result.headers).end(result.body);
    } catch { response.writeHead(500).end(); }
  }).listen(9000, '0.0.0.0');
}

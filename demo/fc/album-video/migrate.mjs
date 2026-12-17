import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { bucket, region } from './catalog.mjs';
import { current, readSnapshot, commit } from './versions.mjs';
import { validateContent } from '../../src/pages/game-album/content.js';
import { isClip } from '../../src/pages/game-album/catalogModel.mjs';

export async function migrate(oss, source, write = false) {
  validateContent(source);
  if (!source.birthdayTitle) throw new Error('缺少生日标题');
  let head = await current(oss);
  if (!head && write) {
    await commit(oss, source, null);
    head = await current(oss);
  }
  if (!head) throw new Error('未找到正式版本');
  const content = validateContent(await readSnapshot(oss, head.hash));
  if (!isDeepStrictEqual(content, source)) throw new Error('云端已有不同内容，已停止，未覆盖云端版本');
  return head;
}

async function main() {
  const mode = process.argv[2] || '--dry-run';
  if (!['--dry-run', '--apply', '--verify'].includes(mode)) throw new Error('不支持的操作');
  const source = JSON.parse(await readFile(new URL('../../public/content.json', import.meta.url)));
  const memories = source.games.flatMap(g => g.memories);
  console.log('游戏', source.games.length, '笔记', memories.filter(m => m.type === 'text').length,
    '照片', memories.flatMap(m => m.images ?? []).length, '视频', memories.filter(isClip).length);
  if (mode === '--dry-run') {
    const files = new Map();
    const oss = {
      async get(key) {
        if (!files.has(key)) throw Object.assign(new Error(), { code: 'NoSuchKey' });
        return { content: files.get(key) };
      },
      async put(key, bytes) { files.set(key, bytes); },
      async append(key, bytes) { files.set(key, Buffer.concat([files.get(key) ?? Buffer.alloc(0), bytes])); }
    };
    console.log('本地演练，未连接云端', await migrate(oss, source, true));
    return;
  }
  const { ALIBABA_CLOUD_ACCESS_KEY_ID: accessKeyId, ALIBABA_CLOUD_ACCESS_KEY_SECRET: accessKeySecret,
    ALIBABA_CLOUD_SECURITY_TOKEN: stsToken } = process.env;
  if (!accessKeyId || !accessKeySecret || !stsToken) throw new Error('需要已授权环境中的阿里云临时凭证');
  const { default: OSS } = await import('ali-oss');
  const oss = new OSS({ bucket, region, secure: true, authorizationV4: true, accessKeyId, accessKeySecret, stsToken });
  const online = await fetch('https://7uuuuuuu.cn/content.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!online.ok || !isDeepStrictEqual({ birthdayTitle: source.birthdayTitle, ...await online.json() }, source)) {
    throw new Error('公开清单与迁移源不一致，请先核对版本');
  }
  const result = await migrate(oss, source, mode === '--apply');
  const { readPublished } = await import('../../src/pages/game-album/videoCatalog.js');
  const published = await readPublished(AbortSignal.timeout(15000), (url, options) =>
    fetch(url, { ...options, headers: { Origin: 'https://7uuuuuuu.cn', Referer: 'https://7uuuuuuu.cn/' } })
      .then(response => {
        if (!['*', 'https://7uuuuuuu.cn'].includes(response.headers.get('access-control-allow-origin'))) {
          throw new Error('请核对 OSS 访客跨域读取权限');
        }
        return response;
      }));
  if (!isDeepStrictEqual(published, source)) throw new Error('访客回读与迁移源不一致');
  console.log('OSS 和访客回读均与迁移源一致', result);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.code || error.message);
    process.exitCode = 1;
  });
}

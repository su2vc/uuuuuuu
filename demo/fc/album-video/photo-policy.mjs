// Generate a reviewable optional policy. No cloud calls or role changes.
import { readFile } from 'node:fs/promises';

const { games } = JSON.parse(await readFile(new URL('../../public/content.json', import.meta.url)));
const bucket = 'acs:oss:*:*:uu-memories-1';
const prefixes = games.map(({ id }) => {
  if (!/^[a-z0-9_-]+$/.test(id)) throw new Error('游戏 ID 不符合目录规则');
  return 'uu-album/games/' + id + '/photos/';
});
console.log(JSON.stringify({
  Version: '1',
  Statement: [
    { Effect: 'Allow', Action: ['oss:ListObjects'], Resource: [bucket],
      Condition: { StringEquals: { 'oss:Prefix': prefixes } } },
    { Effect: 'Allow', Action: ['oss:PutObject'],
      Resource: prefixes.flatMap(dir => ['jpg', 'png', 'webp'].map(ext => bucket + '/' + dir + 'editor-*.' + ext)) }
  ]
}));

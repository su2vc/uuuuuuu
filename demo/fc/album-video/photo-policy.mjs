// Only list game photo folders and write editor-generated images. New games
// use the same directory convention, so adding one requires no RAM changes.
import { readFile } from 'node:fs/promises';
const policy = JSON.parse(await readFile(new URL('ram-policy.json', import.meta.url)));
console.log(JSON.stringify({
  Version: policy.Version,
  Statement: policy.Statement.filter(rule => JSON.stringify(rule).includes('uu-album/games/'))
}, null, 2));

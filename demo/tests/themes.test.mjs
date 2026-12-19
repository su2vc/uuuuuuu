import test from 'node:test';
import assert from 'node:assert/strict';
import { isGreetingDay, defaults, parseTheme, resolveTheme, holidays } from '../src/themes/rules.js';
import { readTheme, themeKey } from '../src/themes/store.js';
import { runAlbum } from '../fc/album-video/catalog.mjs';

const automatic = { ...defaults, auto:true };
const date = value => Date.parse(value + 'T00:00:00+08:00');
test('自动模式使用北京时间，跨年首尾均包含，手动模式优先', () => {
  for (const [time, id] of Object.entries({
    '2026-12-14':'default','2026-12-15':'christmas','2026-12-26':'christmas',
    '2026-12-27':'newYear','2027-01-03':'newYear','2027-01-04':'default',
    '2027-02-04':'default','2027-02-05':'spring','2027-02-20':'spring','2027-02-21':'default'
  })) {
    assert.equal(resolveTheme(automatic, date(time)),id);
    assert.equal(resolveTheme(automatic, date(time)+86399999),id);
    assert.equal(resolveTheme(defaults,date(time)), 'default');
    assert.equal(resolveTheme({ ...defaults,manual:'spring' },date(time)), 'spring');
  }
  assert.equal(resolveTheme(automatic,date('2028-01-26')),'default');
  assert.equal(resolveTheme(automatic,date('2028-02-05')),'spring');
});
test('节日祝福仅在北京时间节日当天出现，包括手动主题，独立于装饰日期',()=>{
  for (const [id, day] of [['christmas','2026-12-25'],['newYear','2027-01-01'],['spring','2027-02-06'],['spring','2028-01-26']]) {
    assert.equal(isGreetingDay(id,date(day)-1),false);
    assert.equal(isGreetingDay(id,date(day)),true);
    assert.equal(isGreetingDay(id,date(day)+86399999),true);
    assert.equal(isGreetingDay(id,date(day)+86400000),false);
    assert.equal(isGreetingDay('default',date(day)),false);
  }
  assert.equal(isGreetingDay('spring',date('2027-02-05')),false);
  assert.equal(isGreetingDay('newYear',date('2026-12-25')),false);
});
test('主题和祝福使用白名单，未知属性不会写入',()=>{
  assert.deepEqual(parseTheme({...defaults,code:'ignored',greetings:{spring:'  新春  '}}), {...defaults,greetings:{spring:'新春'}});
  for (const bad of [{auto:'true'},{manual:'constructor'},{manual:'no'},{greetings:null},{greetings:{default:'x'}},{greetings:{newYear:'A'.repeat(37)}}])
    assert.throws(()=>parseTheme({...defaults,...bad}));
});
test('独立发布、自动切换、重新打开和恢复默认，不读取或写入游戏快照', async()=>{
  let bytes;
  const oss = {
    async get(key) {
      assert.equal(key,themeKey);
      if (!bytes) throw Object.assign(new Error(),{code:'NoSuchKey'});
      return {content:bytes};
    },
    async put(key,body) { assert.equal(key,themeKey); bytes=body; }
  };
  const call = body=>runAlbum(oss,body);
  const visit = ()=>readTheme(undefined,async(url,options)=>{
    assert.ok(url.endsWith('/'+themeKey));
    assert.equal(options.credentials,'omit');
    return new Response(bytes,{status:bytes ? 200:404});
  });
  assert.deepEqual(await visit(),defaults);
  assert.equal((await call({action:'getTheme'})).version,0);
  const save=(config,version)=>call({action:'saveTheme',version,config});
  await assert.rejects(save({...defaults,manual:'x'},0),{status:400});
  await save(automatic,0);
  await assert.rejects(save(defaults,0),{status:409});
  assert.deepEqual(await visit(),automatic);
  const christmas={...defaults,manual:'christmas',greetings:{christmas:'冬日快乐'}};
  await save(christmas,1);
  assert.deepEqual(await visit(),christmas);
  await save(defaults,2);
  assert.deepEqual(await visit(),defaults);
});

test('真实编辑组件渲染四套卡片，预览与选择分离，三套节日共用场景', async () => {
  const { createServer } = await import('vite');
  const { createElement: h } = await import('react');
  const { renderToStaticMarkup: render } = await import('react-dom/server');
  const vite = await createServer({
    server: { middlewareMode:true, ws:false, watch:null, warmup:{clientFiles:[]} },
    optimizeDeps:{ noDiscovery:true,include:[] }
  });
  try {
    const { ThemePanel } = await vite.ssrLoadModule('/src/pages/game-album/editor/ThemePanel.jsx');
    const { Theme } = await vite.ssrLoadModule('/src/themes/Theme.jsx');
    const { Scenery } = await vite.ssrLoadModule('/src/themes/Season.jsx');
    const panel = render(h(ThemePanel,{editor:{ draft:automatic,saved:defaults }}));
    assert.match(panel,/自动跟随节日/);
    assert.match(panel,/圣诞开始月份/);
    assert.match(panel,/恢复默认时间/);
    assert.doesNotMatch(panel,/跟随农历|>跨年<|>初一</);
    assert.equal(panel.match(/<select /g).length,holidays.length * 4);
    assert.match(panel,/春节除夕开始月份/);
    assert.match(panel,/春节除夕结束日期/);
    const { EntryGate } = await vite.ssrLoadModule('/src/entry/EntryGate.jsx');
    const covers = new Set();
    const { JournalGate } = await vite.ssrLoadModule('/src/pages/travel-journal/JournalGate.jsx');
    const { default: JournalWorkspace } = await vite.ssrLoadModule('/src/pages/travel-journal/JournalWorkspace.jsx');
    assert.match(panel,/aria-checked="true"/);
    assert.equal(panel.match(/aria-label="固定使用/g).length,4);
    assert.equal(panel.match(/aria-label="预览/g).length,4);
    assert.doesNotMatch(panel,/预演|倒计时/);
    assert.equal(panel.match(/id="message-/g).length,holidays.length);
    const { Greeting, Fireworks } = await vite.ssrLoadModule('/src/pages/game-album/HolidayMagic.jsx');
    const message = '新春快乐 🧑‍🎄';
    const wish = render(h(Greeting,{message}));
    assert.ok(wish.includes(message));
    assert.equal(wish.match(/animation-delay/g).length,6);
    assert.equal(render(h(Fireworks)).match(/class="fest-burst"/g).length,3);
    const { Opening } = await vite.ssrLoadModule('/src/pages/game-album/Opening.jsx');
    const { KeepsakeAudioProvider } = await vite.ssrLoadModule('/src/shared/audio/KeepsakeSound.jsx');
    const withAudio = (id, view) => render(h(KeepsakeAudioProvider,{},h(Theme,{override:id},view)));
    const initial = withAudio('spring',h(Opening));
    assert.match(initial,/长按 5 秒/);
    assert.doesNotMatch(initial,/fest-wish|fest-show|role="timer"/);
    for (const id of ['default','christmas','newYear','spring']) {
      const cover = withAudio(id,h(EntryGate));
      assert.match(cover,/aria-label="密码"/);
      assert.match(cover,/aria-label="进入"/);
      covers.add(cover.match(/<svg class="entry-view".*?<\/svg>/)[0]);
      const gate = withAudio(id,h(JournalGate));
      const journal = withAudio(id,h(JournalWorkspace,{initialRows:[]}));
      for (const html of [cover, gate]) assert.doesNotMatch(html, /keepsake-music-toggle/);
      assert.equal(journal.match(/aria-label="暂停背景音乐"/g)?.length, 1);
      assert.equal(gate.includes('fest-scenery'),id!=='default');
      assert.equal(journal.includes('fest-art'),id!=='default');
      assert.doesNotMatch(journal,/fest-scenery|云端手帐/);
      const scene = render(h(Theme,{override:id},h(Scenery)));
      assert.ok(scene.includes('data-season="'+id+'"'));
      assert.equal(scene.includes('fest-scenery'),id!=='default');
      assert.equal(scene.match(/<i /g)?.length ?? 0,id==='christmas' ? 48 : id==='default' ? 0 : 32);
      assert.equal(scene.match(/<svg/g)?.length ?? 0,id==='default'?0:2);
    }
    assert.equal(covers.size,4);
  } finally { await vite.close(); }
});

test('节日礼盒的缎带跟随盖子，切回默认时隐藏，共用材质只释放一次',async()=>{
  const THREE = await import('three');
  const { giftRibbon } = await import('../src/pages/game-album/giftRibbon.js');
  const { disposeScene } = await import('../src/pages/game-album/disposeScene.js');
  const root = new THREE.Group(), lid = new THREE.Group();
  root.add(lid);
  const material = new THREE.MeshToonMaterial();
  const show = giftRibbon(root,lid,material);
  assert.ok(lid.children[0].children.length>=5);
  show(false);
  assert.equal(lid.children[0].visible,false);
  assert.equal(root.children[1].visible,false);
  show(true);
  let count = 0;
  material.addEventListener('dispose',()=>count++);
  disposeScene(root);
  assert.equal(count,1);
});

test('旧配置沿用默认时间，跨年、单日和关闭日期规则按北京时间生效',()=>{
  const old = {auto:true,manual:'default',greetings:{}};
  assert.deepEqual(parseTheme(old),automatic);
  const config = parseTheme({...old,schedule:{
    christmas:{enabled:false,start:'12-01',end:'12-31'},
    newYear:{enabled:true,start:'12-20',end:'01-05'},
    spring:{enabled:true,start:'02-29',end:'02-29'}
  }});
  assert.equal(resolveTheme(config,date('2026-12-20')-1),'default');
  assert.equal(resolveTheme(config,date('2026-12-20')),'newYear');
  assert.equal(resolveTheme(config,date('2027-01-06')-1),'newYear');
  assert.equal(resolveTheme(config,date('2027-01-06')),'default');
  assert.equal(resolveTheme(config,date('2027-02-06')),'default');
  assert.equal(resolveTheme(config,date('2028-02-29')),'spring');
  assert.equal(resolveTheme(config,date('2028-03-01')),'default');
  assert.equal(resolveTheme({...config,auto:false,manual:'christmas'}),'christmas');
});
test('旧春节时间转为固定月日，所有节日使用相同的日期校验与冲突规则',()=>{
  const range = {enabled:true,start:'02-01',end:'02-08'};
  const lunar={enabled:true,lunar:true,start:1,end:3};
  const config = parseTheme({...automatic,schedule:{spring:lunar}});
  assert.deepEqual(config.schedule.spring,{enabled:true,start:'02-06',end:'02-08'});
  assert.deepEqual(parseTheme({...automatic,schedule:{spring:{...lunar,start:0,end:15}}}),automatic);
  assert.equal(resolveTheme(config,date('2027-02-05')),'default');
  assert.equal(resolveTheme(config,date('2027-02-06')),'spring');
  assert.equal(resolveTheme(config,date('2027-02-08')),'spring');
  assert.equal(resolveTheme(config,date('2027-02-09')),'default');
  assert.throws(()=>parseTheme({...automatic,schedule:{christmas:range,spring:config.schedule.spring}}),/重叠/);
  for(const schedule of [null,[],{bogus:range},{spring:null},{spring:{...lunar,start:4}},
    {spring:{...lunar,end:16}},{newYear:lunar},{newYear:{...range,enabled:0}},
    {spring:{...range,end:'02-30'}},{christmas:{...range,start:'00-01'}},
    {newYear:{...range,start:'12-26',end:'01-02'}},{spring:{...range,start:'01-02'}}])
    assert.throws(()=>parseTheme({...automatic,schedule}));
});
test('服务端拒绝冲突并保留已发布日期，旧编辑页不能覆盖新时间',async()=>{
  let content;
  const oss = {
    async get(){ if(!content) throw Object.assign(new Error(),{code:'NoSuchKey'}); return {content}; },
    async put(key,body){assert.equal(key,themeKey);content=body;}
  };
  const save=(version,config)=>runAlbum(oss,{action:'saveTheme',version,config});
  const schedule={...defaults.schedule,christmas:{enabled:true,start:'11-01',end:'12-24'}};
  await save(0,{...automatic,schedule});
  await assert.rejects(save(1,{...automatic,schedule:{christmas:{...schedule.christmas,end:'12-31'}}}),{status:400});
  const old=await save(1,{auto:true,manual:'default',greetings:{}});
  assert.deepEqual(old.schedule,schedule);
  assert.equal(resolveTheme(await readTheme(null,async()=>new Response(content)),date('2026-11-02')),'christmas');
});

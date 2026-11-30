const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {chromium} = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
let base = process.env.HOK_QA_BASE_URL;
let server;
const dir = path.resolve(__dirname,'../output/qa');
(async () => {
  if (!base) {
    const root = path.resolve(__dirname,'../site/dist');
    server = require('node:http').createServer((req,res)=>{
      const target = path.resolve(root, '.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      if(target!==root && !target.startsWith(root+path.sep)){res.writeHead(403).end();return}
      const file=target===root?path.join(root,'index.html'):target;
      if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
      res.setHeader('Content-Type', file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.json')?'application/json':'application/octet-stream');
      fs.createReadStream(file).pipe(res);
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    base='http://127.0.0.1:'+server.address().port+'/';
  }
  const browser = await chromium.launch({channel:'msedge',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1000},colorScheme:'light'});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    const f = await (await page.request.get(base+'current.json')).json();
    const daily = new Map(f.daily['全分段'].map(r=>[r.id,r]));
    const arena = new Map(f.arena.map(r=>[r.id,r]));
    const score = (r,w) => r.score == null ? null : w*r.E+(1-w)*r.B;
    function expected(tab,w=.65,paired=false) {
      return f.heroes.map(h=>{
        const a=score(arena.get(h.id),w),d=score(daily.get(h.id),w);
        const c=d==null?null:a==null?d:.3*a+.7*d;
        return {...h,v:tab==='arena'?a:tab==='rank'?d:c,p:a!=null&&d!=null};
      }).filter(r=>r.v!=null&&(!paired||r.p)).sort((a,b)=>b.v-a.v||a.id-b.id);
    }
    async function verify(tab,w=.65,paired=false){
      await page.waitForSelector('.md-row');
      assert.deepEqual(await page.locator('.md-row .md-person strong').allTextContents(),expected(tab,w,paired).slice(0,10).map(r=>r.name));
      assert.deepEqual(await page.locator('.md-score b').allTextContents(),expected(tab,w,paired).slice(0,10).map(r=>r.v.toFixed(1)));
    }
    await page.goto(base+'?view=1&tab=overall'); await verify('overall');
    await page.getByRole('heading',{name:'朱雀门夜报'}).waitFor();
    const years=[...new Set(f.bpEvents.map(e=>String(e.year)))].sort();
    const lamps=page.locator('.ng-lamp-button');
    assert.deepEqual(await lamps.locator('b').allTextContents(),years);
    const scores=page.locator('.ng-scores>button');
    assert.deepEqual(await scores.locator('strong').allTextContents(),expected('overall').slice(0,5).map(r=>r.name));
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({animations:'disabled',path:path.join(dir,'current-desktop.png')});
    await page.getByRole('button',{name:'Ⅱ 暂停动效'}).click();
    assert.equal(await page.locator('.ng-scene').getAttribute('data-moving'),'no');
    await page.getByRole('button',{name:'▷ 开启动效'}).click();
    await lamps.first().click();
    const firstEvents=f.bpEvents.filter(e=>String(e.year)===years[0]);
    assert((await page.locator('.ng-dispatch').innerText()).includes(firstEvents.reduce((n,e)=>n+e.games,0).toLocaleString('zh-CN')+' 局'));
    assert.equal(await page.getByLabel('赛事年份').inputValue(),years[0]);
    assert.deepEqual(await scores.locator('b').allTextContents(),expected('overall').slice(0,5).map(r=>r.v.toFixed(1)));
    await lamps.first().press('ArrowRight');
    assert.equal(await lamps.nth(1).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'收起战报'}).click();
    assert.equal(await page.locator('.ng-dispatch').count(),0);
    await scores.first().click(); await page.getByRole('dialog').waitFor();
    assert((await page.locator('.md-detail').innerText()).includes(expected('overall')[0].name));
    await page.keyboard.press('Escape');
    for(const [label,id] of [['赛事','arena'],['日常','rank'],['综合','overall']]){
      await page.locator('.ng-switch').getByRole('button',{name:label,exact:true}).click();
      await verify(id);
      assert.equal(new URL(page.url()).searchParams.get('tab'),id);
    }
    await page.getByRole('button',{name:'因子分布'}).click();
    assert.equal(await page.locator('.recharts-symbols').count(),expected('overall').length);
    await page.getByRole('button',{name:'排名明细'}).click();
    await page.getByLabel('仅看双场景').check(); await verify('overall',.65,true);
    await page.getByLabel('仅看双场景').uncheck();
    await page.getByRole('slider').focus(); await page.keyboard.press('ArrowRight'); await verify('overall',.7);
    await page.getByRole('button',{name:'恢复默认 65 / 35'}).click(); await verify('overall');
    await page.locator('.md-row').first().click(); await page.getByRole('dialog').waitFor();
    assert((await page.locator('.md-detail').innerText()).includes(f.event)); await page.keyboard.press('Escape');
    await page.getByLabel('查找英雄').fill('赵云'); assert.equal(await page.locator('.md-row').count(),1);
    await page.getByLabel('查找英雄').fill('XXXX'); await page.getByRole('button',{name:'清除筛选'}).click();
    await page.getByRole('button',{name:'再看 20 位 ↓'}).click(); assert.equal(await page.locator('.md-row').count(),30);
    await page.getByLabel('推荐分路').selectOption('打野'); assert((await page.locator('.md-row .md-person small').allTextContents()).every(s=>s.includes('打野')));
    await page.getByLabel('赛事年份').selectOption('2019'); assert.match(await page.locator('.md-bp-figure').innerText(),/蓝方胜率 —/);
    for(const [tab,label] of [['arena','赛事强度'],['rank','日常游戏强度']]){
      await page.goto(base+'?view=1&tab='+tab); await verify(tab);
      assert((await page.locator('.md-section-head h2').first().innerText()).includes(tab==='rank'?'日常':'赛事'));
    }
    await page.getByLabel('排位分段').selectOption('巅峰千强');
    await page.locator('.md-row').first().click(); assert((await page.locator('.md-detail').innerText()).includes('巅峰千强'));await page.keyboard.press('Escape');
    for(const width of [390,320,768,1024]){
      await page.setViewportSize({width,height:844});await page.goto(base+'?view=1&tab=overall');await verify('overall');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width);
      if(width<=390){
        for(const lamp of await lamps.all()){
          const rect=await lamp.boundingBox();
          assert(rect && rect.width>=36 && rect.x>=0 && rect.x+rect.width<=width,'lamp clipped at '+width);
        }
        if(width===390)await page.screenshot({animations:'disabled',path:path.join(dir,'current-mobile.png')});
        await lamps.last().click();
        const panel=page.locator('.ng-dispatch');
        assert(await panel.isVisible());
        await panel.getByRole('link').click(); assert.equal(new URL(page.url()).hash,'#bp-history');
      }
    }
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'}); await page.goto(base+'?view=1&tab=overall'); await verify('overall');
    assert.equal(await page.locator('.ng-scene').getAttribute('data-moving'),'no');
    assert.equal(await page.locator('.ng-lamp-silk').first().evaluate(el=>getComputedStyle(el).animationName),'none');
    await page.goto(base+'archive.html?view=1&tab=overall');await page.locator('.sb-hero-tile').first().waitFor({timeout:60000});
    await page.goto(base+'reports/index.html?view=1');await page.locator('.hok-research').waitFor({timeout:60000});
    assert.deepEqual(errors,[]);console.log('PASS: lantern dispatch and year sync, independent current scores, interactive top five, tab URLs, keyboard, pause, reduced motion, scores, factors, filters, BP archive, four widths, historical board and report',base);
  } finally {await browser.close();server?.close();}
})().catch(e=>{console.error(e);server?.close();process.exitCode=1;});

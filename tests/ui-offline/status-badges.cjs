const { chromium } = require(process.env.ETHRA_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs');
const http = require('http');
const assert = require('assert/strict');

(async () => {
  const root = process.env.ETHRA_UX_SITE;
  const server = http.createServer((req, res) => {
    const requested = req.url.split('?')[0];
    const file = ['/ui.js','/ui.css'].includes(requested) ? requested : '/index.html';
    res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(fs.readFileSync(root + file));
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
  const results=[];
  try {
    for (const width of [1440,768,390,320]) {
      const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
      await context.route('**/*',route=>route.request().url().startsWith(origin) ? route.continue() : route.abort());
      for (const route of ['/dashboard','/status-visual-fixture']) {
        const page=await context.newPage();
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.goto(origin+route);
        await page.locator('[data-status-badge]').first().waitFor();
        for (const zoom of [1,2]) {
          await page.evaluate(z=>{document.body.style.zoom=String(z);},zoom);
          const metrics=await page.evaluate(()=>{
            const elements=[...document.querySelectorAll('[data-status-badge]')];
            const failures=elements.flatMap(badge=>{
              const range=document.createRange();range.selectNodeContents(badge);
              const lines=new Set([...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>Math.round(r.top)));
              const rect=badge.getBoundingClientRect(),cell=badge.closest('td')?.getBoundingClientRect();
              const style=getComputedStyle(badge);
              const valid=lines.size===1&&badge.getClientRects().length===1&&style.whiteSpace==='nowrap'&&badge.scrollWidth<=badge.clientWidth+1&&(!cell||(rect.left>=cell.left-1&&rect.right<=cell.right+1));
              return valid?[]:[{label:badge.textContent.trim(),lines:lines.size,display:style.display,width:rect.width}];
            });
            return {badges:elements.length,failures,overflow:document.documentElement.scrollWidth-innerWidth,nested:document.querySelectorAll('[data-status-badge] [data-status-badge]').length,writes:globalThis.__uxWrites||0};
          });
          const result={width,zoom,route,...metrics,errors};results.push(result);
          assert.ok(metrics.badges>0);
          assert.deepEqual(metrics.failures,[],JSON.stringify(result));
          assert.equal(metrics.nested,0);
          assert.equal(metrics.overflow,0,JSON.stringify(result));
          assert.equal(metrics.writes,0);
          assert.deepEqual(errors,[]);
          console.log(`PASS status ${route}: ${width}px, zoom ${zoom*100}%, ${metrics.badges} rótulos completos sem quebra.`);
        }
        if(width===390&&route==='/dashboard'){
          await page.evaluate(()=>{document.body.style.zoom='1';const badge=document.querySelector('[data-status-badge]');const scroll=badge.closest('table').parentElement;scroll.scrollLeft=scroll.scrollWidth;});
          await page.screenshot({path:process.env.ETHRA_UX_OUTPUT+'/dashboard-status-mobile.png'});
        }
        await page.close();
      }
      await context.close();
    }
  } finally {
    fs.writeFileSync(process.env.ETHRA_UX_OUTPUT+'/status-badges.json',JSON.stringify(results,null,2));
    await browser.close();server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});

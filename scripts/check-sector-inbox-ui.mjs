import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';

// This browser suite uses real inbox components and an in-memory service only.
// The provider SDK is explicitly forbidden from the bundle; no institutional network/data.
const root = process.cwd();
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ETHRA_PLAYWRIGHT_MODULE || 'playwright');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-sector-inbox-ui-'));
const write = (name, content) => {
  const file = path.join(output, name);
  fs.writeFileSync(file, content);
  return file;
};
const authFile = write(
  'mock-auth.jsx',
  `
const permissions = ['screen.dashboard','screen.protocols','screen.purchases','process.view','purchase.manage'];
export const useAuth = () => ({ user: {id:'test-user',organization_id:'test-org',role:'user'}, accessReady:true, effectivePermissions: permissions, effectiveIsAdmin:false, isExperienceSimulation:false, experiencePersona:null, hasPermission: (code) => permissions.includes(code) });
`,
);
const unitFile = write(
  'mock-unit.jsx',
  `
import {useEffect,useState} from 'react';
export function useActiveUnit(){const[unitId,setUnitId]=useState(()=>localStorage.getItem('ethra_unit')||'');useEffect(()=>{const update=()=>setUnitId(localStorage.getItem('ethra_unit')||'');window.addEventListener('ethra:unit',update);return()=>window.removeEventListener('ethra:unit',update);},[]);return{unitId,hasScope:true,loading:false,error:'',message:''};}
`,
);
const serviceFile = write(
  'mock-service.js',
  `
const row = {id:'test-request',unit_id:'unit-test',unit_label:'TEST',process_type:'purchase',year:2026,protocol_number:'TEST-2026-001',subject:'TEST ONLY Notebook para o setor solicitante',requester_name:'TEST ONLY Solicitante',origin_label:'Setor solicitante',current_department_label:'Compras',current_stage:'department_analysis',status:'in_review',sector_key:'purchases',sector_label:'Compras',recipient:true,terminal:false,delivery_key:'test-request:purchases:arrival-1',arrived_at:'2026-09-22T15:58:00Z',last_movement_at:'2026-09-22T15:58:00Z',from_label:'Setor solicitante',unread:true,href:'/protocolos/test-request'};
window.__inboxFixture = {rows:[row],reads:[],loads:0,error:false};
export async function loadSectorInbox({unitId}) {
 const f=window.__inboxFixture; f.loads++; await new Promise(resolve=>setTimeout(resolve,25));
 if(f.error) throw new Error('TEST ONLY Falha controlada de atualização');
 const rows=f.rows.filter(item=>!unitId||item.unit_id===unitId);
 return structuredClone({processes:rows,sectors:[{key:'purchases',label:'Compras',path:'/compras',total:rows.length,unread:rows.filter(item=>item.unread).length}],refreshed_at:new Date().toISOString()});
}
export async function acknowledgeSectorArrival(payload) {
 const f=window.__inboxFixture;f.reads.push(payload);f.rows=f.rows.map(row=>row.delivery_key===payload.deliveryKey?{...row,unread:false}:row);return {ok:true};
}
`,
);
const entryFile = write(
  'entry.jsx',
  `
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {SectorInboxProvider,ProcessInboxReadMarker} from '@/components/app/SectorInboxProvider';
import SectorInboxBadge from '@/components/app/SectorInboxBadge';
import Sidebar from '@/components/app/Sidebar';
import ProcessModule from '@/pages/ProcessModule';
localStorage.setItem('ethra_unit','unit-test');
if(new URLSearchParams(location.search).get('theme')==='dark') document.documentElement.classList.add('dark');
function Detail(){const row=window.__inboxFixture.rows[0];return <div><h1>TEST ONLY Detalhe carregado</h1><ProcessInboxReadMarker process={{id:row.id,last_movement_at:row.last_movement_at}}/><Link to='/compras'>Voltar ao Compras</Link></div>;}
function Shell(){const [open,setOpen]=useState(false);return <SectorInboxProvider><Sidebar open={open} onClose={()=>setOpen(false)}/><div className='min-w-0 lg:pl-60'><header className='flex h-16 items-center justify-between border-b p-4'><button aria-label='Abrir menu' onClick={()=>setOpen(true)} className='lg:hidden'>Menu</button><span>TEST ONLY ETHRA</span><SectorInboxBadge aggregate/></header><main className='min-w-0 p-4 lg:p-6'><Routes><Route path='/compras' element={<ProcessModule type='purchase'/>}/><Route path='/protocolos/:id' element={<Detail/>}/></Routes></main></div></SectorInboxProvider>;}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><BrowserRouter><Shell/></BrowserRouter></QueryClientProvider>);
`,
);
await build({
  entryPoints: [entryFile],
  outfile: path.join(output, 'ui.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  nodePaths: [path.join(root, 'node_modules')],
  logLevel: 'silent',
  define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [
    {
      name: 'inbox-offline-boundary',
      setup(builder) {
        builder.onResolve({ filter: /@base44\/sdk|platform\/runtime|platform\/data/ }, () => {
          throw new Error('Provider/database access is prohibited in isolated UI tests.');
        });
        builder.onResolve({ filter: /AuthContext/ }, () => ({ path: authFile }));
        builder.onResolve({ filter: /ActiveUnitProvider/ }, () => ({ path: unitFile }));
        builder.onResolve({ filter: /processInboxService/ }, () => ({ path: serviceFile }));
        builder.onResolve({ filter: /^@\// }, (args) => {
          const base = path.join(root, 'src', args.path.slice(2));
          const match = [base, base + '.js', base + '.jsx'].find(
            (file) => fs.existsSync(file) && fs.statSync(file).isFile(),
          );
          if (!match) throw new Error('Unresolved local import: ' + args.path);
          return { path: match };
        });
      },
    },
  ],
});
execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules/tailwindcss/lib/cli.js'),
    '-i',
    path.join(root, 'src/index.css'),
    '-o',
    path.join(output, 'ui.css'),
    '--minify',
  ],
  { cwd: root, stdio: 'pipe', timeout: 60000 },
);
write(
  'ui.css',
  fs.readFileSync(path.join(output, 'ui.css'), 'utf8').replace(/@import\s+url\([^)]*\)\s*;/g, ''),
);
write(
  'index.html',
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/ui.css"><title>ETHRA inbox isolated test</title></head><body><div id="root"></div><script src="/ui.js"></script></body></html>',
);
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const name = pathname === '/ui.js' ? 'ui.js' : pathname === '/ui.css' ? 'ui.css' : 'index.html';
  res.setHeader(
    'Content-Type',
    name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html',
  );
  res.end(fs.readFileSync(path.join(output, name)));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
const report = [];
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport });
      await context.route('**/*', (route) =>
        route.request().url().startsWith(origin) ? route.continue() : route.abort(),
      );
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${origin}/compras?theme=${theme}`);
      await page.getByRole('heading', { name: 'Caixa de entrada — Compras' }).waitFor();
      await page.locator('tbody').getByText('TEST-2026-001', { exact: true }).waitFor();
      const popup = page.getByRole('dialog');
      await popup.waitFor();
      const popupBox = await popup.boundingBox();
      assert.ok(
        popupBox.x >= 0 && popupBox.x + popupBox.width <= viewport.width + 1,
        'Popup remains inside viewport',
      );
      if (viewport.width > 1024)
        assert.ok(popupBox.x >= 220, 'Desktop popup appears beside sidebar');
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
        false,
        'No horizontal page overflow',
      );
      assert.equal(
        await page.evaluate(() => window.__inboxFixture.reads.length),
        0,
        'Listing is not acknowledgement',
      );
      await page.screenshot({
        path: path.join(output, `inbox-${viewport.width}-${theme}.png`),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Fechar aviso de chegada' }).click();
      await page.locator('tbody').getByRole('link', { name: 'Abrir solicitação' }).click();
      await page.waitForFunction(() => window.__inboxFixture.reads.length === 1);
      await page.getByRole('link', { name: 'Voltar ao Compras' }).click();
      await page.getByRole('button', { name: /^Visualizadas/ }).click();
      await page.locator('tbody').getByText('TEST-2026-001', { exact: true }).waitFor();
      await page.getByRole('button', { name: /^Novas/ }).click();
      assert.equal(
        await page.locator('tbody').getByText('TEST-2026-001', { exact: true }).count(),
        0,
        'Read arrival leaves new bucket but remains pending',
      );
      await page.evaluate(() => {
        window.__inboxFixture.rows[0] = {
          ...window.__inboxFixture.rows[0],
          unread: true,
          delivery_key: 'test-request:purchases:arrival-2',
          arrived_at: '2026-09-22T16:10:00Z',
          last_movement_at: '2026-09-22T16:10:00Z',
        };
        window.dispatchEvent(new Event('ethra:process-changed'));
      });
      await popup.waitFor();
      await page.getByRole('button', { name: 'Fechar aviso de chegada' }).click();
      await page.locator('tbody').getByText('TEST-2026-001', { exact: true }).waitFor();
      await page.evaluate(() => {
        localStorage.setItem('ethra_unit', 'unit-empty');
        window.dispatchEvent(new Event('ethra:unit'));
      });
      await page.waitForFunction(
        () => !document.querySelector('tbody')?.textContent.includes('TEST-2026-001'),
      );
      await page.evaluate(() => {
        localStorage.setItem('ethra_unit', 'unit-test');
        window.dispatchEvent(new Event('ethra:unit'));
      });
      await page.locator('tbody').getByText('TEST-2026-001', { exact: true }).waitFor();
      await popup.waitFor();
      await page.getByRole('button', { name: 'Fechar aviso de chegada' }).click();
      await page.evaluate(() => {
        window.__inboxFixture.error = true;
        window.dispatchEvent(new Event('ethra:process-changed'));
      });
      await page
        .getByRole('region', { name: 'Caixa de entrada — Compras' })
        .getByRole('alert')
        .filter({ hasText: 'TEST ONLY Falha controlada' })
        .waitFor();
      assert.equal(
        await page.locator('tbody').getByText('TEST-2026-001', { exact: true }).count(),
        0,
        'Failed refresh is not an empty or trustworthy stale inbox',
      );
      assert.equal(errors.length, 0, errors.join('\n'));
      report.push({
        viewport,
        theme,
        status: 'passed',
        checks: [
          'arrival-visible',
          'popup-placement',
          'page-overflow',
          'no-read-on-list',
          'read-after-detail',
          'read-remains-pending',
          'repeat-delivery',
          'unit-isolation',
          'failure-state',
          'no-javascript-error',
        ],
      });
      await context.close();
    }
  }
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        scenarios: report.length,
        assertions_per_scenario: 10,
        report,
        output,
        scope:
          'Real inbox UI with mocked service and identity only. No hosted backend or institutional writes.',
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}

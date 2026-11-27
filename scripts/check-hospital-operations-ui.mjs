import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { storage, seed, invoke, user, permissions } from '../tests/hospital-operations-fixture.mjs';
import { runHospitalScenarios } from '../tests/hospital-ui-scenarios.mjs';

// Real application components, services and gateways; private database is replaced by in-memory fixtures.
const root = process.cwd();
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.ETHRA_PLAYWRIGHT_MODULE || '/tmp/ethra-inbox-ui/node_modules/playwright',
);
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-hospital-ui-'));
const write = (name, value) => {
  const file = path.join(output, name);
  fs.writeFileSync(file, value);
  return file;
};
const actor = user;
const auth = write(
  'auth.jsx',
  `const user=${JSON.stringify(actor)};const permissions=${JSON.stringify([...permissions, 'screen.clinical', 'screen.dashboard'])};export const useAuth=()=>({user,effectivePermissions:permissions,effectiveIsAdmin:false,accessReady:true,experiencePersona:null,isExperienceSimulation:false,hasPermission:(code)=>permissions.includes(code)});`,
);
const runtime = write(
  'runtime.js',
  `export const ethraRuntime={functions:{async invoke(name,payload){const response=await fetch('/__gateway/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error||'TEST gateway error'),{response:{data,status:response.status}});return {data};}}};`,
);
const entry = write(
  'entry.jsx',
  `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link} from 'react-router-dom';
import Sidebar from '@/components/app/Sidebar';
import Scheduling from '@/pages/Scheduling';
import Attendance from '@/pages/Attendance';
import Guides from '@/pages/Guides';
import Beds from '@/pages/Beds';
import SurgeryCenter from '@/pages/SurgeryCenter';
import Assets from '@/pages/Assets';
import Maintenance from '@/pages/Maintenance';
import CareGuideBindingPanel from '@/modules/billing/components/CareGuideBindingPanel';
if(!localStorage.getItem('ethra_unit'))localStorage.setItem('ethra_unit','TEST-UNIT');
if(new URLSearchParams(location.search).get('theme')==='dark')document.documentElement.classList.add('dark');
function App(){const[open,setOpen]=useState(false);return <BrowserRouter><Sidebar open={open} onClose={()=>setOpen(false)}/><div className='min-w-0 lg:pl-60'><header className='flex h-14 items-center justify-between border-b px-4'><strong>TEST ONLY • ETHRA</strong><button className='lg:hidden' aria-label='Abrir menu' onClick={()=>setOpen(true)}>Menu</button></header><main className='min-w-0 p-4 lg:p-6'><Routes><Route path='/agendamento' element={<Scheduling/>}/><Route path='/atendimentos' element={<Attendance/>}/><Route path='/guias' element={<Guides/>}/><Route path='/leitos' element={<Beds/>}/><Route path='/centro-cirurgico' element={<SurgeryCenter/>}/><Route path='/patrimonio' element={<Assets/>}/><Route path='/manutencao' element={<Maintenance/>}/><Route path='/faturamento' element={<CareGuideBindingPanel unitId='TEST-UNIT' competence='2030-01' onChanged={()=>{}}/>}/><Route path='/prontuario' element={<p>TEST ONLY: link encaminhado; tela clínica completa não simulada nesta suíte.</p>}/></Routes><Link to='/agendamento' className='mt-8 block text-xs'>Retornar à Agenda</Link></main></div></BrowserRouter>};createRoot(document.getElementById('root')).render(<App/>);
`,
);
await build({
  entryPoints: [entry],
  outfile: path.join(output, 'ui.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  nodePaths: [path.join(root, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"development"' },
  logLevel: 'silent',
  plugins: [
    {
      name: 'hospital-isolated-boundary',
      setup(builder) {
        builder.onResolve({ filter: /AuthContext/ }, () => ({ path: auth }));
        builder.onResolve({ filter: /^@\/platform\/runtime$/ }, () => ({ path: runtime }));
        builder.onResolve({ filter: /@base44\/sdk|base44Client/ }, () => {
          throw new Error('Provider imports prohibited in isolated UI.');
        });
        builder.onResolve({ filter: /^@\// }, (args) => {
          const base = path.join(root, 'src', args.path.slice(2));
          const found = [base, base + '.js', base + '.jsx'].find(
            (file) => fs.existsSync(file) && fs.statSync(file).isFile(),
          );
          if (!found) throw new Error('Import missing: ' + args.path);
          return { path: found };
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
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/ui.css"><title>TEST ONLY ETHRA hospital preview</title></head><body><div id="root"></div><script src="/ui.js"></script></body></html>',
);
const store = storage(
  seed({
    RegulationRequest: [
      {
        id: 'UI-REGULATION',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        patient_id: 'TEST-PATIENT',
        request_number: 'TEST-REG-UI',
        request_type: 'consultation',
        procedure_code: 'TEST-PROC',
        priority: 'elective',
        requested_by_user_id: user.id,
        requested_at: '2026-01-01T00:00:00Z',
        status: 'authorized',
        mira_status: 'pending',
        clinical_summary: 'TEST ONLY narrative stays in the original regulatory request',
      },
    ],
  }),
);
let queue = Promise.resolve();
const gatewayNames = {
  careOperationsGateway: 'care',
  assetMaintenanceGateway: 'assets',
  billingGateway: 'billing',
};
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname.startsWith('/__gateway/')) {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const gateway = gatewayNames[pathname.split('/').at(-1)];
    if (!gateway) {
      res.writeHead(404);
      return res.end('{}');
    }
    const job = queue.then(() => invoke(store, gateway, JSON.parse(raw), actor));
    queue = job.then(
      () => {},
      () => {},
    );
    try {
      const result = await job;
      res.writeHead(result.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result.data));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }
  const file = pathname === '/ui.js' ? 'ui.js' : pathname === '/ui.css' ? 'ui.css' : 'index.html';
  res.setHeader(
    'Content-Type',
    file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html',
  );
  res.end(fs.readFileSync(path.join(output, file)));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const report = await runHospitalScenarios({ browser, origin, store, output });
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        report,
        output,
        scope:
          'Real application UI and gateways; only TEST ONLY in-memory data. No external integrations, credentials or institutional writes.',
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}

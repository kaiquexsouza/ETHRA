import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import {
  storage,
  seed,
  invoke,
  user,
  patient,
  visit,
  permissions,
} from '../tests/hospital-operations-fixture.mjs';
import { runThreeCorrectionsScenarios } from '../tests/three-corrections-ui-scenarios.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ETHRA_PLAYWRIGHT_MODULE || 'playwright');
const root = process.cwd(),
  output = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-three-corrections-'));
const write = (name, value) => {
  const file = path.join(output, name);
  fs.writeFileSync(file, value);
  return file;
};
const doctor = { ...user, full_name: 'TEST ONLY Júlio', access_profile_id: 'DOCTOR-PROFILE' };
const admin = {
  ...user,
  id: 'TEST-ADMIN',
  role: 'admin',
  organization_id: 'Superadmin ETHRA',
  full_name: 'TEST ONLY Administrador',
};
const requester = {
  ...user,
  id: 'TEST-REQUESTER',
  full_name: 'TEST ONLY Solicitante',
  access_profile_id: 'REQUESTER-PROFILE',
};
const actorMap = { admin, doctor, requester };
let actor = admin;
const store = storage(
  seed({
    User: [admin, doctor, requester],
    Unit: [
      {
        id: 'TEST-UNIT',
        organization_id: 'TEST-ORG',
        code: 'CEMAB',
        name: 'TEST ONLY CEMAB',
        status: 'active',
        time_zone: 'America/Sao_Paulo',
      },
      {
        id: 'OTHER-UNIT',
        organization_id: 'TEST-ORG',
        code: 'HMIAB',
        name: 'TEST ONLY HMIAB',
        status: 'active',
      },
    ],
    AccessProfile: [
      {
        id: 'DOCTOR-PROFILE',
        organization_id: 'TEST-ORG',
        name: 'Profissional Assistencial',
        status: 'active',
        permissions: ['screen.dashboard', 'screen.clinical'],
      },
      {
        id: 'REQUESTER-PROFILE',
        organization_id: 'TEST-ORG',
        name: 'TEST ONLY Requisitante',
        status: 'active',
        permissions: ['screen.dashboard', 'screen.inventory', 'inventory.request'],
      },
    ],
    UserUnit: [
      {
        id: 'DOCTOR-LINK',
        user_id: doctor.id,
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        status: 'active',
      },
      {
        id: 'REQUESTER-LINK',
        user_id: requester.id,
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        status: 'active',
      },
    ],
    HealthProfessional: [
      {
        id: 'TEST-PROVIDER',
        organization_id: 'TEST-ORG',
        user_id: doctor.id,
        full_name: 'TEST ONLY Júlio César',
        display_name: 'Júlio',
        salutation: 'Dr.',
        status: 'active',
      },
    ],
    Supplier: [
      {
        id: 'TEST-SUPPLIER',
        organization_id: 'TEST-ORG',
        legal_name: 'TEST ONLY Supplier',
        status: 'active',
      },
    ],
    BillingSpecialty: [
      {
        id: 'TEST-SPECIALTY',
        organization_id: 'TEST-ORG',
        name: 'TEST ONLY Specialty',
        status: 'active',
      },
    ],
    ClinicalVisit: [
      { ...visit, appointment_id: 'UI-APPOINTMENT', visit_number: 'ATD-UI-1' },
      { ...visit, id: 'SECOND-VISIT', visit_number: 'ATD-UI-2', status: 'in_progress' },
      {
        ...visit,
        id: 'OTHER-VISIT',
        patient_id: 'OTHER-PATIENT',
        responsible_user_id: 'OTHER-DOCTOR',
        care_team_user_ids: ['OTHER-DOCTOR'],
      },
    ],
    Patient: [patient, { ...patient, id: 'OTHER-PATIENT', full_name: 'PRIVATE OTHER PATIENT' }],
    CareAppointment: [
      {
        id: 'UI-APPOINTMENT',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        patient_id: patient.id,
        visit_id: visit.id,
        status: 'arrived',
        scheduled_start: new Date().toISOString(),
        health_professional_id: 'TEST-PROVIDER',
        professional_engagement_id: 'TEST-ENGAGEMENT',
      },
    ],
    InventoryLocation: [
      {
        id: 'C-STOCK',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        name: 'TEST ONLY Estoque CEMAB',
        location_type: 'central',
        status: 'active',
      },
      {
        id: 'H-STOCK',
        organization_id: 'TEST-ORG',
        unit_id: 'OTHER-UNIT',
        name: 'TEST ONLY Estoque HMIAB',
        location_type: 'central',
        status: 'active',
      },
    ],
    InventoryProduct: [
      {
        id: 'PRODUCT',
        organization_id: 'TEST-ORG',
        code: 'TEST-PROD',
        description: 'TEST ONLY Material',
        unit: 'UN',
        status: 'active',
      },
    ],
    InventoryBalance: [
      {
        id: 'C-BAL',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        location_id: 'C-STOCK',
        product_id: 'PRODUCT',
        quantity: 111,
        average_cost: 1,
      },
      {
        id: 'H-BAL',
        organization_id: 'TEST-ORG',
        unit_id: 'OTHER-UNIT',
        location_id: 'H-STOCK',
        product_id: 'PRODUCT',
        quantity: 222,
        average_cost: 1,
      },
    ],
    InventoryRequest: [
      {
        id: 'MY-REQ',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        request_number: 'REQ-OWN',
        requester_user_id: requester.id,
        requester_name: requester.full_name,
        requested_at: new Date().toISOString(),
        source_location_id: 'C-STOCK',
        destination_location_id: 'C-STOCK',
        status: 'pending',
      },
      {
        id: 'OTHER-REQ',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        request_number: 'REQ-OTHER',
        requester_user_id: 'OTHER',
        requested_at: new Date().toISOString(),
        status: 'pending',
      },
    ],
  }),
);
const control = {
  delayUnit: '',
  failHome: false,
  counts: {},
  legacyUnitAction: process.env.ETHRA_LEGACY_UNIT_ACTION === '1',
  rejectedUnitActions: 0,
};
const runtime = write(
  'runtime.js',
  `const call=async(url,payload)=>{const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload||{})});const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error||'TEST API failure'),{response:{data,status:response.status},status:response.status});return data;};export const entities=new Proxy({},{get:(_,name)=>({filter:(query,sort,limit,skip,fields)=>call('/__entities',{name,query,sort,limit,skip,fields}),list:(sort,limit,skip)=>call('/__entities',{name,query:{},sort,limit,skip})})});export const ethraRuntime={entities,auth:{me:()=>call('/__actor'),isAuthenticated:async()=>Boolean((await call('/__actor'))?.id),logout:()=>call('/__switch',{mode:'logout'})},app:{getPublicSettings:async()=>({})},functions:{invoke:async(name,payload)=>({data:await call('/__gateway/'+name,payload)})}};`,
);
const data = write('data.js', `export {entities as ethraData} from './runtime.js';`);
const noop = write('noop.jsx', `export default function Noop(){return null;}`);
const entry = write(
  'entry.jsx',
  `
import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route,Navigate,Link}from'react-router-dom';import{QueryClientProvider}from'@tanstack/react-query';import{ThemeProvider}from'next-themes';import{queryClientInstance}from'@/lib/query-client';import{AuthProvider,useAuth}from'@/lib/AuthContext';import AppLayout from '@/components/app/AppLayout';import Warehouse from '@/pages/Warehouse';import PersonaDashboard from '@/modules/administration/components/PersonaDashboard';import {personaByCode} from '@/modules/administration/config/personaConfig';
window.__queryClient=queryClientInstance;if(!localStorage.getItem('ethra_unit'))localStorage.setItem('ethra_unit','OTHER-UNIT');
function Controls(){const auth=useAuth();window.__refreshAuth=auth.checkUserAuth;return <div className='fixed bottom-0 right-0 z-[100] rounded bg-background p-1 text-[10px]'>TEST ONLY fixture</div>};
function Content(){const auth=useAuth();if(auth.isLoadingAuth||auth.isLoadingPublicSettings)return <p>TEST session loading</p>;if(!auth.isAuthenticated)return <p>TEST ONLY sessão encerrada</p>;return <Routes><Route element={<AppLayout/>}><Route path='/almoxarifado' element={<Warehouse/>}/><Route path='/requisicoes' element={<Navigate to='/almoxarifado?tab=requests' replace/>}/><Route path='/dashboard' element={<PersonaDashboard persona={auth.experiencePersona||personaByCode('physician')}/>}/><Route path='/prontuario' element={<p>TEST ONLY deep link recebido: {location.search}</p>}/></Route></Routes>};createRoot(document.getElementById('root')).render(<ThemeProvider attribute='class' defaultTheme='light'><AuthProvider><QueryClientProvider client={queryClientInstance}><BrowserRouter><Controls/><Content/></BrowserRouter></QueryClientProvider></AuthProvider></ThemeProvider>);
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
      name: 'corrections-fixture-boundary',
      setup(builder) {
        builder.onResolve({ filter: /^@\/platform\/runtime$/ }, () => ({ path: runtime }));
        builder.onResolve({ filter: /^@\/platform\/data$/ }, () => ({ path: data }));
        builder.onResolve({ filter: /CriticalAlerts/ }, () => ({ path: noop }));
        builder.onResolve({ filter: /@base44\/sdk|base44Client/ }, () => {
          throw new Error('No real provider in isolated preview.');
        });
        builder.onResolve({ filter: /^@\// }, (args) => {
          const base = path.join(root, 'src', args.path.slice(2));
          const file = [base, base + '.js', base + '.jsx'].find(
            (file) => fs.existsSync(file) && fs.statSync(file).isFile(),
          );
          if (!file) throw Error('Import not found ' + args.path);
          return { path: file };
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
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ui.css"><title>TEST ONLY ETHRA corrections</title></head><body><div id="root"></div><script src="/ui.js"></script></body></html>',
);
let queue = Promise.resolve();
const gatewayMap = {
  processInboxGateway: 'inbox',
  inventoryWorkspaceGateway: 'inventoryRead',
  clinicalGateway: 'clinical',
};
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://test').pathname;
  try {
    if (pathname.startsWith('/__')) {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      res.setHeader('Content-Type', 'application/json');
      if (pathname === '/__switch') {
        actor = actorMap[body.mode] || null;
        return res.end(JSON.stringify({ ok: true }));
      }
      if (pathname === '/__actor') return res.end(JSON.stringify(actor));
      if (pathname === '/__entities') {
        const rows = await store.db[body.name].filter(
          body.query || {},
          body.sort || 'id',
          body.limit || 500,
          body.skip || 0,
          body.fields,
        );
        return res.end(JSON.stringify(rows));
      }
      const name = pathname.split('/').at(-1);
      control.counts[name] = (control.counts[name] || 0) + 1;
      if (
        control.legacyUnitAction &&
        name === 'processInboxGateway' &&
        body.action === 'list_units'
      ) {
        control.rejectedUnitActions++;
        res.statusCode = 400;
        return res.end(JSON.stringify({ error: 'Ação da caixa de entrada não reconhecida.' }));
      }
      if (control.failHome && name === 'clinicalGateway') {
        res.statusCode = 503;
        return res.end(JSON.stringify({ error: 'TEST ONLY falha controlada na consulta clínica' }));
      }
      if (!gatewayMap[name]) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ error: 'Unexpected gateway in fixture: ' + name }));
      }
      const currentActor = actor;
      const work = queue.then(() =>
        invoke(store, gatewayMap[name], { unitId: '', ...body }, currentActor),
      );
      queue = work.then(
        () => {},
        () => {},
      );
      const result = await work;
      if (body.unitId === control.delayUnit && control.delayUnit)
        await new Promise((resolve) => setTimeout(resolve, 500));
      res.statusCode = result.status;
      return res.end(JSON.stringify(result.data));
    }
    const file = pathname === '/ui.js' ? 'ui.js' : pathname === '/ui.css' ? 'ui.css' : 'index.html';
    res.setHeader(
      'Content-Type',
      file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html',
    );
    res.end(fs.readFileSync(path.join(output, file)));
  } catch (error) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: error.message }));
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const report = await runThreeCorrectionsScenarios({ browser, origin, store, control, output });
  if (control.legacyUnitAction && !control.rejectedUnitActions)
    throw new Error('Legacy rejection was not exercised.');
  const verifiedReport = {
    ...report,
    legacy_unit_action: control.legacyUnitAction,
    rejected_unit_actions_recovered: control.rejectedUnitActions,
  };
  write('report.json', JSON.stringify(verifiedReport, null, 2));
  console.log(
    JSON.stringify(
      {
        report: verifiedReport,
        output,
        scope:
          'Actual AuthProvider, AppLayout, Topbar, unit provider, inbox, Warehouse, PhysicianDashboard and gateways; TEST ONLY in-memory records, no institutional session/data.',
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}

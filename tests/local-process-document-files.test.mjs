import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDataStore } from '../server/local/data.mjs';
import { createFileStore } from '../server/local/files.mjs';

// TEST ONLY: a private PDF attached to a process is opened only by people who can
// read that process; organization membership alone is not enough (LGPD).
const base = {
  role: 'user',
  status: 'active',
  organization_id: 'org-a',
};
const uploader = { ...base, id: 'uploader', email: 'up@test.invalid', department_id: 'pharmacy' };
const participant = { ...base, id: 'finance', email: 'fin@test.invalid', department_id: 'finance' };
const outsider = { ...base, id: 'lab', email: 'lab@test.invalid', department_id: 'lab' };
const context = (user) => ({
  user,
  session: { token_hash: `session-${user.id}` },
  origin: 'http://127.0.0.1:4173',
});

test('process attachment links follow the parent process access', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-doc-files-'));
  const store = createDataStore({ filename: path.join(directory, 'data.sqlite') });
  const files = await createFileStore({
    directory: path.join(directory, 'files'),
    store,
    auth: null,
  });
  t.after(() => {
    files.close();
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const db = store.entitiesFor(null, { serviceRole: true });
  await db.Organization.create({ id: 'org-a', name: '[DEMO] Org' });
  await db.Unit.create({ id: 'unit-a', organization_id: 'org-a', code: 'A', name: '[DEMO] A' });
  for (const user of [uploader, participant, outsider]) {
    await db.User.create({ ...user, full_name: `[DEMO] ${user.id}` });
    await db.UserUnit.create({ user_id: user.id, organization_id: 'org-a', unit_id: 'unit-a' });
  }
  const schema = store.getSchema('Process');
  const processRow = Object.fromEntries(
    schema.required.map((field) => {
      const definition = schema.properties[field];
      return [
        field,
        definition.enum?.[0] ??
          (['number', 'integer'].includes(definition.type)
            ? 1
            : definition.format === 'date-time'
              ? '2026-11-12T12:00:00Z'
              : '[DEMO]'),
      ];
    }),
  );
  await db.Process.create({
    ...processRow,
    id: 'proc',
    organization_id: 'org-a',
    unit_id: 'unit-a',
    requester_user_id: uploader.id,
    requester_department_id: 'pharmacy',
    participant_department_ids: ['pharmacy', 'finance'],
  });
  const { file_uri } = await files.upload(
    new File([Buffer.from('%PDF-1.4\n% fixture\n%%EOF')], 'anexo.pdf', { type: 'application/pdf' }),
    context(uploader),
  );
  await db.ProcessDocument.create({
    organization_id: 'org-a',
    unit_id: 'unit-a',
    process_id: 'proc',
    category: 'request_attachment',
    document_name: '[DEMO] Anexo',
    file_uri,
    status: 'valid',
    uploaded_by_id: uploader.id,
    uploaded_by_name: '[DEMO] uploader',
    uploaded_at: '2026-11-12T12:00:00Z',
  });

  assert.match((await files.sign({ file_uri }, context(participant))).signed_url, /ticket=/);
  await assert.rejects(files.sign({ file_uri }, context(outsider)), { status: 403 });

  // A text file disguised as PDF is refused at upload.
  await assert.rejects(
    files.upload(new File(['texto'], 'falso.pdf', { type: 'application/pdf' }), context(uploader)),
    { status: 415 },
  );
});

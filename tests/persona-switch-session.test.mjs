import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isPersonaSwitching, markPersonaSwitch } from '../src/platform/session/personaSwitch.js';

// A demo persona switch replaces the browser session on purpose. A request the old page still
// had in flight comes back as "session replaced"; it must not log out the new session.

test('persona switch flag is set during the switch and cleared on failure', () => {
  assert.equal(isPersonaSwitching(), false);
  markPersonaSwitch(true);
  assert.equal(isPersonaSwitching(), true);
  markPersonaSwitch(false);
  assert.equal(isPersonaSwitching(), false);
});

test('forced session exit is skipped while a persona switch is in progress', () => {
  const auth = fs.readFileSync('src/lib/AuthContext.jsx', 'utf8');
  assert.match(auth, /if \(forcedExitRef\.current \|\| isPersonaSwitching\(\)\) return;/);
  const service = fs.readFileSync(
    'src/modules/administration/services/demoPersonaService.js',
    'utf8',
  );
  const mark = service.indexOf('markPersonaSwitch(true)');
  const login = service.indexOf('ethraRuntime.auth.demoLogin(email)');
  assert.ok(mark > -1 && login > mark, 'the flag is raised before the switch login');
  assert.match(service, /catch \(error\) \{\s*markPersonaSwitch\(false\);\s*throw error;/);
});

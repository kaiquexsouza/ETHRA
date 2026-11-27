// During a demo persona switch the server replaces this browser's session on purpose. A request
// the old page still had in flight then comes back as "session replaced"; that is expected and
// must not log out the session that was just opened.
let switching = false;

export function markPersonaSwitch(active) {
  switching = Boolean(active);
}

export function isPersonaSwitching() {
  return switching;
}

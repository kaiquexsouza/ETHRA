export function localError(message, status = 400, code = 'LOCAL_REQUEST_REJECTED') {
  return Object.assign(new Error(message), { status, code });
}

export function unavailable(feature) {
  throw localError(
    `${feature} ainda não está configurado no ambiente local.`,
    501,
    'LOCAL_NOT_CONFIGURED',
  );
}

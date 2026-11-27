// Inventory of three retired synthetic tenants, verified against the former
// simulator's ownership records. This is a data-cleanup manifest, not an
// authorization policy; backend/RLS permissions are unchanged.
export const RETIRED_ORGANIZATION_IDS = Object.freeze([
  '6aa9345da7026789a43ecc49',
  '6aa93b6783a29dd8c0e9eb5c',
  '6aa9473c3f731731991883d4',
]);
export const RETIRED_UNIT_IDS = Object.freeze([
  '6aa9345d6e4f65447dc681f4',
  '6aa93b6827ff82722a7ef161',
  '6aa9473c10ef34118f28531a',
]);

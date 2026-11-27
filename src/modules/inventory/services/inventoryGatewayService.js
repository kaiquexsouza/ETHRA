import { ethraRuntime } from '@/platform/runtime';

const makeCommandId = (prefix) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
const unwrap = (response) => response?.data || response || {};
const call = async (payload) => {
  const response = await ethraRuntime.functions.invoke('inventoryGateway', payload);
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
};

export const postReceiptSecure = (payload) => {
  const { commandId = makeCommandId('INV-REC'), ...rest } = payload || {};
  return call({ action: 'receipt', commandId, ...rest }).then((r) => r.movement);
};
export const postIssueSecure = (payload) =>
  call({ action: 'issue', commandId: makeCommandId('INV-ISS'), ...payload }).then(
    (r) => r.movement,
  );
export const postAdjustmentSecure = (payload) =>
  call({ action: 'adjustment', commandId: makeCommandId('INV-ADJ'), ...payload }).then(
    (r) => r.movement,
  );
export const postTransferSecure = (payload) =>
  call({ action: 'transfer', commandId: makeCommandId('INV-TRF'), ...payload });

// One server command for the whole purchase receipt. The same commandId resumes an
// interrupted attempt; `resumeCommandId` tells the caller which attempt to resume.
export const postPurchaseReceiptSecure = async ({ commandId, ...payload }) => {
  try {
    return await call({ action: 'purchase_receipt_post', commandId, ...payload });
  } catch (error) {
    const data = error?.data || error?.response?.data || {};
    if (data.resume_command_id) error.resumeCommandId = data.resume_command_id;
    throw error;
  }
};

export const reviewPurchaseReceiptSecure = ({
  receiptId,
  unitId,
  notes,
  decision = 'accepted',
  commandId = makeCommandId('INV-REC-REV'),
}) =>
  call({
    action: 'purchase_receipt_review',
    commandId,
    receiptId,
    unitId,
    notes,
    decision,
  });

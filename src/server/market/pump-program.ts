import { createHash } from 'node:crypto';

export const PUMP_PROGRAM_ADDRESS = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';

export const PUMP_CREATE_EVENT_DISCRIMINATOR = createHash('sha256')
  .update('event:CreateEvent')
  .digest()
  .subarray(0, 8);

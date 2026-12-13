/**
 * Pump.fun bonding-curve transaction builder (spec 0021). Uses the
 * PumpPortal local transaction API, which returns an unsigned
 * serialized transaction. The user's wallet signs it on device; no
 * private key is sent. A 0.5% PumpPortal fee applies.
 */

const PUMP_PORTAL_TRADE_URL = 'https://pumpportal.fun/api/trade-local';

export type PumpOrderRequest = {
  publicKey: string;
  action: 'buy' | 'sell';
  mint: string;
  amount: string;
  denominatedInSol: boolean;
  slippage: number;
};

export type PumpOrderResponse = {
  transaction: string;
};

export async function fetchPumpOrder(
  request: PumpOrderRequest,
): Promise<PumpOrderResponse> {
  // PumpPortal documents denominatedInSol as a string ("true"/"false").
  // Sending a JSON boolean can be mis-parsed by some providers, so
  // normalize to the documented string form here while the rest of the
  // codebase keeps a typed boolean.
  const body = {
    ...request,
    denominatedInSol: request.denominatedInSol ? 'true' : 'false',
  };
  const response = await fetch(PUMP_PORTAL_TRADE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/octet-stream' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Pump order failed (${response.status}): ${body}`);
  }

  const buffer = await response.arrayBuffer();
  // PumpPortal returns a binary serialized VersionedTransaction.
  return { transaction: Buffer.from(buffer).toString('base64') };
}
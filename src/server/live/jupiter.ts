/**
 * Jupiter Swap API v2 client for assisted live trading.
 * The server asks Jupiter for an unsigned transaction. The user's wallet
 * signs it later. No private key leaves the device.
 */

const JUPITER_ORDER_URL = 'https://api.jup.ag/swap/v2/order';

export type JupiterOrderRequest = {
  inputMint: string;
  outputMint: string;
  amount: string;
  taker: string;
};

export type JupiterOrderResponse = {
  transaction: string | null;
  requestId: string | null;
  [key: string]: unknown;
};

export async function fetchJupiterOrder(
  request: JupiterOrderRequest,
): Promise<JupiterOrderResponse> {
  const params = new URLSearchParams({
    inputMint: request.inputMint,
    outputMint: request.outputMint,
    amount: request.amount,
    taker: request.taker,
  });

  const response = await fetch(`${JUPITER_ORDER_URL}?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Jupiter order failed (${response.status}): ${body}`);
  }

  return (await response.json()) as JupiterOrderResponse;
}
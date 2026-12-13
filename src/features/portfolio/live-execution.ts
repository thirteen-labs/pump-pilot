import { base64ToUint8Array } from '@solana-mobile/mobile-wallet-adapter-protocol/encoding';
import { transact } from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';
import { PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';

import { createLiveOrder, createPumpLiveOrder, reportLiveOrderSignature } from './server-client';
import type {
  LiveOrderCreate,
  LiveOrderResult,
  LivePumpOrderCreate,
  LiveSignatureReport,
} from './contracts';

/**
 * Connects a device wallet and returns its base58 address. Used as the
 * taker for a live order. The server never sees a private key.
 */
export async function connectLiveWallet(): Promise<string> {
  return transact(async (wallet) => {
    const authorization = await wallet.authorize({
      cluster: 'mainnet-beta',
      identity: { name: 'Pump Pilot' },
    });
    const account = authorization.accounts[0];
    if (!account) {
      throw new Error('No wallet account was authorized.');
    }
    return new PublicKey(base64ToUint8Array(account.address)).toBase58();
  });
}

/**
 * Deserializes a server-prepared transaction. Jupiter and PumpPortal
 * return versioned (v0) transactions in practice, but a provider may
 * return a legacy transaction; try the versioned form first and fall
 * back to the legacy form so a deserialization mismatch does not block
 * signing.
 */
function deserializeLiveTransaction(base64: string): Transaction | VersionedTransaction {
  const bytes = base64ToUint8Array(base64);
  try {
    return VersionedTransaction.deserialize(bytes);
  } catch (versionedError) {
    try {
      return Transaction.from(bytes);
    } catch {
      const reason =
        versionedError instanceof Error && versionedError.message
          ? versionedError.message
          : 'unknown error';
      throw new Error(`Could not read the transaction returned by the server: ${reason}`);
    }
  }
}

/**
 * Signs and sends one server-prepared live transaction with the device
 * wallet. The server never sees a private key.
 */
export async function signAndSendLiveOrder(
  order: LiveOrderResult,
): Promise<string> {
  const transaction = deserializeLiveTransaction(order.transaction);

  return transact(async (wallet) => {
    await wallet.authorize({
      cluster: 'mainnet-beta',
      identity: { name: 'Pump Pilot' },
    });
    let signatures: string[];
    try {
      signatures = await wallet.signAndSendTransactions({
        transactions: [transaction],
      });
    } catch (signError) {
      const reason =
        signError instanceof Error && signError.message
          ? signError.message
          : 'the wallet could not sign or send the transaction';
      throw new Error(`Mobile Wallet Adapter signing failed: ${reason}`);
    }
    const signature = signatures[0];
    if (!signature) {
      throw new Error('The wallet did not return a transaction signature.');
    }
    return signature;
  });
}

/**
 * Reports a sent signature for server reconciliation (spec 0021).
 * Best effort: the trade is already on chain either way, and the caller
 * still shows the signature, so a recording failure never fails the
 * order the user just placed.
 */
async function recordSentSignature(
  accessToken: string,
  input: LiveSignatureReport,
): Promise<void> {
  try {
    await reportLiveOrderSignature(accessToken, input);
  } catch {
    // Intentionally ignored; see the doc comment above.
  }
}

/**
 * Full assisted live path: ask the server for an unsigned transaction,
 * then ask the device wallet to sign and send it.
 */
export async function executeLiveOrder(
  accessToken: string,
  input: LiveOrderCreate,
): Promise<{ order: LiveOrderResult; signature: string }> {
  const order = await createLiveOrder(accessToken, input);
  const signature = await signAndSendLiveOrder(order);
  await recordSentSignature(accessToken, {
    signature,
    provider: 'jupiter',
    requestId: order.requestId,
  });
  return { order, signature };
}

/**
 * Full assisted live path for Pump.fun bonding-curve tokens.
 */
export async function executePumpLiveOrder(
  accessToken: string,
  input: LivePumpOrderCreate,
): Promise<{ order: LiveOrderResult; signature: string }> {
  const order = await createPumpLiveOrder(accessToken, input);
  const signature = await signAndSendLiveOrder(order);
  await recordSentSignature(accessToken, {
    signature,
    provider: 'pump',
    requestId: order.requestId,
  });
  return { order, signature };
}

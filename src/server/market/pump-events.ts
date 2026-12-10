import { Buffer } from 'node:buffer';
import { PUMP_CREATE_EVENT_DISCRIMINATOR, PUMP_PROGRAM_ADDRESS } from './pump-program';

export interface CreatedTokenEvent {
  eventIndex: number;
  mint: string;
  /**
   * The token's Pump.fun bonding-curve account: the first public key after
   * the mint in the CreateEvent payload. Verified against a live create
   * transaction (owner = Pump program, virtual-reserve magnitudes at
   * launch) in work/probe-bonding.mjs on 2026-12-10.
   */
  bondingCurve: string;
  name: string;
  symbol: string;
  creator: string;
  metadataUri: string;
  createdAtSeconds: string;
}

const base58Alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function decodeBase64(value: string): Buffer {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('Pump program emitted malformed base64 event data.');
  }
  return Buffer.from(value, 'base64');
}

function readString(
  payload: Buffer,
  offset: { value: number },
  maxLength: number,
): string {
  if (offset.value + 4 > payload.length) {
    throw new Error('Pump CreateEvent contains a truncated string length.');
  }
  const length = payload.readUInt32LE(offset.value);
  offset.value += 4;
  if (length > maxLength || offset.value + length > payload.length) {
    throw new Error('Pump CreateEvent contains an invalid string.');
  }
  const value = payload.toString('utf8', offset.value, offset.value + length);
  offset.value += length;
  return value.trim();
}

function readPublicKey(payload: Buffer, offset: { value: number }): string {
  const end = offset.value + 32;
  if (end > payload.length) {
    throw new Error('Pump CreateEvent contains a truncated public key.');
  }
  const bytes = payload.subarray(offset.value, end);
  offset.value = end;

  let value = BigInt(`0x${bytes.toString('hex')}`);
  let encoded = '';
  while (value > 0n) {
    const remainder = Number(value % 58n);
    encoded = base58Alphabet[remainder] + encoded;
    value /= 58n;
  }

  let leadingZeroes = 0;
  while (leadingZeroes < bytes.length && bytes[leadingZeroes] === 0) {
    leadingZeroes += 1;
  }

  return `${'1'.repeat(leadingZeroes)}${encoded}`;
}

function skipBytes(payload: Buffer, offset: { value: number }, count: number): void {
  if (offset.value + count > payload.length) {
    throw new Error('Pump CreateEvent contains truncated reserve data.');
  }
  offset.value += count;
}

export function decodePumpCreateEvent(
  payload: Buffer,
  eventIndex: number,
): CreatedTokenEvent {
  const offset = { value: 0 };
  const name = readString(payload, offset, 100);
  const symbol = readString(payload, offset, 20);
  const metadataUri = readString(payload, offset, 2_000);
  const mint = readPublicKey(payload, offset);
  const bondingCurve = readPublicKey(payload, offset);
  skipBytes(payload, offset, 32);
  const creator = readPublicKey(payload, offset);

  if (offset.value + 8 > payload.length) {
    throw new Error('Pump CreateEvent contains a truncated timestamp.');
  }
  const createdAtSeconds = payload.readBigInt64LE(offset.value).toString(10);
  offset.value += 8;

  skipBytes(payload, offset, 32);
  skipBytes(payload, offset, 32);
  skipBytes(payload, offset, 1);
  skipBytes(payload, offset, 1);
  skipBytes(payload, offset, 32);
  skipBytes(payload, offset, 8);

  const optionalBytes = payload.length - offset.value;
  if (![0, 8, 9, 10].includes(optionalBytes)) {
    throw new Error('Pump CreateEvent uses an unsupported field layout.');
  }
  if (optionalBytes >= 8) skipBytes(payload, offset, 8);
  if (optionalBytes >= 9) skipBytes(payload, offset, 1);
  if (optionalBytes >= 10) skipBytes(payload, offset, 1);
  if (offset.value !== payload.length) {
    throw new Error('Pump CreateEvent contains unexpected trailing data.');
  }

  if (!name || !symbol) {
    throw new Error('Pump CreateEvent contains invalid token metadata.');
  }

  return {
    eventIndex,
    mint,
    bondingCurve,
    name,
    symbol,
    creator,
    metadataUri,
    createdAtSeconds,
  };
}

export function parsePumpCreateEvents(
  logs: readonly string[],
): CreatedTokenEvent[] {
  const programStack: string[] = [];
  const events: CreatedTokenEvent[] = [];
  let eventIndex = 0;

  for (const log of logs) {
    const invocation = /^Program ([1-9A-HJ-NP-Za-km-z]+) invoke \[\d+\]$/.exec(log);
    if (invocation) {
      programStack.push(invocation[1]);
      continue;
    }

    const completion = /^Program ([1-9A-HJ-NP-Za-km-z]+) (?:success|failed:.*)$/.exec(log);
    if (completion) {
      const currentProgram = programStack.pop();
      if (currentProgram !== completion[1]) {
        throw new Error('Solana transaction logs have an invalid invocation stack.');
      }
      continue;
    }

    if (!log.startsWith('Program data: ') || programStack.at(-1) !== PUMP_PROGRAM_ADDRESS) {
      continue;
    }

    const payload = decodeBase64(log.slice('Program data: '.length));
    const currentIndex = eventIndex;
    eventIndex += 1;
    if (
      payload.length >= PUMP_CREATE_EVENT_DISCRIMINATOR.length &&
      payload.subarray(0, 8).equals(PUMP_CREATE_EVENT_DISCRIMINATOR)
    ) {
      events.push(decodePumpCreateEvent(payload.subarray(8), currentIndex));
    }
  }

  return events;
}

import { describe, expect, it } from 'vitest';
import { parsePumpCreateEvents } from '../../src/server/market/pump-events';
import {
  PUMP_CREATE_EVENT_DISCRIMINATOR,
  PUMP_PROGRAM_ADDRESS,
} from '../../src/server/market/pump-program';

function borshString(value: string): Buffer {
  const text = Buffer.from(value);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(text.length);
  return Buffer.concat([length, text]);
}

function createEventPayload(optionalFieldBytes = 10): Buffer {
  const key = (fill: number) => Buffer.alloc(32, fill);
  const timestamp = Buffer.alloc(8);
  timestamp.writeBigInt64LE(1n);
  return Buffer.concat([
    PUMP_CREATE_EVENT_DISCRIMINATOR,
    borshString('Token'),
    borshString('TOK'),
    borshString(''),
    key(1),
    key(2),
    key(3),
    key(4),
    timestamp,
    Buffer.alloc(32),
    key(5),
    Buffer.from([0, 0]),
    key(6),
    Buffer.alloc(8),
    Buffer.alloc(optionalFieldBytes),
  ]);
}

function dataLog(payload = createEventPayload()): string {
  return `Program data: ${payload.toString('base64')}`;
}

describe('parsePumpCreateEvents', () => {
  it('only decodes CreateEvent data emitted directly by the Pump program', () => {
    const nestedProgramEvent = Buffer.concat([
      Buffer.from('not a Pump event'),
    ]);

    const events = parsePumpCreateEvents([
      `Program ${PUMP_PROGRAM_ADDRESS} invoke [1]`,
      'Program 11111111111111111111111111111111 invoke [2]',
      dataLog(nestedProgramEvent),
      'Program 11111111111111111111111111111111 success',
      dataLog(),
      `Program ${PUMP_PROGRAM_ADDRESS} success`,
    ]);

    expect(events).toEqual([{
      eventIndex: 0,
      mint: '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi',
      bondingCurve: '8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR',
      name: 'Token',
      symbol: 'TOK',
      creator: 'GgBaCs3NCBuZN12kCJgAW63ydqohFkHEdfdEXBPzLHq',
      metadataUri: '',
      createdAtSeconds: '1',
    }]);
  });

  it('rejects malformed program data rather than advancing over it', () => {
    expect(() => parsePumpCreateEvents([
      `Program ${PUMP_PROGRAM_ADDRESS} invoke [1]`,
      'Program data: !!!',
      `Program ${PUMP_PROGRAM_ADDRESS} success`,
    ])).toThrow('malformed base64');
  });

  it('rejects logs with a mismatched invocation stack', () => {
    expect(() => parsePumpCreateEvents([
      'Program 11111111111111111111111111111111 invoke [1]',
      `Program ${PUMP_PROGRAM_ADDRESS} success`,
    ])).toThrow('invalid invocation stack');
  });

  it.each([0, 8, 9])('decodes an older event with %i optional bytes', (suffixBytes) => {
    const payload = createEventPayload(suffixBytes);
    const events = parsePumpCreateEvents([
      `Program ${PUMP_PROGRAM_ADDRESS} invoke [1]`,
      dataLog(payload),
      `Program ${PUMP_PROGRAM_ADDRESS} success`,
    ]);

    expect(events).toHaveLength(1);
    expect(events[0]?.name).toBe('Token');
  });

  it('rejects unknown event layouts', () => {
    const payload = createEventPayload(7);
    expect(() => parsePumpCreateEvents([
      `Program ${PUMP_PROGRAM_ADDRESS} invoke [1]`,
      dataLog(payload),
      `Program ${PUMP_PROGRAM_ADDRESS} success`,
    ])).toThrow('unsupported field layout');
  });
});

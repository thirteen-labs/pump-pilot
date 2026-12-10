import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

export interface AuthMailer {
  send(message: OutgoingEmail): Promise<void>;
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email delivery is not configured.');
    this.name = 'EmailNotConfiguredError';
  }
}

/**
 * Local-development mailer: appends each message as one JSON line to
 * the configured outbox file so account flows (verification codes,
 * reset links) can be completed locally. Enabled only when
 * `AUTH_DEV_OUTBOX_PATH` is set — never configure it outside local
 * development, because messages contain one-time codes and links.
 * Callers must never log message contents.
 */
export function createDevOutboxMailer(outboxPath: string): AuthMailer {
  return {
    async send(message) {
      await mkdir(path.dirname(outboxPath), { recursive: true });
      const line = `${JSON.stringify({ ...message, at: new Date().toISOString() })}\n`;
      await appendFile(outboxPath, line, 'utf8');
    },
  };
}

/** Fail-closed mailer used until a real provider is configured. */
export function createUnconfiguredMailer(): AuthMailer {
  return {
    async send() {
      throw new EmailNotConfiguredError();
    },
  };
}

export function createAuthMailer(config: {
  AUTH_DEV_OUTBOX_PATH?: string;
}): AuthMailer {
  return config.AUTH_DEV_OUTBOX_PATH
    ? createDevOutboxMailer(config.AUTH_DEV_OUTBOX_PATH)
    : createUnconfiguredMailer();
}

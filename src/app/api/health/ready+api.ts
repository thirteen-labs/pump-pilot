import { sql } from 'drizzle-orm';

import { getDatabase } from '@/server/database/client';

/** Readiness: the process can serve database-backed requests. */
export async function GET(): Promise<Response> {
  try {
    await getDatabase().db.execute(sql`select 1`);
    return Response.json({ status: 'ready' });
  } catch {
    return Response.json(
      { error: { code: 'NOT_READY', message: 'The server cannot serve database backed requests.' } },
      { status: 503 },
    );
  }
}

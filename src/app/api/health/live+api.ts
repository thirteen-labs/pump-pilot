/** Liveness: the Node process is running. Deliberately does not touch the database. */
export function GET(): Response {
  return Response.json({ status: 'ok' });
}

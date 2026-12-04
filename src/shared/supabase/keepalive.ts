import type { DbClient } from './types';

/** Runs the keepalive() function so the project registers real database activity. */
export async function pingDatabase(client: DbClient): Promise<boolean> {
  const { error } = await client.rpc('keepalive');
  return !error;
}

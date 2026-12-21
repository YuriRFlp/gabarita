import type { DbClient, Json } from '@/shared/supabase';
import {
  resolveAIMode,
  type AIMode,
  type AIRequestReferenceValue,
  type AIRequestStatus,
  type AIRequestType,
} from '../domain';

export type LoadResult<T> = { ok: true; value: T } | { ok: false; error: 'load_failed' };
export type WriteResult = { ok: true } | { ok: false; error: 'not_open' | 'write_failed' };

/** The JSON object the request was created with, plus what the pasted response merged into it. */
export type AIRequestReference = { readonly [key: string]: Json | undefined };

export type AIRequest = {
  id: string;
  type: AIRequestType;
  mode: AIMode;
  status: AIRequestStatus;
  prompt: string;
  rawResponse: string | null;
  reference: AIRequestReference;
  createdAt: Date;
  importedAt: Date | null;
};

export type AIRequestSummary = Pick<AIRequest, 'id' | 'type' | 'status' | 'createdAt'>;

const LOAD_FAILED = { ok: false, error: 'load_failed' } as const;
const WRITE_FAILED = { ok: false, error: 'write_failed' } as const;
const NOT_OPEN = { ok: false, error: 'not_open' } as const;

const REQUEST_COLUMNS =
  'id, type, mode, status, prompt, raw_response, reference, created_at, imported_at';

function toJsonReference(reference: Readonly<Record<string, AIRequestReferenceValue>>): {
  [key: string]: Json;
} {
  return Object.fromEntries(
    Object.entries(reference).map(([key, value]) => [
      key,
      typeof value === 'object' && value !== null ? [...value] : value,
    ]),
  );
}

function isJsonObject(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type RequestRow = {
  id: string;
  type: AIRequestType;
  mode: AIMode;
  status: AIRequestStatus;
  prompt: string;
  raw_response: string | null;
  reference: Json;
  created_at: string;
  imported_at: string | null;
};

function toAIRequest(row: RequestRow): AIRequest {
  return {
    id: row.id,
    type: row.type,
    mode: row.mode,
    status: row.status,
    prompt: row.prompt,
    rawResponse: row.raw_response,
    reference: isJsonObject(row.reference) ? row.reference : {},
    createdAt: new Date(row.created_at),
    importedAt: row.imported_at === null ? null : new Date(row.imported_at),
  };
}

export async function insertAIRequest(
  client: DbClient,
  input: {
    type: AIRequestType;
    mode: AIMode;
    prompt: string;
    reference: Readonly<Record<string, AIRequestReferenceValue>>;
  },
): Promise<{ ok: true; id: string } | { ok: false; error: 'write_failed' }> {
  try {
    const { data, error } = await client
      .from('ai_requests')
      .insert({
        type: input.type,
        mode: input.mode,
        prompt: input.prompt,
        reference: toJsonReference(input.reference),
      })
      .select('id')
      .single();
    if (error || !data) {
      console.error('insertAIRequest: write failed', error);
      return WRITE_FAILED;
    }
    return { ok: true, id: data.id };
  } catch (error) {
    console.error('insertAIRequest: unexpected failure', error);
    return WRITE_FAILED;
  }
}

/** `value: null` when the request does not exist or belongs to another user (RLS). */
export async function readAIRequest(
  client: DbClient,
  requestId: string,
): Promise<LoadResult<AIRequest | null>> {
  try {
    const { data, error } = await client
      .from('ai_requests')
      .select(REQUEST_COLUMNS)
      .eq('id', requestId)
      .maybeSingle();
    if (error) {
      console.error('readAIRequest: read failed', error);
      return LOAD_FAILED;
    }
    return { ok: true, value: data ? toAIRequest(data) : null };
  } catch (error) {
    console.error('readAIRequest: unexpected failure', error);
    return LOAD_FAILED;
  }
}

/** The user's requests still awaiting a response, newest first, to resume them. */
export async function listOpenAIRequests(
  client: DbClient,
  userId: string,
  types: ReadonlyArray<AIRequestType>,
): Promise<LoadResult<AIRequestSummary[]>> {
  try {
    const { data, error } = await client
      .from('ai_requests')
      .select('id, type, status, created_at')
      .eq('user_id', userId)
      .eq('status', 'awaiting_response')
      .in('type', [...types])
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !data) {
      console.error('listOpenAIRequests: read failed', error);
      return LOAD_FAILED;
    }
    return {
      ok: true,
      value: data.map((row) => ({
        id: row.id,
        type: row.type,
        status: row.status,
        createdAt: new Date(row.created_at),
      })),
    };
  } catch (error) {
    console.error('listOpenAIRequests: unexpected failure', error);
    return LOAD_FAILED;
  }
}

export type ImportedAIRequestSummary = AIRequestSummary & {
  importedAt: Date;
  reference: AIRequestReference;
};

/** The user's imported requests of one type, most recently imported first. */
export async function listImportedAIRequests(
  client: DbClient,
  userId: string,
  type: AIRequestType,
  limit: number,
): Promise<LoadResult<ImportedAIRequestSummary[]>> {
  try {
    const { data, error } = await client
      .from('ai_requests')
      .select('id, type, status, reference, created_at, imported_at')
      .eq('user_id', userId)
      .eq('type', type)
      .eq('status', 'imported')
      .order('imported_at', { ascending: false, nullsFirst: false })
      .order('id')
      .limit(limit);
    if (error || !data) {
      console.error('listImportedAIRequests: read failed', error);
      return LOAD_FAILED;
    }
    return {
      ok: true,
      value: data.map((row) => ({
        id: row.id,
        type: row.type,
        status: row.status,
        createdAt: new Date(row.created_at),
        // Every import function sets imported_at with the status; created_at only covers a row edited by hand.
        importedAt: new Date(row.imported_at ?? row.created_at),
        reference: isJsonObject(row.reference) ? row.reference : {},
      })),
    };
  } catch (error) {
    console.error('listImportedAIRequests: unexpected failure', error);
    return LOAD_FAILED;
  }
}

/**
 * Stores the pasted response and merges `referencePatch` into reference (e.g. the expected count),
 * only while the request is awaiting a response; a closed request answers `not_open`.
 */
export async function saveManualResponse(
  client: DbClient,
  requestId: string,
  rawResponse: string,
  referencePatch: Readonly<Record<string, string | number | null>> = {},
): Promise<WriteResult> {
  const current = await readAIRequest(client, requestId);
  if (!current.ok) return WRITE_FAILED;
  if (current.value === null || current.value.status !== 'awaiting_response') return NOT_OPEN;
  try {
    const { data, error } = await client
      .from('ai_requests')
      .update({
        raw_response: rawResponse,
        reference: { ...current.value.reference, ...referencePatch },
      })
      .eq('id', requestId)
      .eq('status', 'awaiting_response')
      .select('id');
    if (error) {
      console.error('saveManualResponse: write failed', error);
      return WRITE_FAILED;
    }
    return data && data.length > 0 ? { ok: true } : NOT_OPEN;
  } catch (error) {
    console.error('saveManualResponse: unexpected failure', error);
    return WRITE_FAILED;
  }
}

/** Moves an open request to discarded; a missing or closed one answers `not_open`. */
export async function discardAIRequest(client: DbClient, requestId: string): Promise<WriteResult> {
  try {
    const { data, error } = await client
      .from('ai_requests')
      .update({ status: 'discarded' })
      .eq('id', requestId)
      .eq('status', 'awaiting_response')
      .select('id');
    if (error) {
      console.error('discardAIRequest: write failed', error);
      return WRITE_FAILED;
    }
    return data && data.length > 0 ? { ok: true } : NOT_OPEN;
  } catch (error) {
    console.error('discardAIRequest: unexpected failure', error);
    return WRITE_FAILED;
  }
}

/** settings.ai_mode, or manual when the user has no settings row (SPEC-006 § 3). */
export async function readAIMode(client: DbClient, userId: string): Promise<LoadResult<AIMode>> {
  try {
    const { data, error } = await client
      .from('settings')
      .select('ai_mode')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.error('readAIMode: read failed', error);
      return LOAD_FAILED;
    }
    return { ok: true, value: resolveAIMode(data?.ai_mode ?? null) };
  } catch (error) {
    console.error('readAIMode: unexpected failure', error);
    return LOAD_FAILED;
  }
}

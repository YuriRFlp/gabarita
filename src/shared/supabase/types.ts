import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './database.types';

export type DbClient = SupabaseClient<Database>;
export type { Database, Json };

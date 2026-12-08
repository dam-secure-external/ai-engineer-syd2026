import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/** Runs a parameterised query. Values travel separately from the SQL text. */
export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await pool.query(sql, params);
  return result.rows as T[];
}

/** Runs SQL exactly as given. Only for migrations and fixed statements. */
export async function rawQuery<T>(sql: string): Promise<T[]> {
  const result = await pool.query(sql);
  return result.rows as T[];
}

import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';
import { readFile } from 'node:fs/promises';

nextEnv.loadEnvConfig(process.cwd());
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL in .env.local');
const sql = neon(process.env.DATABASE_URL);
const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
const statements = schema.split(';').map(s => s.trim()).filter(Boolean);
await sql.transaction(statements.map(statement => sql.query(statement)));
console.log('Database schema ready.');

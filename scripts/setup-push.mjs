import nextEnv from '@next/env';
import { neon } from '@neondatabase/serverless';
import * as webpush from 'web-push';
nextEnv.loadEnvConfig(process.cwd());
const sql=neon(process.env.DATABASE_URL);
const keys=webpush.generateVAPIDKeys();
await sql`INSERT INTO accounting_push_config(singleton,public_key,private_key) VALUES(true,${keys.publicKey},${keys.privateKey}) ON CONFLICT(singleton) DO NOTHING`;
console.log('Web Push signing keys ready. Existing keys preserved; private keys are never printed.');

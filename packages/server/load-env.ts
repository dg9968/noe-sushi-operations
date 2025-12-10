import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

// Load environment variables BEFORE anything else
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Try .env in current directory first (for dev), then parent directory (for compiled dist/)
const envPathDev = path.join(__dirname, '.env');
const envPathDist = path.join(__dirname, '..', '.env');
const envPath = fs.existsSync(envPathDev) ? envPathDev : envPathDist;

dotenv.config({ path: envPath });
console.log(`📁 Loading .env from: ${envPath}`);
console.log(`✓ AIRTABLE_API_KEY: ${process.env.AIRTABLE_API_KEY ? 'SET' : 'NOT SET'}`);
console.log(`✓ ODOO_USERNAME: ${process.env.ODOO_USERNAME ? 'SET' : 'NOT SET'}`);
console.log(`✓ ODOO_PASSWORD: ${process.env.ODOO_PASSWORD ? 'SET' : 'NOT SET'}`);

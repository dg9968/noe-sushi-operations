# Noe Sushi Operations - Developer Guide

## Project Overview
Restaurant operations management system for Noe Sushi. Manages recipes, ingredients, COGS calculations, inventory counting, and integrates with Airtable (database), Odoo ERP (pricing), and Toast POS (sales).

## Architecture

**Monorepo structure:**
- `src/` — React frontend (Vite, TypeScript)
- `packages/server/` — Express API server (port 5000)
- `packages/proxy-server/` — Odoo CORS proxy (port 3001)
- `packages/client/` — Alternate client package

**Frontend → Backend flow:**
All API calls go to the Express server on port 5000. The server communicates with Airtable and external APIs server-side (no direct Airtable calls from frontend). API base URL is derived dynamically from `window.location.hostname` so tablets on the network work without config changes — see `src/config/environment.ts`.

## Running the Project

```bash
# All services (frontend + backend + proxy)
bun run dev

# Backend only
bun run server

# Frontend only (runs on port 3000, but may use 3002 if occupied)
npm run dev
```

**Dev ports:**
- `3000` / `3002` — Vite frontend
- `3001` — Odoo proxy
- `5000` — Express API

**If port 5000 is stuck:** `netstat -ano | findstr :5000` then `taskkill /PID <pid> /F`

## Key Files

| File | Purpose |
|------|---------|
| `src/config/environment.ts` | API base URL config — derives hostname dynamically |
| `packages/server/index.ts` | Express app entry, CORS config, route mounting |
| `packages/server/routes/inventory.ts` | Inventory API endpoints |
| `packages/server/routes/invoices.ts` | Invoice PDF parsing, vendor catalog, cost apply |
| `packages/server/routes/recipes.ts` | Recipe CRUD |
| `packages/server/routes/ingredients.ts` | Ingredient management |
| `packages/server/data/vendor-catalog.json` | Legacy vendor catalog (superseded by Airtable) |
| `src/components/Inventory/TabletCount.tsx` | Tablet-optimized inventory counting UI |
| `src/components/Inventory/InventoryDashboard.tsx` | Inventory main dashboard |
| `src/components/Invoices/InvoiceImport.tsx` | Invoice import UI — upload, match, apply costs |
| `generate_inventory_excel_template.py` | Generates Excel count sheets from Airtable data |
| `import_inventory_to_airtable.py` | Imports filled Excel sheets back to Airtable |

## Environment Variables

Stored in `packages/server/.env` (server) and `packages/client/.env` (frontend):

```
AIRTABLE_API_KEY=
AIRTABLE_BASE_ID=
VITE_API_URL=           # Optional — auto-derived from hostname if not set
VITE_MODE=development
```

## Airtable Schema

**Key tables:**
- `Ingredients` — Master ingredient list: `Ingredient Name`, `Category`, `Unit`, `Purchase Unit`, `Unit Cost`, `Supplier`, `Odoo Product Name`, `Restaurant Physical Area`, `Shelf Location`
- `Physical Inventory` — Count records: `Ingredient` (linked), `Count Date`, `Storage Qty`, `Production Line Qty`, `Status`, `Notes`
- `Vendor Items` — Vendor catalog: `Vendor`, `Vendor Product Name`, `Package Size`, `Package Unit`, `Ingredient` (linked), `Ingredient Name`, `Last Price`, `Last Updated`
- `Recipes` — Recipe definitions
- `Recipe-Ingredients` — Junction table

**Physical areas used:** `Bar`, `Kitchen` (sub-areas via Shelf Location field)

## CORS Configuration

Allowed origins in `packages/server/index.ts`:
- `localhost:3000`, `3001`, `3002`
- `192.168.1.141:3000`, `3001`, `3002`

If the frontend runs on a new port, add it here.

## Inventory System

**Tablet counting flow:**
1. Staff open the app on a tablet via network IP (e.g., `http://192.168.1.141:3002`)
2. Select a physical area (Bar, Kitchen, etc.)
3. Count items one by one — saves directly to Airtable `Physical Inventory` table
4. Area screen shows `counted/total` ratio for today's date only

**Shelf Location field:** Optional text field on `Ingredients` (e.g., `A1`, `B2`, `C-Top`). Items sort by this within each area. Items without a shelf location sort last.

**Excel template workflow (alternative to tablet):**
```bash
python generate_inventory_excel_template.py   # Generate blank template
# Fill in counts manually
python import_inventory_to_airtable.py        # Import back to Airtable
```

## Invoice Import & Vendor Costing

**Purpose:** Bridge the gap between vendor invoice product names (e.g., Sysco's `D 1 CS 150 LB JDMTCLS RICE 103 LONG GRAIN`) and Airtable ingredient names (e.g., `Rice Long Grain`). Extracts per-unit costs from vendor PDF invoices and writes them to `Ingredients.Unit Cost`.

**Flow:**
1. Upload a vendor PDF invoice via the Invoice Import tab
2. Server parses line items — extracts product name, package size/unit, unit price
3. Known items auto-match via `Vendor Items` catalog (green rows)
4. New items get a fuzzy keyword suggestion (blue) or require manual selection (amber)
5. Correct package info if needed (e.g., change `1 CS` → `180 ea` for a case of eggs)
6. Click **Apply Costs** → writes `Unit Cost` (in $/oz) to each matched ingredient in Airtable and saves mappings to `Vendor Items` catalog
7. On future uploads of the same invoice, corrected package info is restored from the catalog automatically

**Cost calculation:** `Unit Cost ($/oz) = Invoice Unit Price / (Package Size × oz-per-package-unit)`
Example: `$52.04 / (180 eggs × 1 oz/ea) = $0.289/egg`

**API endpoints (`/api/invoices/`):**
| Endpoint | Purpose |
|----------|---------|
| `POST /upload` | Parse PDF, auto-match via catalog + fuzzy scoring |
| `GET /vendor-catalog` | List all vendor → ingredient mappings |
| `POST /vendor-catalog` | Upsert a mapping (by vendor + product name) |
| `DELETE /vendor-catalog/:id` | Remove a mapping |
| `POST /apply-costs` | Update Airtable `Unit Cost` + save catalog entries |
| `POST /migrate-catalog` | One-time migration from legacy JSON to Airtable |

**Vendor catalog storage:** `Vendor Items` table in Airtable. A 5-minute in-memory cache avoids redundant API calls. Cache is invalidated on every write.

**Package unit conversion map** (backend `invoices.ts` and frontend `InvoiceImport.tsx` — keep in sync):
All costs are stored as $/oz. Supported units: `oz`, `fl oz`, `lb`, `lbs`, `pound`, `g`, `kg`, `ml`, `l`, `liter`, `gal`, `gallon`, `qt`, `quart`, `pt`, `pint`, `cup`, `tbsp`, `tsp`, `unit`, `each`, `ea`, `cs`, `ct`, `bottle`, `pack`, `tube`.

**Key behavior:** When a catalog match is found on upload, the saved `packageSize` and `packageUnit` from the catalog **override** the raw PDF-parsed values. This preserves manual corrections (e.g., `1 CS` → `180 ea`) across future invoice scans.

## Tech Stack

- **Runtime:** Bun (preferred) or Node.js 16+
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS
- **Backend:** Express 4, TypeScript, Airtable SDK, pdf-parse, multer
- **Build:** `tsc && vite build`
- **Tests:** Vitest (`npm run test`)

## Common Issues

**"No items found for this area"** — Check that ingredients in Airtable have `Restaurant Physical Area` field populated. Use `/api/inventory/debug-areas` to inspect raw data.

**CORS errors** — Frontend port not in allowed origins list in `packages/server/index.ts`.

**Server won't start (port in use)** — Kill the old process: `netstat -ano | findstr :5000` → `taskkill /PID <pid> /F`

**Tablet can't connect from network** — API URL is auto-derived from `window.location.hostname`. If still failing, check CORS config includes the tablet's access port.

**Invoice apply-costs returns 500** — Check server logs for per-step error output. Common causes: invalid ingredient ID sent from UI, Airtable `Unit Cost` field is a formula (must be a plain Number field), rate limit hit (sequential upserts used to mitigate). The endpoint validates that all `ingredientId` values start with `rec` before calling Airtable.

**Invoice upload matches wrong ingredient** — Delete the incorrect mapping from the Vendor Catalog tab, then re-upload and re-match manually. The corrected mapping will be saved on the next Apply Costs.

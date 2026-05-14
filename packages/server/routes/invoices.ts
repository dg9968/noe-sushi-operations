import express, { Request, Response } from 'express';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import Airtable from 'airtable';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const router = express.Router();

// Path to the legacy JSON file — only used during migration
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const LEGACY_CATALOG_PATH = join(__dirname, '..', 'data', 'vendor-catalog.json');

const VENDOR_ITEMS_TABLE = 'Vendor Items';

// --- Types ---

interface VendorCatalogEntry {
  id: string;           // Airtable record ID
  vendor: string;
  vendorProductName: string;
  packageSize: number;
  packageUnit: string;
  ingredientId: string; // Airtable record ID in Ingredients table
  ingredientName: string;
  lastPrice: number;
  lastUpdated: string;
}

interface InvoiceLineItem {
  vendorProductName: string;
  rawName: string;
  packageSize: number;
  packageUnit: string;
  unitPrice: number;
  extendedPrice: number;
  quantity: number;
  matchedIngredient?: { id: string; name: string; unit: string } | null;
  catalogId?: string;
  suggestedIngredient?: { id: string; name: string; score: number } | null;
}

interface AirtableIngredient {
  id: string;
  name: string;
  unit: string;
}

// --- Unit conversion to oz (same as odoo-sync.ts) ---

const UNIT_TO_OZ: Record<string, number> = {
  oz: 1,
  'fl oz': 1,
  lb: 16,
  lbs: 16,
  pound: 16,
  pounds: 16,
  g: 0.035274,
  kg: 35.274,
  ml: 0.033814,
  l: 33.814,
  liter: 33.814,
  liters: 33.814,
  litre: 33.814,
  litres: 33.814,
  gal: 128,
  gallon: 128,
  gallons: 128,
  qt: 32,
  quart: 32,
  quarts: 32,
  pt: 16,
  pint: 16,
  pints: 16,
  cup: 8,
  tbsp: 0.5,
  tsp: 0.166667,
  unit: 1,
  each: 1,
  ea: 1,
  piece: 1,
  pack: 1,
  bottle: 1,
  tube: 1,
  cs: 1,
  ct: 1,
};

// --- Airtable ---

function getBase() {
  if (!process.env.AIRTABLE_API_KEY || !process.env.AIRTABLE_BASE_ID) {
    throw new Error('Airtable credentials not configured');
  }
  Airtable.configure({ apiKey: process.env.AIRTABLE_API_KEY });
  return Airtable.base(process.env.AIRTABLE_BASE_ID);
}

// Simple in-memory cache — invalidated on every write
let catalogCache: { data: VendorCatalogEntry[]; ts: number } | null = null;
const CATALOG_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function invalidateCatalogCache() {
  catalogCache = null;
}

function recordToEntry(r: Airtable.Record<Airtable.FieldSet>): VendorCatalogEntry {
  const linked = r.fields['Ingredient'] as string[] | undefined;
  return {
    id: r.id,
    vendor: String(r.fields['Vendor'] || ''),
    vendorProductName: String(r.fields['Vendor Product Name'] || ''),
    packageSize: Number(r.fields['Package Size'] || 1),
    packageUnit: String(r.fields['Package Unit'] || 'unit'),
    ingredientId: linked?.[0] || '',
    ingredientName: String(r.fields['Ingredient Name'] || ''),
    lastPrice: Number(r.fields['Last Price'] || 0),
    lastUpdated: String(r.fields['Last Updated'] || ''),
  };
}

async function readCatalog(): Promise<VendorCatalogEntry[]> {
  if (catalogCache && Date.now() - catalogCache.ts < CATALOG_CACHE_TTL) {
    return catalogCache.data;
  }
  const base = getBase();
  const results: VendorCatalogEntry[] = [];
  await base(VENDOR_ITEMS_TABLE)
    .select({ pageSize: 100 })
    .eachPage((records, fetchNextPage) => {
      for (const r of records) results.push(recordToEntry(r));
      fetchNextPage();
    });
  catalogCache = { data: results, ts: Date.now() };
  return results;
}

function entryToFields(entry: Omit<VendorCatalogEntry, 'id'>): Airtable.FieldSet {
  return {
    'Vendor': entry.vendor,
    'Vendor Product Name': entry.vendorProductName,
    'Package Size': entry.packageSize,
    'Package Unit': entry.packageUnit,
    'Ingredient': entry.ingredientId ? [entry.ingredientId] : [],
    'Ingredient Name': entry.ingredientName,
    'Last Price': entry.lastPrice,
    'Last Updated': entry.lastUpdated,
  };
}

async function upsertCatalogEntry(data: Omit<VendorCatalogEntry, 'id'>, existingId?: string): Promise<VendorCatalogEntry> {
  const base = getBase();
  const fields = entryToFields(data);
  let record: Airtable.Record<Airtable.FieldSet>;
  if (existingId) {
    record = await base(VENDOR_ITEMS_TABLE).update(existingId, fields);
  } else {
    record = await base(VENDOR_ITEMS_TABLE).create(fields);
  }
  invalidateCatalogCache();
  return recordToEntry(record);
}

async function fetchAllIngredients(): Promise<AirtableIngredient[]> {
  const base = getBase();
  const results: AirtableIngredient[] = [];
  await base('Ingredients')
    .select({ fields: ['Ingredient Name', 'Unit'], pageSize: 100 })
    .eachPage((records, fetchNextPage) => {
      for (const r of records) {
        results.push({
          id: r.id,
          name: String(r.fields['Ingredient Name'] || ''),
          unit: String(r.fields['Unit'] || 'oz'),
        });
      }
      fetchNextPage();
    });
  return results;
}

// --- PDF parsing ---

function extractPackageInfo(name: string): { packageSize: number; packageUnit: string; cleanName: string } {
  const UNITS = 'FL OZ|LITERS?|LITRES?|GALLONS?|GAL|QUARTS?|QT|PINTS?|PT|LBS?|LB|OZ|ML|KG|CS|CT|EA|EACH|BOTTLE|PACK';
  const patterns = [
    new RegExp(`\\((\\d+(?:\\.\\d+)?)\\s*(${UNITS})\\)`, 'i'),
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNITS})\\s+CS\\b`, 'i'),
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNITS})\\s*$`, 'i'),
  ];
  for (const pattern of patterns) {
    const m = name.match(pattern);
    if (m) {
      const size = parseFloat(m[1]);
      const unit = m[2].toLowerCase().replace('fl oz', 'oz');
      const cleanName = name.replace(m[0], '').replace(/\s+/g, ' ').trim();
      return { packageSize: size || 1, packageUnit: unit, cleanName };
    }
  }
  return { packageSize: 1, packageUnit: 'unit', cleanName: name.trim() };
}

function parsePdfText(text: string, _vendorHint: string): InvoiceLineItem[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const items: InvoiceLineItem[] = [];
  const priceRe = /\$?([\d,]+\.\d{2})/g;
  const categoryHeaders = /^(MEATS?|SEAFOOD|POULTRY|PRODUCE|DAIRY|BEVERAGES?|PAPER\s*&\s*DISPOSABLE|CANNED\s*&\s*DRY|FROZEN|GROCERY|MISC|CLEANING|SUPPLIES|FUEL|SURCHARGE)S?$/i;
  const skipPatterns = [
    /^(sub[- ]?total|invoice total|tax|amount due|total|delivery|terms|account|page|customer|ship|order|manifest|truck)/i,
    /^[\d\s\-/]+$/,
    categoryHeaders,
  ];

  for (const line of lines) {
    if (skipPatterns.some(p => p.test(line))) continue;
    const prices: number[] = [];
    let m: RegExpExecArray | null;
    priceRe.lastIndex = 0;
    while ((m = priceRe.exec(line)) !== null) prices.push(parseFloat(m[1].replace(',', '')));
    if (prices.length === 0) continue;

    const extendedPrice = prices[prices.length - 1];
    const unitPrice = prices.length >= 2 ? prices[prices.length - 2] : extendedPrice;
    if (unitPrice < 0.01 || extendedPrice < 0.01) continue;

    const firstPriceIdx = line.search(/\$?[\d,]+\.\d{2}/);
    const rawName = firstPriceIdx > 0 ? line.substring(0, firstPriceIdx).trim() : line;
    if (rawName.length < 3) continue;

    const quantity = unitPrice > 0 ? Math.round(extendedPrice / unitPrice) : 1;
    const { packageSize, packageUnit, cleanName } = extractPackageInfo(rawName);
    if (cleanName.length < 3 || /^[\d\s\-/]+$/.test(cleanName)) continue;

    items.push({ rawName, vendorProductName: cleanName, packageSize, packageUnit, unitPrice, extendedPrice, quantity });
  }
  return items;
}

function detectVendor(text: string): string {
  const patterns: [RegExp, string][] = [
    [/sysco/i, 'Sysco'],
    [/US\s*Foods/i, 'US Foods'],
    [/performance\s*food/i, 'Performance Food Group'],
    [/gordon\s*food/i, 'Gordon Food Service'],
    [/restaurant\s*depot/i, 'Restaurant Depot'],
    [/shamrock/i, 'Shamrock Foods'],
  ];
  for (const [re, name] of patterns) if (re.test(text)) return name;
  return 'Unknown Vendor';
}

function fuzzyScore(vendorName: string, ingredientName: string): number {
  const vWords = new Set(vendorName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2));
  const iWords = ingredientName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  if (iWords.length === 0 || vWords.size === 0) return 0;
  return iWords.filter(w => vWords.has(w)).length / iWords.length;
}

// --- Multer ---

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) cb(null, true);
    else cb(new Error('Only PDF files are accepted'));
  },
});

// --- Routes ---

// POST /api/invoices/upload
router.post('/upload', upload.single('invoice'), async (req: Request, res: Response) => {
  if (!req.file) { res.status(400).json({ error: 'No PDF file uploaded' }); return; }

  try {
    const parser = new PDFParse({ data: req.file.buffer });
    const pdfData = await parser.getText();
    const text = pdfData.text;

    const vendor = (req.body.vendor as string) || detectVendor(text);
    const lineItems = parsePdfText(text, vendor);

    const catalog = await readCatalog();
    const catalogByKey = new Map(catalog.map(e => [`${e.vendor.toLowerCase()}|${e.vendorProductName.toLowerCase()}`, e]));
    const catalogByNameOnly = new Map(catalog.map(e => [e.vendorProductName.toLowerCase(), e]));

    let allIngredients: AirtableIngredient[] = [];
    try { allIngredients = await fetchAllIngredients(); } catch (err) { console.warn('Fuzzy match unavailable:', err); }

    const enriched = lineItems.map(item => {
      const key = `${vendor.toLowerCase()}|${item.vendorProductName.toLowerCase()}`;
      const catalogEntry = catalogByKey.get(key) || catalogByNameOnly.get(item.vendorProductName.toLowerCase());

      if (catalogEntry) {
        return {
          ...item,
          // Use saved package info from catalog, not raw PDF values — preserves user corrections (e.g. "1 CS" → "180 ea")
          packageSize: catalogEntry.packageSize,
          packageUnit: catalogEntry.packageUnit,
          catalogId: catalogEntry.id,
          matchedIngredient: { id: catalogEntry.ingredientId, name: catalogEntry.ingredientName, unit: '' },
        } as InvoiceLineItem;
      }

      let best: { id: string; name: string; score: number } | null = null;
      for (const ing of allIngredients) {
        const score = fuzzyScore(item.vendorProductName, ing.name);
        if (score > 0.4 && (!best || score > best.score)) best = { id: ing.id, name: ing.name, score };
      }
      return { ...item, suggestedIngredient: best } as InvoiceLineItem;
    });

    res.json({ vendor, itemCount: enriched.length, items: enriched });
  } catch (err) {
    console.error('Invoice parse error:', err);
    res.status(500).json({ error: 'Failed to parse PDF' });
  }
});

// GET /api/invoices/vendor-catalog
router.get('/vendor-catalog', async (_req: Request, res: Response) => {
  try {
    res.json(await readCatalog());
  } catch (err) {
    console.error('Catalog read error:', err);
    res.status(500).json({ error: 'Failed to read vendor catalog' });
  }
});

// POST /api/invoices/vendor-catalog — upsert by vendor + vendorProductName
router.post('/vendor-catalog', async (req: Request, res: Response) => {
  const { vendor, vendorProductName, packageSize, packageUnit, ingredientId, ingredientName, lastPrice } = req.body;
  if (!vendor || !vendorProductName || !ingredientId || !ingredientName) {
    res.status(400).json({ error: 'vendor, vendorProductName, ingredientId, and ingredientName are required' });
    return;
  }

  try {
    const catalog = await readCatalog();
    const existing = catalog.find(
      e => e.vendor.toLowerCase() === vendor.toLowerCase() && e.vendorProductName.toLowerCase() === vendorProductName.toLowerCase()
    );

    const data: Omit<VendorCatalogEntry, 'id'> = {
      vendor,
      vendorProductName,
      packageSize: Number(packageSize) || 1,
      packageUnit: packageUnit || 'unit',
      ingredientId,
      ingredientName,
      lastPrice: Number(lastPrice) || 0,
      lastUpdated: new Date().toISOString().split('T')[0],
    };

    const entry = await upsertCatalogEntry(data, existing?.id);
    res.json(entry);
  } catch (err) {
    console.error('Catalog upsert error:', err);
    res.status(500).json({ error: 'Failed to save vendor mapping' });
  }
});

// DELETE /api/invoices/vendor-catalog/:id
router.delete('/vendor-catalog/:id', async (req: Request, res: Response) => {
  try {
    await getBase()(VENDOR_ITEMS_TABLE).destroy(req.params.id);
    invalidateCatalogCache();
    res.json({ deleted: true });
  } catch (err: any) {
    if (err?.statusCode === 404) { res.status(404).json({ error: 'Entry not found' }); return; }
    console.error('Catalog delete error:', err);
    res.status(500).json({ error: 'Failed to delete entry' });
  }
});

// POST /api/invoices/apply-costs
router.post('/apply-costs', async (req: Request, res: Response) => {
  const { vendor, items } = req.body as {
    vendor: string;
    items: Array<{
      ingredientId: string;
      ingredientName: string;
      unitPrice: number;
      packageSize: number;
      packageUnit: string;
      vendorProductName: string;
    }>;
  };

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'items array is required' });
    return;
  }

  // Filter out items without a valid ingredient ID (unchecked/skipped rows)
  const validItems = items.filter(i => i.ingredientId && typeof i.ingredientId === 'string' && i.ingredientId.startsWith('rec'));
  if (validItems.length === 0) {
    res.status(400).json({ error: 'No items with valid ingredient IDs' });
    return;
  }

  const base = getBase();
  const today = new Date().toISOString().split('T')[0];

  const updates = validItems.map(item => {
    const ozPerUnit = UNIT_TO_OZ[item.packageUnit?.toLowerCase()] ?? 1;
    const costPerOz = item.unitPrice / ((item.packageSize || 1) * ozPerUnit);
    return { ...item, costPerOz: Math.round(costPerOz * 1000000) / 1000000 };
  });

  // Step 1: Update ingredient Unit Costs
  let updatedCount = 0;
  try {
    for (let i = 0; i < updates.length; i += 10) {
      const chunk = updates.slice(i, i + 10);
      await base('Ingredients').update(
        chunk.map(u => ({ id: u.ingredientId, fields: { 'Unit Cost': u.costPerOz } }))
      );
      updatedCount += chunk.length;
    }
  } catch (err: any) {
    console.error('❌ Ingredient cost update failed:', err?.message || err);
    res.status(500).json({
      error: 'Failed to update ingredient costs in Airtable',
      detail: err?.message || String(err),
      updatedBefore: updatedCount,
    });
    return;
  }

  // Step 2: Upsert vendor catalog entries (sequential to respect Airtable rate limits)
  const catalogErrors: string[] = [];
  if (vendor) {
    let catalog: VendorCatalogEntry[] = [];
    try {
      invalidateCatalogCache(); // force fresh read so we see the latest state
      catalog = await readCatalog();
    } catch (err: any) {
      console.warn('⚠️ Could not read catalog for upsert:', err?.message);
    }

    for (const item of validItems) {
      try {
        const existing = catalog.find(
          e =>
            e.vendor.toLowerCase() === vendor.toLowerCase() &&
            e.vendorProductName.toLowerCase() === item.vendorProductName.toLowerCase()
        );
        await upsertCatalogEntry(
          {
            vendor,
            vendorProductName: item.vendorProductName,
            packageSize: item.packageSize,
            packageUnit: item.packageUnit,
            ingredientId: item.ingredientId,
            ingredientName: item.ingredientName,
            lastPrice: item.unitPrice,
            lastUpdated: today,
          },
          existing?.id
        );
      } catch (err: any) {
        const msg = `${item.ingredientName}: ${err?.message || String(err)}`;
        console.error('⚠️ Catalog upsert failed for', msg);
        catalogErrors.push(msg);
      }
    }
  }

  res.json({
    updated: updatedCount,
    catalogErrors: catalogErrors.length > 0 ? catalogErrors : undefined,
    costs: updates.map(u => ({
      ingredientName: u.ingredientName,
      costPerOz: u.costPerOz,
      calculation: `$${u.unitPrice} / (${u.packageSize} ${u.packageUnit} × ${UNIT_TO_OZ[u.packageUnit?.toLowerCase()] ?? 1} oz/${u.packageUnit}) = $${u.costPerOz.toFixed(6)}/oz`,
    })),
  });
});

// POST /api/invoices/migrate-catalog
// One-time migration: reads legacy vendor-catalog.json and creates records in Airtable
router.post('/migrate-catalog', async (_req: Request, res: Response) => {
  try {
    if (!fs.existsSync(LEGACY_CATALOG_PATH)) {
      res.json({ migrated: 0, message: 'No legacy catalog file found' });
      return;
    }

    const raw = fs.readFileSync(LEGACY_CATALOG_PATH, 'utf-8');
    const legacy: VendorCatalogEntry[] = JSON.parse(raw);

    if (legacy.length === 0) {
      res.json({ migrated: 0, message: 'Legacy catalog is empty' });
      return;
    }

    // Get existing Airtable entries to avoid duplicates
    const existing = await readCatalog();
    const existingKeys = new Set(existing.map(e => `${e.vendor.toLowerCase()}|${e.vendorProductName.toLowerCase()}`));

    const toCreate = legacy.filter(
      e => !existingKeys.has(`${e.vendor.toLowerCase()}|${e.vendorProductName.toLowerCase()}`)
    );

    // Create in Airtable sequentially to respect rate limits
    let migrated = 0;
    for (const entry of toCreate) {
      await upsertCatalogEntry({
        vendor: entry.vendor,
        vendorProductName: entry.vendorProductName,
        packageSize: entry.packageSize,
        packageUnit: entry.packageUnit,
        ingredientId: entry.ingredientId,
        ingredientName: entry.ingredientName,
        lastPrice: entry.lastPrice,
        lastUpdated: entry.lastUpdated,
      });
      migrated++;
    }

    res.json({
      migrated,
      skipped: legacy.length - migrated,
      message: `Migrated ${migrated} entries to Airtable. ${legacy.length - migrated} already existed.`,
    });
  } catch (err) {
    console.error('Migration error:', err);
    res.status(500).json({ error: 'Migration failed' });
  }
});

export default router;

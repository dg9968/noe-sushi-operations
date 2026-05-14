import express, { Request, Response } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import Airtable from 'airtable';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, WidthType, AlignmentType, BorderStyle, TextRun, HeadingLevel } from 'docx';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import archiver from 'archiver';
import fetch from 'node-fetch';

const router = express.Router();

// Helper to get Airtable base
function getAirtableBase() {
  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;

  if (!apiKey || !baseId) {
    throw new Error('Airtable credentials not configured');
  }

  Airtable.configure({ apiKey });
  return Airtable.base(baseId);
}

// Odoo configuration
const ODOO_URL = process.env.ODOO_URL || 'https://noe-usa-llc.odoo.com';
const ODOO_DB = process.env.ODOO_DATABASE || 'noe-usa-llc';
const ODOO_USERNAME = process.env.ODOO_USERNAME || '';
const ODOO_PASSWORD = process.env.ODOO_PASSWORD || '';

let odooSession: { uid: number } | null = null;

// Authenticate with Odoo
async function authenticateOdoo(): Promise<number | null> {
  if (!ODOO_USERNAME || !ODOO_PASSWORD) {
    console.error('Odoo credentials not configured in .env file');
    return null;
  }

  try {
    const response = await fetch(`${ODOO_URL}/jsonrpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        params: {
          service: 'common',
          method: 'authenticate',
          args: [ODOO_DB, ODOO_USERNAME, ODOO_PASSWORD, {}],
        },
        id: Date.now(),
      }),
    });

    const data: any = await response.json();
    if (data.result && typeof data.result === 'number') {
      odooSession = { uid: data.result };
      console.log('✅ Authenticated with Odoo, UID:', data.result);
      return data.result;
    }

    console.error('❌ Odoo authentication failed:', data.error || 'Unknown error');
    return null;
  } catch (error) {
    console.error('❌ Odoo authentication error:', error);
    return null;
  }
}

// Execute Odoo RPC call
async function executeOdooRPC(model: string, method: string, args: any[], kwargs: any = {}): Promise<any> {
  if (!odooSession) {
    const uid = await authenticateOdoo();
    if (!uid) throw new Error('Failed to authenticate with Odoo');
  }

  try {
    const response = await fetch(`${ODOO_URL}/jsonrpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        params: {
          service: 'object',
          method: 'execute_kw',
          args: [ODOO_DB, odooSession!.uid, ODOO_PASSWORD, model, method, args, kwargs],
        },
        id: Date.now(),
      }),
    });

    const data: any = await response.json();

    if (data.error) {
      if (data.error.data?.name === 'odoo.exceptions.AccessDenied') {
        odooSession = null;
        const uid = await authenticateOdoo();
        if (uid) return executeOdooRPC(model, method, args, kwargs);
      }
      throw new Error(data.error.data?.message || 'Odoo RPC call failed');
    }

    return data.result;
  } catch (error) {
    console.error('Odoo RPC error:', error);
    throw error;
  }
}

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    // Accept Excel files only
    if (
      file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      file.originalname.endsWith('.xlsx') ||
      file.originalname.endsWith('.xlsm') ||
      file.originalname.endsWith('.xls')
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only Excel files are allowed (.xlsx, .xlsm, .xls)'));
    }
  },
});

// Helper function to get master ingredients from Airtable with conversion data
async function getMasterIngredients(base: Airtable.Base) {
  const ingredientLookup: Record<string, {
    id: string;
    name: string;
    unit: string;
    contains?: number;
    referenceUnit?: string;
  }> = {};

  try {
    const records = await base('Ingredients').select().all();

    records.forEach((record) => {
      const name = record.fields['Ingredient Name'] as string;
      const unit = record.fields['Unit'] as string;
      const contains = record.fields['Contains'] as number;
      const referenceUnit = record.fields['Purchase Unit'] as string;

      if (name) {
        ingredientLookup[name.toLowerCase().trim()] = {
          id: record.id,
          name: name.trim(),
          unit: unit || '',
          contains: contains || undefined,
          referenceUnit: referenceUnit || undefined,
        };
      }
    });

    return ingredientLookup;
  } catch (error) {
    console.error('Error fetching master ingredients:', error);
    throw error;
  }
}

// Helper function to convert quantity from recipe unit to inventory/purchase unit
function convertToInventoryUnit(
  quantity: number,
  recipeUnit: string,
  contains?: number,
  referenceUnit?: string
): { convertedQty: number; displayUnit: string } {
  // If we have conversion data (contains and referenceUnit), apply the conversion
  if (contains && referenceUnit && contains !== 1.0) {
    // For oz to lb: contains = 16, so we divide by 16
    const convertedQty = quantity / contains;
    return { convertedQty, displayUnit: referenceUnit };
  }

  // No conversion needed
  return { convertedQty: quantity, displayUnit: recipeUnit };
}

// GET /api/inventory/debug-areas - Debug endpoint to see raw area data
router.get('/debug-areas', async (req: Request, res: Response) => {
  try {
    const base = getAirtableBase();

    const ingredients = await base('Ingredients').select({
      fields: ['Ingredient Name', 'Restaurant Physical Area', 'Category'],
      maxRecords: 20
    }).all();

    const sampleData = ingredients.map(record => ({
      id: record.id,
      name: record.fields['Ingredient Name'],
      area: record.fields['Restaurant Physical Area'],
      areaType: typeof record.fields['Restaurant Physical Area'],
      category: record.fields['Category']
    }));

    res.json({
      success: true,
      message: 'Sample of first 20 ingredients',
      data: sampleData
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/inventory/areas - Get all physical areas with summary data
router.get('/areas', async (req: Request, res: Response) => {
  try {
    const base = getAirtableBase();

    console.log('📋 Fetching all ingredients to get areas...');

    // Fetch all ingredients to get unique areas
    const ingredients = await base('Ingredients').select({
      fields: ['Ingredient Name', 'Restaurant Physical Area']
    }).all();

    console.log(`✅ Found ${ingredients.length} total ingredients`);

    // Build ingredient ID → area map
    const ingredientAreaMap: Record<string, string> = {};
    const areaMap: Record<string, { totalItems: number }> = {};
    let noAreaCount = 0;

    ingredients.forEach(record => {
      const area = record.fields['Restaurant Physical Area'] as string;
      if (!area) {
        noAreaCount++;
        return;
      }
      ingredientAreaMap[record.id] = area;
      if (!areaMap[area]) {
        areaMap[area] = { totalItems: 0 };
      }
      areaMap[area].totalItems++;
    });

    console.log(`📊 Areas found: ${Object.keys(areaMap).join(', ')}`);
    console.log(`⚠️  ${noAreaCount} ingredients have no area assigned`);

    // Get today's inventory counts and find the most recent count date per area
    const today = new Date().toISOString().split('T')[0];
    const inventoryRecords = await base('Physical Inventory').select({
      fields: ['Count Date', 'Storage Qty', 'Production Line Qty', 'Ingredient']
    }).all();

    // Count how many ingredients per area have been counted (today or most recent date)
    // Track per-area: counted ingredient IDs and last count date
    const areaCountedIds: Record<string, Set<string>> = {};
    const areaLastDate: Record<string, string> = {};

    inventoryRecords.forEach(record => {
      const storageQty = record.fields['Storage Qty'] as number || 0;
      const lineQty = record.fields['Production Line Qty'] as number || 0;
      if (storageQty === 0 && lineQty === 0) return;

      const ingredientIds = record.fields['Ingredient'] as string[] | undefined;
      const countDate = record.fields['Count Date'] as string | undefined;
      if (!ingredientIds || !countDate) return;

      const ingredientId = ingredientIds[0];
      const area = ingredientAreaMap[ingredientId];
      if (!area) return;

      // Track the most recent count date per area
      if (!areaLastDate[area] || countDate > areaLastDate[area]) {
        areaLastDate[area] = countDate;
      }

      // Only count records from today for the "counted today" progress
      if (countDate === today) {
        if (!areaCountedIds[area]) areaCountedIds[area] = new Set();
        areaCountedIds[area].add(ingredientId);
      }
    });

    // Build area summaries
    const areaSummaries = Object.entries(areaMap).map(([area, data]) => {
      const countedItems = areaCountedIds[area]?.size ?? 0;
      return {
        area,
        totalItems: data.totalItems,
        countedItems,
        lastCountDate: areaLastDate[area] || null
      };
    }).sort((a, b) => a.area.localeCompare(b.area));

    // If no areas found, add a helpful message
    if (areaSummaries.length === 0) {
      return res.json({
        success: true,
        data: [],
        message: `No areas found. Total ingredients: ${ingredients.length}. Make sure ingredients have a "Restaurant Physical Area" field set.`
      });
    }

    res.json({
      success: true,
      data: areaSummaries
    });
  } catch (error: any) {
    console.error('Error fetching areas:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/inventory/area-items - Get items for a specific area for tablet counting
router.get('/area-items', async (req: Request, res: Response) => {
  try {
    const { area, countDate } = req.query;

    if (!area) {
      return res.status(400).json({
        success: false,
        error: 'Area parameter is required'
      });
    }

    const base = getAirtableBase();

    // Escape single quotes in area name for Airtable formula
    const escapedArea = (area as string).replace(/'/g, "\\'");

    console.log(`📋 Fetching ingredients for area: "${area}"`);

    // Use FIND for more flexible matching (works with arrays and text)
    // Also try exact match as fallback
    // Note: Sort by Shelf Location first if available, then Category, then Name
    let ingredients = await base('Ingredients').select({
      filterByFormula: `OR({Restaurant Physical Area} = '${escapedArea}', FIND('${escapedArea}', ARRAYJOIN({Restaurant Physical Area}, ',')) > 0)`,
      fields: ['Ingredient Name', 'Category', 'Unit', 'Purchase Unit', 'Restaurant Physical Area', 'Shelf Location']
    }).all();

    // Sort ingredients: Shelf Location (alphanumeric) → Category → Name
    ingredients.sort((a, b) => {
      const shelfA = (a.fields['Shelf Location'] as string || 'ZZZ').toUpperCase();
      const shelfB = (b.fields['Shelf Location'] as string || 'ZZZ').toUpperCase();
      if (shelfA !== shelfB) return shelfA.localeCompare(shelfB, undefined, { numeric: true });

      const catA = (Array.isArray(a.fields['Category']) ? a.fields['Category'][0] : a.fields['Category'] || '') as string;
      const catB = (Array.isArray(b.fields['Category']) ? b.fields['Category'][0] : b.fields['Category'] || '') as string;
      if (catA !== catB) return catA.localeCompare(catB);

      const nameA = (a.fields['Ingredient Name'] as string || '');
      const nameB = (b.fields['Ingredient Name'] as string || '');
      return nameA.localeCompare(nameB);
    });

    console.log(`✅ Found ${ingredients.length} ingredients for area: "${area}"`);

    // If no ingredients found, try fetching all and filtering manually (debug fallback)
    if (ingredients.length === 0) {
      console.log('⚠️  No ingredients found with filter. Trying manual filter...');
      const allIngredients = await base('Ingredients').select({
        fields: ['Ingredient Name', 'Category', 'Unit', 'Purchase Unit', 'Restaurant Physical Area', 'Shelf Location']
      }).all();

      ingredients = allIngredients.filter(record => {
        const recordArea = record.fields['Restaurant Physical Area'];
        if (!recordArea) return false;
        if (Array.isArray(recordArea)) {
          return recordArea.some(a => a === area || a.includes(area as string));
        }
        return recordArea === area || (recordArea as string).includes(area as string);
      });

      // Apply same sorting as above
      ingredients.sort((a, b) => {
        const shelfA = (a.fields['Shelf Location'] as string || 'ZZZ').toUpperCase();
        const shelfB = (b.fields['Shelf Location'] as string || 'ZZZ').toUpperCase();
        if (shelfA !== shelfB) return shelfA.localeCompare(shelfB, undefined, { numeric: true });

        const catA = (Array.isArray(a.fields['Category']) ? a.fields['Category'][0] : a.fields['Category'] || '') as string;
        const catB = (Array.isArray(b.fields['Category']) ? b.fields['Category'][0] : b.fields['Category'] || '') as string;
        if (catA !== catB) return catA.localeCompare(catB);

        const nameA = (a.fields['Ingredient Name'] as string || '');
        const nameB = (b.fields['Ingredient Name'] as string || '');
        return nameA.localeCompare(nameB);
      });

      console.log(`✅ Manual filter found ${ingredients.length} ingredients for area: "${area}"`);
    }

    // Fetch existing inventory records for these ingredients
    const inventoryRecords = await base('Physical Inventory').select({
      filterByFormula: countDate ? `DATESTR({Count Date}) = '${countDate}'` : ''
    }).all();

    // Create a map of ingredient ID to inventory record
    const inventoryMap: Record<string, any> = {};
    inventoryRecords.forEach(record => {
      const ingredientId = (record.fields['Ingredient'] as string[])?.[0];
      if (ingredientId) {
        inventoryMap[ingredientId] = record;
      }
    });

    // Get previous counts (from most recent date before current)
    const allDates = [...new Set(inventoryRecords.map(r => r.fields['Count Date']).filter(d => d))].sort().reverse();
    const previousDate = countDate ? allDates.find(d => d && d < countDate) : allDates[1];

    const previousCounts: Record<string, number> = {};
    if (previousDate) {
      inventoryRecords.forEach(record => {
        if (record.fields['Count Date'] === previousDate) {
          const ingredientId = (record.fields['Ingredient'] as string[])?.[0];
          const storageQty = record.fields['Storage Qty'] as number || 0;
          const lineQty = record.fields['Production Line Qty'] as number || 0;
          if (ingredientId) {
            previousCounts[ingredientId] = storageQty + lineQty;
          }
        }
      });
    }

    // Build response items
    const items = ingredients.map(ingredient => {
      const inventoryRecord = inventoryMap[ingredient.id];
      const storageQty = inventoryRecord?.fields['Storage Qty'] || 0;
      const lineQty = inventoryRecord?.fields['Production Line Qty'] || 0;

      return {
        id: inventoryRecord?.id || `new-${ingredient.id}`,
        ingredientId: ingredient.id,
        ingredientName: ingredient.fields['Ingredient Name'] as string,
        category: Array.isArray(ingredient.fields['Category'])
          ? (ingredient.fields['Category'] as string[])[0]
          : ingredient.fields['Category'] as string || 'Uncategorized',
        unit: ingredient.fields['Unit'] as string || 'EA',
        inventoryUnit: ingredient.fields['Purchase Unit'] as string || ingredient.fields['Unit'] as string,
        shelfLocation: ingredient.fields['Shelf Location'] as string || '',
        storageQty,
        productionLineQty: lineQty,
        countedQty: storageQty + lineQty,
        previousCount: previousCounts[ingredient.id] || 0,
        status: (storageQty > 0 || lineQty > 0) ? 'Counted' : 'Pending Count',
        notes: inventoryRecord?.fields['Notes'] || '',
        needsCreate: !inventoryRecord // Flag to indicate new record needed
      };
    });

    res.json({
      success: true,
      data: items,
      meta: {
        area,
        countDate: countDate || new Date().toISOString().split('T')[0],
        totalItems: items.length,
        countedItems: items.filter(i => i.storageQty > 0 || i.productionLineQty > 0).length
      }
    });
  } catch (error: any) {
    console.error('Error fetching area items:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/inventory/dates - Get all unique count dates
router.get('/dates', async (req: Request, res: Response) => {
  try {
    const base = getAirtableBase();
    const records = await base('Physical Inventory').select({ fields: ['Count Date'] }).all();

    const dates = new Set<string>();
    records.forEach(record => {
      const countDate = record.fields['Count Date'];
      if (countDate) {
        dates.add(countDate.toString());
      }
    });

    const sortedDates = Array.from(dates).sort().reverse(); // Most recent first

    res.json({
      success: true,
      data: sortedDates
    });
  } catch (error: any) {
    console.error('Error fetching inventory dates:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/inventory - Get physical inventory with filters
router.get('/', async (req: Request, res: Response) => {
  try {
    const { countDate, category, status } = req.query;
    const base = getAirtableBase();

    let filterFormula = '';
    const conditions = [];

    if (countDate) {
      conditions.push(`DATESTR({Count Date}) = '${countDate}'`);
    }
    if (category) {
      conditions.push(`FIND('${category}', ARRAYJOIN({Category (from Ingredient)}, ',')) > 0`);
    }
    if (status) {
      conditions.push(`{Status} = '${status}'`);
    }

    if (conditions.length > 0) {
      filterFormula = conditions.length === 1 ? conditions[0] : `AND(${conditions.join(', ')})`;
    }

    const queryOptions: any = {
      sort: [
        { field: 'Category (from Ingredient)', direction: 'asc' },
        { field: 'Ingredient Name (from Ingredient)', direction: 'asc' }
      ]
    };

    if (filterFormula) {
      queryOptions.filterByFormula = filterFormula;
    }

    const records = await base('Physical Inventory').select(queryOptions).all();

    const items = records.map((record: any) => {
      const storageQty = record.fields['Storage Qty'] || 0;
      const lineQty = record.fields['Production Line Qty'] || 0;
      const countedQty = storageQty + lineQty;
      const systemQty = record.fields['System Qty'] || 0;
      const variance = countedQty - systemQty;
      const variancePercent = systemQty > 0 ? (variance / systemQty) * 100 : 0;

      // Get conversion data from the Conversion Formula field
      const conversionFormula = record.fields['Conversion Formula'] || 1;
      const recipeUnit = Array.isArray(record.fields['Unit (from Ingredient)'])
        ? record.fields['Unit (from Ingredient)'][0]
        : record.fields['Unit (from Ingredient)'] || 'EA';

      // The Conversion Formula in Airtable should already handle the conversion
      // If it's 1, no conversion needed; otherwise it's already converted
      const inventoryUnit = record.fields['Unit for Inventory'] || recipeUnit;

      const inventoryValue = record.fields['Inventory Value'] || 0;
      const inventoryValueDisplay = record.fields['Inventory Value (Display)'] || '';

      return {
        id: record.id,
        ingredientId: record.fields['Ingredient']?.[0] || '',
        ingredientName: Array.isArray(record.fields['Ingredient Name (from Ingredient)'])
          ? record.fields['Ingredient Name (from Ingredient)'][0]
          : record.fields['Ingredient Name (from Ingredient)'] || '',
        category: Array.isArray(record.fields['Category (from Ingredient)'])
          ? record.fields['Category (from Ingredient)'][0]
          : record.fields['Category (from Ingredient)'] || 'Uncategorized',
        unit: recipeUnit,
        inventoryUnit: inventoryUnit,
        conversionFormula: conversionFormula,
        countDate: record.fields['Count Date'],
        storageQty,
        productionLineQty: lineQty,
        countedQty,
        countedQtyConverted: countedQty * conversionFormula,
        systemQty,
        systemQtyConverted: systemQty * conversionFormula,
        variance,
        varianceConverted: variance * conversionFormula,
        variancePercent,
        status: record.fields['Status'] || 'Pending Count',
        notes: record.fields['Notes'] || '',
        inventoryValue: inventoryValue,
        inventoryValueDisplay: inventoryValueDisplay
      };
    });

    res.json({
      success: true,
      data: items
    });
  } catch (error: any) {
    console.error('Error fetching inventory:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/inventory/summary - Get inventory summary
router.get('/summary', async (req: Request, res: Response) => {
  try {
    const { countDate } = req.query;
    const base = getAirtableBase();

    let filterFormula = countDate ? `DATESTR({Count Date}) = '${countDate}'` : '';
    const queryOptions: any = {};

    if (filterFormula) {
      queryOptions.filterByFormula = filterFormula;
    }

    const records = await base('Physical Inventory').select(queryOptions).all();

    let totalItems = 0;
    let itemsCounted = 0;
    let itemsPending = 0;
    let totalValue = 0;
    let significantVariances = 0;
    const categories: { [key: string]: number } = {};

    records.forEach((record: any) => {
      totalItems++;

      const status = record.fields['Status'] || 'Pending Count';
      if (status === 'Counted' || status === 'Approved') {
        itemsCounted++;
      } else {
        itemsPending++;
      }

      const value = record.fields['Inventory Value'] || 0;
      totalValue += value;

      const storageQty = record.fields['Storage Qty'] || 0;
      const lineQty = record.fields['Production Line Qty'] || 0;
      const countedQty = storageQty + lineQty;
      const systemQty = record.fields['System Qty'] || 0;
      const variancePercent = systemQty > 0 ? Math.abs((countedQty - systemQty) / systemQty * 100) : 0;

      if (variancePercent > 5) {
        significantVariances++;
      }

      const category = Array.isArray(record.fields['Category (from Ingredient)'])
        ? record.fields['Category (from Ingredient)'][0]
        : record.fields['Category (from Ingredient)'] || 'Uncategorized';

      categories[category] = (categories[category] || 0) + 1;
    });

    res.json({
      success: true,
      data: {
        totalItems,
        itemsCounted,
        itemsPending,
        totalValue,
        categories,
        significantVariances
      }
    });
  } catch (error: any) {
    console.error('Error fetching inventory summary:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// PUT /api/inventory/:id - Update inventory item
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { storageQty, productionLineQty, status, notes, ingredientId, countDate } = req.body;
    const base = getAirtableBase();

    const updateFields: any = {};

    if (storageQty !== undefined) updateFields['Storage Qty'] = storageQty;
    if (productionLineQty !== undefined) updateFields['Production Line Qty'] = productionLineQty;
    if (status) updateFields['Status'] = status;
    if (notes !== undefined) updateFields['Notes'] = notes;

    // Check if this is a new record (ID starts with "new-")
    if (id.startsWith('new-') && ingredientId) {
      // Create a new Physical Inventory record
      const createFields: any = {
        'Ingredient': [ingredientId],
        'Count Date': countDate || new Date().toISOString().split('T')[0],
        'Storage Qty': storageQty || 0,
        'Production Line Qty': productionLineQty || 0,
        'Status': status || 'Counted',
      };

      if (notes) createFields['Notes'] = notes;

      const newRecord = await base('Physical Inventory').create(createFields);

      res.json({
        success: true,
        message: 'Inventory record created successfully',
        data: {
          id: newRecord.id,
          created: true
        }
      });
    } else {
      // Update existing record
      await base('Physical Inventory').update(id, updateFields);

      res.json({
        success: true,
        message: 'Inventory updated successfully'
      });
    }
  } catch (error: any) {
    console.error('Error updating inventory:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Helper function to process Excel file
function processExcelFile(buffer: Buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const preferredSheetName = 'Inventory_Sheet';

  let sheetName = preferredSheetName;

  if (!workbook.SheetNames.includes(preferredSheetName)) {
    console.log(`⚠️  Sheet "${preferredSheetName}" not found. Available sheets: ${workbook.SheetNames.join(', ')}`);

    if (workbook.SheetNames.length === 0) {
      throw new Error('No sheets found in Excel file');
    }

    sheetName = workbook.SheetNames[0];
    console.log(`📄 Using first sheet: "${sheetName}"`);
  }

  const worksheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];

  // Find the header row by looking for "Ingredient" column
  let headerRowIndex = -1;
  let headers: any[] = [];

  for (let i = 0; i < Math.min(10, data.length); i++) {
    const row = data[i] || [];
    const hasIngredient = row.some((cell: any) =>
      cell && cell.toString().toLowerCase().includes('ingredient')
    );

    if (hasIngredient) {
      headerRowIndex = i;
      headers = row;
      break;
    }
  }

  if (headerRowIndex === -1) {
    console.log('❌ Could not find header row with "Ingredient" column');
    console.log('First 5 rows:', data.slice(0, 5));
    throw new Error('Invalid Excel format: Could not find header row with "Ingredient" column');
  }

  const dataRows = data.slice(headerRowIndex + 1);
  console.log(`📋 Found headers at row ${headerRowIndex + 1}: ${JSON.stringify(headers)}`);

  // Detect columns
  const ingredientCol = headers.findIndex((h: string) =>
    h && h.toString().toLowerCase().includes('ingredient')
  );
  const categoryCol = headers.findIndex((h: string) =>
    h && h.toString().toLowerCase().includes('category')
  );
  const unitCol = headers.findIndex((h: string) =>
    h && h.toString().toLowerCase().includes('unit') && !h.toString().toLowerCase().includes('system')
  );

  // Support both "Bodega"/"Storage" naming
  let storageCol = headers.findIndex((h: string) =>
    h && h.toString().toLowerCase().includes('bodega')
  );
  if (storageCol === -1) {
    storageCol = headers.findIndex((h: string) =>
      h && h.toString().toLowerCase().includes('storage')
    );
  }

  const lineCol = headers.findIndex((h: string) =>
    h && h.toString().toLowerCase().includes('line')
  );
  const notesCol = headers.findIndex((h: string) =>
    h && h.toString().toLowerCase().includes('notes')
  );
  const countDateCol = headers.findIndex((h: string) =>
    h && h.toString().toLowerCase().includes('count date')
  );

  const hasStorageLine = storageCol >= 0 && lineCol >= 0;

  console.log(`📊 Excel structure detected:`);
  console.log(`   - Ingredient column: ${ingredientCol}`);
  console.log(`   - Category column: ${categoryCol}`);
  console.log(`   - Storage column: ${storageCol}`);
  console.log(`   - Line column: ${lineCol}`);
  console.log(`   - Has Storage/Line columns: ${hasStorageLine ? 'YES' : 'NO'}`);

  const items: any[] = [];

  dataRows.forEach((row, idx) => {
    const ingredientName = row[ingredientCol]?.toString().trim();

    // Skip empty rows or category separator rows (those starting with "===")
    if (!ingredientName || ingredientName.startsWith('===')) return;

    // Parse count date from Excel (can be a date serial number)
    let countDate = '';
    if (countDateCol >= 0 && row[countDateCol]) {
      const dateValue = row[countDateCol];
      if (typeof dateValue === 'number') {
        // Convert Excel date serial number to YYYY-MM-DD format for Airtable
        const excelDate = XLSX.SSF.parse_date_code(dateValue);
        const month = excelDate.m.toString().padStart(2, '0');
        const day = excelDate.d.toString().padStart(2, '0');
        countDate = `${excelDate.y}-${month}-${day}`;
      } else {
        countDate = dateValue.toString().trim();
      }
    }

    const item: any = {
      ingredient: ingredientName,
      category: categoryCol >= 0 ? row[categoryCol]?.toString().trim() || 'Uncategorized' : 'Uncategorized',
      unit: unitCol >= 0 ? row[unitCol]?.toString().trim() || 'EA' : 'EA',
      storage: 0,
      line: 0,
      notes: notesCol >= 0 ? row[notesCol]?.toString().trim() || '' : '',
      countDate,
    };

    // Get Storage and Line quantities if columns exist
    if (hasStorageLine) {
      item.storage = parseFloat(row[storageCol]) || 0;
      item.line = parseFloat(row[lineCol]) || 0;
    }

    items.push(item);
  });

  return { items, hasStorageLine };
}

// POST /api/inventory/upload - Upload and process Excel file
router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded',
      });
    }

    console.log(`📤 Processing uploaded file: ${req.file.originalname}`);

    // Get count date from request (optional)
    const countDate = req.body.countDate || new Date().toLocaleDateString('en-US');

    // Initialize Airtable
    const apiKey = process.env.AIRTABLE_API_KEY;
    const baseId = process.env.AIRTABLE_BASE_ID;

    if (!apiKey || !baseId) {
      return res.status(500).json({
        success: false,
        error: 'Airtable credentials not configured',
      });
    }

    Airtable.configure({ apiKey });
    const base = Airtable.base(baseId);

    // Get master ingredients
    console.log('🔍 Fetching master ingredients from Airtable...');
    const ingredientLookup = await getMasterIngredients(base);
    console.log(`✅ Found ${Object.keys(ingredientLookup).length} master ingredients`);

    // Process Excel file
    console.log('📊 Processing Excel file...');
    const { items, hasStorageLine } = processExcelFile(req.file.buffer);
    console.log(`✅ Loaded ${items.length} items from Excel`);
    console.log(`   Storage/Production tracking: ${hasStorageLine ? 'YES' : 'NO'}`);

    // Match ingredients and create records
    const records: any[] = [];
    const skipped: string[] = [];

    items.forEach((item) => {
      const ingredientKey = item.ingredient.toLowerCase().trim();

      if (!ingredientLookup[ingredientKey]) {
        skipped.push(item.ingredient);
        return;
      }

      const masterIngredient = ingredientLookup[ingredientKey];
      const hasCount = item.storage > 0 || item.line > 0;

      const record: any = {
        Ingredient: [masterIngredient.id],
        'Count Date': item.countDate || countDate,
        Status: hasCount ? 'Counted' : 'Pending Count',
        'Storage Qty': item.storage,
        'Production Line Qty': item.line,
      };

      if (item.notes) {
        record.Notes = item.notes;
      }

      records.push(record);
    });

    console.log(`✅ Matched ${records.length} ingredients`);
    if (skipped.length > 0) {
      console.log(`⚠️  Skipped ${skipped.length} ingredients not found in Ingredients table`);
    }

    // Upload to Airtable in batches
    console.log('📤 Uploading to Airtable...');
    const table = base('Physical Inventory');
    let uploaded = 0;

    const batchSize = 10;
    for (let i = 0; i < records.length; i += batchSize) {
      const batch = records.slice(i, i + batchSize).map(fields => ({ fields }));
      await table.create(batch);
      uploaded += batch.length;
      console.log(`   Uploaded batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(records.length / batchSize)}`);
    }

    console.log(`✅ Upload complete! Created ${uploaded} inventory records`);

    // Save skipped ingredients to a file if any
    if (skipped.length > 0) {
      const fs = require('fs');
      const path = require('path');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `skipped-ingredients-${timestamp}.txt`;
      const filepath = path.join(process.cwd(), filename);

      const fileContent = [
        `Skipped Ingredients - ${new Date().toLocaleString()}`,
        `Total: ${skipped.length} ingredients not found in master Ingredients table`,
        '',
        ...skipped.map((name, idx) => `${idx + 1}. ${name}`)
      ].join('\n');

      fs.writeFileSync(filepath, fileContent);
      console.log(`📝 Saved skipped ingredients to: ${filename}`);
    }

    return res.json({
      success: true,
      data: {
        uploaded,
        skipped: skipped.length,
        skippedItems: skipped.slice(0, 10), // Return first 10 skipped items
        totalItems: items.length,
        countDate,
        hasStorageLine,
      },
      message: `Successfully uploaded ${uploaded} inventory records`,
    });
  } catch (error: any) {
    console.error('❌ Error processing inventory upload:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to process inventory upload',
      message: error.message,
    });
  }
});

// GET /api/inventory/forms - Generate physical inventory Word documents by area
router.get('/forms', async (req: Request, res: Response) => {
  try {
    console.log('📋 Generating physical inventory forms...');

    // Initialize Airtable
    const apiKey = process.env.AIRTABLE_API_KEY;
    const baseId = process.env.AIRTABLE_BASE_ID;

    if (!apiKey || !baseId) {
      return res.status(500).json({
        success: false,
        error: 'Airtable credentials not configured',
      });
    }

    Airtable.configure({ apiKey });
    const base = Airtable.base(baseId);

    // Fetch all ingredients
    console.log('🔍 Fetching ingredients from Airtable...');
    const records = await base('Ingredients').select().all();

    // Group ingredients by Restaurant Physical Area
    const ingredientsByArea: Record<string, any[]> = {};

    records.forEach((record) => {
      const name = record.fields['Ingredient Name'] as string;
      const area = record.fields['Restaurant Physical Area'] as string;
      const unit = record.fields['Unit'] as string;
      const category = record.fields['Category'] as string[] | string;

      if (!name) return;

      const areaKey = area || 'Unassigned';

      if (!ingredientsByArea[areaKey]) {
        ingredientsByArea[areaKey] = [];
      }

      ingredientsByArea[areaKey].push({
        name: name.trim(),
        unit: unit || 'EA',
        category: Array.isArray(category) ? category[0] : category || 'Uncategorized',
      });
    });

    console.log(`✅ Found ingredients in ${Object.keys(ingredientsByArea).length} areas`);

    // Generate a Word document for each area
    const documents: { area: string; buffer: Buffer }[] = [];

    for (const [area, ingredients] of Object.entries(ingredientsByArea)) {
      console.log(`📝 Creating document for ${area} (${ingredients.length} ingredients)`);

      // Sort ingredients by name
      ingredients.sort((a, b) => a.name.localeCompare(b.name));

      // Create document
      const doc = new Document({
        sections: [
          {
            properties: {},
            children: [
              // Title
              new Paragraph({
                text: `Physical Inventory Count Sheet`,
                heading: HeadingLevel.HEADING_1,
                alignment: AlignmentType.CENTER,
                spacing: { after: 200 },
              }),
              new Paragraph({
                text: `Location: ${area}`,
                heading: HeadingLevel.HEADING_2,
                alignment: AlignmentType.CENTER,
                spacing: { after: 100 },
              }),
              new Paragraph({
                children: [
                  new TextRun({ text: 'Date: _____________________     ', bold: false }),
                  new TextRun({ text: 'Counted by: _____________________', bold: false }),
                ],
                spacing: { after: 300 },
              }),

              // Create table
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  // Header row
                  new TableRow({
                    children: [
                      new TableCell({
                        children: [new Paragraph({ text: '#', alignment: AlignmentType.CENTER })],
                        width: { size: 8, type: WidthType.PERCENTAGE },
                        shading: { fill: 'D3D3D3' },
                      }),
                      new TableCell({
                        children: [new Paragraph({ text: 'Ingredient Name', alignment: AlignmentType.CENTER })],
                        width: { size: 40, type: WidthType.PERCENTAGE },
                        shading: { fill: 'D3D3D3' },
                      }),
                      new TableCell({
                        children: [new Paragraph({ text: 'Category', alignment: AlignmentType.CENTER })],
                        width: { size: 20, type: WidthType.PERCENTAGE },
                        shading: { fill: 'D3D3D3' },
                      }),
                      new TableCell({
                        children: [new Paragraph({ text: 'Unit', alignment: AlignmentType.CENTER })],
                        width: { size: 12, type: WidthType.PERCENTAGE },
                        shading: { fill: 'D3D3D3' },
                      }),
                      new TableCell({
                        children: [new Paragraph({ text: 'Count', alignment: AlignmentType.CENTER })],
                        width: { size: 20, type: WidthType.PERCENTAGE },
                        shading: { fill: 'D3D3D3' },
                      }),
                    ],
                  }),
                  // Data rows
                  ...ingredients.map((ingredient, index) =>
                    new TableRow({
                      children: [
                        new TableCell({
                          children: [new Paragraph({ text: (index + 1).toString(), alignment: AlignmentType.CENTER })],
                        }),
                        new TableCell({
                          children: [new Paragraph({ text: ingredient.name })],
                        }),
                        new TableCell({
                          children: [new Paragraph({ text: ingredient.category })],
                        }),
                        new TableCell({
                          children: [new Paragraph({ text: ingredient.unit, alignment: AlignmentType.CENTER })],
                        }),
                        new TableCell({
                          children: [new Paragraph({ text: '' })],
                        }),
                      ],
                    })
                  ),
                ],
              }),

              // Footer
              new Paragraph({
                text: '',
                spacing: { before: 300 },
              }),
              new Paragraph({
                text: `Total Items: ${ingredients.length}`,
                alignment: AlignmentType.RIGHT,
              }),
            ],
          },
        ],
      });

      // Generate buffer
      const buffer = await Packer.toBuffer(doc);
      documents.push({ area, buffer });
    }

    console.log(`✅ Generated ${documents.length} Word documents`);

    // For now, return the first document or create a ZIP if multiple requested
    // If specific area requested via query param, return that one
    const requestedArea = req.query.area as string;

    if (requestedArea) {
      const found = documents.find(d => d.area === requestedArea);
      if (!found) {
        return res.status(404).json({
          success: false,
          error: `Area "${requestedArea}" not found`,
          availableAreas: documents.map(d => d.area),
        });
      }

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="Physical_Inventory_${requestedArea.replace(/\s+/g, '_')}.docx"`);
      return res.send(found.buffer);
    }

    // Return list of available areas
    return res.json({
      success: true,
      message: 'Physical inventory forms ready',
      areas: documents.map(d => ({
        area: d.area,
        itemCount: ingredientsByArea[d.area].length,
        downloadUrl: `/api/inventory/forms?area=${encodeURIComponent(d.area)}`,
      })),
    });

  } catch (error: any) {
    console.error('❌ Error generating physical inventory forms:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to generate physical inventory forms',
      message: error.message,
    });
  }
});

// POST /api/inventory/generate-excel-template - Generate Excel template using Python script
router.post('/generate-excel-template', async (req: Request, res: Response) => {
  try {
    console.log('🐍 Triggering Python script to generate Excel template...');

    const projectRoot = path.resolve(__dirname, '../../..');
    const scriptPath = path.join(projectRoot, 'generate_inventory_excel_template.py');
    const outputFile = path.join(projectRoot, 'INVENTORY_TEMPLATE.xlsx');

    // Check if script exists
    if (!fs.existsSync(scriptPath)) {
      return res.status(500).json({
        success: false,
        error: 'Script not found',
        message: `generate_inventory_excel_template.py not found at ${scriptPath}`,
      });
    }

    // Delete old template if exists
    if (fs.existsSync(outputFile)) {
      fs.unlinkSync(outputFile);
    }

    // Run Python script
    const pythonProcess = spawn('python', [scriptPath], {
      cwd: projectRoot,
      env: process.env,
    });

    let output = '';
    let errorOutput = '';

    pythonProcess.stdout.on('data', (data) => {
      const text = data.toString();
      output += text;
      console.log(text);
    });

    pythonProcess.stderr.on('data', (data) => {
      const text = data.toString();
      errorOutput += text;
      console.error(text);
    });

    pythonProcess.on('close', (code) => {
      if (code !== 0) {
        console.error(`❌ Python script exited with code ${code}`);
        return res.status(500).json({
          success: false,
          error: 'Script execution failed',
          message: errorOutput || 'Unknown error occurred',
          output,
        });
      }

      // Check if output file exists
      if (!fs.existsSync(outputFile)) {
        return res.status(500).json({
          success: false,
          error: 'Output file not found',
          message: 'INVENTORY_TEMPLATE.xlsx was not created',
        });
      }

      console.log(`✅ Successfully generated Excel template`);

      // Send the file directly
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="INVENTORY_TEMPLATE.xlsx"');

      const fileStream = fs.createReadStream(outputFile);
      fileStream.pipe(res);
    });

  } catch (error: any) {
    console.error('❌ Error generating Excel template:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to generate Excel template',
      message: error.message,
    });
  }
});

// POST /api/inventory/generate-forms - Generate inventory forms using Python script
router.post('/generate-forms', async (req: Request, res: Response) => {
  try {
    console.log('🐍 Triggering Python script to generate inventory forms...');

    const projectRoot = path.resolve(__dirname, '../../..');
    const scriptPath = path.join(projectRoot, 'generate_inventory_forms.py');
    const outputDir = path.join(projectRoot, 'inventory_forms');

    // Check if script exists
    if (!fs.existsSync(scriptPath)) {
      return res.status(500).json({
        success: false,
        error: 'Script not found',
        message: `generate_inventory_forms.py not found at ${scriptPath}`,
      });
    }

    // Run Python script
    const pythonProcess = spawn('python', [scriptPath], {
      cwd: projectRoot,
      env: process.env,
    });

    let output = '';
    let errorOutput = '';

    pythonProcess.stdout.on('data', (data) => {
      const text = data.toString();
      output += text;
      console.log(text);
    });

    pythonProcess.stderr.on('data', (data) => {
      const text = data.toString();
      errorOutput += text;
      console.error(text);
    });

    pythonProcess.on('close', (code) => {
      if (code !== 0) {
        console.error(`❌ Python script exited with code ${code}`);
        return res.status(500).json({
          success: false,
          error: 'Script execution failed',
          message: errorOutput || 'Unknown error occurred',
          output,
        });
      }

      // Check if output directory exists and has files
      if (!fs.existsSync(outputDir)) {
        return res.status(500).json({
          success: false,
          error: 'Output directory not found',
          message: 'inventory_forms folder was not created',
        });
      }

      const files = fs.readdirSync(outputDir).filter(f => f.endsWith('.docx'));

      if (files.length === 0) {
        return res.status(500).json({
          success: false,
          error: 'No files generated',
          message: 'No Word documents were created',
        });
      }

      console.log(`✅ Successfully generated ${files.length} inventory forms`);

      return res.json({
        success: true,
        message: `Generated ${files.length} inventory forms`,
        data: {
          files: files.map(f => ({
            filename: f,
            area: f.replace('_Inventory.docx', '').replace(/_/g, ' '),
            downloadUrl: `/api/inventory/download-form/${encodeURIComponent(f)}`,
          })),
          count: files.length,
        },
      });
    });

  } catch (error: any) {
    console.error('❌ Error generating inventory forms:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to generate inventory forms',
      message: error.message,
    });
  }
});

// GET /api/inventory/download-form/:filename - Download a specific generated form
router.get('/download-form/:filename', (req: Request, res: Response) => {
  try {
    const { filename } = req.params;
    const projectRoot = path.resolve(__dirname, '../../..');
    const filePath = path.join(projectRoot, 'inventory_forms', filename);

    // Security: prevent directory traversal
    if (!filePath.startsWith(path.join(projectRoot, 'inventory_forms'))) {
      return res.status(403).json({
        success: false,
        error: 'Invalid file path',
      });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        error: 'File not found',
      });
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);

  } catch (error: any) {
    console.error('❌ Error downloading form:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to download form',
      message: error.message,
    });
  }
});

// GET /api/inventory/download-all-forms - Download all forms as ZIP
router.get('/download-all-forms', (req: Request, res: Response) => {
  try {
    const projectRoot = path.resolve(__dirname, '../../..');
    const outputDir = path.join(projectRoot, 'inventory_forms');

    if (!fs.existsSync(outputDir)) {
      return res.status(404).json({
        success: false,
        error: 'No forms available',
        message: 'Generate forms first',
      });
    }

    const files = fs.readdirSync(outputDir).filter(f => f.endsWith('.docx'));

    if (files.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'No forms available',
        message: 'Generate forms first',
      });
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="inventory_forms.zip"');

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(res);

    files.forEach(file => {
      const filePath = path.join(outputDir, file);
      archive.file(filePath, { name: file });
    });

    archive.finalize();

  } catch (error: any) {
    console.error('❌ Error downloading all forms:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to download forms',
      message: error.message,
    });
  }
});

// POST /api/inventory/sync-odoo-quantities - Sync Odoo quantities for a specific count date
router.post('/sync-odoo-quantities', async (req: Request, res: Response) => {
  try {
    const { countDate } = req.body;

    if (!countDate) {
      return res.status(400).json({
        success: false,
        error: 'Count date is required',
      });
    }

    console.log(`🔄 Syncing Odoo quantities for count date: ${countDate}`);

    // Initialize Airtable
    const apiKey = process.env.AIRTABLE_API_KEY;
    const baseId = process.env.AIRTABLE_BASE_ID;

    if (!apiKey || !baseId) {
      return res.status(500).json({
        success: false,
        error: 'Airtable credentials not configured',
      });
    }

    Airtable.configure({ apiKey });
    const base = Airtable.base(baseId);

    // Get all physical inventory records for this count date
    console.log('📋 Fetching Physical Inventory records...');
    const inventoryRecords = await base('Physical Inventory')
      .select({
        filterByFormula: `DATESTR({Count Date}) = '${countDate}'`,
      })
      .all();

    console.log(`✅ Found ${inventoryRecords.length} inventory records for ${countDate}`);

    if (inventoryRecords.length === 0) {
      return res.json({
        success: true,
        message: `No inventory records found for ${countDate}`,
        data: { updated: 0, failed: 0 },
      });
    }

    // Get ingredient names to search in Odoo
    const ingredientNames = inventoryRecords.map(record => {
      const name = record.fields['Ingredient Name (from Ingredient)'];
      return Array.isArray(name) ? name[0] : name;
    }).filter(name => name);

    console.log(`🔍 Searching Odoo for ${ingredientNames.length} ingredients...`);

    // Fetch products from Odoo with stock quantities
    const odooProducts = await executeOdooRPC(
      'product.product',
      'search_read',
      [[]],  // Get all products
      {
        fields: ['name', 'qty_available'],  // qty_available is the on-hand quantity
        limit: 5000,
      }
    );

    console.log(`✅ Found ${odooProducts.length} products in Odoo`);

    // Create a map of product name to quantity
    const odooQtyMap: Record<string, number> = {};
    odooProducts.forEach((product: any) => {
      if (product.name && product.qty_available !== undefined) {
        odooQtyMap[product.name.toLowerCase().trim()] = product.qty_available;
      }
    });

    // Update Physical Inventory records with Odoo quantities
    const updates: any[] = [];
    const failed: string[] = [];
    let matched = 0;

    for (const record of inventoryRecords) {
      const ingredientName = record.fields['Ingredient Name (from Ingredient)'];
      const name = Array.isArray(ingredientName) ? ingredientName[0] : ingredientName;

      if (!name) {
        failed.push('Unknown ingredient');
        continue;
      }

      const nameKey = name.toLowerCase().trim();
      const odooQty = odooQtyMap[nameKey];

      if (odooQty !== undefined) {
        updates.push({
          id: record.id,
          fields: {
            'System Qty': odooQty,
          },
        });
        matched++;
      } else {
        failed.push(name);
      }
    }

    console.log(`✅ Matched ${matched} ingredients with Odoo`);
    if (failed.length > 0) {
      console.log(`⚠️  ${failed.length} ingredients not found in Odoo`);
    }

    // Update in batches of 10 (Airtable limit)
    let updated = 0;
    const batchSize = 10;

    for (let i = 0; i < updates.length; i += batchSize) {
      const batch = updates.slice(i, i + batchSize);
      await base('Physical Inventory').update(batch);
      updated += batch.length;
      console.log(`   Updated batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(updates.length / batchSize)}`);
    }

    console.log(`✅ Sync complete! Updated ${updated} records`);

    return res.json({
      success: true,
      message: `Synced Odoo quantities for ${countDate}`,
      data: {
        total: inventoryRecords.length,
        updated,
        matched,
        notFound: failed.length,
        notFoundItems: failed.slice(0, 10),  // Return first 10 not found
      },
    });

  } catch (error: any) {
    console.error('❌ Error syncing Odoo quantities:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to sync Odoo quantities',
      message: error.message,
    });
  }
});

// POST /api/inventory/sync-uom-conversions - Upload UOM conversion data to Ingredients
router.post('/sync-uom-conversions', async (req: Request, res: Response) => {
  try {
    console.log('🔄 Starting UOM conversion data sync...');

    const base = getAirtableBase();

    // UOM Conversion data - Approach A
    const uomConversions = [
      // Weight conversions - recipe in oz, purchase in lb
      { sequence: 1, unitName: "oz", packageType: "", contains: 16.0, referenceUnit: "lb" },

      // Volume conversions - recipe in fl oz, purchase in gallons
      { sequence: 2, unitName: "fl oz", packageType: "", contains: 128.0, referenceUnit: "gal" },

      // Metric weight - recipe in g, purchase in kg
      { sequence: 3, unitName: "g", packageType: "", contains: 1000.0, referenceUnit: "kg" },

      // Metric volume - recipe in ml, purchase in L
      { sequence: 4, unitName: "ml", packageType: "", contains: 1000.0, referenceUnit: "L" },

      // Common units that don't need conversion (already in purchase units)
      { sequence: 100, unitName: "lb", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "LB", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "kg", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "L", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "gal", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "Units", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "EA", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "each", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "CS", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "CT", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "Pint", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "qt", packageType: "", contains: 1.0, referenceUnit: "" },
      { sequence: 100, unitName: "QT", packageType: "", contains: 1.0, referenceUnit: "" },

      // Package units - specific package types with conversions
      { sequence: 200, unitName: "Case 2 bags of 5lb", packageType: "case", contains: 160.0, referenceUnit: "each" },
      { sequence: 201, unitName: "Pack of 6", packageType: "pack", contains: 6.0, referenceUnit: "each" },
      { sequence: 201, unitName: "Pack of 12", packageType: "pack", contains: 12.0, referenceUnit: "each" },
      { sequence: 201, unitName: "Pack of 20", packageType: "pack", contains: 20.0, referenceUnit: "each" },
      { sequence: 201, unitName: "Case of 4", packageType: "case", contains: 4.0, referenceUnit: "each" },
      { sequence: 201, unitName: "Case of 24", packageType: "case", contains: 24.0, referenceUnit: "each" },
      { sequence: 201, unitName: "1 lb bag", packageType: "bag", contains: 16.0, referenceUnit: "oz" },

      // Beverage units
      { sequence: 300, unitName: "Pint", packageType: "", contains: 1.0, referenceUnit: "Pint" },
      { sequence: 300, unitName: "750 ml", packageType: "bottle", contains: 1.0, referenceUnit: "Bottle" },
    ];

    // Fetch all ingredients
    console.log('📋 Fetching ingredients...');
    const ingredients = await base('Ingredients').select().all();
    console.log(`✅ Found ${ingredients.length} ingredients`);

    // Create a map of unit names to UOM conversion data
    const uomMap = new Map();
    uomConversions.forEach(uom => {
      const key = uom.unitName.toLowerCase().trim();
      uomMap.set(key, uom);
    });

    // Update ingredients with UOM conversion data
    const updates: any[] = [];
    let matched = 0;
    let notMatched = 0;
    const notMatchedUnits: string[] = [];

    for (const ingredient of ingredients) {
      const unit = ingredient.fields['Unit'] as string;
      if (!unit) {
        notMatched++;
        continue;
      }

      const unitKey = unit.toLowerCase().trim();
      const uomData = uomMap.get(unitKey);

      if (uomData) {
        updates.push({
          id: ingredient.id,
          fields: {
            'Sequence': uomData.sequence,
            'Package Type': uomData.packageType,
            'Contains': uomData.contains,
            'Purchase Unit': uomData.referenceUnit,
          },
        });
        matched++;
      } else {
        notMatched++;
        if (!notMatchedUnits.includes(unit)) {
          notMatchedUnits.push(unit);
        }
      }
    }

    console.log(`📊 Summary: Matched ${matched}, Not matched ${notMatched}`);

    if (updates.length === 0) {
      return res.json({
        success: true,
        message: 'No ingredients to update',
        data: {
          matched: 0,
          notMatched: notMatched,
          notMatchedUnits: notMatchedUnits,
        },
      });
    }

    // Update in batches of 10 (Airtable limit)
    console.log(`📤 Updating ${updates.length} ingredients...`);
    const batchSize = 10;
    let updated = 0;

    try {
      for (let i = 0; i < updates.length; i += batchSize) {
        const batch = updates.slice(i, i + batchSize);
        await base('Ingredients').update(batch);
        updated += batch.length;
        console.log(`   Updated batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(updates.length / batchSize)}`);
      }
    } catch (error: any) {
      console.error(`❌ Error updating batch: ${error.message}`);

      if (error.message.includes('UNKNOWN_FIELD_NAME')) {
        return res.status(400).json({
          success: false,
          error: 'Missing required fields in Airtable',
          message: 'Please add these fields to your Ingredients table: Sequence (Number), Package Type (Text), Contains (Number), Purchase Unit (Text)',
          details: error.message,
        });
      }

      throw error;
    }

    console.log(`✅ Successfully updated ${updated} ingredients`);

    return res.json({
      success: true,
      message: `Updated ${updated} ingredients with UOM conversion data`,
      data: {
        total: ingredients.length,
        matched,
        updated,
        notMatched,
        notMatchedUnits: notMatchedUnits.slice(0, 20), // Return first 20
      },
    });

  } catch (error: any) {
    console.error('❌ Error syncing UOM conversions:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to sync UOM conversions',
      message: error.message,
    });
  }
});

export default router;

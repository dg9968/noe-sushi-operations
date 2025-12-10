import Airtable from 'airtable';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.join(__dirname, '..', '.env') });

// UOM Conversion data - Approach A
// For ingredients with recipe units that need conversion to purchase/inventory units
// unitName = the recipe unit (what's in Ingredients.Unit field)
// referenceUnit = the target purchase/inventory unit (what you buy/count in)
// contains = how many recipe units fit in one reference unit
// Formula: recipe_qty / contains = inventory_qty

const uomConversions = [
  // Weight conversions - recipe in oz, purchase in lb
  { sequence: 1, unitName: "oz", packageType: "", contains: 16.0, referenceUnit: "lb" },

  // Volume conversions - recipe in fl oz, purchase in gallons or liters
  { sequence: 2, unitName: "fl oz", packageType: "", contains: 128.0, referenceUnit: "gal" },

  // Metric weight - recipe in g, purchase in kg
  { sequence: 3, unitName: "g", packageType: "", contains: 1000.0, referenceUnit: "kg" },

  // Metric volume - recipe in ml, purchase in L
  { sequence: 4, unitName: "ml", packageType: "", contains: 1000.0, referenceUnit: "L" },

  // Common units that don't need conversion
  { sequence: 100, unitName: "lb", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "kg", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "L", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "gal", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "Units", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "EA", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "each", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "Hours", packageType: "", contains: 1.0, referenceUnit: "" },
  { sequence: 100, unitName: "Days", packageType: "", contains: 1.0, referenceUnit: "" },

  // Package units
  { sequence: 200, unitName: "1 lb bag", packageType: "bag", contains: 1.0, referenceUnit: "lb" },
  { sequence: 200, unitName: "Pack of 6", packageType: "pack", contains: 1.0, referenceUnit: "Units" },
  { sequence: 200, unitName: "Pack of 12", packageType: "pack", contains: 1.0, referenceUnit: "Units" },
  { sequence: 200, unitName: "Pack of 20", packageType: "pack", contains: 1.0, referenceUnit: "Units" },
  { sequence: 200, unitName: "Case of 4", packageType: "case", contains: 1.0, referenceUnit: "Units" },
  { sequence: 200, unitName: "Case of 24", packageType: "case", contains: 1.0, referenceUnit: "Units" },

  // Beverage units
  { sequence: 300, unitName: "Pint", packageType: "", contains: 1.0, referenceUnit: "Pint" },
  { sequence: 300, unitName: "1/6 Barrel Keg", packageType: "keg", contains: 1.0, referenceUnit: "Keg" },
  { sequence: 300, unitName: "1/4 Barrel Keg", packageType: "keg", contains: 1.0, referenceUnit: "Keg" },
  { sequence: 300, unitName: "750 ml", packageType: "bottle", contains: 1.0, referenceUnit: "Bottle" },
];

async function uploadUOMConversions() {
  console.log('🔄 Starting UOM conversion data upload...');

  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;

  if (!apiKey || !baseId) {
    throw new Error('Airtable credentials not configured');
  }

  Airtable.configure({ apiKey });
  const base = Airtable.base(baseId);

  // First, check if the fields exist in Airtable
  console.log('📋 Fetching existing ingredients...');
  const ingredients = await base('Ingredients').select({ maxRecords: 1000 }).all();

  console.log(`✅ Found ${ingredients.length} ingredients`);

  // Create a map of unit names to UOM conversion data
  const uomMap = new Map<string, typeof uomConversions[0]>();
  uomConversions.forEach(uom => {
    const key = uom.unitName.toLowerCase().trim();
    uomMap.set(key, uom);
  });

  // Update ingredients with UOM conversion data
  const updates: any[] = [];
  let matched = 0;
  let notMatched = 0;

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
          'Reference Unit': uomData.referenceUnit,
        },
      });
      matched++;
    } else {
      notMatched++;
      console.log(`⚠️  No UOM conversion found for unit: "${unit}"`);
    }
  }

  console.log(`\n📊 Summary:`);
  console.log(`   Matched: ${matched}`);
  console.log(`   Not matched: ${notMatched}`);

  if (updates.length === 0) {
    console.log('\n❌ No updates to apply');
    return;
  }

  // Update in batches of 10 (Airtable limit)
  console.log(`\n📤 Updating ${updates.length} ingredients...`);
  const batchSize = 10;
  let updated = 0;

  for (let i = 0; i < updates.length; i += batchSize) {
    const batch = updates.slice(i, i + batchSize);
    try {
      await base('Ingredients').update(batch);
      updated += batch.length;
      console.log(`   Updated batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(updates.length / batchSize)}`);
    } catch (error: any) {
      console.error(`❌ Error updating batch: ${error.message}`);
      if (error.message.includes('UNKNOWN_FIELD_NAME')) {
        console.error('\n⚠️  ERROR: The following fields do not exist in your Airtable Ingredients table:');
        console.error('   - Sequence (Number field)');
        console.error('   - Package Type (Single line text)');
        console.error('   - Contains (Number field)');
        console.error('   - Reference Unit (Single line text)');
        console.error('\nPlease add these fields to your Ingredients table in Airtable first.');
        throw error;
      }
    }
  }

  console.log(`\n✅ Successfully updated ${updated} ingredients with UOM conversion data!`);
}

// Run the script
uploadUOMConversions().catch(error => {
  console.error('❌ Error:', error.message);
  process.exit(1);
});

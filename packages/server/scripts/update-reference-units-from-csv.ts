import Airtable from "airtable";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.join(__dirname, "..", ".env") });

// Unit mapping - based on the unit, what should the Reference Unit be?
// For units that need conversion
const unitToReferenceMap: Record<
  string,
  { referenceUnit: string; contains: number }
> = {
  // Weight conversions
  oz: { referenceUnit: "lb", contains: 16 },
  g: { referenceUnit: "kg", contains: 1000 },

  // Volume conversions
  "fl oz": { referenceUnit: "gal", contains: 128 },
  ml: { referenceUnit: "L", contains: 1000 },

  // Units that don't need conversion (already in purchase units)
  lb: { referenceUnit: "", contains: 1 },
  LB: { referenceUnit: "", contains: 1 },
  kg: { referenceUnit: "", contains: 1 },
  L: { referenceUnit: "", contains: 1 },
  l: { referenceUnit: "", contains: 1 },
  gal: { referenceUnit: "", contains: 1 },
  EA: { referenceUnit: "", contains: 1 },
  each: { referenceUnit: "", contains: 1 },
  Units: { referenceUnit: "", contains: 1 },
  CS: { referenceUnit: "", contains: 1 },
  CT: { referenceUnit: "", contains: 1 }, // Count
  Pint: { referenceUnit: "", contains: 1 },
  Bottle: { referenceUnit: "", contains: 1 },
  qt: { referenceUnit: "", contains: 1 }, // Quart
  QT: { referenceUnit: "", contains: 1 },
};

async function updateReferenceUnitsFromCSV() {
  console.log("🔄 Starting Reference Unit update from CSV...");

  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;

  if (!apiKey || !baseId) {
    throw new Error("Airtable credentials not configured");
  }

  Airtable.configure({ apiKey });
  const base = Airtable.base(baseId);

  // Read CSV file
  const csvPath = path.join(
    __dirname,
    "../../../noe_inventory/ingredient_units.csv"
  );

  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV file not found at: ${csvPath}`);
  }

  const csvContent = fs.readFileSync(csvPath, "utf-8");
  const lines = csvContent.split("\n").slice(1); // Skip header

  // Parse CSV
  const ingredientUnits = new Map<string, string>();
  lines.forEach((line) => {
    const [ingredient, unit] = line.split(",").map((s) => s.trim());
    if (ingredient && unit) {
      ingredientUnits.set(ingredient.toLowerCase(), unit);
    }
  });

  console.log(`📋 Loaded ${ingredientUnits.size} ingredients from CSV`);

  // Fetch all ingredients from Airtable
  console.log("📋 Fetching ingredients from Airtable...");
  const ingredients = await base("Ingredients").select().all();
  console.log(`✅ Found ${ingredients.length} ingredients in Airtable`);

  // Update ingredients
  const updates: any[] = [];
  let matched = 0;
  let notInCSV = 0;
  let noMapping = 0;
  const unitsWithoutMapping: string[] = [];

  for (const ingredient of ingredients) {
    const name = ingredient.fields['Ingredient Name'] as string;
    const currentUnit = ingredient.fields['Unit'] as string;

    if (!name) continue;

    // Check if ingredient is in CSV
    const csvUnit = ingredientUnits.get(name.toLowerCase().trim());

    // Determine which unit to use for mapping (prefer CSV, fallback to current)
    const unitToMap = csvUnit || currentUnit;

    if (!unitToMap) {
      notInCSV++;
      continue;
    }

    // Get reference unit mapping
    const mapping = unitToReferenceMap[unitToMap];

    if (!mapping) {
      noMapping++;
      if (!unitsWithoutMapping.includes(unitToMap)) {
        unitsWithoutMapping.push(unitToMap);
      }
      console.log(
        `⚠️  No mapping for unit "${unitToMap}" (ingredient: ${name})`
      );
      continue;
    }

    // Prepare update
    const updateFields: any = {
      "Purchase Unit": mapping.referenceUnit,
      Contains: mapping.contains,
    };

    // If CSV has a different unit, update it
    if (csvUnit && csvUnit !== currentUnit) {
      updateFields["Unit"] = csvUnit;
      console.log(
        `📝 Updating unit for "${name}": ${currentUnit} → ${csvUnit}`
      );
    }

    updates.push({
      id: ingredient.id,
      fields: updateFields,
    });

    matched++;
  }

  console.log(`\n📊 Summary:`);
  console.log(`   Matched: ${matched}`);
  console.log(`   Not in CSV: ${notInCSV}`);
  console.log(`   No mapping: ${noMapping}`);
  if (unitsWithoutMapping.length > 0) {
    console.log(`   Units without mapping: ${unitsWithoutMapping.join(", ")}`);
  }

  if (updates.length === 0) {
    console.log("\n❌ No updates to apply");
    return;
  }

  // Update in batches of 10 (Airtable limit)
  console.log(`\n📤 Updating ${updates.length} ingredients...`);
  const batchSize = 10;
  let updated = 0;

  try {
    for (let i = 0; i < updates.length; i += batchSize) {
      const batch = updates.slice(i, i + batchSize);
      await base("Ingredients").update(batch);
      updated += batch.length;
      console.log(
        `   Updated batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(
          updates.length / batchSize
        )}`
      );
    }
  } catch (error: any) {
    console.error(`❌ Error updating batch: ${error.message}`);

    if (error.message.includes("UNKNOWN_FIELD_NAME")) {
      console.error(
        "\n⚠️  ERROR: The following fields do not exist in your Airtable Ingredients table:"
      );
      console.error("   - Reference Unit (Single line text)");
      console.error("   - Contains (Number field)");
      console.error(
        "\nPlease add these fields to your Ingredients table in Airtable first."
      );
    }

    throw error;
  }

  console.log(`\n✅ Successfully updated ${updated} ingredients!`);
}

// Run the script
updateReferenceUnitsFromCSV().catch((error) => {
  console.error("❌ Error:", error.message);
  process.exit(1);
});

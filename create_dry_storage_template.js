const XLSX = require('xlsx');
const Airtable = require('airtable');
require('dotenv').config({ path: './packages/server/.env' });

const apiKey = process.env.AIRTABLE_API_KEY;
const baseId = process.env.AIRTABLE_BASE_ID;

if (!apiKey || !baseId) {
  console.error('❌ Missing AIRTABLE_API_KEY or AIRTABLE_BASE_ID in environment');
  process.exit(1);
}

Airtable.configure({ apiKey });
const base = Airtable.base(baseId);

(async () => {
  try {
    console.log('📥 Fetching Dry Storage ingredients from Airtable...');

    const records = await base('Ingredients')
      .select({
        filterByFormula: "{Category} = 'Dry Storage'",
        sort: [{ field: 'Ingredient Name', direction: 'asc' }]
      })
      .all();

    console.log(`✅ Found ${records.length} Dry Storage ingredients`);

    const data = [
      ['NOE SUSHI BAR - DRY STORAGE INVENTORY COUNT'],
      ['Ingredient Name', 'Category', 'Unit', 'Bodega', 'Line', 'Count Date', 'Notes']
    ];

    records.forEach(record => {
      data.push([
        record.fields['Ingredient Name'] || '',
        record.fields['Category'] || 'Dry Storage',
        record.fields['Unit'] || 'EA',
        '', // Empty for manual count
        '', // Empty for manual count
        '', // Empty - will be filled during count
        ''  // Empty for notes
      ]);
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(data);

    // Set column widths
    ws['!cols'] = [
      { wch: 35 }, // Ingredient Name
      { wch: 15 }, // Category
      { wch: 10 }, // Unit
      { wch: 12 }, // Bodega
      { wch: 12 }, // Line
      { wch: 12 }, // Count Date
      { wch: 30 }  // Notes
    ];

    // Merge title row
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }];

    XLSX.utils.book_append_sheet(wb, ws, 'Dry_Storage');

    const filename = 'DRY_STORAGE_INVENTORY_TEMPLATE.xlsx';
    XLSX.writeFile(wb, filename);

    console.log(`✅ Created ${filename} with ${records.length} ingredients`);
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
})();

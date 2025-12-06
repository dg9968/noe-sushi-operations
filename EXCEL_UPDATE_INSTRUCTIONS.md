# Excel File Update Instructions

To use the new inventory tracking with separate storage and production line quantities, you need to update your Excel file.

## Option 1: Add Bodega and Line Columns (Recommended)

Update your `INVENTARIO MES OCTUBRE.xlsm` file in the `Inventory_Sheet` tab:

### Current Column Structure:
```
Row 1: Inventory Taking Sheet (Basic)
Row 2: Ingredient | Category | Unit | System_Total | Counted_Qty | Difference | Notes
Row 3+: Data rows...
```

### New Column Structure:
```
Row 1: Inventory Taking Sheet (Basic)
Row 2: Ingredient | Category | Unit | Bodega | Line | System_Total | Difference | Notes
Row 3+: Data rows...
```

### Steps to Update:
1. Open `INVENTARIO MES OCTUBRE.xlsm` in Excel
2. Go to the `Inventory_Sheet` tab
3. Insert 2 new columns after "Unit" (before "System_Total"):
   - Column D: **Bodega** (for storage/warehouse quantity)
   - Column E: **Line** (for production line quantity)
4. Fill in the quantities for each ingredient:
   - **Bodega**: Amount in storage/warehouse
   - **Line**: Amount on the production line
5. Save the file

### Example:
| Ingredient | Category | Unit | **Bodega** | **Line** | System_Total | Difference | Notes |
|------------|----------|------|------------|----------|--------------|------------|-------|
| Ginger     | Fruits   | LB   | **5.0**    | **0.5**  | 2.00         |            |       |
| Lemon      | Fruits   | CT   | **70**     | **5**    | 75.00        |            |       |
| Chicken    | Proteins | LB   | **25.0**   | **3.0**  | 28.00        |            |       |

## Option 2: Use Current Format (Will Default to 0)

If you run the import script **without** adding Bodega/Line columns:
- All ingredients will be imported with Storage Qty = 0 and Production Line Qty = 0
- You can then manually update the quantities in Airtable or the web app

## Running the Import

After updating your Excel file (or if using current format):

```bash
python import_inventory_to_airtable.py
```

The script will:
- ✅ Detect if Bodega/Line columns exist
- ✅ Import the quantities from those columns
- ✅ Link to Ingredients table automatically
- ✅ Set Status to "Counted" if Bodega or Line > 0

## Verification

After import, check in Airtable:
- Physical Inventory table should have records linked to Ingredients
- Storage Qty should match your Bodega values
- Production Line Qty should match your Line values
- Total Counted = Storage Qty + Production Line Qty (auto-calculated)

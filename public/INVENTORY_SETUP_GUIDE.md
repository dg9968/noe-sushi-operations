# Inventory Management System - Complete Setup Guide

## Overview

This guide will walk you through setting up a complete inventory management system that:
- **Stores inventory data in Airtable** for centralized tracking
- **Imports from Excel** using a Python script
- **Visualizes in the web app** with real-time updates and variance tracking

---

## Step 1: Create Airtable Table

### 1.1 Open Your Airtable Base
1. Go to [Airtable.com](https://airtable.com)
2. Open your "Noe Sushi Bar Operations" base

### 1.2 Create Physical Inventory Table
Click **"Add or import"** → **"Create empty table"** → Name it: **`Physical Inventory`**

### 1.3 Add Fields
**IMPORTANT:** You need to add these fields to your existing Physical Inventory table:

| Field Name | Type | Configuration |
|------------|------|---------------|
| **Ingredient Name** | Single line text | (Primary field - already exists) |
| **Ingredient** | Link to another record | **Link to: Ingredients table** (THIS IS REQUIRED!) |
| **Ingredient Name (from Ingredient)** | Lookup | Look up: Ingredient Name from Ingredients (via Ingredient link) |
| **Category (from Ingredient)** | Lookup | Look up: Category from Ingredients (via Ingredient link) |
| **Unit (from Ingredient)** | Lookup | Look up: Unit from Ingredients (via Ingredient link) |
| **Count Date** | Date | Format: Local (MM/DD/YYYY) (already exists) |
| **Storage Qty** | Number | Format: Decimal (2 places), Allow negative: No (already exists) |
| **Production Line Qty** | Number | Format: Decimal (2 places), Allow negative: No (already exists) |
| **Total Counted** | Formula | `{Storage Qty} + {Production Line Qty}` (already exists) |
| **System Qty** | Number | Format: Decimal (2 places) - **Expected quantity from Odoo system** |
| **Variance** | Formula | `IF({System Qty}, {Total Counted} - {System Qty}, 0)` - **UPDATED!** |
| **Variance %** | Formula | `IF({System Qty}, ({Variance} / {System Qty}) * 100, 0)` - **UPDATED!** |
| **Status** | Single select | Add options: Pending Count, Counted, Variance Review, Approved (already exists) |
| **Notes** | Long text | Enable rich text formatting |
| **Unit Cost (from Ingredient)** | Lookup | Look up: Unit Cost from Ingredients (via Ingredient link) |
| **Inventory Value** | Formula | Update to: `IF(AND({Total Counted}, {Unit Cost (from Ingredient)}), {Total Counted} * {Unit Cost (from Ingredient)}, 0)` |

**Critical Setup Steps:**
1. Add the **"Ingredient"** link field (Link to another record → Ingredients table)
2. Add the three lookup fields: **"Ingredient Name (from Ingredient)"**, **"Category (from Ingredient)"**, and **"Unit (from Ingredient)"**
3. These lookup fields will auto-populate when the import script links records

**Important Notes:**
- The **Ingredient** link field is REQUIRED for the import script to work
- The import script will automatically link to ingredients in the Ingredients table
- Only ingredients found in the Ingredients table will be imported
- Unit conversions are handled automatically in the app (lb→oz, gal/L→fl oz)
- Storage Qty and Production Line Qty allow you to track inventory in two locations
- **System Qty** is synced from Odoo to enable variance calculation - use the "🔄 Sync Odoo Qty" button

**Variance Calculation:**
- **Variance** = Total Counted - System Qty (from Odoo)
  - Positive = Overage (more than expected)
  - Negative = Shortage (less than expected)
- **Variance %** = (Variance / System Qty) × 100
  - Example: Expected 100, Counted 95 → Variance = -5, Variance % = -5%

### 1.4 Create Views
1. **Grid view** (default) - Group by: Category
2. **Current Month** - Filter: Count Date is within "this month"
3. **Pending Counts** - Filter: Status = "Pending Count"
4. **Variances** - Filter: Variance % > 5 OR < -5, Sort by: Variance % (desc)

---

## Step 2: Import Your Excel Inventory Data

### 2.1 Verify Excel File
Ensure `INVENTARIO MES OCTUBRE.xlsm` is in your project directory:
```bash
ls "INVENTARIO MES OCTUBRE.xlsm"
```

### 2.2 Run the Import Script
```bash
python import_inventory_to_airtable.py
```

The script will:
1. Fetch all ingredients from the Ingredients table in Airtable
2. Read the Excel file
3. Parse the "Inventory_Sheet" tab
4. Match ingredients from Excel to the Ingredients table
5. Skip any ingredients not found in the Ingredients table
6. Show you a preview of the data
7. Ask for confirmation
8. Upload matched inventory items to Airtable in batches

**Expected output:**
```
============================================================
INVENTORY IMPORT TO AIRTABLE
============================================================

=== Fetching master ingredients from Airtable ===
Found 250 master ingredients

=== Reading Excel file: INVENTARIO MES OCTUBRE.xlsm ===
Loaded 366 inventory items
Categories: 20
Items with counts: 1

=== Preparing records ===

⚠️ Skipped 116 ingredients not found in Ingredients table:
   - Item ABC
   - Item XYZ
   ... and 114 more

Sample records (first 3):
...

Ready to upload 250 records to Airtable
Table: Physical Inventory
Count Date: 10/31/2024

Proceed with upload? (yes/no): yes

Uploading batch 1/25... OK (10 records)
Uploading batch 2/25... OK (10 records)
...

SUCCESS! Uploaded 250 inventory records to Airtable

============================================================
IMPORT COMPLETE!
============================================================
```

**Note:** Only ingredients that exist in the Ingredients table will be imported. Items not found will be listed so you can add them to the Ingredients table if needed.

### 2.3 Verify in Airtable
1. Open your Airtable base
2. Go to "Physical Inventory" table
3. You should see records for all ingredients that matched
4. Each record should be linked to an ingredient in the Ingredients table
5. All items should have Status = "Pending Count"
6. Storage Qty and Production Line Qty should be 0 initially

---

## Step 3: View Inventory in the App

### 3.1 Start the Application
```bash
bun dev
```

This starts both the frontend (port 3000) and backend (port 5000).

### 3.2 Access Inventory Dashboard
1. Open your browser to: http://localhost:3000
2. Click the **"📦 Inventory"** tab in the navigation

You should see:
- **Summary cards** showing:
  - Total items: (number of matched ingredients)
  - Items counted: 0
  - Pending counts: (all items)
  - Total value: (calculated from Airtable)
  - Significant variances: 0

- **Filters** for:
  - Count Date
  - Category
  - Status

- **Inventory table** with all items showing:
  - Ingredient name (from Ingredients table)
  - Category (from Ingredients table)
  - Unit (from Ingredients table)
  - Storage Qty (editable)
  - Production Line Qty (editable)
  - Total Counted (auto-calculated)
  - Variance
  - Variance %
  - Status
  - Value
  - Notes
  - Edit button

---

## Step 4: Using the Inventory System

### 4.1 Performing a Physical Count

**Option 1: In the App**
1. Navigate to Inventory tab
2. Find an ingredient
3. Click **"Edit"**
4. Enter **Storage Qty** (amount in storage/warehouse)
5. Enter **Production Line Qty** (amount currently on the production line)
6. The **Total Counted** will auto-calculate (Storage + Production)
7. Add notes if needed
8. Click **"Save"**
9. Status automatically updates to "Counted"

**Option 2: In Airtable**
1. Open Physical Inventory table
2. Find the ingredient row
3. Update "Storage Qty" field
4. Update "Production Line Qty" field
5. "Total Counted" will auto-calculate
6. Change Status to "Counted"
7. Changes sync to app immediately

**Unit Conversions:**
The system automatically handles unit conversions when comparing inventory to recipes:
- **Pounds (LB) → Ounces (OZ)**: 1 lb = 16 oz
- **Gallons (GAL) → Fluid Ounces (FL OZ)**: 1 gal = 128 fl oz
- **Liters (L) → Fluid Ounces (FL OZ)**: 1 L ≈ 33.814 fl oz
- **Kilograms (KG) → Ounces (OZ)**: 1 kg ≈ 35.274 oz

Example: If you count 5 pounds of chicken in storage, this will automatically convert to 80 oz when comparing against recipes that use ounces.

### 4.2 Reviewing Variances
1. Use the **"Variances"** view in Airtable OR
2. Filter by Status = "Variance Review" in the app
3. Items with >5% variance are highlighted in red
4. Add notes explaining variances
5. Update status to "Approved" when resolved

### 4.3 Filtering and Analysis
- **By Date**: View specific month's inventory
- **By Category**: Focus on one category (e.g., Proteins, SAKE)
- **By Status**: See pending items, variances needing review

---

## Step 5: Monthly Inventory Workflow

### 5.1 Preparation
1. Run the import script with new Excel data
2. Verify all items imported correctly
3. All items should have Status = "Pending Count"

### 5.2 Counting Phase
1. Team performs physical count
2. Update "Counted Qty" as items are counted
3. Status changes from "Pending Count" to "Counted"

### 5.3 Variance Review Phase
1. Filter for significant variances (>5%)
2. Investigate discrepancies
3. Add notes explaining differences
4. Update status to "Variance Review"

### 5.4 Approval Phase
1. Manager reviews all variances
2. Approves explanations
3. Updates status to "Approved"
4. Export data for accounting/reports

---

## Troubleshooting

### Import Script Issues

**Error: "Table 'Physical Inventory' not found"**
- Solution: Create the table in Airtable first (see Step 1)

**Error: "Airtable credentials not found"**
- Solution: Check your `.env` file in `packages/client/`
- Ensure these variables are set:
  ```
  VITE_AIRTABLE_API_KEY=your_token_here
  VITE_AIRTABLE_BASE_ID=your_base_id_here
  VITE_ENABLE_AIRTABLE=true
  ```

**Error: ModuleNotFoundError: pandas**
- Solution: Install dependencies:
  ```bash
  pip install pandas openpyxl pyairtable
  ```

### App Issues

**Inventory tab shows "No data"**
- Check that data exists in Airtable
- Verify Airtable credentials in `.env`
- Check browser console for errors
- Ensure VITE_ENABLE_AIRTABLE=true

**Changes not appearing**
- Click "Refresh" button
- Check browser console for API errors
- Verify Airtable API permissions

---

## Features

### Current Features
✅ Import 366 items from Excel
✅ View inventory by date, category, status
✅ Edit counts directly in app
✅ Real-time variance calculation
✅ Color-coded variance alerts
✅ Summary statistics dashboard
✅ Add notes for each item
✅ Status tracking (Pending → Counted → Review → Approved)

### Future Enhancements (Ideas)
- 📊 Inventory trend charts (month-over-month)
- 📧 Email alerts for significant variances
- 📱 Mobile app for on-site counting
- 🔄 Auto-link to Ingredients for cost lookup
- 📈 Inventory value trends
- 🏷️ Barcode scanning support
- 📅 Scheduled automatic imports

---

## File Reference

### Created Files
- `INVENTORY_AIRTABLE_SETUP.md` - Detailed Airtable setup instructions
- `import_inventory_to_airtable.py` - Excel to Airtable import script
- `analyze_inventory.py` - Excel file analysis tool
- `preview_inventory.py` - Preview inventory data
- `packages/client/src/components/Inventory/InventoryDashboard.tsx` - React component
- `packages/client/src/components/Inventory/InventoryDashboard.css` - Styles
- `packages/client/src/services/airtableService.ts` - (Updated with inventory methods)
- `packages/client/src/App.tsx` - (Updated with inventory route)

### Modified Files
- `packages/client/src/App.tsx` - Added inventory navigation and route

---

## Support

For questions or issues:
1. Check the troubleshooting section above
2. Review Airtable setup in `INVENTORY_AIRTABLE_SETUP.md`
3. Check browser console for error messages
4. Verify all dependencies are installed

---

## Summary

You now have a complete inventory management system:
1. ✅ Airtable table for data storage
2. ✅ Python import script for Excel data
3. ✅ Web app dashboard for visualization
4. ✅ Real-time editing and variance tracking
5. ✅ Complete monthly workflow

**Next Step:** Run `python import_inventory_to_airtable.py` to import your October inventory!

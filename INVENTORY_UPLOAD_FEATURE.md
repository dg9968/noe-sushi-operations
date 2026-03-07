# Inventory Upload Feature

## Overview

Upload Excel inventory files directly from the web app - no more command line scripts!

## Features

### ✨ What's New

- **Drag-and-drop file upload** or click to browse
- **Automatic processing** of Excel files
- **Real-time progress** and results
- **Validation** of file format and ingredients
- **Automatic linking** to Ingredients table
- **Support for Bodega/Line** storage location tracking

### 📋 How to Use

1. **Navigate to Inventory**

   - Go to the Inventory tab in the app
   - Click the **"📤 Upload from Excel"** button

2. **Download Excel Template (Recommended)**

   - Click the **"📊 Excel Template"** button to download a pre-formatted template
   - The template includes:
     - Pre-populated ingredient list from your Ingredients table
     - Correct sheet name (`Inventory_Sheet`)
     - Proper column headers
     - Your ingredient categories and units
   - This ensures compatibility and reduces errors

3. **Fill Out the Template**

   - Open the downloaded `INVENTORY_TEMPLATE.xlsx` file
   - The template has all your ingredients already listed
   - Simply enter counts in the `Bodega` and/or `Line` columns
   - Ingredients you don't count will be skipped (left as 0)

4. **Or Prepare Your Own Excel File**

   - Must have sheet named: `Inventory_Sheet`
   - First row: Title (will be skipped)
   - Second row: Column headers
   - Required columns:
     - `Ingredient` - ingredient name (must match exactly)
   - Optional columns for location tracking:
     - `Bodega` - storage/warehouse quantity
     - `Line` - production line quantity

5. **Upload**

   - Select your count date (format: MM/DD/YYYY)
   - Drag and drop your Excel file, or click to browse
   - Click **"📤 Upload and Import"**
   - Wait for processing (usually 5-30 seconds depending on file size)

6. **Review Results**
   - See how many items were uploaded
   - See which ingredients were skipped (not found in Ingredients table)
   - View storage/production tracking status
   - Inventory list refreshes automatically

### 📊 Excel File Format

#### Option 1: With Storage Location Tracking (Recommended)

```
Row 1: Inventory Taking Sheet (Basic)
Row 2: Ingredient | Category | Unit | Bodega | Line | System_Total | Difference | Notes
Row 3+: Data...
```

#### Option 2: Without Storage Location (Legacy)

```
Row 1: Inventory Taking Sheet (Basic)
Row 2: Ingredient | Category | Unit | System_Total | Counted_Qty | Difference | Notes
Row 3+: Data...
```

### 🔍 What Happens During Upload

1. **File Validation**

   - Checks file type (.xlsx, .xlsm, .xls)
   - Validates file size (max 10MB)
   - Verifies sheet name exists

2. **Ingredient Matching**

   - Fetches all ingredients from Ingredients table
   - Matches by ingredient name (case-insensitive)
   - Skips ingredients not found in master table

3. **Data Processing**

   - Reads Bodega and Line quantities if available
   - Calculates total counted (Bodega + Line)
   - Sets status to "Counted" if any quantity > 0

4. **Upload to Airtable**
   - Creates records in Physical Inventory table
   - Links to master Ingredients table
   - Lookup fields auto-populate (name, category, unit)
   - Uploads in batches of 10 for efficiency

### ✅ Benefits

**Before (Python Script):**

- Install Python and dependencies
- Configure environment variables
- Run command: `python import_inventory_to_airtable.py`
- Hope it works!

**After (Web Upload):**

- Just click and upload!
- See results immediately
- No technical setup required
- Works from any device with browser

### 🎯 Requirements

**Airtable Setup:**

- Physical Inventory table must have:
  - `Ingredient` field (Link to Ingredients table)
  - `Ingredient Name (from Ingredient)` (Lookup)
  - `Category (from Ingredient)` (Lookup)
  - `Unit (from Ingredient)` (Lookup)
  - `Count Date` (Date field)
  - `Storage Qty` (Number)
  - `Production Line Qty` (Number)
  - `Status` (Single select)

**Ingredients Table:**

- Must contain all ingredients you want to count
- Each ingredient needs:
  - Ingredient Name
  - Unit
  - Category (optional)

### 🔧 Technical Details

**Backend API:**

- Endpoint: `POST /api/inventory/upload`
- Libraries: `multer` (file upload), `xlsx` (Excel parsing)
- Processing: Server-side for security and performance

**Frontend:**

- Component: `InventoryUpload.tsx`
- Features: Drag-and-drop, file validation, progress tracking
- Integrated into existing Inventory Dashboard

### 📝 Example Workflow

**Using Excel Template (Recommended):**

1. **Download Template**

   - Click **"📊 Excel Template"** button
   - Opens file: `INVENTORY_TEMPLATE.xlsx`
   - All ingredients already listed with categories and units

2. **Fill Out Counts**

   ```
   Row 500: Chicken Breast
   - Category: Proteinas (pre-filled)
   - Unit: lb (pre-filled)
   - Bodega: [Enter: 25.0]
   - Line: [Enter: 3.0]
   ```

3. **Upload**

   - Select date: 11/30/2024
   - Upload completed template
   - Results: "Successfully uploaded 180 ingredients"

4. **Airtable Physical Inventory**
   ```
   Chicken Breast
   - Ingredient: [Link to Ingredients table]
   - Storage Qty: 25.0
   - Production Line Qty: 3.0
   - Total Counted: 28.0 (auto-calculated)
   - Status: Counted
   ```

**Or Using Your Own File:**

1. **Create Excel File**

   ```
   Excel File: INVENTARIO MES NOVIEMBRE.xlsm
   Sheet: Inventory_Sheet

   Columns:
   - Ingredient: Chicken Breast
   - Bodega: 25.0 (pounds in storage)
   - Line: 3.0 (pounds on production line)
   ```

2. **Upload and Process** (same as above)

### 🚨 Common Issues

**"Unknown field name: Ingredient"**

- Solution: Add the "Ingredient" link field to Physical Inventory table

**"Skipped XX ingredients"**

- Reason: Ingredients not found in master Ingredients table
- Solution: Add missing ingredients to Ingredients table first

**"Only Excel files are allowed"**

- Solution: Make sure file extension is .xlsx, .xlsm, or .xls

**"File size must be less than 10MB"**

- Solution: Reduce file size or split into multiple files

### 💡 Tips

- **Use the Excel Template**: Download the template for easiest workflow - all ingredients pre-populated!
- **Template saves time**: No need to type ingredient names, just enter quantities
- **Add ingredients first**: If using your own file, make sure all ingredients exist in Ingredients table before uploading
- **Use Bodega/Line columns**: Track storage vs production line separately
- **Check skipped items**: Review the list of skipped ingredients after upload
- **Multiple uploads**: You can upload multiple times - each creates new records
- **Delete old records**: Clear out old inventory records in Airtable before uploading new month

---

## API Reference

### POST /api/inventory/upload

**Request:**

- Content-Type: `multipart/form-data`
- Body:
  - `file`: Excel file (.xlsx, .xlsm, .xls)
  - `countDate`: Date string (MM/DD/YYYY format)

**Response:**

```json
{
  "success": true,
  "data": {
    "uploaded": 180,
    "skipped": 20,
    "skippedItems": ["Beer ABC", "Wine XYZ", ...],
    "totalItems": 200,
    "countDate": "11/30/2024",
    "hasBodegaLine": true
  },
  "message": "Successfully uploaded 180 inventory records"
}
```

**Error Response:**

```json
{
  "success": false,
  "error": "Failed to process inventory upload",
  "message": "Sheet 'Inventory_Sheet' not found in Excel file"
}
```

---

## Conclusion

The Excel upload feature makes inventory management much easier! No more command line, no more Python scripts - just upload and go! 🎉

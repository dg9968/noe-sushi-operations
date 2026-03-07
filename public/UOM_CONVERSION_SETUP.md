# Unit of Measure (UOM) Conversion Setup Guide

This guide explains how to set up unit conversions for inventory management so that recipe units (e.g., oz) are properly converted to purchasing/inventory units (e.g., lb).

## Overview

The system handles conversions between recipe units and inventory/purchasing units:
- **Recipe units** (Unit field): The units used in recipes (e.g., oz, ml, g)
- **Inventory units** (Reference Unit field): The units used for purchasing and inventory display (e.g., lb, L, kg)

### How It Works (Approach A)

For ingredients with **Unit = "oz"** in your Ingredients table:
- **Reference Unit** = "lb" (the TARGET purchase unit you want to display)
- **Contains** = 16 (how many oz fit in 1 lb)
- **Formula**: `recipe_qty ÷ contains = inventory_qty`

**Example:**
- Recipe uses **48 oz** of salt
- Contains: 16
- Reference Unit: lb
- Conversion: **48 oz ÷ 16 = 3 lb**

The inventory value is calculated in recipe units (oz) for accurate accounting, but displayed with the purchase unit (lb) for practical reference.

### Key Term Definitions

- **Unit** (in Ingredients table): The recipe unit - what measurements recipes use
- **Reference Unit** (added to Ingredients table): The TARGET - what you actually purchase/count in
- **Contains**: How many Units fit into one Reference Unit
- **Conversion Formula** (in Physical Inventory): Automatically calculated as `1 / Contains`

**Example: Salt**
- Unit: oz (recipes measure in ounces)
- Reference Unit: lb (you purchase in pounds)
- Contains: 16 (16 oz per lb)
- Conversion Formula: 0.0625 (1/16)
- Result: 48 oz in recipe = 3 lb for purchasing

## Step 1: Add Fields to Airtable Ingredients Table

Add the following fields to your **Ingredients** table in Airtable:

1. **Sequence** (Number field)
   - Used for sorting/ordering units
   - Example: 1 for oz, 100 for lb

2. **Package Type** (Single line text)
   - Optional description of packaging
   - Example: "bag", "case", "bottle"

3. **Contains** (Number field)
   - How many recipe units fit in one inventory unit
   - Example: 16 (for ingredients with Unit="oz", since 16 oz = 1 lb)
   - Use 1.0 for units that don't need conversion

4. **Reference Unit** (Single line text)
   - The TARGET inventory/purchase unit you want to display
   - This is what you BUY/COUNT in
   - Example: For ingredients with Unit="oz", set Reference Unit="lb"
   - Leave empty for units that don't need conversion

## Step 2: Add Fields to Physical Inventory Table

Add these fields to your **Physical Inventory** table:

1. **Conversion Formula** (Formula field)
   - Formula: `IF({Reference Unit (from Ingredient)}, 1 / {Contains (from Ingredient)}, 1)`
   - This calculates the conversion factor automatically

2. **Unit for Inventory** (Formula field)
   - Formula: `IF({Reference Unit (from Ingredient)}, {Reference Unit (from Ingredient)}, {Unit (from Ingredient)})`
   - Shows which unit should be used for inventory display

3. **Inventory Value** (Formula field) - Keep existing or update:
   - Formula: `IF(AND({Total Counted}, {Unit Cost (from Ingredient)}), {Total Counted} * {Unit Cost (from Ingredient)}, 0)`
   - Calculates value in recipe units (standard accounting practice)

4. **Inventory Value (Display)** (Formula field) - NEW:
   - Formula:
   ```
   IF(
     {Conversion Formula},
     CONCATENATE(
       "$",
       ROUND({Inventory Value}, 2),
       " (",
       ROUND({Total Counted} * {Conversion Formula}, 2),
       " ",
       {Unit for Inventory},
       ")"
     ),
     CONCATENATE("$", ROUND({Inventory Value}, 2))
   )
   ```
   - Shows value with converted quantity for reference
   - Example output: "$24.00 (3 lb)"

## Step 3: Run the UOM Conversion Upload Script

The script will populate the Ingredients table with conversion data for common units.

```bash
cd packages/server
bun run scripts/upload-uom-conversions.ts
```

This script will:
- Match ingredients by their Unit field
- Add Sequence, Package Type, Contains, and Reference Unit data
- Report which ingredients were updated and which weren't matched

## Step 4: Verify the Setup

After running the script, check a few ingredients in Airtable:

### Example 1: Salt (oz → lb)
- **Unit**: oz
- **Sequence**: 2834
- **Contains**: 28.3495
- **Reference Unit**: g
- Or for lb conversion:
  - **Sequence**: 1600
  - **Contains**: 16.0
  - **Reference Unit**: oz

### Example 2: Milk (fl oz → gal)
- **Unit**: fl oz
- **Contains**: 0.029577
- **Reference Unit**: L

## Step 5: How It Works

### In Physical Inventory:

When you have an inventory count:

| Field | Recipe Unit (oz) | Converted to Inventory Unit (lb) |
|-------|-----------------|----------------------------------|
| Counted Qty | 48 oz | 3 lb (48 ÷ 16) |
| System Qty | 64 oz | 4 lb (64 ÷ 16) |
| Variance | -16 oz | -1 lb (-16 ÷ 16) |

### API Response:

The updated inventory API now returns:
```json
{
  "ingredientName": "Salt",
  "unit": "oz",
  "inventoryUnit": "lb",
  "conversionFormula": 0.0625,
  "countedQty": 48,
  "countedQtyConverted": 3,
  "systemQty": 64,
  "systemQtyConverted": 4,
  "variance": -16,
  "varianceConverted": -1
}
```

## Common Unit Conversions

| From Unit | Contains | To Unit | Example |
|-----------|----------|---------|---------|
| oz | 16 | lb | 16 oz = 1 lb |
| fl oz | 128 | gal | 128 fl oz = 1 gal |
| g | 1000 | kg | 1000 g = 1 kg |
| ml | 1000 | L | 1000 ml = 1 L |
| oz | 28.3495 | g | 1 oz = 28.3495 g |

## Troubleshooting

### Script reports "No UOM conversion found for unit"
- The unit name in your Ingredients table doesn't match any conversion data
- Either add it to the `uomConversions` array in the script, or manually add the fields in Airtable

### Conversion Formula shows 1 for everything
- Make sure the **Contains** and **Reference Unit** fields are properly populated
- Check that the formula in Airtable is correct: `IF({Reference Unit (from Ingredient)}, 1 / {Contains (from Ingredient)}, 1)`

### Converted quantities look wrong
- Verify the **Contains** value is correct
  - For oz to lb: Contains should be 16 (since 1 lb = 16 oz)
  - The formula divides by Contains, so larger Contains = smaller result

## Manual Setup (Alternative)

If you prefer to set up conversions manually:

1. For each ingredient that needs conversion, fill in:
   - **Contains**: The number of recipe units in one inventory unit
   - **Reference Unit**: The inventory/purchase unit name

2. Example for Salt:
   - Unit: oz
   - Contains: 16
   - Reference Unit: lb
   - Result: When you count 48 oz, it will show as 3 lb in inventory

## Next Steps

After setup:
1. Upload your physical inventory counts
2. Sync with Odoo to get system quantities
3. View variances in both recipe units and inventory units
4. Generate reports showing inventory value in purchasing units

---

## Quick Reference: Airtable Formulas

### Physical Inventory Table Formulas

**Conversion Formula:**
```
IF({Reference Unit (from Ingredient)}, 1 / {Contains (from Ingredient)}, 1)
```

**Unit for Inventory:**
```
IF({Reference Unit (from Ingredient)}, {Reference Unit (from Ingredient)}, {Unit (from Ingredient)})
```

**Inventory Value (keep as-is):**
```
IF(AND({Total Counted}, {Unit Cost (from Ingredient)}), {Total Counted} * {Unit Cost (from Ingredient)}, 0)
```

**Inventory Value (Display) - NEW:**
```
IF({Conversion Formula}, CONCATENATE("$", ROUND({Inventory Value}, 2), " (", ROUND({Total Counted} * {Conversion Formula}, 2), " ", {Unit for Inventory}, ")"), CONCATENATE("$", ROUND({Inventory Value}, 2)))
```

### Example Data Flow

**Ingredient: Salt**
- Unit: oz
- Contains: 16
- Reference Unit: lb
- Unit Cost: $0.50/oz

**Physical Inventory Record:**
- Total Counted: 48 oz
- Conversion Formula: 0.0625 (1/16)
- Unit for Inventory: lb
- Inventory Value: $24.00 (48 × $0.50)
- Inventory Value (Display): "$24.00 (3 lb)"
- API returns both: `countedQty: 48` and `countedQtyConverted: 3`

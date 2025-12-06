# Inventory Management - Airtable Setup Guide

## Overview
This guide will help you set up inventory tracking in Airtable to manage monthly physical inventory counts.

## Airtable Table Structure

### Table Name: `Physical Inventory`

Create this new table in your existing Airtable base with the following fields:

#### Fields:

1. **Ingredient Name** (Single line text) - Primary field
   - The name of the ingredient/item being counted

2. **Category** (Single select) - Required
   - Options: Fruits, Asian items, Proteins, Vegetables, Sauces, Oils, Groceries, Home-made, SAKE, WHITE WINE, RED WINE, BOTTLE BEER, DRAFT BEER, JAP. WHISKY, LIQUOR & SPIRITS, JAPANESE, SSS, suministros
   - Group inventory items by type

3. **Unit** (Single select) - Required
   - Options: LB, OZ, CT, CS, BG, EA, GAL, QT, PT
   - The unit of measurement for this item

4. **Count Date** (Date) - Required
   - When this count was performed
   - Use for tracking historical inventory

5. **System Total** (Number)
   - Expected quantity from POS/system
   - Format: Decimal (2 places)

6. **Counted Qty** (Number)
   - Actual physical count
   - Format: Decimal (2 places)

7. **Variance** (Formula)
   - Formula: `IF({Counted Qty}, {Counted Qty} - {System Total}, 0)`
   - Automatically calculates difference

8. **Variance %** (Formula)
   - Formula: `IF(AND({System Total}, {Counted Qty}), ({Variance} / {System Total}) * 100, 0)`
   - Shows percentage variance

9. **Status** (Single select)
   - Options: Pending Count, Counted, Variance Review, Approved
   - Track count progress

10. **Notes** (Long text)
    - Any observations or explanations for variances

11. **Link to Ingredient** (Link to another record)
    - Links to your existing "Ingredients" table
    - Enables price lookups and cost calculations

12. **Inventory Value** (Formula)
    - Formula: `IF(AND({Counted Qty}, {Unit Cost (from Ingredients)}), {Counted Qty} * {Unit Cost (from Ingredients)}, 0)`
    - Calculate dollar value of inventory on hand

## Views

Create these views for different purposes:

### 1. Grid View (Default)
- All inventory records
- Group by: Category
- Sort by: Ingredient Name (A→Z)

### 2. Current Month
- Filter: Count Date is within "this month"
- Sort by: Category, then Ingredient Name

### 3. Pending Counts
- Filter: Status = "Pending Count"
- Sort by: Category

### 4. Variances
- Filter: Variance % > 5 OR Variance % < -5
- Sort by: Variance % (highest to lowest)
- Highlight items with significant variances

### 5. By Category
- Group by: Category
- Show: Category totals for Inventory Value

## Integration with Existing Tables

### Link to Ingredients Table
1. In the "Physical Inventory" table, the "Link to Ingredient" field should connect to your "Ingredients" table
2. This allows you to:
   - Lookup current unit costs
   - Calculate inventory value
   - Cross-reference with recipes

### Suggested Ingredients Table Updates
Add these fields to your existing "Ingredients" table:

- **Current Inventory** (Lookup from Physical Inventory)
  - Looks up latest Counted Qty

- **Last Count Date** (Lookup from Physical Inventory)
  - Shows when item was last counted

## Usage Workflow

1. **Import Monthly Count**
   - Run Python script to import Excel data
   - All items created with Status = "Pending Count"

2. **Perform Physical Count**
   - Update "Counted Qty" field during physical count
   - Change Status to "Counted"

3. **Review Variances**
   - Filter for significant variances
   - Add notes explaining differences
   - Update Status to "Variance Review"

4. **Approve & Close**
   - Review all variances
   - Update Status to "Approved"
   - Use data for reports and analysis

## Next Steps

1. Create the "Physical Inventory" table in Airtable with the fields above
2. Run the import script: `python import_inventory_to_airtable.py`
3. View inventory in the app at: http://localhost:3000/inventory

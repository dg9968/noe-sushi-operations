# Unit Conversion Reference Guide

This guide helps you set the **Contains** field in Airtable for common unit conversions.

## How It Works

In your **Ingredients** table:
- **Unit**: What the recipe uses (e.g., "oz", "fl oz")
- **Purchase Unit**: What you physically count (e.g., "lb", "L")
- **Contains**: How many recipe units fit in one purchase unit

**Formula in Physical Inventory**:
- Conversion Formula = `{Contains (from Ingredient)}`
- If you count 3 purchase units: 3 × Contains = recipe units

---

## Common Weight Conversions

| Recipe Unit | Purchase Unit | Contains | Example |
|-------------|---------------|----------|---------|
| oz | lb | 16 | Count 3 lb → 3 × 16 = 48 oz |
| oz | kg | 35.274 | Count 2 kg → 2 × 35.274 = 70.548 oz |
| g | kg | 1000 | Count 5 kg → 5 × 1000 = 5000 g |
| g | lb | 453.592 | Count 2 lb → 2 × 453.592 = 907.184 g |
| lb | kg | 2.20462 | Count 10 kg → 10 × 2.20462 = 22.0462 lb |

---

## Common Volume Conversions

| Recipe Unit | Purchase Unit | Contains | Example |
|-------------|---------------|----------|---------|
| fl oz | L | 33.814 | Count 2 L → 2 × 33.814 = 67.628 fl oz |
| fl oz | gal | 128 | Count 3 gal → 3 × 128 = 384 fl oz |
| fl oz | qt | 32 | Count 4 qt → 4 × 32 = 128 fl oz |
| ml | L | 1000 | Count 5 L → 5 × 1000 = 5000 ml |
| ml | gal | 3785.41 | Count 2 gal → 2 × 3785.41 = 7570.82 ml |
| L | gal | 3.78541 | Count 10 gal → 10 × 3.78541 = 37.8541 L |

---

## Package/Case Conversions

| Recipe Unit | Purchase Unit | Contains | Example |
|-------------|---------------|----------|---------|
| each | Case of 6 | 6 | Count 5 cases → 5 × 6 = 30 each |
| each | Case of 12 | 12 | Count 3 cases → 3 × 12 = 36 each |
| each | Case of 24 | 24 | Count 2 cases → 2 × 24 = 48 each |
| each | Pack of 20 | 20 | Count 4 packs → 4 × 20 = 80 each |
| each | Case 2 bags of 5lb | 160 | Count 3 cases → 3 × 160 = 480 each |

---

## Setup Steps in Airtable

### Ingredients Table

For each ingredient, set:

1. **Unit** - What recipes use (oz, fl oz, each, g, ml)
2. **Purchase Unit** - What you buy/count (lb, L, Case, kg, gal)
3. **Contains** - Use the table above to find the conversion factor
4. **Unit Cost** - Cost per recipe unit (calculated by your system)

**Example: Olive Oil**
- Unit: fl oz
- Purchase Unit: L
- Contains: 33.814
- Unit Cost: $0.15/fl oz

### Physical Inventory Table

Add this formula field:

**Conversion Formula:**
```
IF({Purchase Unit (from Ingredient)}, {Contains (from Ingredient)}, 1)
```

**Total Counted (in recipe units):**
```
{Storage Qty} * {Conversion Formula}
```

**Inventory Value:**
```
{Total Counted} * {Unit Cost (from Ingredient)}
```

---

## Quick Reference Table

### Most Common Conversions

```
oz → lb:     ×16
oz → kg:     ×35.274
g → kg:      ×1000
fl oz → L:   ×33.814
fl oz → gal: ×128
ml → L:      ×1000
```

### Remember

- **Contains** = How many small units in one large unit
- Count in **Purchase Unit**, multiply by **Contains** to get **Recipe Units**
- **Unit Cost** is always per **Recipe Unit**
- **Inventory Value** = (Count × Contains) × Unit Cost

---

## Example Walkthrough

**Ingredient: Soy Sauce**
- Unit: fl oz (recipes use fluid ounces)
- Purchase Unit: L (you buy in liters)
- Contains: 33.814 (1 liter = 33.814 fl oz)
- Unit Cost: $0.08/fl oz

**Physical Count:**
- You count: 5 L

**Calculations:**
- Total in recipe units: 5 × 33.814 = 169.07 fl oz
- Inventory value: 169.07 × $0.08 = $13.53

**In Airtable Physical Inventory:**
- Storage Qty: 5
- Conversion Formula: 33.814
- Total Counted: 169.07
- Unit Cost: $0.08
- Inventory Value: $13.53

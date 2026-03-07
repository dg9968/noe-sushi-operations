# Reference Unit - Quick Explanation

## Simple Definition

**Reference Unit** = The unit you PURCHASE/COUNT in (the target unit for inventory display)

## The Problem

- Your **recipes** use oz, ml, g (small units for precision)
- You **purchase** in lb, L, kg (larger units from suppliers)
- You need to value inventory in purchase units for procurement

## The Solution

Add conversion fields to Ingredients that tell the system:
- What unit to convert TO (Reference Unit)
- How to do the conversion (Contains)

## Example Setup

### Salt (Recipe in oz, Purchase in lb)

**In Ingredients Table:**
| Field | Value | Meaning |
|-------|-------|---------|
| Unit | oz | Recipes measure in ounces |
| Reference Unit | lb | You purchase in pounds |
| Contains | 16 | 16 oz = 1 lb |

**Result in Physical Inventory:**
- Count: 48 oz
- Displays as: 3 lb
- Calculation: 48 ÷ 16 = 3

### Olive Oil (Recipe in fl oz, Purchase in gal)

**In Ingredients Table:**
| Field | Value | Meaning |
|-------|-------|---------|
| Unit | fl oz | Recipes measure in fluid ounces |
| Reference Unit | gal | You purchase in gallons |
| Contains | 128 | 128 fl oz = 1 gal |

**Result in Physical Inventory:**
- Count: 256 fl oz
- Displays as: 2 gal
- Calculation: 256 ÷ 128 = 2

### Sugar (Recipe in g, Purchase in kg)

**In Ingredients Table:**
| Field | Value | Meaning |
|-------|-------|---------|
| Unit | g | Recipes measure in grams |
| Reference Unit | kg | You purchase in kilograms |
| Contains | 1000 | 1000 g = 1 kg |

**Result in Physical Inventory:**
- Count: 5000 g
- Displays as: 5 kg
- Calculation: 5000 ÷ 1000 = 5

## Ingredients That Don't Need Conversion

Some ingredients are already measured in purchase units:

**In Ingredients Table:**
| Field | Value | Meaning |
|-------|-------|---------|
| Unit | lb | Already in pounds |
| Reference Unit | (empty) | No conversion needed |
| Contains | 1 | No conversion |

## Visual Flow

```
Recipe (Unit) → [Convert] → Inventory (Reference Unit)
      ↓                            ↓
   48 oz     ÷ 16 (Contains)    3 lb
```

## Quick Decision Guide

**For each ingredient, ask:**
1. What unit is in my recipes? → That's **Unit**
2. What unit do I purchase in? → That's **Reference Unit**
3. How many recipe units in one purchase unit? → That's **Contains**

**Common Conversions:**
- oz → lb: Contains = 16
- fl oz → gal: Contains = 128
- g → kg: Contains = 1000
- ml → L: Contains = 1000

## Why This Matters

✅ **Accurate costing**: Recipes calculate in precise units (oz)
✅ **Practical purchasing**: Inventory shows purchase units (lb)
✅ **Correct valuation**: Value calculated in recipe units, displayed with purchase context

Example display: `$24.00 (3 lb)` means:
- $24.00 worth of product (calculated at $/oz)
- Equivalent to 3 lb for purchasing reference

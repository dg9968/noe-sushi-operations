# Auto-Calculate Contains Field in Airtable

This formula automatically calculates the **Contains** field based on the **Unit** and **Purchase Unit** fields.

## Setup in Airtable Ingredients Table

**Option 1: Change "Contains" to a Formula Field**

Convert the **Contains** field from a Number field to a **Formula field** with this formula:

```javascript
IF(
  AND({Unit}, {Purchase Unit}),
  SWITCH(
    {Unit} & " → " & {Purchase Unit},

    // Weight conversions
    "oz → lb", 16,
    "oz → kg", 35.274,
    "g → kg", 1000,
    "g → lb", 453.592,
    "lb → kg", 2.20462,

    // Volume conversions
    "fl oz → L", 33.814,
    "fl oz → gal", 128,
    "fl oz → qt", 32,
    "ml → L", 1000,
    "ml → gal", 3785.41,
    "L → gal", 3.78541,

    // Package conversions
    "each → Case of 6", 6,
    "each → Case of 12", 12,
    "each → Case of 24", 24,
    "each → Pack of 6", 6,
    "each → Pack of 12", 12,
    "each → Pack of 20", 20,
    "each → Case 2 bags of 5lb", 160,
    "EA → Case of 6", 6,
    "EA → Case of 12", 12,
    "EA → Case of 24", 24,
    "EA → Pack of 6", 6,
    "EA → Pack of 12", 12,
    "EA → Pack of 20", 20,
    "EA → Case 2 bags of 5lb", 160,

    // No conversion needed (same unit)
    "lb → lb", 1,
    "kg → kg", 1,
    "L → L", 1,
    "gal → gal", 1,
    "oz → oz", 1,
    "g → g", 1,
    "ml → ml", 1,
    "fl oz → fl oz", 1,
    "each → each", 1,
    "EA → EA", 1,
    "Units → Units", 1,
    "CS → CS", 1,
    "CT → CT", 1,

    // Default: no conversion
    1
  ),
  1
)
```

---

## Option 2: Keep Contains as Number, Create Helper Field

If you want to keep **Contains** as a manual Number field (for custom values), create a new Formula field called **"Contains (Auto)"** with the formula above.

Then users can:
- Use the auto-calculated value from **Contains (Auto)**, OR
- Override it by manually entering a value in **Contains**

Then update **Physical Inventory Conversion Formula** to:
```
IF({Contains (from Ingredient)}, {Contains (from Ingredient)}, {Contains (Auto) (from Ingredient)})
```

---

## How to Add the Formula in Airtable

1. Go to your **Ingredients** table
2. Click the **Contains** column header
3. Click **Customize field type**
4. Change from **Number** to **Formula**
5. Paste the formula above
6. Click **Save**

**Note:** If you have existing data in Contains, Airtable will warn you that it will be replaced. Make sure to backup any custom conversion values first!

---

## Add More Conversions

To add a new conversion, add another line to the SWITCH statement:

```javascript
"[Unit] → [Purchase Unit]", [Contains Value],
```

**Example - Add "tsp → tbsp":**
```javascript
"tsp → tbsp", 3,
```

**Example - Add custom case size:**
```javascript
"each → Case 10 bags of 2.5lb", 80,
```

---

## Testing

After adding the formula:

1. **Test 1: oz → lb**
   - Set Unit: "oz"
   - Set Purchase Unit: "lb"
   - Contains should auto-calculate to: **16**

2. **Test 2: fl oz → L**
   - Set Unit: "fl oz"
   - Set Purchase Unit: "L"
   - Contains should auto-calculate to: **33.814**

3. **Test 3: each → Case of 24**
   - Set Unit: "each"
   - Set Purchase Unit: "Case of 24"
   - Contains should auto-calculate to: **24**

---

## Advantages

✅ **Automatic**: No manual lookup needed
✅ **Consistent**: Same conversion everywhere
✅ **Easy to update**: Change formula in one place
✅ **Error prevention**: No typos in conversion values

## Disadvantages

⚠️ **Cannot override**: If you need a custom value, use Option 2
⚠️ **Must add new conversions**: Need to update formula for new unit combinations

---

## Recommended Approach

**Use Option 1** (Formula field) for most users, because:
- Most conversions are standard (16 oz = 1 lb always)
- Prevents errors from manual entry
- Automatically updates when you change Unit or Purchase Unit

**Use Option 2** (Helper field) if you have special cases where the standard conversion doesn't apply.

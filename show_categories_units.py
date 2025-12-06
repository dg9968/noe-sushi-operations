"""
Show unique categories and units from the Excel file
Copy these into Airtable BEFORE importing
"""
import pandas as pd
import sys
import io

# Fix encoding for Windows console
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Read the Excel file
df = pd.read_excel("INVENTARIO MES OCTUBRE.xlsm", sheet_name="Inventory_Sheet", skiprows=1)
df.columns = ['Ingredient', 'Category', 'Unit', 'System_Total', 'Counted_Qty', 'Difference', 'Notes']

# Clean up
df = df.dropna(subset=['Ingredient'])
df['Category'] = df['Category'].fillna('Uncategorized').astype(str).str.strip()
df['Unit'] = df['Unit'].fillna('EA').astype(str).str.strip()

# Get unique categories and units
categories = sorted(df['Category'].unique())
units = sorted(df['Unit'].unique())

print("="*60)
print("COPY THESE INTO AIRTABLE BEFORE IMPORTING")
print("="*60)

print("\n=== CATEGORIES (for Category field - Single Select) ===")
print("Add these options to the 'Category' field in Airtable:\n")
for i, cat in enumerate(categories, 1):
    print(f"{i:2}. {cat}")

print(f"\nTotal: {len(categories)} categories")

print("\n\n=== UNITS (for Unit field - Single Select) ===")
print("Add these options to the 'Unit' field in Airtable:\n")
for i, unit in enumerate(units, 1):
    print(f"{i:2}. {unit}")

print(f"\nTotal: {len(units)} units")

print("\n" + "="*60)
print("INSTRUCTIONS:")
print("="*60)
print("1. Go to your Airtable 'Physical Inventory' table")
print("2. Click on the 'Category' field header -> Customize field type")
print("3. Add each category from the list above as an option")
print("4. Click on the 'Unit' field header -> Customize field type")
print("5. Add each unit from the list above as an option")
print("6. Then run: python import_inventory_to_airtable.py")
print("="*60)

"""
Check what columns exist in the Excel file
"""
import pandas as pd

EXCEL_FILE = "INVENTARIO MES OCTUBRE.xlsm"
SHEET_NAME = "Inventory_Sheet"

# Read the first few rows to see the structure
print("\n=== Reading Excel file structure ===")
print(f"File: {EXCEL_FILE}")
print(f"Sheet: {SHEET_NAME}\n")

# Read with header row (row 0)
df_with_header = pd.read_excel(EXCEL_FILE, sheet_name=SHEET_NAME, nrows=5)
print("First row (header row):")
print(df_with_header.columns.tolist())
print("\nFirst 3 data rows:")
print(df_with_header.head(3))

# Read skipping first row
df_skip_header = pd.read_excel(EXCEL_FILE, sheet_name=SHEET_NAME, skiprows=1, nrows=5)
print("\n\nWith skiprows=1:")
print("Column headers:", df_skip_header.columns.tolist())
print(f"Total columns: {len(df_skip_header.columns)}")
print("\nFirst 3 rows:")
print(df_skip_header.head(3))

# Check all columns
print("\n\nAll column names:")
for i, col in enumerate(df_skip_header.columns):
    print(f"  {i}: {col}")

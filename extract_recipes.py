import openpyxl
import csv
import os
from pathlib import Path

# Path to the Excel file
excel_file = r'C:\Users\danie\Documents\noe-operations\noe_recipes\Bar_recipes\bar.xlsm'
output_dir = r'C:\Users\danie\Documents\noe-operations\noe_recipes\Bar_recipes\extracted'

# Create output directory if it doesn't exist
os.makedirs(output_dir, exist_ok=True)

# Load the workbook
print("Loading workbook...")
wb = openpyxl.load_workbook(excel_file, data_only=True, keep_vba=False)

print(f"Found {len(wb.sheetnames)} sheets: {wb.sheetnames}")

# Process each sheet as a recipe
for sheet_name in wb.sheetnames:
    if sheet_name.startswith('_') or sheet_name.lower() in ['summary', 'index', 'template']:
        print(f"Skipping sheet: {sheet_name}")
        continue

    print(f"Processing sheet: {sheet_name}")
    sheet = wb[sheet_name]

    # Create output CSV file
    csv_filename = f"{sheet_name.replace(' ', '_').replace('/', '_')}.csv"
    csv_path = os.path.join(output_dir, csv_filename)

    # Write to CSV
    with open(csv_path, 'w', newline='', encoding='utf-8-sig') as csvfile:
        csv_writer = csv.writer(csvfile)

        # Read all rows from the sheet
        for row in sheet.iter_rows(values_only=True):
            # Convert None to empty string and write row
            cleaned_row = [str(cell) if cell is not None else '' for cell in row]
            csv_writer.writerow(cleaned_row)

    print(f"  Created: {csv_filename}")

print(f"\nExtraction complete! Files saved to: {output_dir}")

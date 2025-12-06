"""
Import Excel inventory data to Airtable
Reads INVENTARIO MES OCTUBRE.xlsm and uploads to Physical Inventory table
Only imports ingredients that already exist in the Ingredients table
"""
import pandas as pd
import os
import sys
import io
from datetime import datetime
from pyairtable import Api

# Fix encoding for Windows console
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Unit conversion constants
LB_TO_OZ = 16
GAL_TO_FL_OZ = 128
L_TO_FL_OZ = 33.814

# Configuration
EXCEL_FILE = "INVENTARIO MES OCTUBRE.xlsm"
SHEET_NAME = "Inventory_Sheet"
COUNT_DATE = "10/31/2024"  # October 2024 inventory (MM/DD/YYYY format for Airtable)

# Airtable credentials - get from environment or .env file
AIRTABLE_API_KEY = os.getenv('AIRTABLE_API_KEY') or os.getenv('VITE_AIRTABLE_API_KEY')
AIRTABLE_BASE_ID = os.getenv('AIRTABLE_BASE_ID') or os.getenv('VITE_AIRTABLE_BASE_ID')
TABLE_NAME = 'Physical Inventory'

def load_env_file():
    """Load environment variables from .env file"""
    env_paths = [
        'packages/client/.env',
        'packages/client/.env.local',
        '.env'
    ]

    for env_path in env_paths:
        if os.path.exists(env_path):
            print(f"Loading environment from: {env_path}")
            with open(env_path, 'r') as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith('#') and '=' in line:
                        key, value = line.split('=', 1)
                        key = key.strip()
                        value = value.strip().strip('"').strip("'")
                        if key in ['VITE_AIRTABLE_API_KEY', 'AIRTABLE_API_KEY']:
                            globals()['AIRTABLE_API_KEY'] = value
                        elif key in ['VITE_AIRTABLE_BASE_ID', 'AIRTABLE_BASE_ID']:
                            globals()['AIRTABLE_BASE_ID'] = value
            return True
    return False

def read_inventory_excel():
    """Read and parse the Excel inventory file"""
    print(f"\n=== Reading Excel file: {EXCEL_FILE} ===")

    # Read the Inventory_Sheet tab, skipping the header row
    df = pd.read_excel(EXCEL_FILE, sheet_name=SHEET_NAME, skiprows=1)

    # Check what columns we have
    actual_columns = df.columns.tolist()
    print(f"Found {len(actual_columns)} columns in Excel file")

    # Map columns - support both old format and new format with Bodega/Line
    if 'Bodega' in actual_columns and 'Line' in actual_columns:
        print("✓ Found Bodega and Line columns for storage/production tracking")
        # New format with storage locations
        column_mapping = {
            0: 'Ingredient',
            1: 'Category',
            2: 'Unit',
            3: 'Bodega',      # Storage Qty
            4: 'Line',        # Production Line Qty
            5: 'System_Total',
            6: 'Difference',
            7: 'Notes'
        }
    else:
        print("⚠️  Bodega/Line columns not found, using default format")
        # Old format - will initialize Bodega/Line to 0
        column_mapping = {
            0: 'Ingredient',
            1: 'Category',
            2: 'Unit',
            3: 'System_Total',
            4: 'Counted_Qty',
            5: 'Difference',
            6: 'Notes'
        }
        df['Bodega'] = 0  # Add missing columns
        df['Line'] = 0

    # Rename columns based on mapping
    if 'Bodega' in actual_columns:
        df.columns = [column_mapping.get(i, f'Col_{i}') for i in range(len(df.columns))]

    # Clean up the data
    df = df.dropna(subset=['Ingredient'])  # Remove rows without ingredient name
    df['Ingredient'] = df['Ingredient'].astype(str).str.strip()
    df['Category'] = df['Category'].fillna('Uncategorized').astype(str).str.strip()
    df['Unit'] = df['Unit'].fillna('EA').astype(str).str.strip()

    # Ensure Bodega and Line columns exist and are numeric
    if 'Bodega' not in df.columns:
        df['Bodega'] = 0
    if 'Line' not in df.columns:
        df['Line'] = 0

    df['Bodega'] = pd.to_numeric(df['Bodega'], errors='coerce').fillna(0)
    df['Line'] = pd.to_numeric(df['Line'], errors='coerce').fillna(0)

    print(f"Loaded {len(df)} inventory items")
    print(f"Categories: {df['Category'].nunique()}")
    items_with_bodega = (df['Bodega'] > 0).sum()
    items_with_line = (df['Line'] > 0).sum()
    print(f"Items with Bodega count: {items_with_bodega}")
    print(f"Items with Line count: {items_with_line}")

    return df

def get_master_ingredients(api, base_id):
    """Fetch all ingredients from the Ingredients table"""
    print("\n=== Fetching master ingredients from Airtable ===")

    table = api.table(base_id, 'Ingredients')
    all_ingredients = table.all()

    # Create lookup dictionary by ingredient name
    ingredient_lookup = {}
    for ingredient in all_ingredients:
        name = ingredient['fields'].get('Ingredient Name', '').strip()
        unit = ingredient['fields'].get('Unit', '').strip()
        if name:
            ingredient_lookup[name.lower()] = {
                'id': ingredient['id'],
                'name': name,
                'unit': unit
            }

    print(f"Found {len(ingredient_lookup)} master ingredients")
    return ingredient_lookup

def create_airtable_records(df, ingredient_lookup):
    """Convert DataFrame to Airtable records - only for ingredients that exist in Ingredients table"""
    records = []
    skipped = []

    for _, row in df.iterrows():
        # Get clean values
        ingredient_name = str(row['Ingredient']).strip()

        # Skip if ingredient name is empty
        if not ingredient_name or ingredient_name.lower() == 'nan':
            continue

        # Check if ingredient exists in master Ingredients table
        ingredient_key = ingredient_name.lower()
        if ingredient_key not in ingredient_lookup:
            skipped.append(ingredient_name)
            continue

        # Get the master ingredient reference
        master_ingredient = ingredient_lookup[ingredient_key]

        # Get Bodega and Line quantities from Excel
        bodega_qty = float(row.get('Bodega', 0)) if pd.notna(row.get('Bodega', 0)) else 0
        line_qty = float(row.get('Line', 0)) if pd.notna(row.get('Line', 0)) else 0

        # Determine status based on whether item was counted
        has_count = bodega_qty > 0 or line_qty > 0
        status = 'Counted' if has_count else 'Pending Count'

        record = {
            'Ingredient': [master_ingredient['id']],  # Link to Ingredients table record
            'Count Date': COUNT_DATE,
            'Status': status,
            'Storage Qty': bodega_qty,  # From Bodega column in Excel
            'Production Line Qty': line_qty  # From Line column in Excel
        }

        # The Ingredient Name, Category, and Unit will be populated automatically
        # via lookup fields once the Ingredient link is created

        # Add notes if they exist
        if pd.notna(row['Notes']) and str(row['Notes']).strip():
            record['Notes'] = str(row['Notes']).strip()

        records.append(record)

    if skipped:
        print(f"\n⚠️ Skipped {len(skipped)} ingredients not found in Ingredients table:")
        for name in skipped[:10]:  # Show first 10
            print(f"   - {name}")
        if len(skipped) > 10:
            print(f"   ... and {len(skipped) - 10} more")

    return records

def upload_to_airtable(records):
    """Upload records to Airtable in batches"""
    global AIRTABLE_API_KEY, AIRTABLE_BASE_ID

    # Try to load from .env file if not in environment
    if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
        load_env_file()

    if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
        print("\nERROR: Airtable credentials not found!")
        print("Please set AIRTABLE_API_KEY and AIRTABLE_BASE_ID in your .env file")
        print("\nExample .env file:")
        print("VITE_AIRTABLE_API_KEY=your_personal_access_token")
        print("VITE_AIRTABLE_BASE_ID=your_base_id")
        return False

    print(f"\n=== Uploading to Airtable ===")
    print(f"Base ID: {AIRTABLE_BASE_ID[:10]}...")
    print(f"Table: {TABLE_NAME}")
    print(f"Records to upload: {len(records)}")

    try:
        # Initialize Airtable API
        api = Api(AIRTABLE_API_KEY)
        table = api.table(AIRTABLE_BASE_ID, TABLE_NAME)

        # Check if table exists by trying to get records
        try:
            table.first()
        except Exception as e:
            if '404' in str(e) or 'NOT_FOUND' in str(e):
                print(f"\nERROR: Table '{TABLE_NAME}' not found in Airtable base!")
                print("Please create the 'Physical Inventory' table first.")
                print("See INVENTORY_AIRTABLE_SETUP.md for instructions.")
                return False
            raise

        # Upload in batches (Airtable limit is 10 records per batch)
        batch_size = 10
        total_created = 0

        for i in range(0, len(records), batch_size):
            batch = records[i:i + batch_size]
            batch_num = (i // batch_size) + 1
            total_batches = (len(records) + batch_size - 1) // batch_size

            print(f"Uploading batch {batch_num}/{total_batches}...", end=' ')

            # Create records
            created = table.batch_create(batch)
            total_created += len(created)

            print(f"OK ({len(created)} records)")

        print(f"\nSUCCESS! Uploaded {total_created} inventory records to Airtable")
        return True

    except Exception as e:
        print(f"\nERROR uploading to Airtable: {e}")
        import traceback
        traceback.print_exc()
        return False

def main():
    """Main execution"""
    print("="*60)
    print("INVENTORY IMPORT TO AIRTABLE")
    print("="*60)

    # Load environment variables first
    global AIRTABLE_API_KEY, AIRTABLE_BASE_ID
    if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
        load_env_file()

    if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
        print("\nERROR: Airtable credentials not found!")
        print("Please set AIRTABLE_API_KEY and AIRTABLE_BASE_ID in your .env file")
        return

    # Initialize API
    api = Api(AIRTABLE_API_KEY)

    # Step 1: Fetch master ingredients from Airtable
    ingredient_lookup = get_master_ingredients(api, AIRTABLE_BASE_ID)

    # Step 2: Read Excel file
    df = read_inventory_excel()

    # Step 3: Create Airtable records (only for ingredients that exist)
    print("\n=== Preparing records ===")
    records = create_airtable_records(df, ingredient_lookup)

    # Show preview
    print(f"\nSample records (first 3):")
    for i, record in enumerate(records[:3], 1):
        # Find the ingredient name from the linked ID
        ingredient_id = record.get('Ingredient', [None])[0]
        ingredient_name = "Unknown"
        if ingredient_id:
            for key, val in ingredient_lookup.items():
                if val['id'] == ingredient_id:
                    ingredient_name = val['name']
                    break

        print(f"\n{i}. {ingredient_name}")
        for key, value in record.items():
            if key == 'Ingredient':
                print(f"   {key}: Linked to {ingredient_name}")
            else:
                print(f"   {key}: {value}")

    # Step 4: Confirm upload
    print(f"\n\nReady to upload {len(records)} records to Airtable")
    print(f"Table: {TABLE_NAME}")
    print(f"Count Date: {COUNT_DATE}")

    response = input("\nProceed with upload? (yes/no): ").lower().strip()

    if response in ['yes', 'y']:
        success = upload_to_airtable(records)

        if success:
            print("\n" + "="*60)
            print("IMPORT COMPLETE!")
            print("="*60)
            print("\nNext steps:")
            print("1. View your inventory in Airtable")
            print("2. Start the app: bun dev")
            print("3. Navigate to: http://localhost:3000/inventory")
        else:
            print("\nImport failed. Please check the error messages above.")
    else:
        print("\nImport cancelled.")

if __name__ == "__main__":
    main()

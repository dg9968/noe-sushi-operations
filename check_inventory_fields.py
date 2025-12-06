"""
Quick script to check what fields exist in Physical Inventory table
"""
import os
from pyairtable import Api

# Load environment
def load_env_file():
    env_paths = ['packages/client/.env', 'packages/client/.env.local', '.env']
    env_vars = {}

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
                        env_vars[key] = value
            break

    return env_vars

env_vars = load_env_file()
AIRTABLE_API_KEY = env_vars.get('VITE_AIRTABLE_API_KEY') or env_vars.get('AIRTABLE_API_KEY')
AIRTABLE_BASE_ID = env_vars.get('VITE_AIRTABLE_BASE_ID') or env_vars.get('AIRTABLE_BASE_ID')

if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
    print("ERROR: Airtable credentials not found!")
    exit(1)

# Initialize API
api = Api(AIRTABLE_API_KEY)
table = api.table(AIRTABLE_BASE_ID, 'Physical Inventory')

# Get first record to see field structure
records = table.first()

if records:
    print("\n=== Physical Inventory Table Fields ===")
    print(f"\nRecord ID: {records['id']}")
    print(f"\nFields in the table:")
    for field_name in records['fields'].keys():
        field_value = records['fields'][field_name]
        field_type = type(field_value).__name__
        print(f"  - {field_name} ({field_type})")
        if field_type == 'list' and len(field_value) > 0:
            print(f"    -> Links to: {field_value}")
else:
    print("\nNo records found in Physical Inventory table")
    print("\nTrying to list all tables...")

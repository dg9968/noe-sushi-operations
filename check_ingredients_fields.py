"""
Quick script to check Ingredients table structure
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
table = api.table(AIRTABLE_BASE_ID, 'Ingredients')

# Get first few records to see field structure
records = table.all(max_records=3)

if records:
    print("\n=== Ingredients Table Structure ===")
    print(f"\nShowing first record:")
    print(f"Record ID: {records[0]['id']}")
    print(f"\nAll fields:")
    for field_name in records[0]['fields'].keys():
        field_value = records[0]['fields'][field_name]
        field_type = type(field_value).__name__
        print(f"  - {field_name} ({field_type}): {field_value}")

    # Check unique values for Restaurant Physical Area
    print("\n=== Unique Restaurant Physical Areas ===")
    areas = set()
    all_records = table.all()
    for record in all_records:
        if 'Restaurant Physical Area' in record['fields']:
            area = record['fields']['Restaurant Physical Area']
            if isinstance(area, list):
                areas.update(area)
            elif area:
                areas.add(area)

    print(f"Found {len(areas)} unique areas:")
    for area in sorted(areas):
        # Count how many ingredients in each area
        count = sum(1 for r in all_records if r['fields'].get('Restaurant Physical Area') == area)
        print(f"  - {area} ({count} ingredients)")
else:
    print("\nNo records found in Ingredients table")

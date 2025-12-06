import csv
import os
from typing import List, Dict, Any
from airtable import Airtable
from dotenv import load_dotenv

# Load environment variables
load_dotenv(dotenv_path=r'C:\Users\danie\Documents\noe-operations\packages\server\.env')

# Configuration
AIRTABLE_API_KEY = os.getenv('AIRTABLE_API_KEY')
AIRTABLE_BASE_ID = os.getenv('AIRTABLE_BASE_ID')
INGREDIENTS_TABLE = 'Ingredients'

CSV_FILE = r"C:\Users\danie\Documents\noe-operations\noe_recipes\Bar_recipes\extracted\Cazadores_Margarita.csv"

def parse_ingredients_from_csv(csv_path: str) -> List[Dict[str, Any]]:
    """Parse ingredients from CSV file"""

    with open(csv_path, 'r', encoding='utf-8-sig') as f:
        reader = csv.reader(f)
        rows = list(reader)

    ingredients = []

    # Parse ingredients (rows 9-14 based on the structure)
    for i in range(8, len(rows)):
        row = rows[i]

        # Stop when we hit the summary section
        if len(row) > 6 and 'TOTAL INGREDIENT COST' in str(row[6]):
            break

        # Parse ingredient row if it has data
        if len(row) > 9 and row[0] and row[0].strip():
            try:
                qty = float(row[0]) if row[0] else 0
                unit = row[1] if len(row) > 1 else 'oz'
                ingredient_name = row[4] if len(row) > 4 else ''
                # Calculate unit cost from total cost and quantity
                total_cost = float(row[9]) if len(row) > 9 and row[9] else 0
                unit_cost = total_cost / qty if qty > 0 else 0

                if ingredient_name and ingredient_name.strip():
                    ingredients.append({
                        'name': ingredient_name.strip(),
                        'unit': unit,
                        'unit_cost': unit_cost
                    })

            except (ValueError, IndexError) as e:
                continue

    return ingredients


def check_ingredient_exists(airtable: Airtable, ingredient_name: str) -> bool:
    """Check if an ingredient already exists in Airtable"""
    try:
        formula = f"{{Ingredient Name}} = '{ingredient_name}'"
        records = airtable.get_all(formula=formula)
        return len(records) > 0
    except Exception as e:
        print(f"Error checking ingredient {ingredient_name}: {e}")
        return False


def add_ingredient_to_airtable(airtable: Airtable, ingredient: Dict[str, Any]) -> bool:
    """Add a single ingredient to Airtable"""
    try:
        # Check if ingredient already exists
        if check_ingredient_exists(airtable, ingredient['name']):
            print(f"  SKIPPED: {ingredient['name']} (already exists)")
            return False

        # Create the ingredient record
        record = airtable.insert({
            'Ingredient Name': ingredient['name'],
            'Unit Cost': ingredient['unit_cost'],
            'From Odoo': False
        })

        print(f"  ADDED: {ingredient['name']} - ${ingredient['unit_cost']:.4f}/{ingredient['unit']}")
        return True

    except Exception as e:
        print(f"  ERROR: Failed to add {ingredient['name']}: {e}")
        return False


def main():
    print("="*60)
    print("ADD MISSING INGREDIENTS TO AIRTABLE")
    print("="*60)

    # Check environment variables
    if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
        print("\nERROR: Airtable credentials not found!")
        print("Please set AIRTABLE_API_KEY and AIRTABLE_BASE_ID in .env file")
        return

    print(f"\nUsing Airtable Base: {AIRTABLE_BASE_ID}")

    # Initialize Airtable
    airtable = Airtable(AIRTABLE_BASE_ID, INGREDIENTS_TABLE, AIRTABLE_API_KEY)

    # Parse ingredients from CSV
    print(f"\nParsing ingredients from: {CSV_FILE}")
    ingredients = parse_ingredients_from_csv(CSV_FILE)

    if not ingredients:
        print("ERROR: No ingredients found in CSV file")
        return

    print(f"\nFound {len(ingredients)} ingredients:")
    for ing in ingredients:
        print(f"  - {ing['name']}: ${ing['unit_cost']:.4f}/{ing['unit']}")

    # Add ingredients to Airtable
    print(f"\nAdding ingredients to Airtable...")
    added_count = 0
    skipped_count = 0

    for ingredient in ingredients:
        if add_ingredient_to_airtable(airtable, ingredient):
            added_count += 1
        else:
            skipped_count += 1

    # Summary
    print("\n" + "="*60)
    print(f"SUMMARY:")
    print(f"  Total ingredients: {len(ingredients)}")
    print(f"  Added: {added_count}")
    print(f"  Skipped: {skipped_count}")
    print("="*60)

    if added_count > 0:
        print("\nSUCCESS: Ingredients added to Airtable!")
        print("You can now re-run the recipe upload script.")
    else:
        print("\nNo new ingredients were added.")


if __name__ == '__main__':
    main()

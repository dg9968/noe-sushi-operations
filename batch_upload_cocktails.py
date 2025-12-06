import csv
import requests
import os
import glob
from typing import List, Dict, Any, Optional
from airtable import Airtable
from dotenv import load_dotenv
import time

# Load environment variables
load_dotenv(dotenv_path=r'C:\Users\danie\Documents\noe-operations\packages\server\.env')

# Configuration
API_URL = "http://localhost:5000/api"
EXTRACTED_DIR = r"C:\Users\danie\Documents\noe-operations\noe_recipes\Bar_recipes\extracted"
AIRTABLE_API_KEY = os.getenv('AIRTABLE_API_KEY')
AIRTABLE_BASE_ID = os.getenv('AIRTABLE_BASE_ID')
INGREDIENTS_TABLE = 'Ingredients'

# Exclude these files
EXCLUDE_FILES = ['Guides.csv', 'Ingredient_Database.csv', 'Cazadores_Margarita.csv']


def parse_csv_recipe(csv_path: str) -> tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Parse the CSV recipe format and extract recipe data"""

    with open(csv_path, 'r', encoding='utf-8-sig') as f:
        reader = csv.reader(f)
        rows = list(reader)

    recipe_data = {
        'name': '',
        'category': 'Bar',
        'servings': 1,
        'ingredients': [],
        'description': '',
        'qFactorPercentage': 15,
        'prepTime': 0,
        'cookTime': 0
    }

    # Try to find recipe name in various positions
    for i in range(min(10, len(rows))):
        for j in range(min(5, len(rows[i]))):
            cell = str(rows[i][j]).strip()
            if cell and len(cell) > 3 and cell.upper() != 'RECIPE NAME:' and not cell.startswith('MENU'):
                # This might be the recipe name
                if 'RECIPE NAME:' in str(rows[i]):
                    # Found recipe name row
                    for k in range(j, len(rows[i])):
                        if rows[i][k] and str(rows[i][k]).strip() and str(rows[i][k]).strip() != '-':
                            recipe_data['name'] = str(rows[i][k]).strip()
                            break
                    break
        if recipe_data['name']:
            break

    # If still no name, use filename
    if not recipe_data['name']:
        recipe_data['name'] = os.path.splitext(os.path.basename(csv_path))[0].replace('_', ' ')

    print(f"  Recipe Name: {recipe_data['name']}")

    # Parse ingredients - look for rows with quantity data
    ingredients_data = []
    for i in range(len(rows)):
        row = rows[i]

        # Stop when we hit the summary section
        if len(row) > 6 and 'TOTAL INGREDIENT COST' in str(row[6]):
            break

        # Parse ingredient row if it has data
        # Pattern: qty, unit, ..., ingredient_name, ..., cost
        if len(row) > 4 and row[0]:
            try:
                # Try to parse first column as quantity
                qty_str = str(row[0]).strip()
                if not qty_str or qty_str == '':
                    continue

                qty = float(qty_str)

                # Skip if quantity is 0 or negative
                if qty <= 0:
                    continue

                unit = str(row[1]).strip() if len(row) > 1 else 'oz'

                # Find ingredient name (usually column 4 or 5)
                ingredient_name = ''
                for col_idx in [4, 5, 3]:
                    if len(row) > col_idx and row[col_idx]:
                        name_candidate = str(row[col_idx]).strip()
                        if name_candidate and name_candidate != '' and len(name_candidate) > 1:
                            ingredient_name = name_candidate
                            break

                if not ingredient_name:
                    continue

                # Find cost (usually last columns with data)
                cost = 0
                for col_idx in range(len(row)-1, 4, -1):
                    if row[col_idx]:
                        try:
                            cost = float(str(row[col_idx]).strip())
                            if cost > 0:
                                break
                        except (ValueError, AttributeError):
                            continue

                # Calculate unit cost
                unit_cost = cost / qty if qty > 0 else 0

                ingredients_data.append({
                    'name': ingredient_name,
                    'quantity': qty,
                    'unit': unit,
                    'cost': cost,
                    'unit_cost': unit_cost
                })
                print(f"    - {ingredient_name}: {qty} {unit} @ ${cost:.4f}")

            except (ValueError, IndexError, TypeError) as e:
                continue

    return recipe_data, ingredients_data


def check_ingredient_exists(airtable: Airtable, ingredient_name: str) -> Optional[Dict[str, Any]]:
    """Check if an ingredient exists in Airtable and return it"""
    try:
        formula = f"{{Ingredient Name}} = '{ingredient_name}'"
        records = airtable.get_all(formula=formula)
        if len(records) > 0:
            return {
                'id': records[0]['id'],
                'name': records[0]['fields']['Ingredient Name'],
                'unitCost': records[0]['fields'].get('Unit Cost', 0)
            }
        return None
    except Exception as e:
        print(f"    ERROR checking ingredient {ingredient_name}: {e}")
        return None


def add_ingredient_to_airtable(airtable: Airtable, ingredient: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Add a single ingredient to Airtable"""
    try:
        # Check if ingredient already exists
        existing = check_ingredient_exists(airtable, ingredient['name'])
        if existing:
            print(f"    EXISTS: {ingredient['name']}")
            return existing

        # Create the ingredient record
        record = airtable.insert({
            'Ingredient Name': ingredient['name'],
            'Unit Cost': ingredient['unit_cost'],
            'From Odoo': False
        })

        print(f"    ADDED: {ingredient['name']} - ${ingredient['unit_cost']:.4f}/{ingredient['unit']}")

        return {
            'id': record['id'],
            'name': record['fields']['Ingredient Name'],
            'unitCost': record['fields'].get('Unit Cost', 0)
        }

    except Exception as e:
        print(f"    ERROR adding {ingredient['name']}: {e}")
        return None


def search_ingredient_api(ingredient_name: str) -> Optional[Dict[str, Any]]:
    """Search for an ingredient using the API"""
    try:
        response = requests.get(f"{API_URL}/recipes/ingredients/search", params={'q': ingredient_name})
        if response.status_code == 200:
            data = response.json()
            if data['success'] and len(data['data']) > 0:
                return data['data'][0]
        return None
    except Exception as e:
        print(f"    ERROR searching API for '{ingredient_name}': {e}")
        return None


def create_recipe(recipe_data: Dict[str, Any], matched_ingredients: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Create a recipe using the API"""

    if not matched_ingredients:
        print(f"    SKIP: No ingredients matched for {recipe_data['name']}")
        return None

    payload = {
        'name': recipe_data['name'],
        'category': recipe_data['category'],
        'servings': recipe_data['servings'],
        'ingredients': matched_ingredients,
        'description': recipe_data['description'],
        'qFactorPercentage': recipe_data['qFactorPercentage'],
        'prepTime': recipe_data['prepTime'],
        'cookTime': recipe_data['cookTime']
    }

    try:
        response = requests.post(f"{API_URL}/recipes", json=payload)

        if response.status_code == 201:
            print(f"    SUCCESS: Recipe created!")
            return response.json()
        elif response.status_code == 409:
            print(f"    EXISTS: Recipe already exists")
            return None
        else:
            print(f"    ERROR: Failed to create recipe. Status: {response.status_code}")
            print(f"    Response: {response.text}")
            return None
    except Exception as e:
        print(f"    ERROR creating recipe: {e}")
        return None


def process_recipe(csv_file: str, airtable: Airtable) -> Dict[str, Any]:
    """Process a single recipe file"""

    filename = os.path.basename(csv_file)
    print(f"\n{'='*60}")
    print(f"Processing: {filename}")
    print(f"{'='*60}")

    # Parse recipe
    recipe_data, ingredients_data = parse_csv_recipe(csv_file)

    if not recipe_data['name']:
        print(f"  ERROR: Could not parse recipe name")
        return {'success': False, 'error': 'No recipe name'}

    if not ingredients_data:
        print(f"  WARNING: No ingredients found")
        return {'success': False, 'error': 'No ingredients'}

    print(f"\n  Found {len(ingredients_data)} ingredients")

    # Add/match ingredients
    print(f"\n  Checking ingredients in Airtable...")
    matched_ingredients = []
    added_count = 0

    for ingredient in ingredients_data:
        # Try to find in Airtable or add it
        matched = add_ingredient_to_airtable(airtable, ingredient)

        if matched:
            matched_ingredients.append({
                'id': matched['id'],
                'name': matched['name'],
                'quantity': ingredient['quantity'],
                'unit': ingredient['unit'],
                'cost': matched['unitCost'],
                'totalCost': ingredient['quantity'] * matched['unitCost'],
                'isRecipe': False
            })
        else:
            print(f"    FAILED: Could not add/find {ingredient['name']}")

    # Clear cache to ensure fresh data
    try:
        requests.post(f"{API_URL}/recipes/clear-cache")
    except:
        pass

    # Small delay to let Airtable sync
    time.sleep(1)

    # Create recipe
    print(f"\n  Creating recipe with {len(matched_ingredients)}/{len(ingredients_data)} ingredients...")
    result = create_recipe(recipe_data, matched_ingredients)

    return {
        'success': result is not None,
        'name': recipe_data['name'],
        'ingredients_total': len(ingredients_data),
        'ingredients_matched': len(matched_ingredients)
    }


def main():
    print("="*60)
    print("BATCH UPLOAD COCKTAIL RECIPES")
    print("="*60)

    # Check environment variables
    if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
        print("\nERROR: Airtable credentials not found!")
        return

    # Initialize Airtable
    airtable = Airtable(AIRTABLE_BASE_ID, INGREDIENTS_TABLE, AIRTABLE_API_KEY)

    # Get all CSV files
    csv_files = glob.glob(os.path.join(EXTRACTED_DIR, "*.csv"))

    # Filter out excluded files
    csv_files = [f for f in csv_files if os.path.basename(f) not in EXCLUDE_FILES]

    print(f"\nFound {len(csv_files)} recipe files to process")

    # Process each recipe
    results = []
    for csv_file in csv_files:
        result = process_recipe(csv_file, airtable)
        results.append(result)

    # Summary
    print("\n" + "="*60)
    print("SUMMARY")
    print("="*60)

    success_count = sum(1 for r in results if r['success'])
    failed_count = len(results) - success_count

    print(f"\nTotal recipes processed: {len(results)}")
    print(f"Successfully uploaded: {success_count}")
    print(f"Failed: {failed_count}")

    if failed_count > 0:
        print("\nFailed recipes:")
        for r in results:
            if not r['success']:
                print(f"  - {r.get('name', 'Unknown')}: {r.get('error', 'Unknown error')}")

    print("\n" + "="*60)
    print("COMPLETE!")
    print("="*60)


if __name__ == '__main__':
    main()

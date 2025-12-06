import csv
import requests
import json
from typing import List, Dict, Any, Optional

# Configuration
API_URL = "http://localhost:5000/api"  # Change to your server URL
CSV_FILE = r"C:\Users\danie\Documents\noe-operations\noe_recipes\Bar_recipes\extracted\Cazadores_Margarita.csv"

def parse_csv_recipe(csv_path: str) -> Dict[str, Any]:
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

    # Parse recipe name (row 5, column 2)
    if len(rows) > 4:
        recipe_name = rows[4][2] if len(rows[4]) > 2 else ''
        recipe_data['name'] = recipe_name.strip()

    print(f"Recipe Name: {recipe_data['name']}")

    # Parse ingredients (rows 9-14 based on the structure)
    ingredients_data = []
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
                cost = float(row[9]) if len(row) > 9 and row[9] else 0

                if ingredient_name and ingredient_name.strip():
                    ingredients_data.append({
                        'name': ingredient_name.strip(),
                        'quantity': qty,
                        'unit': unit,
                        'cost': cost
                    })
                    print(f"  - {ingredient_name}: {qty} {unit} @ ${cost}")
            except (ValueError, IndexError) as e:
                print(f"WARNING: Skipping row {i}: {e}")
                continue

    # Parse Q Factor (row 24, column 9)
    try:
        for i, row in enumerate(rows):
            if len(row) > 6 and '15% Q FACTOR' in str(row[6]):
                q_factor_value = float(row[9]) if len(row) > 9 and row[9] else 0
                # Convert Q factor amount to percentage (assuming 15%)
                recipe_data['qFactorPercentage'] = 15
                print(f"Q Factor: 15%")
                break
    except (ValueError, IndexError):
        pass

    return recipe_data, ingredients_data


def search_ingredient(ingredient_name: str) -> Optional[Dict[str, Any]]:
    """Search for an ingredient in the recipe manager"""
    try:
        response = requests.get(f"{API_URL}/recipes/ingredients/search", params={'q': ingredient_name})
        if response.status_code == 200:
            data = response.json()
            if data['success'] and len(data['data']) > 0:
                # Return the first match
                return data['data'][0]
        return None
    except Exception as e:
        print(f"ERROR: Error searching for ingredient '{ingredient_name}': {e}")
        return None


def create_recipe(recipe_data: Dict[str, Any], ingredients_data: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Create a recipe in the recipe manager"""

    # First, we need to match ingredients with existing ingredients in the system
    matched_ingredients = []

    print("\nSearching for ingredients in the system...")
    for ingredient in ingredients_data:
        matched = search_ingredient(ingredient['name'])
        if matched:
            print(f"FOUND: {ingredient['name']} -> {matched['name']} (ID: {matched['id']})")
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
            print(f"NOT FOUND: {ingredient['name']} - Skipping (ingredient needs to be added to system first)")

    if not matched_ingredients:
        print("\nERROR: No ingredients matched. Recipe cannot be created.")
        print("TIP: Add the ingredients to the system first, then try uploading the recipe again.")
        return None

    # Prepare recipe payload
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

    print(f"\nCreating recipe: {recipe_data['name']}")
    print(f"   Ingredients: {len(matched_ingredients)}/{len(ingredients_data)} matched")

    try:
        response = requests.post(f"{API_URL}/recipes", json=payload)

        if response.status_code == 201:
            print("SUCCESS: Recipe created successfully!")
            return response.json()
        elif response.status_code == 409:
            print(f"WARNING: Recipe already exists: {recipe_data['name']}")
            return response.json()
        else:
            print(f"ERROR: Failed to create recipe. Status: {response.status_code}")
            print(f"   Response: {response.text}")
            return None
    except Exception as e:
        print(f"ERROR: Error creating recipe: {e}")
        return None


def main():
    print("="*60)
    print("CAZADORES MARGARITA RECIPE UPLOAD")
    print("="*60)

    # Parse CSV
    print("\nParsing CSV file...")
    recipe_data, ingredients_data = parse_csv_recipe(CSV_FILE)

    if not recipe_data['name']:
        print("ERROR: Failed to parse recipe name from CSV")
        return

    print(f"\nParsed recipe: {recipe_data['name']}")
    print(f"   Found {len(ingredients_data)} ingredients")

    # Create recipe
    result = create_recipe(recipe_data, ingredients_data)

    if result and result.get('success'):
        print("\n" + "="*60)
        print("SUCCESS! Recipe uploaded to recipe manager")
        print("="*60)
        if 'data' in result:
            recipe = result['data']
            print(f"Recipe ID: {recipe.get('id', 'N/A')}")
            print(f"Name: {recipe.get('name', 'N/A')}")
            print(f"Category: {recipe.get('category', 'N/A')}")
            print(f"Ingredients: {len(recipe.get('ingredients', []))}")
    else:
        print("\n" + "="*60)
        print("ERROR: Failed to upload recipe")
        print("="*60)


if __name__ == '__main__':
    main()

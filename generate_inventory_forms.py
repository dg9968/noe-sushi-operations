"""
Generate Physical Inventory Word Forms by Restaurant Physical Area

This script fetches ingredients from Airtable and creates separate Word documents
for each physical area in the restaurant (Bar, Freezer, Walk-in Fridge, etc.)

Usage:
    python generate_inventory_forms.py

Output:
    Creates Word documents in ./inventory_forms/ directory, one per area
"""

import os
from collections import defaultdict
from pyairtable import Api
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls

def load_env_file():
    """Load environment variables from .env files"""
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

def add_header_with_logo(doc, area_name, page_num=1):
    """Add header with logo, title, and page number"""
    # Try to find logo
    logo_path = None
    possible_paths = [
        'packages/client/public/logo.png',
        'noe_recipes/logo.png',
        'packages/client/build/logo.png'
    ]
    for path in possible_paths:
        if os.path.exists(path):
            logo_path = path
            break

    # Header with logo and page number
    header_table = doc.add_table(rows=1, cols=3)
    header_cells = header_table.rows[0].cells

    # Logo (left)
    if logo_path:
        logo_para = header_cells[0].paragraphs[0]
        logo_run = logo_para.add_run()
        logo_run.add_picture(logo_path, width=Inches(0.6))

    # Title (center)
    title_para = header_cells[1].paragraphs[0]
    title_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_run = title_para.add_run('PHYSICAL INVENTORY COUNT SHEET')
    title_run.bold = True
    title_run.font.size = Pt(14)

    # Page number (right)
    page_para = header_cells[2].paragraphs[0]
    page_para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    page_run = page_para.add_run(f'Page {page_num}')
    page_run.font.size = Pt(10)

    # Location
    location = doc.add_paragraph()
    location.alignment = WD_ALIGN_PARAGRAPH.CENTER
    location_run = location.add_run(f'Location: {area_name}')
    location_run.bold = True
    location_run.font.size = Pt(12)

    # Date and Counter info
    info = doc.add_paragraph()
    info.add_run('Date: _____________________     ')
    info.add_run('Counted by: _____________________')

    doc.add_paragraph()  # Blank line

def create_inventory_document(area_name, ingredients):
    """Create a Word document for a specific physical area"""
    doc = Document()

    # Set narrow margins
    sections = doc.sections
    for section in sections:
        section.top_margin = Inches(0.5)
        section.bottom_margin = Inches(0.5)
        section.left_margin = Inches(0.5)
        section.right_margin = Inches(0.5)

    # Add first page header with logo
    current_page = 1
    add_header_with_logo(doc, area_name, current_page)

    # Create table
    # Columns: # | Ingredient Name | Category | Unit | Storage | Line | Total
    table = doc.add_table(rows=1, cols=7)
    table.style = 'Light Grid Accent 1'

    # Header row
    header_cells = table.rows[0].cells
    headers = ['#', 'Ingredient Name', 'Category', 'Unit', 'Storage', 'Line', 'Total']

    for i, header in enumerate(headers):
        cell = header_cells[i]
        cell.text = header
        # Make header bold and centered
        for paragraph in cell.paragraphs:
            for run in paragraph.runs:
                run.font.bold = True
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER

    # Set column widths
    # Total width is about 6 inches (with 0.5 inch margins on letter size)
    widths = [Inches(0.4), Inches(2.0), Inches(0.9), Inches(0.5), Inches(0.7), Inches(0.7), Inches(0.7)]
    for i, width in enumerate(widths):
        header_cells[i].width = width

    # Sort ingredients by category, then by name
    sorted_ingredients = sorted(ingredients, key=lambda x: (x['category'], x['name']))

    # Add data rows grouped by category
    current_category = None
    idx = 1
    row_count = 0  # Track rows per page to add headers
    rows_per_page = 35  # Approximate rows that fit on a page

    for ingredient in sorted_ingredients:
        # Start new page with new table after rows_per_page rows
        if row_count > 0 and row_count % rows_per_page == 0:
            # Add page break
            doc.add_page_break()

            # Add header for new page
            current_page += 1
            add_header_with_logo(doc, area_name, current_page)

            # Create new table with header
            table = doc.add_table(rows=1, cols=7)
            table.style = 'Light Grid Accent 1'

            # Add header row
            header_cells = table.rows[0].cells
            for i, header in enumerate(headers):
                header_cells[i].text = header
                header_cells[i].width = widths[i]
                # Make header bold and centered
                for paragraph in header_cells[i].paragraphs:
                    for run in paragraph.runs:
                        run.font.bold = True
                    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER

            row_count = 0  # Reset row count for new page

        # Add a category separator row if category changes
        if ingredient['category'] != current_category:
            current_category = ingredient['category']
            # Add a category header row
            category_row_cells = table.add_row().cells
            # Merge cells for category header
            category_row_cells[0].text = ''
            category_row_cells[1].text = f"=== {current_category} ==="
            category_row_cells[2].text = ''
            category_row_cells[3].text = ''
            category_row_cells[4].text = ''
            category_row_cells[5].text = ''
            category_row_cells[6].text = ''
            # Make category header bold
            for paragraph in category_row_cells[1].paragraphs:
                for run in paragraph.runs:
                    run.font.bold = True
            # Shade the category row
            shading_elm = parse_xml(r'<w:shd {} w:fill="D9D9D9"/>'.format(nsdecls('w')))
            category_row_cells[1]._element.get_or_add_tcPr().append(shading_elm)
            row_count += 1

        row_cells = table.add_row().cells
        row_cells[0].text = str(idx)
        row_cells[1].text = ingredient['name']
        row_cells[2].text = ingredient['category']
        row_cells[3].text = ingredient['unit']
        row_cells[4].text = ''  # Empty for storage
        row_cells[5].text = ''  # Empty for line
        row_cells[6].text = ''  # Empty for total

        # Center align some columns
        row_cells[0].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
        row_cells[3].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER

        idx += 1
        row_count += 1

    # Footer
    doc.add_paragraph()
    footer = doc.add_paragraph()
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    footer_run = footer.add_run(f'Total Items: {len(sorted_ingredients)}')
    footer_run.font.size = Pt(10)

    return doc

def main():
    print("\n" + "="*60)
    print("  Physical Inventory Forms Generator")
    print("="*60 + "\n")

    # Load environment
    env_vars = load_env_file()
    AIRTABLE_API_KEY = env_vars.get('VITE_AIRTABLE_API_KEY') or env_vars.get('AIRTABLE_API_KEY')
    AIRTABLE_BASE_ID = env_vars.get('VITE_AIRTABLE_BASE_ID') or env_vars.get('AIRTABLE_BASE_ID')

    if not AIRTABLE_API_KEY or not AIRTABLE_BASE_ID:
        print("ERROR: Airtable credentials not found!")
        print("   Please ensure AIRTABLE_API_KEY and AIRTABLE_BASE_ID are set")
        return

    # Initialize Airtable
    print("Connecting to Airtable...")
    api = Api(AIRTABLE_API_KEY)
    table = api.table(AIRTABLE_BASE_ID, 'Ingredients')

    # Fetch all ingredients
    print("Fetching ingredients...")
    records = table.all()
    print(f"Found {len(records)} total ingredients\n")

    # Group by Restaurant Physical Area
    ingredients_by_area = defaultdict(list)

    for record in records:
        fields = record['fields']
        name = fields.get('Ingredient Name', '').strip()
        area = fields.get('Restaurant Physical Area', 'Unassigned').strip()
        unit = fields.get('Unit', 'EA')

        # Handle category (can be array or string)
        category = fields.get('Category', 'Uncategorized')
        if isinstance(category, list):
            category = category[0] if category else 'Uncategorized'

        if not name:
            continue

        ingredients_by_area[area].append({
            'name': name,
            'category': category,
            'unit': unit
        })

    print(f"Found ingredients in {len(ingredients_by_area)} different areas:\n")
    for area, items in sorted(ingredients_by_area.items()):
        print(f"   - {area}: {len(items)} items")

    # Create output directory
    output_dir = 'inventory_forms'
    if not os.path.exists(output_dir):
        os.makedirs(output_dir)
        print(f"\nCreated output directory: {output_dir}")

    # Generate Word documents
    print(f"\nGenerating Word documents...")
    print("-" * 60)

    for area, ingredients in sorted(ingredients_by_area.items()):
        filename = f"{area.replace(' ', '_').replace('/', '_')}_Inventory.docx"
        filepath = os.path.join(output_dir, filename)

        doc = create_inventory_document(area, ingredients)
        doc.save(filepath)

        print(f"[OK] {area:<30} -> {filename}")

    print("-" * 60)
    print(f"\nSuccess! Generated {len(ingredients_by_area)} inventory forms")
    print(f"Files saved to: ./{output_dir}/\n")
    print("Next steps:")
    print("  1. Open the Word documents in the inventory_forms folder")
    print("  2. Print them out for your physical inventory count")
    print("  3. Use them to record counts during inventory")
    print()

if __name__ == '__main__':
    main()

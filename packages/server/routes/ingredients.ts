import express, { Request, Response } from "express";
import Airtable from "airtable";

const router = express.Router();

const base = Airtable.base(process.env.AIRTABLE_BASE_ID!);
const ingredientsTable = base(
  process.env.AIRTABLE_INGREDIENTS_TABLE || "Ingredients"
);

// UOM Conversion reference data
const UOM_CONVERSIONS: { [key: string]: number } = {
  // Weight conversions
  "oz → lb": 16,
  "oz → kg": 35.274,
  "g → kg": 1000,
  "g → lb": 453.592,
  "lb → kg": 2.20462,

  // Volume conversions
  "fl oz → L": 33.814,
  "fl oz → gal": 128,
  "fl oz → qt": 32,
  "ml → L": 1000,
  "ml → gal": 3785.41,
  "L → gal": 3.78541,

  // Package conversions
  "each → Case of 6": 6,
  "each → Case of 12": 12,
  "each → Case of 24": 24,
  "each → Pack of 6": 6,
  "each → Pack of 12": 12,
  "each → Pack of 20": 20,
  "each → Case 2 bags of 5lb": 160,
  "EA → Case of 6": 6,
  "EA → Case of 12": 12,
  "EA → Case of 24": 24,

  // Same unit
  "lb → lb": 1,
  "kg → kg": 1,
  "L → L": 1,
  "gal → gal": 1,
  "oz → oz": 1,
  "g → g": 1,
  "ml → ml": 1,
  "fl oz → fl oz": 1,
  "each → each": 1,
  "EA → EA": 1,
};

// Get all ingredients with pagination and search
router.get("/", async (req: Request, res: Response) => {
  try {
    const { search, category, limit = "100" } = req.query;

    let filterFormula = "";
    const filters: string[] = [];

    if (search && typeof search === "string") {
      filters.push(`SEARCH(LOWER("${search}"), LOWER({Ingredient Name}))`);
    }

    if (category && typeof category === "string") {
      filters.push(`{Category} = "${category}"`);
    }

    if (filters.length > 0) {
      filterFormula =
        filters.length === 1 ? filters[0] : `AND(${filters.join(", ")})`;
    }

    const selectOptions: any = {
      maxRecords: parseInt(limit as string),
      sort: [{ field: "Ingredient Name", direction: "asc" }],
    };

    if (filterFormula) {
      selectOptions.filterByFormula = filterFormula;
    }

    const records = await ingredientsTable.select(selectOptions).all();

    const ingredients = records.map((record) => ({
      id: record.id,
      name: record.get("Ingredient Name"),
      category: record.get("Category"),
      unit: record.get("Unit"),
      purchaseUnit: record.get("Purchase Unit"),
      contains: record.get("Contains Formula"),
      unitCost: record.get("Unit Cost"),
      supplier: record.get("Supplier"),
      notes: record.get("Notes"),
      fromOdoo: record.get("From Odoo"),
      odooProductName: record.get("Odoo Product Name"),
      restaurantPhysicalArea: record.get("Restaurant Physical Area"),
    }));

    res.json({
      success: true,
      data: ingredients,
      count: ingredients.length,
    });
  } catch (error: any) {
    console.error("Error fetching ingredients:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch ingredients",
      message: error.message,
    });
  }
});

// Get single ingredient by ID
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const record = await ingredientsTable.find(id);

    const ingredient = {
      id: record.id,
      name: record.get("Ingredient Name"),
      category: record.get("Category"),
      unit: record.get("Unit"),
      purchaseUnit: record.get("Purchase Unit"),
      contains: record.get("Contains Formula"),
      unitCost: record.get("Unit Cost"),
      supplier: record.get("Supplier"),
      notes: record.get("Notes"),
      fromOdoo: record.get("From Odoo"),
      odooProductName: record.get("Odoo Product Name"),
      restaurantPhysicalArea: record.get("Restaurant Physical Area"),
    };

    // Calculate conversion info
    const conversionKey = `${ingredient.unit} → ${ingredient.purchaseUnit}`;
    const expectedContains = UOM_CONVERSIONS[conversionKey];
    const hasValidConversion = expectedContains !== undefined;
    const conversionMatches =
      hasValidConversion &&
      Math.abs((ingredient.contains as number) - expectedContains) < 0.01;

    // Fetch recipes that use this ingredient via Recipe Ingredients junction table
    const recipeIngredientsTable = base("Recipe Ingredients");
    const recipesTable = base(process.env.AIRTABLE_RECIPES_TABLE || "Recipes");
    let usedInRecipes: any[] = [];

    try {
      // First, find all Recipe Ingredients records that reference this ingredient
      const recipeIngredientRecords = await recipeIngredientsTable
        .select({
          filterByFormula: `{Ingredient} = "${ingredient.name}"`,
          fields: ["Recipe", "Ingredient"],
        })
        .all();

      // Extract unique recipe IDs
      const recipeIds = new Set<string>();
      recipeIngredientRecords.forEach((record) => {
        const recipeField = record.get("Recipe");
        if (Array.isArray(recipeField) && recipeField.length > 0) {
          recipeIds.add(recipeField[0]);
        }
      });

      // Fetch recipe details for each recipe ID
      if (recipeIds.size > 0) {
        const recipeIdArray = Array.from(recipeIds);
        const recipeRecords = await recipesTable
          .select({
            filterByFormula: `OR(${recipeIdArray
              .map((id) => `RECORD_ID() = "${id}"`)
              .join(", ")})`,
            fields: ["Name", "Category"],
          })
          .all();

        usedInRecipes = recipeRecords.map((r) => ({
          id: r.id,
          name: r.get("Name"),
          category: r.get("Category"),
        }));
      }
    } catch (error) {
      console.error("Error fetching recipes for ingredient:", error);
      // Don't fail the whole request if recipes fetch fails
    }

    res.json({
      success: true,
      data: {
        ...ingredient,
        conversionInfo: {
          conversionKey,
          expectedContains,
          actualContains: ingredient.contains,
          hasValidConversion,
          conversionMatches,
          warning:
            hasValidConversion && !conversionMatches
              ? `Expected ${expectedContains}, but found ${ingredient.contains}`
              : null,
        },
        usedInRecipes,
      },
    });
  } catch (error: any) {
    console.error("Error fetching ingredient:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch ingredient",
      message: error.message,
    });
  }
});

// Create new ingredient
router.post("/", async (req: Request, res: Response) => {
  try {
    const {
      name,
      category,
      unit,
      purchaseUnit,
      contains,
      unitCost,
      supplier,
      notes,
      restaurantPhysicalArea,
    } = req.body;

    // Validation
    if (!name || !unit) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields",
        message: "Ingredient Name and Unit are required",
      });
    }

    // Check if ingredient already exists
    const existing = await ingredientsTable
      .select({
        filterByFormula: `{Ingredient Name} = "${name}"`,
        maxRecords: 1,
      })
      .firstPage();

    if (existing.length > 0) {
      return res.status(400).json({
        success: false,
        error: "Ingredient already exists",
        message: `An ingredient named "${name}" already exists`,
      });
    }

    const fields: any = {
      "Ingredient Name": name,
      Unit: unit,
    };

    if (category) fields["Category"] = [category];
    if (purchaseUnit) fields["Purchase Unit"] = purchaseUnit;
    // Note: Contains Formula is auto-calculated by Airtable formula, not written directly
    if (unitCost) fields["Unit Cost"] = unitCost;
    if (supplier) fields["Supplier"] = supplier;
    if (notes) fields["Notes"] = notes;
    if (restaurantPhysicalArea)
      fields["Restaurant Physical Area"] = restaurantPhysicalArea;

    const record = await ingredientsTable.create(fields);

    res.json({
      success: true,
      data: {
        id: record.id,
        name: record.get("Ingredient Name"),
        category: record.get("Category"),
        unit: record.get("Unit"),
        purchaseUnit: record.get("Purchase Unit"),
        contains: record.get("Contains Formula"),
      },
      message: `Ingredient "${name}" created successfully`,
    });
  } catch (error: any) {
    console.error("Error creating ingredient:", error);
    res.status(500).json({
      success: false,
      error: "Failed to create ingredient",
      message: error.message,
    });
  }
});

// Update ingredient
router.put("/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const {
      name,
      category,
      unit,
      purchaseUnit,
      contains,
      unitCost,
      supplier,
      notes,
      restaurantPhysicalArea,
    } = req.body;

    const fields: any = {};

    if (name) fields["Ingredient Name"] = name;
    if (category !== undefined) {
      fields["Category"] = category
        ? (Array.isArray(category) ? category : [category])
        : [];
    }
    if (unit) fields["Unit"] = unit;
    if (purchaseUnit !== undefined) fields["Purchase Unit"] = purchaseUnit;
    // Note: Contains Formula is auto-calculated by Airtable formula, not written directly
    if (unitCost !== undefined) fields["Unit Cost"] = unitCost;
    if (supplier !== undefined) fields["Supplier"] = supplier;
    if (notes !== undefined) fields["Notes"] = notes;
    if (restaurantPhysicalArea !== undefined)
      fields["Restaurant Physical Area"] = restaurantPhysicalArea;

    const record = await ingredientsTable.update(id, fields);

    res.json({
      success: true,
      data: {
        id: record.id,
        name: record.get("Ingredient Name"),
        category: record.get("Category"),
        unit: record.get("Unit"),
        purchaseUnit: record.get("Purchase Unit"),
        contains: record.get("Contains Formula"),
      },
      message: "Ingredient updated successfully",
    });
  } catch (error: any) {
    console.error("Error updating ingredient:", error);
    res.status(500).json({
      success: false,
      error: "Failed to update ingredient",
      message: error.message,
    });
  }
});

// Get UOM conversion suggestions
router.post("/validate-conversion", async (req: Request, res: Response) => {
  try {
    const { unit, purchaseUnit, contains } = req.body;

    if (!unit || !purchaseUnit) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields",
        message: "Unit and Purchase Unit are required",
      });
    }

    const conversionKey = `${unit} → ${purchaseUnit}`;
    const expectedContains = UOM_CONVERSIONS[conversionKey];
    const hasValidConversion = expectedContains !== undefined;

    let status = "unknown";
    let message = "";

    if (!hasValidConversion) {
      status = "unknown";
      message = `No conversion found for ${conversionKey}. Please enter manually.`;
    } else if (!contains) {
      status = "suggestion";
      message = `Suggested conversion: ${expectedContains}`;
    } else {
      const diff = Math.abs((contains as number) - expectedContains);
      if (diff < 0.01) {
        status = "valid";
        message = `✓ Conversion is correct`;
      } else {
        status = "warning";
        message = `⚠ Expected ${expectedContains}, but got ${contains}. Difference: ${diff.toFixed(
          2
        )}`;
      }
    }

    res.json({
      success: true,
      data: {
        conversionKey,
        expectedContains,
        actualContains: contains,
        hasValidConversion,
        status,
        message,
      },
    });
  } catch (error: any) {
    console.error("Error validating conversion:", error);
    res.status(500).json({
      success: false,
      error: "Failed to validate conversion",
      message: error.message,
    });
  }
});

// Get available categories
router.get("/meta/categories", async (req: Request, res: Response) => {
  try {
    const records = await ingredientsTable
      .select({
        fields: ["Category"],
      })
      .all();

    const existingCategories = records
      .flatMap((r) => {
        const cat = r.get("Category");
        return Array.isArray(cat) ? cat : cat ? [cat] : [];
      })
      .filter((c) => c);

    // Common categories that should always be available
    const commonCategories = [
      "Asian Items",
      "Beer",
      "Beer Draft",
      "Beverages",
      "Coffee",
      "Dairy",
      "Dry Storage",
      "Fruits",
      "Meat",
      "Paper Goods",
      "Protein",
      "Sauces",
      "Seafood",
      "Submenu",
      "Vegetables",
      "Wine",
    ];

    // Combine existing and common, remove duplicates, sort
    const categories = [
      ...new Set([...existingCategories, ...commonCategories]),
    ].sort();

    res.json({
      success: true,
      data: categories,
    });
  } catch (error: any) {
    console.error("Error fetching categories:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch categories",
      message: error.message,
    });
  }
});

// Get available physical areas
router.get("/meta/physical-areas", async (req: Request, res: Response) => {
  try {
    const physicalAreas = [
      "Vegetables",
      "Fruits",
      "Spice Rack",
      "Frozen Proteins",
      "Bar Fridge",
      "Bar Storage",
      "Walk-in Fridge",
      "Freezer",
      "Bar",
      "Wine Cellar",
      "Pantry",
      "Kitchen",
    ];

    res.json({
      success: true,
      data: physicalAreas,
    });
  } catch (error: any) {
    console.error("Error fetching physical areas:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch physical areas",
      message: error.message,
    });
  }
});

// Get available purchase units (from existing ingredients + common options)
router.get("/meta/purchase-units", async (req: Request, res: Response) => {
  try {
    const records = await ingredientsTable
      .select({
        fields: ["Purchase Unit"],
      })
      .all();

    const existingUnits = records
      .map((r) => r.get("Purchase Unit"))
      .filter((u) => u) as string[];

    // Common purchase units that should always be available
    const commonUnits = [
      "oz",
      "lb",
      "kg",
      "g",
      "fl oz",
      "L",
      "ml",
      "gal",
      "qt",
      "pt",
      "each",
      "EA",
      "Units",
      "Case of 6",
      "Case of 12",
      "Case of 24",
      "Pack of 6",
      "Pack of 12",
      "Pack of 20",
      "Case 2 bags of 5lb",
      "Pint",
      "Quart",
      "CS",
      "CT",
    ];

    // Combine existing and common, remove duplicates, sort
    const purchaseUnits = [
      ...new Set([...existingUnits, ...commonUnits]),
    ].sort();

    res.json({
      success: true,
      data: purchaseUnits,
    });
  } catch (error: any) {
    console.error("Error fetching purchase units:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch purchase units",
      message: error.message,
    });
  }
});

// Get available units (from existing ingredients + common options)
router.get("/meta/units", async (req: Request, res: Response) => {
  try {
    const records = await ingredientsTable
      .select({
        fields: ["Unit"],
      })
      .all();

    const existingUnits = records
      .map((r) => r.get("Unit"))
      .filter((u) => u) as string[];

    // Common recipe units that should always be available
    const commonUnits = [
      "oz",
      "lb",
      "kg",
      "g",
      "fl oz",
      "L",
      "ml",
      "gal",
      "qt",
      "pt",
      "cup",
      "tbsp",
      "tsp",
      "each",
      "EA",
      "Units",
      "piece",
      "slice",
      "bunch",
      "clove",
      "head",
    ];

    // Combine existing and common, remove duplicates, sort
    const units = [...new Set([...existingUnits, ...commonUnits])].sort();

    res.json({
      success: true,
      data: units,
    });
  } catch (error: any) {
    console.error("Error fetching units:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch units",
      message: error.message,
    });
  }
});

export default router;

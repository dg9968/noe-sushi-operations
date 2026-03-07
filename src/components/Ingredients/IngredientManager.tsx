import React, { useState, useEffect } from 'react';
import { Search, Plus, Edit2, Check, X, AlertTriangle, CheckCircle } from 'lucide-react';
import { Button } from '../ui/button';
import './IngredientManager.css';

const API_BASE_URL = 'http://localhost:5000';

interface Ingredient {
  id: string;
  name: string;
  category: string;
  unit: string;
  purchaseUnit?: string;
  contains?: number;
  referenceUnit?: string;
  unitCost?: number;
  supplier?: string;
  notes?: string;
  fromOdoo?: boolean;
  odooProductName?: string;
  restaurantPhysicalArea?: string;
  usedInRecipes?: Array<{
    id: string;
    name: string;
    category: string;
  }>;
}

interface ConversionInfo {
  conversionKey: string;
  expectedContains?: number;
  actualContains?: number;
  hasValidConversion: boolean;
  conversionMatches: boolean;
  warning?: string | null;
}

export const IngredientManager: React.FC = () => {
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [selectedIngredient, setSelectedIngredient] = useState<Ingredient | null>(null);
  const [conversionInfo, setConversionInfo] = useState<ConversionInfo | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [units, setUnits] = useState<string[]>([]);
  const [purchaseUnits, setPurchaseUnits] = useState<string[]>([]);
  const [physicalAreas, setPhysicalAreas] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editing, setEditing] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    category: '',
    unit: '',
    purchaseUnit: '',
    contains: '',
    unitCost: '',
    supplier: '',
    notes: '',
    restaurantPhysicalArea: ''
  });

  const [validationResult, setValidationResult] = useState<any>(null);

  useEffect(() => {
    loadIngredients();
  }, [searchTerm, categoryFilter]);

  useEffect(() => {
    loadCategories();
    loadUnits();
    loadPurchaseUnits();
    loadPhysicalAreas();
  }, []);

  const loadIngredients = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.append('search', searchTerm);
      if (categoryFilter) params.append('category', categoryFilter);

      const response = await fetch(`${API_BASE_URL}/api/ingredients?${params}`);
      const result = await response.json();

      if (result.success) {
        setIngredients(result.data);
      }
    } catch (error) {
      console.error('Error loading ingredients:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadCategories = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/ingredients/meta/categories`);
      const result = await response.json();

      if (result.success) {
        setCategories(result.data);
      }
    } catch (error) {
      console.error('Error loading categories:', error);
    }
  };

  const loadUnits = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/ingredients/meta/units`);
      const result = await response.json();

      if (result.success) {
        setUnits(result.data);
      }
    } catch (error) {
      console.error('Error loading units:', error);
    }
  };

  const loadPurchaseUnits = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/ingredients/meta/purchase-units`);
      const result = await response.json();

      if (result.success) {
        setPurchaseUnits(result.data);
      }
    } catch (error) {
      console.error('Error loading purchase units:', error);
    }
  };

  const loadPhysicalAreas = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/ingredients/meta/physical-areas`);
      const result = await response.json();

      if (result.success) {
        setPhysicalAreas(result.data);
      }
    } catch (error) {
      console.error('Error loading physical areas:', error);
    }
  };

  const loadIngredientDetails = async (id: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/ingredients/${id}`);
      const result = await response.json();

      if (result.success) {
        setSelectedIngredient(result.data);
        setConversionInfo(result.data.conversionInfo);
        setFormData({
          name: result.data.name || '',
          category: result.data.category || '',
          unit: result.data.unit || '',
          purchaseUnit: result.data.purchaseUnit || '',
          contains: result.data.contains?.toString() || '',
          unitCost: result.data.unitCost?.toString() || '',
          supplier: result.data.supplier || '',
          notes: result.data.notes || '',
          restaurantPhysicalArea: result.data.restaurantPhysicalArea || ''
        });
      }
    } catch (error) {
      console.error('Error loading ingredient details:', error);
    }
  };

  const validateConversion = async () => {
    if (!formData.unit || !formData.purchaseUnit) return;

    try {
      const response = await fetch(`${API_BASE_URL}/api/ingredients/validate-conversion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          unit: formData.unit,
          purchaseUnit: formData.purchaseUnit,
          contains: formData.contains ? parseFloat(formData.contains) : null
        })
      });

      const result = await response.json();
      if (result.success) {
        setValidationResult(result.data);

        // Auto-fill contains if it's empty and we have a suggestion
        if (!formData.contains && result.data.expectedContains) {
          setFormData(prev => ({
            ...prev,
            contains: result.data.expectedContains.toString()
          }));
        }
      }
    } catch (error) {
      console.error('Error validating conversion:', error);
    }
  };

  useEffect(() => {
    if (formData.unit && formData.purchaseUnit) {
      validateConversion();
    } else {
      setValidationResult(null);
    }
  }, [formData.unit, formData.purchaseUnit, formData.contains]);

  const handleSave = async () => {
    try {
      const data = {
        name: formData.name,
        category: formData.category,
        unit: formData.unit,
        purchaseUnit: formData.purchaseUnit || null,
        contains: formData.contains ? parseFloat(formData.contains) : null,
        unitCost: formData.unitCost ? parseFloat(formData.unitCost) : null,
        supplier: formData.supplier || null,
        notes: formData.notes || null,
        restaurantPhysicalArea: formData.restaurantPhysicalArea || null,
      };

      let response;
      if (editing && selectedIngredient) {
        response = await fetch(`${API_BASE_URL}/api/ingredients/${selectedIngredient.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
      } else {
        response = await fetch(`${API_BASE_URL}/api/ingredients`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
      }

      const result = await response.json();

      if (result.success) {
        alert(result.message);
        setShowAddForm(false);
        setEditing(false);
        resetForm();
        loadIngredients();
      } else {
        alert(`Error: ${result.message || result.error}`);
      }
    } catch (error: any) {
      console.error('Error saving ingredient:', error);
      alert(`Error: ${error.message}`);
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      category: '',
      unit: '',
      purchaseUnit: '',
      contains: '',
      unitCost: '',
      supplier: '',
      notes: '',
      restaurantPhysicalArea: ''
    });
    setValidationResult(null);
  };

  const handleEdit = () => {
    setEditing(true);
    setShowAddForm(true);
  };

  const handleCancel = () => {
    setShowAddForm(false);
    setEditing(false);
    resetForm();
    if (selectedIngredient) {
      loadIngredientDetails(selectedIngredient.id);
    }
  };

  return (
    <div className="ingredient-manager">
      <div className="ingredient-header">
        <div>
          <h1>Ingredient Management</h1>
          <p>Manage ingredients with UOM conversion validation</p>
        </div>
        <Button
          onClick={() => {
            setShowAddForm(true);
            setEditing(false);
            setSelectedIngredient(null);
            resetForm();
          }}
          className="bg-rose-500 hover:bg-rose-600"
        >
          <Plus size={20} className="mr-2" />
          Add Ingredient
        </Button>
      </div>

      <div className="ingredient-layout">
        {/* Sidebar - Ingredient List */}
        <div className="ingredient-sidebar">
          <div className="ingredient-search">
            <Search size={18} className="search-icon" />
            <input
              type="text"
              placeholder="Search ingredients..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="category-filter">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div className="ingredient-list">
            {loading ? (
              <div className="loading">Loading...</div>
            ) : ingredients.length > 0 ? (
              ingredients.map(ing => (
                <div
                  key={ing.id}
                  className={`ingredient-item ${selectedIngredient?.id === ing.id ? 'selected' : ''}`}
                  onClick={() => loadIngredientDetails(ing.id)}
                >
                  <div className="ingredient-name">
                    {ing.name}
                    {ing.fromOdoo && (
                      <span style={{
                        marginLeft: '8px',
                        fontSize: '11px',
                        color: '#16a34a',
                        fontWeight: '600'
                      }}>
                        🔗 Odoo
                      </span>
                    )}
                  </div>
                  <div className="ingredient-meta">
                    <span className="category-badge">{ing.category}</span>
                    <span className="unit-badge">{ing.unit}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="no-results">No ingredients found</div>
            )}
          </div>
        </div>

        {/* Main Content - Detail View / Form */}
        <div className="ingredient-content">
          {showAddForm ? (
            <div className="ingredient-form">
              <div className="form-header">
                <h2>{editing ? 'Edit Ingredient' : 'Add New Ingredient'}</h2>
                <button onClick={handleCancel} className="btn-cancel-icon">
                  <X size={20} />
                </button>
              </div>

              <div className="form-grid">
                <div className="form-group">
                  <label>Ingredient Name *</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g., Chicken Breast"
                  />
                </div>

                <div className="form-group">
                  <label>Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="form-select"
                  >
                    <option value="">Select category...</option>
                    {categories.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Restaurant Physical Area</label>
                  <select
                    value={formData.restaurantPhysicalArea}
                    onChange={(e) => setFormData({ ...formData, restaurantPhysicalArea: e.target.value })}
                    className="form-select"
                  >
                    <option value="">Select area...</option>
                    {physicalAreas.map(area => (
                      <option key={area} value={area}>{area}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Recipe Unit (Unit) *</label>
                  <select
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="form-select"
                  >
                    <option value="">Select unit...</option>
                    {units.map(unit => (
                      <option key={unit} value={unit}>{unit}</option>
                    ))}
                  </select>
                  <small>Unit used in recipes and formulas</small>
                </div>

                <div className="form-group">
                  <label>Purchase Unit (Inventory Unit)</label>
                  <select
                    value={formData.purchaseUnit}
                    onChange={(e) => setFormData({ ...formData, purchaseUnit: e.target.value })}
                    className="form-select"
                  >
                    <option value="">Select purchase unit...</option>
                    {purchaseUnits.map(unit => (
                      <option key={unit} value={unit}>{unit}</option>
                    ))}
                  </select>
                  <small>Unit you buy and count in inventory</small>
                </div>

                <div className="form-group full-width">
                  <label>Contains Formula (Auto-Calculated by Airtable)</label>
                  <div style={{
                    padding: '12px',
                    backgroundColor: '#f1f5f9',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1'
                  }}>
                    {validationResult ? (
                      <div className={`validation-message ${validationResult.status}`} style={{ margin: 0 }}>
                        {validationResult.status === 'valid' && <CheckCircle size={16} />}
                        {validationResult.status === 'warning' && <AlertTriangle size={16} />}
                        {validationResult.status === 'suggestion' && <CheckCircle size={16} />}
                        <span>
                          {validationResult.expectedContains
                            ? `Will auto-calculate to: ${validationResult.expectedContains}`
                            : validationResult.message}
                        </span>
                      </div>
                    ) : (
                      <div style={{ color: '#64748b', fontSize: '14px' }}>
                        Set Unit and Purchase Unit to see expected conversion
                      </div>
                    )}
                  </div>
                  <small>
                    📝 This field is automatically calculated by Airtable based on Unit → Purchase Unit.
                    The formula matches your Odoo conversion table.
                  </small>
                </div>

                <div className="form-group">
                  <label>Unit Cost</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.unitCost}
                    onChange={(e) => setFormData({ ...formData, unitCost: e.target.value })}
                    placeholder="Cost per recipe unit"
                  />
                </div>

                <div className="form-group">
                  <label>Supplier</label>
                  <input
                    type="text"
                    value={formData.supplier}
                    onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                    placeholder="Primary supplier name"
                  />
                </div>

                <div className="form-group full-width">
                  <label>Notes</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Additional notes..."
                    rows={3}
                  />
                </div>
              </div>

              <div className="form-actions">
                <button onClick={handleCancel} className="btn-cancel">
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  className="btn-save"
                  disabled={!formData.name || !formData.unit}
                >
                  <Check size={18} className="mr-2" />
                  {editing ? 'Update' : 'Create'} Ingredient
                </button>
              </div>
            </div>
          ) : selectedIngredient ? (
            <div className="ingredient-detail">
              <div className="detail-header">
                <h2>{selectedIngredient.name}</h2>
                <button onClick={handleEdit} className="btn-edit">
                  <Edit2 size={18} />
                  Edit
                </button>
              </div>

              <div className="detail-grid">
                <div className="detail-section">
                  <h3>Basic Information</h3>
                  <div className="detail-row">
                    <span className="label">Category:</span>
                    <span className="value">{selectedIngredient.category || '-'}</span>
                  </div>
                  <div className="detail-row">
                    <span className="label">Restaurant Physical Area:</span>
                    <span className="value">{selectedIngredient.restaurantPhysicalArea || '-'}</span>
                  </div>
                  <div className="detail-row">
                    <span className="label">Recipe Unit (Unit):</span>
                    <span className="value">{selectedIngredient.unit}</span>
                  </div>
                  <div className="detail-row">
                    <span className="label">Unit Cost:</span>
                    <span className="value">
                      {selectedIngredient.unitCost
                        ? `$${selectedIngredient.unitCost.toFixed(4)} per ${selectedIngredient.unit}`
                        : '-'}
                    </span>
                  </div>
                </div>

                <div className="detail-section">
                  <h3>Purchase & Inventory Conversion</h3>
                  <div className="detail-row">
                    <span className="label">Purchase Unit (Inventory Unit):</span>
                    <span className="value">{selectedIngredient.purchaseUnit || 'Same as Recipe Unit'}</span>
                  </div>
                  <div className="detail-row">
                    <span className="label">Contains Formula:</span>
                    <span className="value">
                      {selectedIngredient.contains
                        ? `${selectedIngredient.contains} ${selectedIngredient.unit} per ${selectedIngredient.purchaseUnit}`
                        : '-'}
                    </span>
                  </div>
                  {conversionInfo && selectedIngredient.purchaseUnit && (
                    <div className="conversion-validation">
                      <div className="conversion-formula">
                        1 {selectedIngredient.purchaseUnit} = {selectedIngredient.contains} {selectedIngredient.unit}
                      </div>
                      {conversionInfo.hasValidConversion ? (
                        <div className={`conversion-status ${conversionInfo.conversionMatches ? 'valid' : 'warning'}`}>
                          {conversionInfo.conversionMatches ? (
                            <>
                              <CheckCircle size={20} />
                              <span>Conversion is correct</span>
                            </>
                          ) : (
                            <>
                              <AlertTriangle size={20} />
                              <span>{conversionInfo.warning}</span>
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="conversion-status unknown">
                          <AlertTriangle size={20} />
                          <span>Custom conversion (no standard available)</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="detail-section">
                  <h3>Odoo Integration</h3>
                  <div className="detail-row">
                    <span className="label">From Odoo:</span>
                    <span className="value">
                      {selectedIngredient.fromOdoo ? (
                        <span style={{ color: '#16a34a', fontWeight: '600' }}>✓ Yes</span>
                      ) : (
                        <span style={{ color: '#64748b' }}>Manual Entry</span>
                      )}
                    </span>
                  </div>
                  {selectedIngredient.odooProductName && (
                    <div className="detail-row">
                      <span className="label">Odoo Product Name:</span>
                      <span className="value">{selectedIngredient.odooProductName}</span>
                    </div>
                  )}
                </div>

                <div className="detail-section">
                  <h3>Supplier Information</h3>
                  <div className="detail-row">
                    <span className="label">Supplier:</span>
                    <span className="value">{selectedIngredient.supplier || '-'}</span>
                  </div>
                  {selectedIngredient.notes && (
                    <div className="detail-row">
                      <span className="label">Notes:</span>
                      <span className="value">{selectedIngredient.notes}</span>
                    </div>
                  )}
                </div>

                <div className="detail-section full-width">
                  <h3>Used in Recipes ({selectedIngredient.usedInRecipes?.length || 0})</h3>
                  {selectedIngredient.usedInRecipes && selectedIngredient.usedInRecipes.length > 0 ? (
                    <div className="recipes-list">
                      {selectedIngredient.usedInRecipes.map(recipe => (
                        <div key={recipe.id} className="recipe-item">
                          <div className="recipe-name">{recipe.name}</div>
                          {recipe.category && (
                            <span className="recipe-category-badge">{recipe.category}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ color: '#94a3b8', fontSize: '14px', padding: '12px 0' }}>
                      This ingredient is not used in any recipes yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">📦</div>
              <h3>Select an ingredient</h3>
              <p>Choose an ingredient from the list or add a new one</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

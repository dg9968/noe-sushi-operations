import React, { useState, useEffect } from 'react';
import { InventoryUpload } from './InventoryUpload';
import './InventoryDashboard.css';

const API_BASE_URL = 'http://localhost:5000';

interface InventoryItem {
  id: string;
  ingredientId: string;
  ingredientName: string;
  category: string;
  unit: string;
  countDate: string;
  storageQty: number;
  productionLineQty: number;
  countedQty: number;
  variance: number;
  variancePercent: number;
  status: string;
  notes?: string;
  inventoryValue: number;
}

interface InventorySummary {
  totalItems: number;
  itemsCounted: number;
  itemsPending: number;
  totalValue: number;
  categories: { [key: string]: number };
  significantVariances: number;
}

export const InventoryDashboard: React.FC = () => {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<{
    storageQty?: number;
    productionLineQty?: number;
    notes?: string
  }>({});
  const [showUpload, setShowUpload] = useState(false);
  const [generatingForms, setGeneratingForms] = useState(false);
  const [generatedForms, setGeneratedForms] = useState<any[]>([]);
  const [syncingOdoo, setSyncingOdoo] = useState(false);
  const [syncingUOM, setSyncingUOM] = useState(false);

  // Load available dates on mount
  useEffect(() => {
    loadAvailableDates();
  }, []);

  // Load inventory when filters change
  useEffect(() => {
    loadInventory();
  }, [selectedDate, selectedCategory, selectedStatus]);

  const loadAvailableDates = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/inventory/dates`);
      const result = await response.json();
      if (result.success) {
        setAvailableDates(result.data);
        if (result.data.length > 0) {
          setSelectedDate(result.data[0]); // Select most recent date
        }
      }
    } catch (error) {
      console.error('Error loading inventory dates:', error);
    }
  };

  const loadInventory = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedDate) params.append('countDate', selectedDate);
      if (selectedCategory) params.append('category', selectedCategory);
      if (selectedStatus) params.append('status', selectedStatus);

      const response = await fetch(`${API_BASE_URL}/api/inventory?${params}`);
      const result = await response.json();

      if (result.success) {
        setInventory(result.data);
      }

      // Load summary
      const summaryResponse = await fetch(`${API_BASE_URL}/api/inventory/summary${selectedDate ? `?countDate=${selectedDate}` : ''}`);
      const summaryResult = await summaryResponse.json();

      if (summaryResult.success) {
        setSummary(summaryResult.data);
      }
    } catch (error) {
      console.error('Error loading inventory:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (item: InventoryItem) => {
    setEditingId(item.id);
    setEditValues({
      storageQty: item.storageQty,
      productionLineQty: item.productionLineQty,
      notes: item.notes
    });
  };

  const handleSave = async (id: string) => {
    const hasCount = (editValues.storageQty !== undefined && editValues.storageQty > 0) ||
                     (editValues.productionLineQty !== undefined && editValues.productionLineQty > 0);

    try {
      const response = await fetch(`${API_BASE_URL}/api/inventory/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageQty: editValues.storageQty || 0,
          productionLineQty: editValues.productionLineQty || 0,
          status: hasCount ? 'Counted' : 'Pending Count',
          notes: editValues.notes
        })
      });

      const result = await response.json();

      if (result.success) {
        setEditingId(null);
        setEditValues({});
        loadInventory();
      }
    } catch (error) {
      console.error('Error saving inventory:', error);
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setEditValues({});
  };

  const getVarianceColor = (variancePercent: number): string => {
    if (Math.abs(variancePercent) < 5) return 'variance-good';
    if (Math.abs(variancePercent) < 10) return 'variance-warning';
    return 'variance-danger';
  };

  const categories = [...new Set(inventory.map(item => item.category))].sort();

  if (loading && inventory.length === 0) {
    return (
      <div className="inventory-dashboard">
        <div className="loading">Loading inventory data...</div>
      </div>
    );
  }

  const handleUploadComplete = () => {
    setShowUpload(false);
    loadInventory();
    loadAvailableDates();
  };

  const handleGenerateForms = async () => {
    setGeneratingForms(true);
    try {
      const response = await fetch('http://192.168.1.141:5000/api/inventory/generate-forms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = await response.json();

      if (result.success) {
        setGeneratedForms(result.data.files);
        alert(`✅ Successfully generated ${result.data.count} inventory forms!`);
      } else {
        alert(`❌ Error: ${result.message || result.error}`);
      }
    } catch (error: any) {
      console.error('Error generating forms:', error);
      alert(`❌ Error generating forms: ${error.message}`);
    } finally {
      setGeneratingForms(false);
    }
  };

  const handleDownloadAllForms = () => {
    window.open('http://192.168.1.141:5000/api/inventory/download-all-forms', '_blank');
  };

  const handleDownloadForm = (filename: string) => {
    window.open(`http://192.168.1.141:5000/api/inventory/download-form/${encodeURIComponent(filename)}`, '_blank');
  };

  const handleGenerateExcelTemplate = async () => {
    setGeneratingForms(true);
    try {
      const response = await fetch('http://192.168.1.141:5000/api/inventory/generate-excel-template', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (response.ok) {
        // Download the file
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'INVENTORY_TEMPLATE.xlsx';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

        alert('✅ Excel template downloaded successfully!');
      } else {
        const result = await response.json();
        alert(`❌ Error: ${result.message || result.error}`);
      }
    } catch (error: any) {
      console.error('Error generating Excel template:', error);
      alert(`❌ Error generating Excel template: ${error.message}`);
    } finally {
      setGeneratingForms(false);
    }
  };

  const handleSyncUOMConversions = async () => {
    const confirmed = window.confirm(
      'This will update UOM conversion data (Sequence, Package Type, Contains, Reference Unit) for all ingredients in Airtable.\n\nMake sure you have added these fields to your Ingredients table first.\n\nContinue?'
    );

    if (!confirmed) return;

    setSyncingUOM(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/inventory/sync-uom-conversions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = await response.json();

      if (result.success) {
        const msg = `✅ ${result.message}\n\n` +
          `Total ingredients: ${result.data.total}\n` +
          `Matched: ${result.data.matched}\n` +
          `Updated: ${result.data.updated}\n` +
          `Not matched: ${result.data.notMatched}` +
          (result.data.notMatchedUnits?.length > 0 ? `\n\nUnmatched units: ${result.data.notMatchedUnits.join(', ')}` : '');

        alert(msg);

        // Reload inventory to show updated conversions
        loadInventory();
      } else {
        alert(`❌ Error: ${result.message || result.error}`);
      }
    } catch (error) {
      console.error('Error syncing UOM conversions:', error);
      alert('❌ Error syncing UOM conversions. Check console for details.');
    } finally {
      setSyncingUOM(false);
    }
  };

  const handleSyncOdooQuantities = async () => {
    if (!selectedDate) {
      alert('⚠️ Please select a count date first');
      return;
    }

    const confirmed = window.confirm(
      `This will update the System Qty field for all inventory records on ${selectedDate} with current Odoo quantities.\n\nContinue?`
    );

    if (!confirmed) return;

    setSyncingOdoo(true);
    try {
      const response = await fetch('http://192.168.1.141:5000/api/inventory/sync-odoo-quantities', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ countDate: selectedDate }),
      });

      const result = await response.json();

      if (result.success) {
        const { total, updated, matched, notFound } = result.data;
        alert(
          `✅ Odoo Sync Complete!\n\n` +
          `Total Records: ${total}\n` +
          `Updated: ${updated}\n` +
          `Matched: ${matched}\n` +
          `Not Found in Odoo: ${notFound}`
        );
        loadInventory(); // Refresh the data
      } else {
        alert(`❌ Error: ${result.message || result.error}`);
      }
    } catch (error: any) {
      console.error('Error syncing Odoo quantities:', error);
      alert(`❌ Error syncing Odoo quantities: ${error.message}`);
    } finally {
      setSyncingOdoo(false);
    }
  };

  return (
    <div className="inventory-dashboard">
      <header className="inventory-header">
        <div>
          <h1>Physical Inventory</h1>
          <p>Track and manage monthly inventory counts</p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            className="btn-toggle-upload"
            onClick={() => setShowUpload(!showUpload)}
          >
            {showUpload ? '📋 View Inventory' : '📤 Upload from Excel'}
          </button>
          <button
            className="btn-generate-excel"
            onClick={handleGenerateExcelTemplate}
            disabled={generatingForms}
            style={{
              backgroundColor: '#2196F3',
              color: 'white',
              padding: '10px 20px',
              border: 'none',
              borderRadius: '4px',
              cursor: generatingForms ? 'not-allowed' : 'pointer',
              opacity: generatingForms ? 0.6 : 1,
            }}
          >
            {generatingForms ? '⏳ Generating...' : '📊 Excel Template'}
          </button>
          <button
            className="btn-generate-forms"
            onClick={handleGenerateForms}
            disabled={generatingForms}
            style={{
              backgroundColor: '#4CAF50',
              color: 'white',
              padding: '10px 20px',
              border: 'none',
              borderRadius: '4px',
              cursor: generatingForms ? 'not-allowed' : 'pointer',
              opacity: generatingForms ? 0.6 : 1,
            }}
          >
            {generatingForms ? '⏳ Generating...' : '📝 Word Count Forms'}
          </button>
        </div>
      </header>

      {showUpload ? (
        <InventoryUpload onUploadComplete={handleUploadComplete} />
      ) : (
        <>

      {/* Generated Forms Section */}
      {generatedForms.length > 0 && (
        <div style={{
          backgroundColor: '#f0f9ff',
          border: '1px solid #0ea5e9',
          borderRadius: '8px',
          padding: '20px',
          marginBottom: '20px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
            <h3 style={{ margin: 0, color: '#0369a1' }}>📋 Generated Inventory Forms</h3>
            <button
              onClick={handleDownloadAllForms}
              style={{
                backgroundColor: '#0ea5e9',
                color: 'white',
                padding: '8px 16px',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              📦 Download All as ZIP
            </button>
          </div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: '10px',
          }}>
            {generatedForms.map((form, idx) => (
              <div
                key={idx}
                style={{
                  backgroundColor: 'white',
                  border: '1px solid #bae6fd',
                  borderRadius: '4px',
                  padding: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: '14px', fontWeight: '500' }}>{form.area}</span>
                <button
                  onClick={() => handleDownloadForm(form.filename)}
                  style={{
                    backgroundColor: '#0ea5e9',
                    color: 'white',
                    padding: '6px 12px',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  ⬇️ Download
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary Cards */}
      {summary && (
        <div className="inventory-summary">
          <div className="summary-card">
            <div className="summary-label">Total Items</div>
            <div className="summary-value">{summary.totalItems}</div>
          </div>
          <div className="summary-card">
            <div className="summary-label">Items Counted</div>
            <div className="summary-value">{summary.itemsCounted}</div>
            <div className="summary-detail">
              {summary.totalItems > 0
                ? Math.round((summary.itemsCounted / summary.totalItems) * 100)
                : 0}% Complete
            </div>
          </div>
          <div className="summary-card">
            <div className="summary-label">Pending Counts</div>
            <div className="summary-value">{summary.itemsPending}</div>
          </div>
          <div className="summary-card">
            <div className="summary-label">Total Value</div>
            <div className="summary-value">${Number(summary.totalValue || 0).toFixed(2)}</div>
          </div>
          <div className="summary-card">
            <div className="summary-label">Variances {'>'} 5%</div>
            <div className="summary-value">{summary.significantVariances}</div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="inventory-filters">
        <div className="filter-group">
          <label>Count Date:</label>
          <select value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)}>
            <option value="">All Dates</option>
            {availableDates.map(date => (
              <option key={date} value={date}>{date}</option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label>Category:</label>
          <select value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)}>
            <option value="">All Categories</option>
            {categories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label>Status:</label>
          <select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Pending Count">Pending Count</option>
            <option value="Counted">Counted</option>
            <option value="Variance Review">Variance Review</option>
            <option value="Approved">Approved</option>
          </select>
        </div>

        <button className="btn-refresh" onClick={loadInventory}>
          Refresh
        </button>

        <button
          className="btn-sync-uom"
          onClick={handleSyncUOMConversions}
          disabled={syncingUOM}
          style={{
            backgroundColor: '#9C27B0',
            color: 'white',
            padding: '8px 16px',
            border: 'none',
            borderRadius: '4px',
            cursor: syncingUOM ? 'not-allowed' : 'pointer',
            opacity: syncingUOM ? 0.6 : 1,
            fontWeight: '500',
          }}
          title="Sync UOM conversion data to Ingredients table"
        >
          {syncingUOM ? '⏳ Syncing UOM...' : '📐 Sync UOM Conversions'}
        </button>

        <button
          className="btn-sync-odoo"
          onClick={handleSyncOdooQuantities}
          disabled={syncingOdoo || !selectedDate}
          style={{
            backgroundColor: '#FF9800',
            color: 'white',
            padding: '8px 16px',
            border: 'none',
            borderRadius: '4px',
            cursor: syncingOdoo || !selectedDate ? 'not-allowed' : 'pointer',
            opacity: syncingOdoo || !selectedDate ? 0.6 : 1,
            fontWeight: '500',
          }}
          title={!selectedDate ? 'Select a count date first' : 'Sync Odoo system quantities'}
        >
          {syncingOdoo ? '⏳ Syncing Odoo...' : '🔄 Sync Odoo Qty'}
        </button>
      </div>

      {/* Inventory Table */}
      <div className="inventory-table-container">
        <table className="inventory-table">
          <thead>
            <tr>
              <th>Ingredient</th>
              <th>Category</th>
              <th>Unit</th>
              <th>Storage Qty</th>
              <th>Production Line Qty</th>
              <th>Total Counted</th>
              <th>Variance</th>
              <th>Variance %</th>
              <th>Status</th>
              <th>Value</th>
              <th>Notes</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {inventory.map(item => (
              <tr key={item.id} className={editingId === item.id ? 'editing' : ''}>
                <td className="ingredient-name">{item.ingredientName}</td>
                <td>{item.category}</td>
                <td>{item.unit}</td>
                <td className="numeric">
                  {editingId === item.id ? (
                    <input
                      type="number"
                      step="0.01"
                      value={editValues.storageQty || ''}
                      onChange={(e) => setEditValues({
                        ...editValues,
                        storageQty: parseFloat(e.target.value) || 0
                      })}
                      className="edit-input"
                      placeholder="Storage"
                    />
                  ) : (
                    item.storageQty?.toFixed(2) || '0.00'
                  )}
                </td>
                <td className="numeric">
                  {editingId === item.id ? (
                    <input
                      type="number"
                      step="0.01"
                      value={editValues.productionLineQty || ''}
                      onChange={(e) => setEditValues({
                        ...editValues,
                        productionLineQty: parseFloat(e.target.value) || 0
                      })}
                      className="edit-input"
                      placeholder="Production"
                    />
                  ) : (
                    item.productionLineQty?.toFixed(2) || '0.00'
                  )}
                </td>
                <td className="numeric">
                  {item.countedQty?.toFixed(2) || '0.00'}
                </td>
                <td className={`numeric ${getVarianceColor(item.variancePercent)}`}>
                  {Number(item.variance || 0).toFixed(2)}
                </td>
                <td className={`numeric ${getVarianceColor(item.variancePercent)}`}>
                  {`${Number(item.variancePercent || 0).toFixed(1)}%`}
                </td>
                <td>
                  <span className={`status-badge status-${item.status.toLowerCase().replace(' ', '-')}`}>
                    {item.status}
                  </span>
                </td>
                <td className="numeric">${Number(item.inventoryValue || 0).toFixed(2)}</td>
                <td>
                  {editingId === item.id ? (
                    <input
                      type="text"
                      value={editValues.notes || ''}
                      onChange={(e) => setEditValues({
                        ...editValues,
                        notes: e.target.value
                      })}
                      className="edit-input"
                      placeholder="Add notes..."
                    />
                  ) : (
                    <span className="notes">{item.notes || '-'}</span>
                  )}
                </td>
                <td className="actions">
                  {editingId === item.id ? (
                    <>
                      <button className="btn-save" onClick={() => handleSave(item.id)}>
                        Save
                      </button>
                      <button className="btn-cancel" onClick={handleCancel}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button className="btn-edit" onClick={() => handleEdit(item)}>
                      Edit
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {inventory.length === 0 && !loading && (
        <div className="no-data">
          <p>No inventory data found.</p>
          <p>Click the "Upload from Excel" button above to import your inventory.</p>
        </div>
      )}
      </>
      )}
    </div>
  );
};

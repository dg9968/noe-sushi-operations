import React, { useState, useEffect, useCallback } from 'react';
import './TabletCount.css';
import { config } from '../../config/environment';

const API_BASE = config.api.baseURL; // e.g. http://192.168.1.141:5000/api

interface InventoryItem {
  id: string;
  ingredientId: string;
  ingredientName: string;
  category: string;
  unit: string;
  inventoryUnit?: string;
  shelfLocation?: string;
  storageQty: number;
  productionLineQty: number;
  countedQty: number;
  previousCount?: number;
  status: string;
  notes?: string;
}

interface AreaSummary {
  area: string;
  totalItems: number;
  countedItems: number;
  lastCountDate?: string;
}

type CountMode = 'area-select' | 'counting';

export const TabletCount: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const [mode, setMode] = useState<CountMode>('area-select');
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [selectedArea, setSelectedArea] = useState<string>('');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [countDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Touch state for quantity input
  const [storageQty, setStorageQty] = useState<string>('');
  const [lineQty, setLineQty] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [showNotes, setShowNotes] = useState(false);

  // Load areas on mount
  useEffect(() => {
    loadAreas();
  }, []);

  const [errorMessage, setErrorMessage] = useState<string>('');

  const loadAreas = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const response = await fetch(`${API_BASE}/inventory/areas`);
      const result = await response.json();

      if (result.success) {
        setAreas(result.data);
        if (result.data.length === 0 && result.message) {
          setErrorMessage(result.message);
        }
      } else {
        setErrorMessage(result.error || 'Failed to load areas');
      }
    } catch (error) {
      console.error('Error loading areas:', error);
      setErrorMessage('Failed to connect to server. Make sure the server is running.');
    } finally {
      setLoading(false);
    }
  };

  const loadAreaItems = async (area: string) => {
    setLoading(true);
    setErrorMessage('');
    try {
      const params = new URLSearchParams({
        area,
        countDate,
      });

      const response = await fetch(`${API_BASE}/inventory/area-items?${params}`);
      const result = await response.json();

      if (result.success) {
        setItems(result.data);
        setCurrentIndex(0);

        // Set initial values for first item
        if (result.data.length > 0) {
          const firstItem = result.data[0];
          setStorageQty(firstItem.storageQty > 0 ? firstItem.storageQty.toString() : '');
          setLineQty(firstItem.productionLineQty > 0 ? firstItem.productionLineQty.toString() : '');
          setNotes(firstItem.notes || '');
        }

        console.log(`Loaded ${result.data.length} items for area: ${area}`);
      } else {
        setErrorMessage(result.error || 'Failed to load items');
      }
    } catch (error) {
      console.error('Error loading area items:', error);
      setErrorMessage('Failed to connect to server');
    } finally {
      setLoading(false);
    }
  };

  const selectArea = (area: string) => {
    setSelectedArea(area);
    setMode('counting');
    loadAreaItems(area);
  };

  const currentItem = items[currentIndex];

  const saveCurrentItem = useCallback(async () => {
    if (!currentItem) return;

    const storage = parseFloat(storageQty) || 0;
    const line = parseFloat(lineQty) || 0;
    const hasCount = storage > 0 || line > 0;

    setSaving(true);
    try {
      const response = await fetch(`${API_BASE}/inventory/${currentItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageQty: storage,
          productionLineQty: line,
          status: hasCount ? 'Counted' : 'Pending Count',
          notes: notes,
          // Include these for new record creation
          ingredientId: currentItem.ingredientId,
          countDate: countDate,
        }),
      });

      const result = await response.json();

      // If a new record was created, update the item ID
      if (result.data?.created && result.data?.id) {
        setItems(prev => prev.map((item, idx) =>
          idx === currentIndex
            ? { ...item, id: result.data.id }
            : item
        ));
      }

      // Update local state
      setItems(prev => prev.map((item, idx) =>
        idx === currentIndex
          ? { ...item, storageQty: storage, productionLineQty: line, countedQty: storage + line, status: hasCount ? 'Counted' : 'Pending Count', notes }
          : item
      ));
    } catch (error) {
      console.error('Error saving count:', error);
    } finally {
      setSaving(false);
    }
  }, [currentItem, storageQty, lineQty, notes, currentIndex]);

  const goToItem = useCallback(async (newIndex: number) => {
    if (newIndex < 0 || newIndex >= items.length) return;

    // Save current item first
    await saveCurrentItem();

    // Move to new item
    setCurrentIndex(newIndex);
    const newItem = items[newIndex];
    setStorageQty(newItem.storageQty > 0 ? newItem.storageQty.toString() : '');
    setLineQty(newItem.productionLineQty > 0 ? newItem.productionLineQty.toString() : '');
    setNotes(newItem.notes || '');
    setShowNotes(false);
  }, [items, saveCurrentItem]);

  const handlePrevious = () => goToItem(currentIndex - 1);
  const handleNext = () => goToItem(currentIndex + 1);

  const handleUsePreviousCount = () => {
    if (currentItem?.previousCount) {
      setStorageQty(currentItem.previousCount.toString());
      setLineQty('0');
    }
  };

  const handleNumberPad = (value: string, field: 'storage' | 'line') => {
    const setter = field === 'storage' ? setStorageQty : setLineQty;
    const current = field === 'storage' ? storageQty : lineQty;

    if (value === 'clear') {
      setter('');
    } else if (value === 'backspace') {
      setter(current.slice(0, -1));
    } else if (value === '.') {
      if (!current.includes('.')) {
        setter(current + '.');
      }
    } else {
      setter(current + value);
    }
  };

  const countedCount = items.filter(i => i.storageQty > 0 || i.productionLineQty > 0).length;
  const progressPercent = items.length > 0 ? Math.round((countedCount / items.length) * 100) : 0;

  // Area Selection Mode
  if (mode === 'area-select') {
    return (
      <div className="tablet-count">
        <header className="tablet-header">
          <div className="tablet-header-content">
            {onBack && (
              <button className="tablet-back-btn" onClick={onBack}>
                Back
              </button>
            )}
            <h1>Tablet Count</h1>
            <p>Select an area to begin counting</p>
          </div>
          <div className="tablet-date">
            {new Date().toLocaleDateString('en-US', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            })}
          </div>
        </header>

        {loading ? (
          <div className="tablet-loading">Loading areas...</div>
        ) : errorMessage ? (
          <div className="tablet-empty">
            <p>{errorMessage}</p>
            <button onClick={loadAreas}>Retry</button>
          </div>
        ) : areas.length === 0 ? (
          <div className="tablet-empty">
            <p>No areas found.</p>
            <p style={{ fontSize: '0.9rem', color: '#666' }}>
              Make sure ingredients in Airtable have "Restaurant Physical Area" field populated.
            </p>
            <button onClick={loadAreas}>Refresh</button>
          </div>
        ) : (
          <div className="area-grid">
            {areas.map(area => (
              <button
                key={area.area}
                className="area-card"
                onClick={() => selectArea(area.area)}
              >
                <div className="area-name">{area.area}</div>
                <div className="area-stats">
                  <span className="area-count">{area.totalItems} items</span>
                  {area.countedItems > 0 && (
                    <span className="area-progress">
                      {area.countedItems}/{area.totalItems} counted
                    </span>
                  )}
                </div>
                {area.lastCountDate && (
                  <div className="area-last-count">
                    Last: {area.lastCountDate}
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Counting Mode
  return (
    <div className="tablet-count">
      <header className="tablet-header counting-header">
        <div className="tablet-header-left">
          <button
            className="tablet-back-btn"
            onClick={() => {
              saveCurrentItem();
              setMode('area-select');
            }}
          >
            Back to Areas
          </button>
          <div className="tablet-area-info">
            <h2>{selectedArea}</h2>
            <span className="item-counter">
              Item {currentIndex + 1} of {items.length}
            </span>
          </div>
        </div>

        <div className="tablet-progress">
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="progress-text">
            {countedCount}/{items.length} counted ({progressPercent}%)
          </span>
        </div>
      </header>

      {loading ? (
        <div className="tablet-loading">Loading items...</div>
      ) : !currentItem ? (
        <div className="tablet-empty">
          <p>No items found for this area.</p>
          <button onClick={() => setMode('area-select')}>Select Another Area</button>
        </div>
      ) : (
        <div className="tablet-count-content">
          {/* Item Info */}
          <div className="item-info-card">
            {/* Shelf Location Badge - Prominent display */}
            {currentItem.shelfLocation && (
              <div className="shelf-location-badge">
                <span className="shelf-icon">📍</span>
                <span className="shelf-value">{currentItem.shelfLocation}</span>
              </div>
            )}
            <div className="item-main-info">
              <h3 className="item-name">{currentItem.ingredientName}</h3>
              <div className="item-details">
                <span className="item-category">{currentItem.category}</span>
                <span className="item-unit">{currentItem.inventoryUnit || currentItem.unit}</span>
              </div>
            </div>

            {currentItem.previousCount !== undefined && currentItem.previousCount > 0 && (
              <div className="previous-count-info">
                <span className="previous-label">Previous count:</span>
                <span className="previous-value">{currentItem.previousCount}</span>
                <button
                  className="use-previous-btn"
                  onClick={handleUsePreviousCount}
                >
                  Use This
                </button>
              </div>
            )}
          </div>

          {/* Quantity Input Area */}
          <div className="quantity-input-area">
            <div className="quantity-fields">
              <div className="quantity-field">
                <label>Storage</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={storageQty}
                  onChange={(e) => setStorageQty(e.target.value)}
                  placeholder="0"
                  className="quantity-input"
                />
              </div>

              <div className="quantity-field">
                <label>Line</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={lineQty}
                  onChange={(e) => setLineQty(e.target.value)}
                  placeholder="0"
                  className="quantity-input"
                />
              </div>

              <div className="quantity-total">
                <label>Total</label>
                <div className="total-value">
                  {((parseFloat(storageQty) || 0) + (parseFloat(lineQty) || 0)).toFixed(2)}
                </div>
              </div>
            </div>

            {/* Number Pad */}
            <div className="number-pad">
              {['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'C'].map(key => (
                <button
                  key={key}
                  className={`num-key ${key === 'C' ? 'num-key-clear' : ''}`}
                  onClick={() => handleNumberPad(key === 'C' ? 'clear' : key, 'storage')}
                >
                  {key}
                </button>
              ))}
            </div>

            {/* Notes Toggle */}
            <button
              className="notes-toggle"
              onClick={() => setShowNotes(!showNotes)}
            >
              {showNotes ? 'Hide Notes' : 'Add Notes'}
            </button>

            {showNotes && (
              <textarea
                className="notes-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add notes about this item..."
                rows={2}
              />
            )}
          </div>

          {/* Navigation */}
          <div className="tablet-navigation">
            <button
              className="nav-btn nav-prev"
              onClick={handlePrevious}
              disabled={currentIndex === 0 || saving}
            >
              Previous
            </button>

            <button
              className="nav-btn nav-save"
              onClick={saveCurrentItem}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>

            <button
              className="nav-btn nav-next"
              onClick={handleNext}
              disabled={currentIndex === items.length - 1 || saving}
            >
              {currentIndex === items.length - 1 ? 'Done' : 'Next'}
            </button>
          </div>

          {/* Quick Navigation */}
          <div className="quick-nav">
            <div className="quick-nav-label">Jump to:</div>
            <div className="quick-nav-items">
              {items.map((item, idx) => (
                <button
                  key={item.id}
                  className={`quick-nav-dot ${idx === currentIndex ? 'active' : ''} ${item.storageQty > 0 || item.productionLineQty > 0 ? 'counted' : ''}`}
                  onClick={() => goToItem(idx)}
                  title={item.ingredientName}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TabletCount;

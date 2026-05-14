import React, { useState, useEffect, useRef } from 'react';
import { Upload, BookOpen, CheckCircle, AlertCircle, Trash2, RefreshCw, DollarSign } from 'lucide-react';
import { Button } from '../ui/button';
import config from '../../config/environment';

const API = config.api.baseURL;

// --- Types ---

interface Ingredient {
  id: string;
  name: string;
  unit: string;
}

interface LineItem {
  rawName: string;
  vendorProductName: string;
  packageSize: number;
  packageUnit: string;
  unitPrice: number;
  extendedPrice: number;
  quantity: number;
  matchedIngredient?: { id: string; name: string; unit: string } | null;
  suggestedIngredient?: { id: string; name: string; score: number } | null;
  catalogId?: string;
  // local UI state
  selectedIngredientId?: string;
  selectedIngredientName?: string;
  skip?: boolean;
}

interface CatalogEntry {
  id: string;
  vendor: string;
  vendorProductName: string;
  packageSize: number;
  packageUnit: string;
  ingredientId: string;
  ingredientName: string;
  lastPrice: number;
  lastUpdated: string;
}

// --- Cost calculation helper ---
const UNIT_TO_OZ: Record<string, number> = {
  oz: 1, 'fl oz': 1,
  lb: 16, lbs: 16, pound: 16, pounds: 16,
  g: 0.035274, kg: 35.274,
  ml: 0.033814,
  l: 33.814, liter: 33.814, liters: 33.814, litre: 33.814, litres: 33.814,
  gal: 128, gallon: 128, gallons: 128,
  qt: 32, quart: 32, quarts: 32,
  pt: 16, pint: 16, pints: 16,
  cup: 8, tbsp: 0.5, tsp: 0.166667,
  unit: 1, each: 1, ea: 1, piece: 1, pack: 1, bottle: 1, tube: 1, cs: 1, ct: 1,
};

function costPerOz(unitPrice: number, packageSize: number, packageUnit: string): number {
  const ozPerUnit = UNIT_TO_OZ[packageUnit.toLowerCase()] ?? 1;
  return unitPrice / (packageSize * ozPerUnit);
}

function formatCost(n: number): string {
  if (n >= 1) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(6)}`;
}

// --- Ingredient search dropdown ---
interface IngredientSelectProps {
  ingredients: Ingredient[];
  value: string;
  onChange: (id: string, name: string) => void;
  placeholder?: string;
}

function IngredientSelect({ ingredients, value, onChange, placeholder }: IngredientSelectProps) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const selected = ingredients.find(i => i.id === value);
  const filtered = search.length > 0
    ? ingredients.filter(i => i.name.toLowerCase().includes(search.toLowerCase())).slice(0, 30)
    : ingredients.slice(0, 30);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => { setOpen(o => !o); setSearch(''); }}
        className="w-full text-left border border-slate-300 rounded px-2 py-1 text-sm bg-white hover:border-slate-400 truncate"
      >
        {selected ? selected.name : <span className="text-slate-400">{placeholder || 'Select ingredient…'}</span>}
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-64 bg-white border border-slate-200 rounded shadow-lg">
          <input
            autoFocus
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search ingredients…"
            className="w-full px-2 py-1 text-sm border-b border-slate-200 outline-none"
          />
          <ul className="max-h-48 overflow-y-auto">
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-slate-400">No results</li>
            )}
            {filtered.map(ing => (
              <li
                key={ing.id}
                className="px-3 py-1.5 text-sm cursor-pointer hover:bg-slate-100"
                onClick={() => { onChange(ing.id, ing.name); setOpen(false); }}
              >
                {ing.name}
                <span className="ml-1 text-xs text-slate-400">({ing.unit})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// --- Main component ---

export default function InvoiceImport() {
  const [activeTab, setActiveTab] = useState<'upload' | 'catalog'>('upload');

  // Upload state
  const [uploading, setUploading] = useState(false);
  const [vendor, setVendor] = useState('');
  const [items, setItems] = useState<LineItem[]>([]);
  const [allIngredients, setAllIngredients] = useState<Ingredient[]>([]);
  const [loadingIngredients, setLoadingIngredients] = useState(false);
  const [applyStatus, setApplyStatus] = useState<{ success?: string; error?: string } | null>(null);
  const [applying, setApplying] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Catalog state
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  useEffect(() => {
    loadIngredients();
    if (activeTab === 'catalog') loadCatalog();
  }, [activeTab]);

  async function loadIngredients() {
    setLoadingIngredients(true);
    try {
      const res = await fetch(`${API}/ingredients?limit=500`);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setAllIngredients(data.data.map((i: any) => ({
          id: i.id,
          name: i.name,
          unit: i.unit || 'oz',
        })));
      }
    } catch (e) {
      console.error('Failed to load ingredients', e);
    } finally {
      setLoadingIngredients(false);
    }
  }

  async function loadCatalog() {
    setLoadingCatalog(true);
    try {
      const res = await fetch(`${API}/invoices/vendor-catalog`);
      setCatalog(await res.json());
    } catch (e) {
      console.error('Failed to load catalog', e);
    } finally {
      setLoadingCatalog(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setApplyStatus(null);
    setItems([]);
    try {
      const form = new FormData();
      form.append('invoice', file);
      if (vendor) form.append('vendor', vendor);
      const res = await fetch(`${API}/invoices/upload`, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setVendor(data.vendor || vendor);
      // Initialise local UI state for each item
      const enriched: LineItem[] = (data.items || []).map((item: LineItem) => ({
        ...item,
        selectedIngredientId: item.matchedIngredient?.id || item.suggestedIngredient?.id || '',
        selectedIngredientName: item.matchedIngredient?.name || item.suggestedIngredient?.name || '',
        skip: false,
      }));
      setItems(enriched);
    } catch (err: any) {
      setApplyStatus({ error: err.message });
    } finally {
      setUploading(false);
      // Reset file input so the same file can be re-uploaded
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function setItemIngredient(idx: number, id: string, name: string) {
    setItems(prev => prev.map((item, i) => i === idx ? { ...item, selectedIngredientId: id, selectedIngredientName: name } : item));
  }

  function toggleSkip(idx: number) {
    setItems(prev => prev.map((item, i) => i === idx ? { ...item, skip: !item.skip } : item));
  }

  function updatePackage(idx: number, field: 'packageSize' | 'packageUnit', value: string) {
    setItems(prev => prev.map((item, i) =>
      i === idx ? { ...item, [field]: field === 'packageSize' ? parseFloat(value) || 1 : value } : item
    ));
  }

  const matchedItems = items.filter(item => !item.skip && item.selectedIngredientId);
  const unmatchedCount = items.filter(item => !item.skip && !item.selectedIngredientId).length;

  async function handleApplyCosts() {
    if (matchedItems.length === 0) return;
    setApplying(true);
    setApplyStatus(null);
    try {
      const payload = {
        vendor,
        items: matchedItems.map(item => ({
          ingredientId: item.selectedIngredientId,
          ingredientName: item.selectedIngredientName,
          unitPrice: item.unitPrice,
          packageSize: item.packageSize,
          packageUnit: item.packageUnit,
          vendorProductName: item.vendorProductName,
        })),
      };
      const res = await fetch(`${API}/invoices/apply-costs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to apply costs');
      setApplyStatus({ success: `Updated ${data.updated} ingredient costs and saved ${matchedItems.length} vendor mappings.` });
      // Refresh catalog if visible
      if (activeTab === 'catalog') loadCatalog();
    } catch (err: any) {
      setApplyStatus({ error: err.message });
    } finally {
      setApplying(false);
    }
  }

  async function deleteCatalogEntry(id: string) {
    try {
      await fetch(`${API}/invoices/vendor-catalog/${id}`, { method: 'DELETE' });
      setCatalog(prev => prev.filter(e => e.id !== id));
    } catch (e) {
      console.error('Delete failed', e);
    }
  }

  // --- Render ---
  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-800">Invoice Import</h2>
        <p className="text-slate-500 mt-1">
          Upload a vendor PDF invoice to extract item prices and map them to your Airtable ingredients.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        {(['upload', 'catalog'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-5 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab
                ? 'border-slate-700 text-slate-800'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab === 'upload' ? 'Upload Invoice' : 'Vendor Catalog'}
          </button>
        ))}
      </div>

      {/* ---- UPLOAD TAB ---- */}
      {activeTab === 'upload' && (
        <div className="space-y-5">
          {/* Controls row */}
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Vendor name (optional override)</label>
              <input
                value={vendor}
                onChange={e => setVendor(e.target.value)}
                placeholder="Auto-detected from PDF"
                className="border border-slate-300 rounded px-3 py-1.5 text-sm w-52"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Invoice PDF</label>
              <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-1.5 bg-slate-700 hover:bg-slate-800 text-white text-sm rounded transition-colors">
                <Upload size={14} />
                {uploading ? 'Parsing…' : 'Choose PDF'}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf"
                  className="hidden"
                  onChange={handleFileUpload}
                  disabled={uploading}
                />
              </label>
            </div>
          </div>

          {/* Status banner */}
          {applyStatus && (
            <div className={`flex items-center gap-2 px-4 py-3 rounded text-sm ${
              applyStatus.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
            }`}>
              {applyStatus.success ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
              {applyStatus.success || applyStatus.error}
            </div>
          )}

          {/* Summary row */}
          {items.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-lg px-4 py-3 border border-slate-200">
              <div className="flex gap-4 text-sm">
                <span className="text-slate-600">
                  Vendor: <span className="font-semibold text-slate-800">{vendor}</span>
                </span>
                <span className="text-emerald-700 font-medium">
                  {matchedItems.length} matched
                </span>
                {unmatchedCount > 0 && (
                  <span className="text-amber-700 font-medium">{unmatchedCount} need matching</span>
                )}
              </div>
              <Button
                onClick={handleApplyCosts}
                disabled={matchedItems.length === 0 || applying}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <DollarSign size={14} />
                {applying ? 'Applying…' : `Apply ${matchedItems.length} costs to Airtable`}
              </Button>
            </div>
          )}

          {/* Line items table */}
          {items.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium text-slate-600 w-8"></th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Vendor Product Name</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Package</th>
                    <th className="text-right px-3 py-2 font-medium text-slate-600">Unit Price</th>
                    <th className="text-right px-3 py-2 font-medium text-slate-600">Cost / oz</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Match to Ingredient</th>
                    <th className="text-center px-3 py-2 font-medium text-slate-600">Skip</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const isMatched = !!item.selectedIngredientId;
                    const isCatalogMatch = !!item.catalogId;
                    const isSuggested = !isCatalogMatch && !!item.suggestedIngredient?.id && item.selectedIngredientId === item.suggestedIngredient?.id;

                    const statusColor = item.skip
                      ? 'bg-slate-50 opacity-50'
                      : isMatched
                        ? isCatalogMatch ? 'bg-emerald-50' : isSuggested ? 'bg-sky-50' : 'bg-emerald-50'
                        : 'bg-amber-50';

                    const estimated = item.selectedIngredientId
                      ? formatCost(costPerOz(item.unitPrice, item.packageSize, item.packageUnit))
                      : '—';

                    return (
                      <tr key={idx} className={`border-b border-slate-100 ${statusColor}`}>
                        {/* Status dot */}
                        <td className="px-3 py-2 text-center">
                          {!item.skip && isMatched ? (
                            <CheckCircle size={14} className={isCatalogMatch ? 'text-emerald-500' : 'text-sky-500'} />
                          ) : !item.skip ? (
                            <AlertCircle size={14} className="text-amber-500" />
                          ) : null}
                        </td>
                        {/* Product name */}
                        <td className="px-3 py-2 max-w-xs">
                          <div className="font-medium text-slate-700 truncate" title={item.vendorProductName}>
                            {item.vendorProductName}
                          </div>
                          {isCatalogMatch && (
                            <div className="text-xs text-emerald-600">catalog match</div>
                          )}
                          {isSuggested && (
                            <div className="text-xs text-sky-600">
                              fuzzy suggestion ({Math.round((item.suggestedIngredient?.score ?? 0) * 100)}%)
                            </div>
                          )}
                        </td>
                        {/* Package */}
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={item.packageSize}
                              onChange={e => updatePackage(idx, 'packageSize', e.target.value)}
                              className="w-16 border border-slate-300 rounded px-1 py-0.5 text-xs text-right"
                              disabled={item.skip}
                            />
                            <input
                              type="text"
                              value={item.packageUnit}
                              onChange={e => updatePackage(idx, 'packageUnit', e.target.value)}
                              className="w-14 border border-slate-300 rounded px-1 py-0.5 text-xs"
                              disabled={item.skip}
                            />
                          </div>
                        </td>
                        {/* Unit price */}
                        <td className="px-3 py-2 text-right font-mono text-slate-700">
                          ${item.unitPrice.toFixed(2)}
                        </td>
                        {/* Cost per oz */}
                        <td className="px-3 py-2 text-right font-mono">
                          <span className={isMatched && !item.skip ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                            {estimated}
                          </span>
                        </td>
                        {/* Ingredient match */}
                        <td className="px-3 py-2 w-56">
                          {!item.skip && (
                            <IngredientSelect
                              ingredients={allIngredients}
                              value={item.selectedIngredientId || ''}
                              onChange={(id, name) => setItemIngredient(idx, id, name)}
                            />
                          )}
                        </td>
                        {/* Skip toggle */}
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={!!item.skip}
                            onChange={() => toggleSkip(idx)}
                            className="cursor-pointer"
                            title="Skip this item"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {items.length === 0 && !uploading && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
              <Upload size={36} className="mb-3" />
              <p className="font-medium">Upload a vendor invoice PDF to get started</p>
              <p className="text-sm mt-1">Sysco, US Foods, and most other distributor formats are supported</p>
            </div>
          )}
        </div>
      )}

      {/* ---- CATALOG TAB ---- */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">
              {catalog.length} saved vendor → ingredient mapping{catalog.length !== 1 ? 's' : ''}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={loadCatalog}
              disabled={loadingCatalog}
              className="flex items-center gap-1.5"
            >
              <RefreshCw size={13} className={loadingCatalog ? 'animate-spin' : ''} />
              Refresh
            </Button>
          </div>

          {catalog.length === 0 && !loadingCatalog && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
              <BookOpen size={36} className="mb-3" />
              <p className="font-medium">No vendor mappings saved yet</p>
              <p className="text-sm mt-1">Upload an invoice and apply costs to build the catalog</p>
            </div>
          )}

          {catalog.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Vendor</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Vendor Product Name</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Package</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">→ Ingredient</th>
                    <th className="text-right px-3 py-2 font-medium text-slate-600">Last Price</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Updated</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.map(entry => (
                    <tr key={entry.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-3 py-2 text-slate-600">{entry.vendor}</td>
                      <td className="px-3 py-2 text-slate-700 max-w-xs truncate" title={entry.vendorProductName}>
                        {entry.vendorProductName}
                      </td>
                      <td className="px-3 py-2 text-slate-500">
                        {entry.packageSize} {entry.packageUnit}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-800">{entry.ingredientName}</td>
                      <td className="px-3 py-2 text-right font-mono">${entry.lastPrice.toFixed(2)}</td>
                      <td className="px-3 py-2 text-slate-400 text-xs">{entry.lastUpdated}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          onClick={() => deleteCatalogEntry(entry.id)}
                          className="text-slate-400 hover:text-red-500 transition-colors"
                          title="Remove mapping"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

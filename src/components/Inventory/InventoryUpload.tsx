import React, { useState, useRef } from 'react';
import './InventoryUpload.css';

interface UploadResponse {
  success: boolean;
  data?: {
    uploaded: number;
    skipped: number;
    skippedItems?: string[];
    totalItems: number;
    countDate: string;
    hasBodegaLine: boolean;
  };
  error?: string;
  message?: string;
}

interface InventoryUploadProps {
  onUploadComplete: () => void;
}

export const InventoryUpload: React.FC<InventoryUploadProps> = ({ onUploadComplete }) => {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<UploadResponse | null>(null);
  const [countDate, setCountDate] = useState<string>(new Date().toLocaleDateString('en-US'));
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (selectedFile) {
      validateAndSetFile(selectedFile);
    }
  };

  const validateAndSetFile = (selectedFile: File) => {
    const validExtensions = ['.xlsx', '.xlsm', '.xls'];
    const fileExtension = selectedFile.name.toLowerCase().substring(selectedFile.name.lastIndexOf('.'));

    if (!validExtensions.includes(fileExtension)) {
      alert('Please select a valid Excel file (.xlsx, .xlsm, or .xls)');
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      alert('File size must be less than 10MB');
      return;
    }

    setFile(selectedFile);
    setUploadResult(null);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);

    const droppedFile = event.dataTransfer.files[0];
    if (droppedFile) {
      validateAndSetFile(droppedFile);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      alert('Please select a file first');
      return;
    }

    setUploading(true);
    setUploadResult(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('countDate', countDate);

      // Try multiple API URL configurations
      const apiUrl = import.meta.env.VITE_API_URL ||
                     import.meta.env.REACT_APP_API_URL ||
                     'http://192.168.1.141:5000';

      // Remove /api from end if it exists since our endpoint includes it
      const baseUrl = apiUrl.replace(/\/api$/, '');

      console.log('Uploading to:', `${baseUrl}/api/inventory/upload`);

      const response = await fetch(`${baseUrl}/api/inventory/upload`, {
        method: 'POST',
        body: formData,
      });

      const result: UploadResponse = await response.json();
      setUploadResult(result);

      if (result.success) {
        // Wait a bit for Airtable to process, then refresh
        setTimeout(() => {
          onUploadComplete();
        }, 2000);
      }
    } catch (error: any) {
      setUploadResult({
        success: false,
        error: 'Failed to upload file',
        message: error.message,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setUploadResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="inventory-upload">
      <div className="upload-header">
        <h2>📤 Upload Inventory from Excel</h2>
        <p>Upload your Excel inventory file to automatically import into the Physical Inventory table</p>
      </div>

      <div className="upload-form">
        {/* Count Date Selection */}
        <div className="form-group">
          <label>Count Date:</label>
          <input
            type="text"
            value={countDate}
            onChange={(e) => setCountDate(e.target.value)}
            placeholder="MM/DD/YYYY"
            className="date-input"
          />
          <small>Format: MM/DD/YYYY (e.g., 10/31/2024)</small>
        </div>

        {/* File Upload Area */}
        <div
          className={`upload-dropzone ${dragOver ? 'drag-over' : ''} ${file ? 'has-file' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xlsm,.xls"
            onChange={handleFileSelect}
            style={{ display: 'none' }}
          />

          {!file ? (
            <>
              <div className="upload-icon">📁</div>
              <p className="upload-text">
                <strong>Click to browse</strong> or drag and drop your Excel file here
              </p>
              <p className="upload-hint">Supports .xlsx, .xlsm, .xls files (max 10MB)</p>
            </>
          ) : (
            <>
              <div className="upload-icon">✅</div>
              <p className="upload-text">
                <strong>{file.name}</strong>
              </p>
              <p className="upload-hint">{(file.size / 1024).toFixed(2)} KB</p>
            </>
          )}
        </div>

        {/* Action Buttons */}
        <div className="upload-actions">
          <button
            className="btn-upload"
            onClick={handleUpload}
            disabled={!file || uploading}
          >
            {uploading ? '⏳ Uploading...' : '📤 Upload and Import'}
          </button>

          {file && (
            <button className="btn-reset" onClick={handleReset} disabled={uploading}>
              🗑️ Clear
            </button>
          )}
        </div>
      </div>

      {/* Upload Result */}
      {uploadResult && (
        <div className={`upload-result ${uploadResult.success ? 'success' : 'error'}`}>
          {uploadResult.success ? (
            <>
              <div className="result-header">
                <h3>✅ Upload Successful!</h3>
                <p>{uploadResult.message}</p>
              </div>
              <div className="result-details">
                <div className="result-stat">
                  <span className="stat-label">Uploaded:</span>
                  <span className="stat-value">{uploadResult.data?.uploaded} items</span>
                </div>
                <div className="result-stat">
                  <span className="stat-label">Skipped:</span>
                  <span className="stat-value">{uploadResult.data?.skipped} items</span>
                </div>
                <div className="result-stat">
                  <span className="stat-label">Count Date:</span>
                  <span className="stat-value">{uploadResult.data?.countDate}</span>
                </div>
                <div className="result-stat">
                  <span className="stat-label">Storage/Production Tracking:</span>
                  <span className="stat-value">
                    {uploadResult.data?.hasBodegaLine ? '✅ YES' : '❌ NO'}
                  </span>
                </div>
              </div>

              {uploadResult.data?.skipped && uploadResult.data.skipped > 0 && (
                <div className="skipped-items">
                  <p className="skipped-header">
                    ⚠️ Skipped ingredients not found in Ingredients table:
                  </p>
                  <ul className="skipped-list">
                    {uploadResult.data.skippedItems?.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                    {uploadResult.data.skipped > (uploadResult.data.skippedItems?.length || 0) && (
                      <li>
                        ... and {uploadResult.data.skipped - (uploadResult.data.skippedItems?.length || 0)} more
                      </li>
                    )}
                  </ul>
                </div>
              )}

              <p className="refresh-note">
                🔄 The inventory list will refresh automatically in a moment...
              </p>
            </>
          ) : (
            <>
              <div className="result-header">
                <h3>❌ Upload Failed</h3>
                <p>{uploadResult.error}</p>
              </div>
              {uploadResult.message && (
                <p className="error-details">{uploadResult.message}</p>
              )}
            </>
          )}
        </div>
      )}

      {/* Instructions */}
      <div className="upload-instructions">
        <h4>📋 Excel File Requirements:</h4>
        <ul>
          <li>Sheet name must be: <strong>Inventory_Sheet</strong></li>
          <li>First row: Title (will be skipped)</li>
          <li>Second row: Column headers</li>
          <li>
            Required columns: <strong>Ingredient</strong>
          </li>
          <li>
            Optional columns for tracking locations:
            <ul>
              <li><strong>Bodega</strong> - Storage/warehouse quantity</li>
              <li><strong>Line</strong> - Production line quantity</li>
            </ul>
          </li>
          <li>Only ingredients that exist in the Ingredients table will be imported</li>
        </ul>
      </div>
    </div>
  );
};

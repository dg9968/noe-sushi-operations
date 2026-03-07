import { useState, useEffect } from 'react';
import { BookOpen, FileText, Search, RefreshCw } from 'lucide-react';
import { Button } from '../ui/button';

const API_BASE_URL = 'http://localhost:5000';

interface DocFile {
  name: string;
  title: string;
  path: string;
  category: string;
}

export default function DocumentationViewer() {
  const [documentationFiles, setDocumentationFiles] = useState<DocFile[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<DocFile | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [docContent, setDocContent] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);

  // Load documentation list on mount
  useEffect(() => {
    loadDocumentationList();
  }, []);

  const loadDocumentationList = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/documentation/list`);
      const result = await response.json();

      if (result.success) {
        setDocumentationFiles(result.data);
      }
    } catch (error) {
      console.error('Error loading documentation list:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/documentation/sync`, {
        method: 'POST'
      });

      const result = await response.json();

      if (result.success) {
        alert(`✅ Successfully synced ${result.data.copiedCount} documentation files!`);
        // Reload the documentation list
        await loadDocumentationList();
        // If a document is currently open, reload it
        if (selectedDoc) {
          loadDocument(selectedDoc);
        }
      } else {
        alert(`❌ Error: ${result.message || result.error}`);
      }
    } catch (error: any) {
      console.error('Error syncing documentation:', error);
      alert(`❌ Error syncing documentation: ${error.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const categories = ['All', ...Array.from(new Set(documentationFiles.map(doc => doc.category)))];

  const filteredDocs = documentationFiles.filter(doc => {
    const matchesSearch = doc.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         doc.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || doc.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const loadDocument = async (doc: DocFile) => {
    setSelectedDoc(doc);
    try {
      const response = await fetch(doc.path);
      const text = await response.text();
      setDocContent(text);
    } catch (error) {
      console.error('Error loading document:', error);
      setDocContent('# Error Loading Document\n\nCould not load the documentation file.');
    }
  };

  const renderMarkdown = (markdown: string) => {
    // Simple markdown rendering - you can enhance this or use a library like react-markdown
    return markdown.split('\n').map((line, index) => {
      // Headers
      if (line.startsWith('# ')) {
        return <h1 key={index} className="text-3xl font-bold mt-6 mb-4 text-slate-800">{line.substring(2)}</h1>;
      }
      if (line.startsWith('## ')) {
        return <h2 key={index} className="text-2xl font-bold mt-5 mb-3 text-slate-700 border-b pb-2">{line.substring(3)}</h2>;
      }
      if (line.startsWith('### ')) {
        return <h3 key={index} className="text-xl font-semibold mt-4 mb-2 text-slate-600">{line.substring(4)}</h3>;
      }

      // Code blocks
      if (line.startsWith('```')) {
        return <div key={index} className="my-2" />;
      }

      // Lists
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return <li key={index} className="ml-6 my-1 text-slate-700">{line.substring(2)}</li>;
      }
      if (/^\d+\./.test(line)) {
        return <li key={index} className="ml-6 my-1 list-decimal text-slate-700">{line.substring(line.indexOf('.') + 2)}</li>;
      }

      // Emphasis
      if (line.startsWith('**') || line.includes('**')) {
        const parts = line.split('**');
        return (
          <p key={index} className="my-2 text-slate-700">
            {parts.map((part, i) => i % 2 === 1 ? <strong key={i}>{part}</strong> : part)}
          </p>
        );
      }

      // Tables
      if (line.includes('|')) {
        const cells = line.split('|').filter(cell => cell.trim());
        const isHeader = line.includes('---');
        if (isHeader) return <tr key={index} className="border-b-2 border-slate-300"></tr>;
        return (
          <tr key={index} className="border-b">
            {cells.map((cell, i) => (
              <td key={i} className="px-4 py-2 text-slate-700">{cell.trim()}</td>
            ))}
          </tr>
        );
      }

      // Horizontal rule
      if (line === '---' || line === '***') {
        return <hr key={index} className="my-6 border-slate-300" />;
      }

      // Regular paragraphs
      if (line.trim() === '') {
        return <div key={index} className="h-2" />;
      }

      return <p key={index} className="my-2 text-slate-700">{line}</p>;
    });
  };

  return (
    <div className="flex h-[calc(100vh-300px)] gap-4">
      {/* Sidebar - Document List */}
      <div className="w-1/3 border-r pr-4 overflow-y-auto">
        <div className="mb-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <BookOpen className="text-rose-500" />
              Documentation
            </h2>
            <button
              onClick={handleSync}
              disabled={syncing}
              className="flex items-center gap-2 px-3 py-2 bg-rose-500 text-white rounded-lg hover:bg-rose-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              title="Sync documentation files from root to public folder"
            >
              <RefreshCw className={syncing ? 'animate-spin' : ''} size={18} />
              {syncing ? 'Syncing...' : 'Sync Docs'}
            </button>
          </div>

          {/* Search */}
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search documentation..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* Category Filter */}
          <div className="flex gap-2 flex-wrap mb-4">
            {categories.map(category => (
              <Button
                key={category}
                variant={selectedCategory === category ? "default" : "secondary"}
                size="sm"
                className={selectedCategory === category ? "bg-rose-500 hover:bg-rose-600" : ""}
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </Button>
            ))}
          </div>
        </div>

        {/* Document List */}
        <div className="space-y-2">
          {loading ? (
            <div className="text-center text-slate-500 py-8">
              Loading documentation...
            </div>
          ) : filteredDocs.length > 0 ? (
            filteredDocs.map(doc => (
              <button
                key={doc.name}
                onClick={() => loadDocument(doc)}
                className={`w-full text-left p-3 rounded-lg border transition-all ${
                  selectedDoc?.name === doc.name
                    ? 'bg-rose-50 border-rose-500 shadow-md'
                    : 'hover:bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  <FileText size={18} className="text-rose-500 mt-1 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{doc.title}</div>
                    <div className="text-xs text-slate-500 mt-1">
                      <span className="bg-slate-100 px-2 py-1 rounded">{doc.category}</span>
                    </div>
                  </div>
                </div>
              </button>
            ))
          ) : (
            <div className="text-center text-slate-500 py-8">
              No documentation found
            </div>
          )}
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto">
        {selectedDoc ? (
          <div className="prose max-w-none">
            <div className="mb-6 pb-4 border-b">
              <div className="flex items-center gap-2 mb-2">
                <span className="bg-rose-100 text-rose-700 px-3 py-1 rounded-full text-sm font-medium">
                  {selectedDoc.category}
                </span>
              </div>
              <h1 className="text-3xl font-bold text-slate-800">{selectedDoc.title}</h1>
            </div>
            <div className="markdown-content">
              {renderMarkdown(docContent)}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center h-full text-slate-400">
            <div className="text-center">
              <BookOpen size={64} className="mx-auto mb-4 opacity-50" />
              <p className="text-lg">Select a document to view</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

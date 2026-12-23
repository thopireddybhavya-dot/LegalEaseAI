import React, { useState, useMemo } from 'react';
import {
  Search,
  Upload,
  Trash2,
  MessageSquare,
  Download,
  ArrowUpRight,
  ScanLine,
  Loader2,
} from 'lucide-react';
import type { LegalDocumentSummary, RiskLevel } from '../../types/legal';

interface DocumentsViewProps {
  documents: LegalDocumentSummary[];
  globalSearch: string;
  onUploadClick: () => void;
  onOpenDocument: (doc: LegalDocumentSummary, tab?: string) => void;
  onOpenChat: (doc: LegalDocumentSummary) => void;
  onDownloadReport: (doc: LegalDocumentSummary) => Promise<void>;
  onDeleteDocument: (doc: LegalDocumentSummary) => Promise<void>;
}

export function DocumentsView({
  documents,
  globalSearch,
  onUploadClick,
  onOpenDocument,
  onOpenChat,
  onDownloadReport,
  onDeleteDocument,
}: DocumentsViewProps) {
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskLevel>('All');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const effectiveQuery = (search || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return documents.filter((doc) => {
      if (riskFilter !== 'All' && doc.riskLevel !== riskFilter) return false;
      if (!effectiveQuery) return true;
      return (
        doc.title.toLowerCase().includes(effectiveQuery) ||
        doc.docType.toLowerCase().includes(effectiveQuery) ||
        doc.summaryOneSentence.toLowerCase().includes(effectiveQuery)
      );
    });
  }, [documents, riskFilter, effectiveQuery]);

  const handleReport = async (doc: LegalDocumentSummary) => {
    setBusyId(doc.id);
    try {
      await onDownloadReport(doc);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: LegalDocumentSummary) => {
    setBusyId(doc.id);
    try {
      await onDeleteDocument(doc);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Document Library
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {documents.length} analyzed contract{documents.length === 1 ? '' : 's'} stored securely in your workspace.
          </p>
        </div>
        <button
          onClick={onUploadClick}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-4 h-4" />
          Upload Contract
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, type, or summary..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
          {(['All', 'High', 'Medium', 'Low'] as const).map((level) => (
            <button
              key={level}
              onClick={() => setRiskFilter(level)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                riskFilter === level
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {level === 'Low' ? 'Safe' : level === 'All' ? 'All' : `${level} Risk`}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            {documents.length === 0 ? 'No contracts analyzed yet' : 'No documents match your filter'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {documents.length === 0
              ? 'Upload your first legal agreement to unlock risk analysis and source-cited Q&A.'
              : 'Try adjusting your search query or switching the risk filter.'}
          </p>
          {documents.length === 0 && (
            <button
              onClick={onUploadClick}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
            >
              Upload First Document
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    {doc.docType} · {doc.classificationConfidence}% match
                  </span>
                  <span
                    className={`font-medium shrink-0 ${
                      doc.riskLevel === 'High'
                        ? 'text-red-600 dark:text-red-400'
                        : doc.riskLevel === 'Medium'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {doc.riskLevel} Risk
                  </span>
                </div>

                <button
                  onClick={() => onOpenDocument(doc)}
                  className="text-left text-base font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors line-clamp-2"
                >
                  {doc.title}
                </button>

                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                  {doc.summaryOneSentence}
                </p>

                <div className="flex items-center gap-3 pt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                  <span>Score {doc.overallRiskScore}/100</span>
                  <span>·</span>
                  <span>{doc.clauseCount} clauses</span>
                  <span>·</span>
                  <span>{doc.pageCount}p</span>
                  {doc.isScanned && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-sans text-blue-600 dark:text-blue-400">
                        <ScanLine className="w-3 h-3" /> OCR
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onOpenChat(doc)}
                    title="Ask AI (Grounded RAG)"
                    className="p-2 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleReport(doc)}
                    disabled={busyId === doc.id}
                    title="Download PDF Report"
                    className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                  >
                    {busyId === doc.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                  </button>
                  {confirmDeleteId === doc.id ? (
                    <button
                      onClick={() => handleDelete(doc)}
                      disabled={busyId === doc.id}
                      className="px-2 py-1 rounded text-xs font-medium bg-red-600 text-white hover:bg-red-700"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      onClick={() => setConfirmDeleteId(doc.id)}
                      title="Delete Document"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  onClick={() => onOpenDocument(doc)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Open Analysis <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

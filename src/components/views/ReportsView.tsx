import React, { useState } from 'react';
import { Download, FileText, Loader2 } from 'lucide-react';
import type { LegalDocumentSummary } from '../../types/legal';

interface ReportsViewProps {
  documents: LegalDocumentSummary[];
  onDownloadReport: (doc: LegalDocumentSummary) => Promise<void>;
  onNavigateUpload: () => void;
}

export function ReportsView({ documents, onDownloadReport, onNavigateUpload }: ReportsViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDownload = async (doc: LegalDocumentSummary) => {
    setBusyId(doc.id);
    try {
      await onDownloadReport(doc);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Executive PDF Reports
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Generate clean, shareable PDF reports containing summary, risk score, clause breakdowns, rights, responsibilities, important dates, and recommendations.
        </p>
      </div>

      {documents.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <FileText className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            No documents available for reporting
          </p>
          <button
            onClick={onNavigateUpload}
            className="mt-1 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
          >
            Upload Contract
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {doc.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {doc.docType} · Safety Score {doc.overallRiskScore}/100 ({doc.riskLevel} Risk) · {doc.clauseCount} clauses · {doc.pageCount} pages
                </p>
              </div>
              <button
                onClick={() => handleDownload(doc)}
                disabled={busyId === doc.id}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {busyId === doc.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Download PDF
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

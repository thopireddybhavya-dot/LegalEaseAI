import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { AlertOctagon, AlertTriangle, ShieldCheck, ArrowUpRight } from 'lucide-react';
import type { LegalDocumentSummary } from '../../types/legal';

interface RiskAnalysisViewProps {
  documents: LegalDocumentSummary[];
  onOpenDocument: (doc: LegalDocumentSummary, tab?: string) => void;
  onNavigateUpload: () => void;
}

export function RiskAnalysisView({
  documents,
  onOpenDocument,
  onNavigateUpload,
}: RiskAnalysisViewProps) {
  const totals = useMemo(() => {
    return documents.reduce(
      (acc, d) => ({
        high: acc.high + d.highRiskCount,
        medium: acc.medium + d.mediumRiskCount,
        low: acc.low + d.lowRiskCount,
      }),
      { high: 0, medium: 0, low: 0 }
    );
  }, [documents]);

  const chartData = documents.slice(0, 8).map((d) => ({
    name: d.title.length > 15 ? `${d.title.slice(0, 13)}…` : d.title,
    High: d.highRiskCount,
    Medium: d.mediumRiskCount,
    Low: d.lowRiskCount,
  }));

  const sortedByRisk = [...documents].sort((a, b) => a.overallRiskScore - b.overallRiskScore);

  if (documents.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
        <p className="text-base font-semibold text-slate-900 dark:text-white">
          No risk analysis data yet
        </p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Upload a contract to generate clause-level risk scores and safety rankings.
        </p>
        <button
          onClick={onNavigateUpload}
          className="mt-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
        >
          Upload Contract
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Risk Analysis Center
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Portfolio-wide clause severity breakdown prioritized from lowest safety score upward.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
            <AlertOctagon className="w-5 h-5" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {totals.high}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">High Risk Clauses</p>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {totals.medium}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Medium Risk Clauses</p>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {totals.low}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Low Risk Clauses</p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
          Clause Risk Composition by Contract
        </h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0F172A',
                  border: '1px solid #1E293B',
                  borderRadius: '8px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="High" stackId="a" fill="#DC2626" radius={[0, 0, 0, 0]} />
              <Bar dataKey="Medium" stackId="a" fill="#D97706" />
              <Bar dataKey="Low" stackId="a" fill="#16A34A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Priority Review Queue (Riskiest First)
          </h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {sortedByRisk.map((doc) => (
            <div
              key={doc.id}
              className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {doc.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {doc.docType} · {doc.highRiskCount} high · {doc.mediumRiskCount} medium · {doc.lowRiskCount} low risk
                </p>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right">
                  <p
                    className={`text-sm font-bold font-mono tabular-nums ${
                      doc.overallRiskScore < 45
                        ? 'text-red-600 dark:text-red-400'
                        : doc.overallRiskScore < 75
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {doc.overallRiskScore}/100
                  </p>
                  <p className="text-xs text-slate-400">Safety Score</p>
                </div>
                <button
                  onClick={() => onOpenDocument(doc, 'clauses')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Inspect Clauses <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

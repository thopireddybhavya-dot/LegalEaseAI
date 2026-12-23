import React, { useEffect, useState, useMemo } from 'react';
import { Users, FileText, ShieldCheck, Activity, Loader2 } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { listAllDocumentsAdmin, listAllUsersAdmin } from '../../lib/db';
import type { LegalDocumentSummary, UserProfileRecord } from '../../types/legal';

export function AdminView() {
  const [docs, setDocs] = useState<LegalDocumentSummary[]>([]);
  const [users, setUsers] = useState<UserProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([listAllDocumentsAdmin(100), listAllUsersAdmin(100)])
      .then(([d, u]) => {
        setDocs(d);
        setUsers(u);
      })
      .catch((err) => setError(err?.message || 'Admin access required.'))
      .finally(() => setLoading(false));
  }, []);

  const docTypeData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of docs) {
      counts.set(d.docType, (counts.get(d.docType) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([type, count]) => ({ type, count }));
  }, [docs]);

  const totalClauses = docs.reduce((acc, d) => acc + d.clauseCount, 0);
  const scannedCount = docs.filter((d) => d.isScanned).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 gap-2 text-sm text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        Loading platform analytics...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Workspace Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Document classification breakdown, extracted clauses, and OCR processing volume for this workspace.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <p className="mt-3 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {users.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Registered Users</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <FileText className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          <p className="mt-3 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {docs.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Total Documents</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <p className="mt-3 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {totalClauses}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Clauses Extracted</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <p className="mt-3 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {scannedCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">OCR Scanned Docs</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Documents by Classification
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={docTypeData} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="type" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid #1E293B',
                    borderRadius: '8px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" fill="#6D28D9" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Registered Users ({users.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {users.map((u) => (
              <div key={u.uid} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-white truncate">{u.displayName}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{u.email}</p>
                </div>
                <span className="text-xs text-slate-400 uppercase font-mono shrink-0">
                  {u.preferredLanguage}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { GitCompare, Loader2, AlertCircle, PlusCircle, MinusCircle, Edit3 } from 'lucide-react';
import type { LegalDocumentSummary, ContractComparisonRecord, DiffItem } from '../../types/legal';
import { getDocumentAnalysis, saveComparison, listComparisons, logActivity } from '../../lib/db';
import { compareContractsApi } from '../../lib/api';

interface CompareViewProps {
  uid: string;
  documents: LegalDocumentSummary[];
  onNavigateUpload: () => void;
}

export function CompareView({ uid, documents, onNavigateUpload }: CompareViewProps) {
  const [leftId, setLeftId] = useState(documents[0]?.id || '');
  const [rightId, setRightId] = useState(documents[1]?.id || documents[0]?.id || '');
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    leftTitle: string;
    rightTitle: string;
    summary: string;
    addedCount: number;
    removedCount: number;
    modifiedCount: number;
    diffs: DiffItem[];
  } | null>(null);
  const [history, setHistory] = useState<ContractComparisonRecord[]>([]);

  useEffect(() => {
    listComparisons(uid)
      .then((list) => setHistory(list))
      .catch(() => {});
  }, [uid]);

  const handleCompare = async () => {
    if (!leftId || !rightId || leftId === rightId) {
      setError('Please select two different contracts to compare.');
      return;
    }
    const leftDoc = documents.find((d) => d.id === leftId);
    const rightDoc = documents.find((d) => d.id === rightId);
    if (!leftDoc || !rightDoc) return;

    setError('');
    setComparing(true);
    try {
      const [leftCore, rightCore] = await Promise.all([
        getDocumentAnalysis(leftDoc.id),
        getDocumentAnalysis(rightDoc.id),
      ]);
      if (!leftCore || !rightCore) {
        throw new Error('Could not load clause data for one or both documents.');
      }

      const comp = await compareContractsApi({
        leftTitle: leftDoc.title,
        rightTitle: rightDoc.title,
        leftClauses: leftCore.clauses,
        rightClauses: rightCore.clauses,
      });

      const fullResult = {
        leftTitle: leftDoc.title,
        rightTitle: rightDoc.title,
        ...comp,
      };
      setResult(fullResult);

      await saveComparison({
        ownerId: uid,
        leftDocId: leftDoc.id,
        rightDocId: rightDoc.id,
        leftTitle: leftDoc.title,
        rightTitle: rightDoc.title,
        summary: comp.summary,
        addedCount: comp.addedCount,
        removedCount: comp.removedCount,
        modifiedCount: comp.modifiedCount,
        diffs: comp.diffs,
      });
      await logActivity(uid, 'compare', `Compared ${leftDoc.title} vs ${rightDoc.title}`, `${comp.addedCount} added · ${comp.removedCount} removed · ${comp.modifiedCount} modified`);
      const updatedHistory = await listComparisons(uid);
      setHistory(updatedHistory);
    } catch (err: any) {
      setError(err?.message || 'Comparison failed. Please try again.');
    } finally {
      setComparing(false);
    }
  };

  if (documents.length < 2) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
        <GitCompare className="w-8 h-8 mx-auto text-blue-600 dark:text-blue-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Upload at least two contracts to compare
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Side-by-side comparison highlights added, removed, and modified clauses with plain-language risk impact.
        </p>
        <button
          onClick={onNavigateUpload}
          className="mt-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
        >
          Upload Another Contract
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Contract Comparison
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Compare two contracts side by side to detect added, removed, and modified clauses.
        </p>
      </div>

      {/* Selector Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Baseline Contract (Contract A)
            </label>
            <select
              value={leftId}
              onChange={(e) => setLeftId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.docType})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Comparison Contract (Contract B)
            </label>
            <select
              value={rightId}
              onChange={(e) => setRightId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.docType})
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          onClick={handleCompare}
          disabled={comparing || leftId === rightId}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
        >
          {comparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitCompare className="w-4 h-4" />}
          {comparing ? 'Comparing Clauses...' : 'Run Side-by-Side Comparison'}
        </button>
      </div>

      {/* Results */}
      {result && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {result.leftTitle} vs. {result.rightTitle}
              </h2>
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">+{result.addedCount} Added</span>
                <span className="text-red-600 dark:text-red-400">-{result.removedCount} Removed</span>
                <span className="text-amber-600 dark:text-amber-400">~{result.modifiedCount} Modified</span>
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{result.summary}</p>
          </div>

          <div className="space-y-4">
            {result.diffs.map((diff, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-800/40">
                  <div className="flex items-center gap-2">
                    {diff.changeType === 'added' ? (
                      <PlusCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : diff.changeType === 'removed' ? (
                      <MinusCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                    ) : (
                      <Edit3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    )}
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {diff.title}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {diff.changeType} · Impact: {diff.riskShift}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
                  <div className="p-4 space-y-1.5">
                    <p className="text-xs text-slate-400">
                      Contract A {diff.leftPage ? `· p.${diff.leftPage}` : ''}
                    </p>
                    <p
                      className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                      style={{ fontFamily: 'var(--font-serif)' }}
                    >
                      {diff.leftText || 'Not present in baseline contract.'}
                    </p>
                  </div>
                  <div className="p-4 space-y-1.5">
                    <p className="text-xs text-slate-400">
                      Contract B {diff.rightPage ? `· p.${diff.rightPage}` : ''}
                    </p>
                    <p
                      className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                      style={{ fontFamily: 'var(--font-serif)' }}
                    >
                      {diff.rightText || 'Removed from comparison contract.'}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 bg-blue-50/40 dark:bg-blue-950/20">
                  <span className="font-semibold text-slate-900 dark:text-white">Impact: </span>
                  {diff.impactSummary}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Past Comparisons */}
      {history.length > 0 && !result && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Comparisons</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {history.map((item) => (
              <button
                key={item.id}
                onClick={() =>
                  setResult({
                    leftTitle: item.leftTitle,
                    rightTitle: item.rightTitle,
                    summary: item.summary,
                    addedCount: item.addedCount,
                    removedCount: item.removedCount,
                    modifiedCount: item.modifiedCount,
                    diffs: item.diffs,
                  })
                }
                className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition-colors"
              >
                <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                  {item.leftTitle} vs. {item.rightTitle}
                </span>
                <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0 ml-3">
                  +{item.addedCount} / -{item.removedCount} / ~{item.modifiedCount}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

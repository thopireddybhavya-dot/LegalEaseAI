import React, { useState, useMemo } from 'react';
import { Search, Loader2, BookOpen, Plus } from 'lucide-react';
import { CORE_LEGAL_GLOSSARY } from '../../lib/glossaryBase';
import { defineGlossaryTerm } from '../../lib/api';
import type { GlossaryEntry, SupportedLanguage } from '../../types/legal';

interface GlossaryViewProps {
  language: SupportedLanguage;
}

export function GlossaryView({ language }: GlossaryViewProps) {
  const [query, setQuery] = useState('');
  const [customEntries, setCustomEntries] = useState<GlossaryEntry[]>([]);
  const [selected, setSelected] = useState<GlossaryEntry | null>(CORE_LEGAL_GLOSSARY[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const allEntries = useMemo(() => {
    const map = new Map<string, GlossaryEntry>();
    for (const g of [...customEntries, ...CORE_LEGAL_GLOSSARY]) {
      map.set(g.term.toLowerCase(), g);
    }
    return Array.from(map.values());
  }, [customEntries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter(
      (g) =>
        g.term.toLowerCase().includes(q) ||
        g.meaning.toLowerCase().includes(q) ||
        g.simpleExplanation.toLowerCase().includes(q)
    );
  }, [query, allEntries]);

  const handleLookupCustom = async () => {
    const term = query.trim();
    if (term.length < 2) return;
    setError('');
    setLoading(true);
    try {
      const entry = await defineGlossaryTerm(term, language);
      setCustomEntries((prev) => [entry, ...prev]);
      setSelected(entry);
    } catch (err: any) {
      setError(err?.message || 'Failed to define term.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Legal Glossary
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Select any term for its formal meaning, plain-English translation, and a real-world example—or look up any legal phrase using AI.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-lg">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search or enter any legal term (e.g., Subrogation)..."
            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
        <button
          onClick={handleLookupCustom}
          disabled={loading || query.trim().length < 2}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Define with AI
        </button>
      </div>

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
          {filtered.map((item) => (
            <button
              key={item.term}
              onClick={() => setSelected(item)}
              className={`w-full px-4 py-3 text-left transition-colors ${
                selected?.term === item.term
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-800 dark:text-slate-200'
              }`}
            >
              <p className="text-sm font-medium">{item.term}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.simpleExplanation}
              </p>
            </button>
          ))}
        </div>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7">
          {selected ? (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Defined Legal Term</p>
                  <h2
                    className="text-2xl font-semibold text-slate-900 dark:text-white"
                    style={{ fontFamily: 'var(--font-serif)' }}
                  >
                    {selected.term}
                  </h2>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Formal Meaning
                </h3>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {selected.meaning}
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Simple Explanation
                </h3>
                <p className="text-base text-slate-900 dark:text-white leading-relaxed">
                  {selected.simpleExplanation}
                </p>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 space-y-1">
                <h3 className="text-xs font-semibold text-purple-600 dark:text-purple-400">
                  Real-World Example
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selected.example}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">Select a term from the list.</p>
          )}
        </div>
      </div>
    </div>
  );
}

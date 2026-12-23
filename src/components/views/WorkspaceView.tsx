import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Download,
  Globe,
  ShieldCheck,
  AlertTriangle,
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Search,
  BookOpen,
  Loader2,
  ScanLine,
  X,
} from 'lucide-react';
import {
  LANGUAGE_LABELS,
  type LegalDocumentSummary,
  type DocumentAnalysisPayload,
  type SupportedLanguage,
  type TranslatedExplanations,
  type GlossaryEntry,
  type ExtractedClause,
} from '../../types/legal';
import { translateDocumentExplanations } from '../../lib/api';
import { CORE_LEGAL_GLOSSARY } from '../../lib/glossaryBase';

export type WorkspaceTab = 'summary' | 'clauses' | 'rights' | 'deadlines' | 'source';

interface WorkspaceViewProps {
  docMeta: LegalDocumentSummary;
  analysis: DocumentAnalysisPayload | null;
  loading: boolean;
  defaultLanguage: SupportedLanguage;
  initialTab?: WorkspaceTab;
  highlightTarget?: { pageNumber: number; excerpt?: string } | null;
  onBack: () => void;
  onAskChat: () => void;
  onDownloadReport: () => void;
  onClearHighlight?: () => void;
}

export function WorkspaceView({
  docMeta,
  analysis,
  loading,
  defaultLanguage,
  initialTab = 'summary',
  highlightTarget,
  onBack,
  onAskChat,
  onDownloadReport,
  onClearHighlight,
}: WorkspaceViewProps) {
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [expandedClauseId, setExpandedClauseId] = useState<string | null>(null);
  const [clauseRiskFilter, setClauseRiskFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All');
  const [sourceSearch, setSourceSearch] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>(defaultLanguage);
  const [translations, setTranslations] = useState<Partial<Record<SupportedLanguage, TranslatedExplanations>>>({});
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');
  const [selectedGlossary, setSelectedGlossary] = useState<GlossaryEntry | null>(null);

  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (highlightTarget && analysis) {
      setTab('source');
      if (highlightTarget.excerpt) {
        setSourceSearch(highlightTarget.excerpt.slice(0, 60));
      }
      setTimeout(() => {
        const el = pageRefs.current[highlightTarget.pageNumber];
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }, [highlightTarget, analysis]);

  const activeTranslation = language !== 'en' ? translations[language] : undefined;

  const handleLanguageChange = async (target: SupportedLanguage) => {
    setLanguage(target);
    setTranslateError('');
    if (target === 'en' || !analysis || translations[target]) return;

    setTranslating(true);
    try {
      const result = await translateDocumentExplanations({
        targetLanguage: target,
        summaryOneSentence: docMeta.summaryOneSentence,
        summaryOneMinute: docMeta.summaryOneMinute,
        summaryExecutive: docMeta.summaryExecutive,
        summaryBullets: docMeta.summaryBullets,
        clauses: analysis.clauses,
        rights: analysis.rights,
        responsibilities: analysis.responsibilities,
        recommendations: analysis.recommendations,
      });
      setTranslations((prev) => ({ ...prev, [target]: result }));
    } catch (err: any) {
      setTranslateError(err?.message || 'Translation failed. Showing English explanations.');
      setLanguage('en');
    } finally {
      setTranslating(false);
    }
  };

  const combinedGlossary = useMemo(() => {
    const map = new Map<string, GlossaryEntry>();
    for (const g of CORE_LEGAL_GLOSSARY) map.set(g.term.toLowerCase(), g);
    for (const g of analysis?.glossary || []) map.set(g.term.toLowerCase(), g);
    return Array.from(map.values());
  }, [analysis]);

  const filteredClauses = useMemo(() => {
    const list = analysis?.clauses || [];
    if (clauseRiskFilter === 'All') return list;
    return list.filter((c) => c.riskLevel === clauseRiskFilter);
  }, [analysis, clauseRiskFilter]);

  const renderHighlightedText = (text: string, query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return text;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escaped})`, 'gi');
    const parts = text.split(regex);
    const needle = trimmed.toLowerCase();
    return parts.map((part, idx) =>
      part.toLowerCase() === needle ? (
        <mark
          key={idx}
          className="bg-amber-200/80 dark:bg-amber-500/40 text-slate-900 dark:text-white rounded px-0.5"
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );
  };

  const findTermsInClause = (clause: ExtractedClause) => {
    const hay = `${clause.title} ${clause.originalText}`.toLowerCase();
    return combinedGlossary.filter((g) => hay.includes(g.term.toLowerCase())).slice(0, 5);
  };

  if (loading || !analysis) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-slate-500 dark:text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        <p className="text-sm">Loading structured contract analysis...</p>
      </div>
    );
  }

  const scoreTone =
    docMeta.overallRiskScore >= 75
      ? 'text-emerald-600 dark:text-emerald-400'
      : docMeta.overallRiskScore >= 45
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400';

  const summaryOneSentence = activeTranslation?.summaryOneSentence || docMeta.summaryOneSentence;
  const summaryOneMinute = activeTranslation?.summaryOneMinute || docMeta.summaryOneMinute;
  const summaryExecutive = activeTranslation?.summaryExecutive || docMeta.summaryExecutive;
  const summaryBullets = activeTranslation?.summaryBullets || docMeta.summaryBullets;
  const recommendations = activeTranslation?.recommendations || analysis.recommendations;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4">
        <button
          onClick={onBack}
          className="self-start inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Library
        </button>

        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-blue-600 dark:text-blue-400">{docMeta.docType}</span>
              <span>·</span>
              <span className="tabular-nums">{docMeta.classificationConfidence}% confidence</span>
              <span>·</span>
              <span className="tabular-nums">{docMeta.pageCount} pages</span>
              <span>·</span>
              <span className="tabular-nums">{docMeta.clauseCount} clauses</span>
              {docMeta.isScanned && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-400">
                    <ScanLine className="w-3.5 h-3.5" /> OCR Processed
                  </span>
                </>
              )}
            </div>
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              {docMeta.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Language Switcher */}
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
              <Globe className="w-4 h-4 text-slate-400" />
              <select
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
                disabled={translating}
                className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
                aria-label="Explanation language"
              >
                {Object.entries(LANGUAGE_LABELS).map(([code, meta]) => (
                  <option key={code} value={code} className="bg-white dark:bg-slate-900">
                    {meta.native} ({meta.name})
                  </option>
                ))}
              </select>
              {translating && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
            </div>

            <button
              onClick={onDownloadReport}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              PDF Report
            </button>

            <button
              onClick={onAskChat}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Ask AI (RAG)
            </button>
          </div>
        </div>

        {translateError && (
          <p className="text-xs text-red-600 dark:text-red-400">{translateError}</p>
        )}
      </div>

      {/* Score Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-4 gap-5 items-center">
        <div className="flex items-center gap-4">
          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center rounded-full border-4 border-slate-100 dark:border-slate-800">
            <span className={`text-xl font-bold font-mono tabular-nums ${scoreTone}`}>
              {docMeta.overallRiskScore}
            </span>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Safety Score</p>
            <p className={`text-sm font-semibold ${scoreTone}`}>{docMeta.riskLevel} Risk</p>
            <p className="text-xs text-slate-400">out of 100</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <AlertOctagon className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
          <div>
            <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {docMeta.highRiskCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">High Risk Clauses</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <div>
            <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {docMeta.mediumRiskCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Medium Risk Clauses</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div>
            <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {docMeta.lowRiskCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Low Risk Clauses</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-6 overflow-x-auto">
        {(
          [
            { id: 'summary', label: 'Summary' },
            { id: 'clauses', label: `Clauses (${analysis.clauses.length})` },
            { id: 'rights', label: 'Rights & Responsibilities' },
            { id: 'deadlines', label: `Timeline (${analysis.deadlines.length})` },
            { id: 'source', label: `Source & Search (${analysis.pages.length}p)` },
          ] as Array<{ id: WorkspaceTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB: SUMMARY */}
      {tab === 'summary' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">One-Sentence Summary</p>
              <p className="text-base font-medium text-slate-900 dark:text-white leading-relaxed">
                {summaryOneSentence}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <p className="text-xs font-medium text-purple-600 dark:text-purple-400">One-Minute Summary</p>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {summaryOneMinute}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Executive Summary</p>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {summaryExecutive}
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Key Bullet Takeaways
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {summaryBullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            {recommendations.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Recommended Precautions
                </h3>
                <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                  {recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: CLAUSES */}
      {tab === 'clauses' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
              {(['All', 'High', 'Medium', 'Low'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setClauseRiskFilter(r)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    clauseRiskFilter === r
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {r === 'All' ? 'All Clauses' : `${r} Risk`}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Original legal text remains verbatim even when explanations are translated.
            </p>
          </div>

          <div className="space-y-3">
            {filteredClauses.map((clause) => {
              const isOpen = expandedClauseId === clause.id;
              const tClause = activeTranslation?.clauses?.[clause.id];
              const clauseTerms = findTermsInClause(clause);
              const riskTone =
                clause.riskLevel === 'High'
                  ? 'text-red-600 dark:text-red-400'
                  : clause.riskLevel === 'Medium'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400';

              return (
                <div
                  key={clause.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedClauseId(isOpen ? null : clause.id)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{clause.category}</span>
                        <span>·</span>
                        <span className="tabular-nums">Page {clause.pageNumber}</span>
                        <span>·</span>
                        <span>{clause.difficulty} reading level</span>
                        <span>·</span>
                        <span className={`font-medium ${riskTone}`}>{clause.riskLevel} Risk</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {clause.title}
                      </h3>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
                      {/* Plain Language Explanation */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                            Simple Explanation
                          </p>
                          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                            {tClause?.simpleExplanation || clause.simpleExplanation}
                          </p>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-purple-600 dark:text-purple-400">
                            Real-World Example
                          </p>
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                            {tClause?.realWorldExample || clause.realWorldExample}
                          </p>
                        </div>
                      </div>

                      {/* Risk Breakdown */}
                      <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white mb-1">Why This Matters</p>
                          <p className="text-slate-600 dark:text-slate-300">
                            {tClause?.riskReason || clause.riskReason}
                          </p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white mb-1">Potential Consequence</p>
                          <p className="text-slate-600 dark:text-slate-300">
                            {tClause?.potentialConsequences || clause.potentialConsequences}
                          </p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white mb-1">Suggested Precaution</p>
                          <p className="text-slate-600 dark:text-slate-300">
                            {tClause?.suggestedPrecautions || clause.suggestedPrecautions}
                          </p>
                        </div>
                      </div>

                      {/* Verbatim Original Clause */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Original Clause (Verbatim · Page {clause.pageNumber})
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setSourceSearch(clause.originalText.slice(0, 48));
                              setTab('source');
                              setTimeout(() => {
                                pageRefs.current[clause.pageNumber]?.scrollIntoView({
                                  behavior: 'smooth',
                                  block: 'center',
                                });
                              }, 120);
                            }}
                            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            View in source page →
                          </button>
                        </div>
                        <blockquote
                          className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-300 leading-relaxed italic"
                          style={{ fontFamily: 'var(--font-serif)' }}
                        >
                          “{clause.originalText}”
                        </blockquote>
                      </div>

                      {/* Clickable Legal Glossary Terms */}
                      {clauseTerms.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            <BookOpen className="w-3.5 h-3.5" /> Glossary terms:
                          </span>
                          {clauseTerms.map((g) => (
                            <button
                              key={g.term}
                              type="button"
                              onClick={() => setSelectedGlossary(g)}
                              className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                            >
                              {g.term}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: RIGHTS & RESPONSIBILITIES */}
      {tab === 'rights' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Your Rights ({analysis.rights.length})
            </h3>
            {analysis.rights.map((r) => {
              const t = activeTranslation?.rights?.[r.id];
              return (
                <div
                  key={r.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t?.title || r.title}
                    </h4>
                    <span className="text-xs font-mono text-slate-400 shrink-0 tabular-nums">
                      p.{r.pageNumber}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {t?.description || r.description}
                  </p>
                  <p className="text-xs text-slate-400">Ref: {r.clauseRef}</p>
                </div>
              );
            })}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Your Responsibilities ({analysis.responsibilities.length})
            </h3>
            {analysis.responsibilities.map((r) => {
              const t = activeTranslation?.responsibilities?.[r.id];
              return (
                <div
                  key={r.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t?.title || r.title}
                    </h4>
                    <span className="text-xs font-mono text-slate-400 shrink-0 tabular-nums">
                      p.{r.pageNumber}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {t?.description || r.description}
                  </p>
                  <p className="text-xs text-slate-400">Ref: {r.clauseRef}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: DEADLINES TIMELINE */}
      {tab === 'deadlines' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-6">
            <CalendarClock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Extracted Dates & Milestones Timeline
            </h3>
          </div>
          {analysis.deadlines.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              No explicit dates or notice deadlines were found in this contract.
            </p>
          ) : (
            <div className="relative pl-6 space-y-6 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
              {analysis.deadlines.map((d) => (
                <div key={d.id} className="relative">
                  <span className="absolute -left-6 top-1.5 w-3.5 h-3.5 rounded-full bg-white dark:bg-slate-900 border-2 border-blue-600" />
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div>
                      <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                        {d.type}
                      </span>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {d.label}
                      </h4>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                      {d.date} · p.{d.pageNumber}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {d.detail}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: SOURCE & SEARCH */}
      {tab === 'source' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative max-w-md w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sourceSearch}
                onChange={(e) => setSourceSearch(e.target.value)}
                placeholder="Search across extracted contract text..."
                className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              {sourceSearch && (
                <button
                  onClick={() => {
                    setSourceSearch('');
                    onClearHighlight?.();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {analysis.pages.length} page{analysis.pages.length === 1 ? '' : 's'} preserved
            </p>
          </div>

          <div className="space-y-4">
            {analysis.pages.map((page) => {
              const isTargeted = highlightTarget?.pageNumber === page.pageNumber;
              return (
                <div
                  key={page.pageNumber}
                  ref={(el) => {
                    pageRefs.current[page.pageNumber] = el;
                  }}
                  className={`bg-white dark:bg-slate-900 border rounded-xl overflow-hidden transition-colors ${
                    isTargeted
                      ? 'border-blue-500 ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                      {page.heading}
                    </span>
                    <span className="font-mono tabular-nums shrink-0 ml-3">
                      Page {page.pageNumber}
                    </span>
                  </div>
                  <div
                    className="p-6 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap"
                    style={{ fontFamily: 'var(--font-serif)' }}
                  >
                    {renderHighlightedText(page.text, sourceSearch)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Glossary Definition Drawer Modal */}
      {selectedGlossary && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
          onClick={() => setSelectedGlossary(null)}
        >
          <div
            className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Legal Glossary</p>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedGlossary.term}
                </h3>
              </div>
              <button
                onClick={() => setSelectedGlossary(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm leading-relaxed">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0.5">Meaning</p>
                <p className="text-slate-800 dark:text-slate-200">{selectedGlossary.meaning}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0.5">In Simple English</p>
                <p className="text-slate-700 dark:text-slate-300">{selectedGlossary.simpleExplanation}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">Example: </span>
                {selectedGlossary.example}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

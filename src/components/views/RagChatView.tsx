import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Loader2,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  Globe,
  FileText,
  BookOpen,
} from 'lucide-react';
import {
  LANGUAGE_LABELS,
  type LegalDocumentSummary,
  type DocumentAnalysisPayload,
  type ChatMessageRecord,
  type SupportedLanguage,
  type CitationItem,
} from '../../types/legal';
import { askGroundedRag } from '../../lib/api';
import { getDocumentAnalysis, listChatMessages, saveChatMessage, logActivity } from '../../lib/db';

interface RagChatViewProps {
  uid: string;
  documents: LegalDocumentSummary[];
  initialDocId?: string | null;
  defaultLanguage: SupportedLanguage;
  onJumpToCitation: (doc: LegalDocumentSummary, pageNumber: number, excerpt: string) => void;
  onNavigateUpload: () => void;
}

const SUGGESTED_QUESTIONS = [
  'Can I terminate this contract early, and is there a penalty?',
  'What are my exact payment obligations and due dates?',
  'Does this contract renew automatically?',
  'What happens if I miss a payment or breach a term?',
  'Who owns the intellectual property or data?',
];

export function RagChatView({
  uid,
  documents,
  initialDocId,
  defaultLanguage,
  onJumpToCitation,
  onNavigateUpload,
}: RagChatViewProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>(initialDocId || documents[0]?.id || '');
  const [language, setLanguage] = useState<SupportedLanguage>(defaultLanguage);
  const [analysis, setAnalysis] = useState<DocumentAnalysisPayload | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [activeCitation, setActiveCitation] = useState<CitationItem | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const selectedDoc = documents.find((d) => d.id === selectedDocId) || null;

  useEffect(() => {
    if (initialDocId && documents.some((d) => d.id === initialDocId)) {
      setSelectedDocId(initialDocId);
    } else if (!selectedDocId && documents.length > 0) {
      setSelectedDocId(documents[0].id);
    }
  }, [initialDocId, documents, selectedDocId]);

  useEffect(() => {
    if (!selectedDocId) return;
    let active = true;
    setLoadingDoc(true);
    setError('');
    setActiveCitation(null);

    Promise.all([getDocumentAnalysis(selectedDocId), listChatMessages(uid, selectedDocId)])
      .then(([core, history]) => {
        if (!active) return;
        setAnalysis(core);
        setMessages(history);
        const lastWithCite = [...history].reverse().find((m) => m.citations && m.citations.length > 0);
        if (lastWithCite?.citations?.[0]) {
          setActiveCitation(lastWithCite.citations[0]);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Failed to load contract context.');
      })
      .finally(() => {
        if (active) setLoadingDoc(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDocId, uid]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleAsk = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? question).trim();
    if (!q || !selectedDoc || !analysis || sending) return;

    setError('');
    setQuestion('');
    setSending(true);

    try {
      const userSaved = await saveChatMessage({
        ownerId: uid,
        documentId: selectedDoc.id,
        role: 'user',
        content: q,
        language,
      });
      setMessages((prev) => [...prev, userSaved]);

      const ragRes = await askGroundedRag({
        documentId: selectedDoc.id,
        question: q,
        language,
        pages: analysis.pages,
        clauses: analysis.clauses,
      });

      const assistantSaved = await saveChatMessage({
        ownerId: uid,
        documentId: selectedDoc.id,
        role: 'assistant',
        content: ragRes.answer,
        language,
        confidence: ragRes.confidence,
        grounded: ragRes.grounded,
        citations: ragRes.citations,
      });
      setMessages((prev) => [...prev, assistantSaved]);
      if (ragRes.citations[0]) {
        setActiveCitation(ragRes.citations[0]);
      }

      logActivity(uid, 'chat', `Asked about ${selectedDoc.title}`, q.slice(0, 140), selectedDoc.id).catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'Could not generate a grounded answer. Please try again.');
    } finally {
      setSending(false);
    }
  };

  if (documents.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center">
          <BookOpen className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Upload a contract to start Grounded RAG Chat
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Once your contract is analyzed, ask questions and receive verified answers with exact page citations and quoted source excerpts.
        </p>
        <button
          onClick={onNavigateUpload}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
        >
          Upload Contract
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Grounded RAG Assistant
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Answers are strictly retrieved from the selected contract with page numbers, clause names, and verbatim excerpts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none max-w-[220px]"
            >
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id} className="bg-white dark:bg-slate-900">
                  {doc.title}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <Globe className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              {Object.entries(LANGUAGE_LABELS).map(([code, meta]) => (
                <option key={code} value={code} className="bg-white dark:bg-slate-900">
                  {meta.native}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[560px]">
        {/* Chat Stream */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-5 max-h-[520px]">
            {loadingDoc ? (
              <div className="flex items-center justify-center py-20 gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                Indexing document context...
              </div>
            ) : messages.length === 0 ? (
              <div className="py-8 space-y-5">
                <div className="text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Ask anything about {selectedDoc?.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Every reply cites the exact contract section and page using semantic vector retrieval.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl mx-auto">
                  {SUGGESTED_QUESTIONS.map((sq) => (
                    <button
                      key={sq}
                      onClick={() => handleAsk(sq)}
                      className="p-3 text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 text-xs text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {msg.role === 'assistant' && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              msg.grounded !== false
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {msg.grounded !== false ? (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5" />
                            )}
                            {msg.grounded !== false ? 'Grounded in document' : 'Not specified in document'}
                          </span>
                          {typeof msg.confidence === 'number' && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                {msg.confidence}% confidence
                              </span>
                            </>
                          )}
                        </div>

                        {msg.citations && msg.citations.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-0.5">
                            {msg.citations.map((cite, cIdx) => (
                              <button
                                key={cIdx}
                                onClick={() => setActiveCitation(cite)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs transition-colors ${
                                  activeCitation?.excerpt === cite.excerpt
                                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                                }`}
                              >
                                <span className="font-mono tabular-nums">p.{cite.pageNumber}</span>
                                <span className="truncate max-w-[140px]">{cite.clauseTitle}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                Retrieving contract excerpts and verifying citations...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={sending || loadingDoc || !analysis}
              placeholder="Ask a question about this contract..."
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <button
              type="submit"
              disabled={!question.trim() || sending || !analysis}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Ask
            </button>
          </form>
        </div>

        {/* Source Citation Inspector */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Source Citation Inspector
            </h2>

            {activeCitation && selectedDoc ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">Page {activeCitation.pageNumber}</span>
                  <span className="font-mono tabular-nums">{activeCitation.relevanceScore}% match</span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {activeCitation.clauseTitle}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeCitation.sectionRef}
                  </p>
                </div>
                <blockquote
                  className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed italic"
                  style={{ fontFamily: 'var(--font-serif)' }}
                >
                  “{activeCitation.excerpt}”
                </blockquote>
                <button
                  onClick={() =>
                    onJumpToCitation(selectedDoc, activeCitation.pageNumber, activeCitation.excerpt)
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors"
                >
                  Jump to Page {activeCitation.pageNumber}
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed py-8 text-center">
                Select a citation badge on any assistant message to inspect the exact supporting quote and jump directly to that page.
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-300">How grounding works</p>
            <p className="leading-relaxed">
              Your question is embedded via semantic vectors, matched against indexed contract clauses, and answered strictly from top-ranked excerpts.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

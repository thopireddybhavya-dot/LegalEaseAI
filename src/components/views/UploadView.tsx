import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Upload,
  FileText,
  ScanLine,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ClipboardPaste,
  BookOpen,
} from 'lucide-react';
import { analyzeFile, analyzeText, fetchSampleContracts, type SampleContractDTO } from '../../lib/api';
import { saveAnalyzedDocument } from '../../lib/db';

interface UploadViewProps {
  uid: string;
  onAnalysisComplete: (docId: string) => void;
}

const STAGES = [
  'Reading document & extracting text',
  'Running OCR if document is scanned',
  'Classifying contract & analyzing clauses',
  'Evaluating risks, rights & deadlines',
  'Saving structured analysis & citations',
];

export function UploadView({ uid, onAnalysisComplete }: UploadViewProps) {
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [samples, setSamples] = useState<SampleContractDTO[]>([]);
  const [processing, setProcessing] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [stageDetail, setStageDetail] = useState('');
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchSampleContracts()
      .then((list) => setSamples(list))
      .catch(() => {});
  }, []);

  const validateAndSetFile = (file: File) => {
    setError('');
    const maxBytes = 15 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError('File exceeds the 15 MB size limit.');
      return;
    }
    const allowed = /\.(pdf|docx|txt|jpg|jpeg|png)$/i;
    if (!allowed.test(file.name)) {
      setError('Unsupported file format. Please upload PDF, DOCX, TXT, JPG, or PNG.');
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(allowed, '').replace(/[-_]+/g, ' ').trim());
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) validateAndSetFile(file);
  };

  const runAnalysis = async (opts?: { sample?: SampleContractDTO }) => {
    setError('');
    setProcessing(true);
    setStageIdx(0);
    setStageDetail('Uploading document to server...');

    const handleProgress = (event: { step: number; message: string }) => {
      setStageIdx(Math.max(0, Math.min(STAGES.length - 1, event.step)));
      if (event.message) setStageDetail(event.message);
    };

    try {
      let result;
      if (opts?.sample) {
        result = await analyzeText(opts.sample.text, opts.sample.title, handleProgress);
      } else if (mode === 'file') {
        if (!selectedFile) {
          throw new Error('Please choose a document to analyze.');
        }
        result = await analyzeFile(selectedFile, title, handleProgress);
      } else {
        if (pastedText.trim().length < 40) {
          throw new Error('Please paste at least 40 characters of contract text.');
        }
        result = await analyzeText(pastedText.trim(), title || 'Pasted Legal Document', handleProgress);
      }

      setStageIdx(STAGES.length - 1);
      setStageDetail('Saving structured analysis & citations...');
      const docId = await saveAnalyzedDocument(uid, result);
      onAnalysisComplete(docId);
    } catch (err: any) {
      setError(err?.message || 'Document analysis failed. Please try again.');
    } finally {
      setProcessing(false);
      setStageDetail('');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Upload & Analyze Contract
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Supports PDF, scanned PDF, DOCX, TXT, JPG, and PNG up to 15 MB. Page numbers and headings are preserved for accurate RAG citations.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
        <button
          type="button"
          onClick={() => setMode('file')}
          disabled={processing}
          className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            mode === 'file'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          Upload File
        </button>
        <button
          type="button"
          onClick={() => setMode('paste')}
          disabled={processing}
          className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            mode === 'paste'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          Paste Contract Text
        </button>
      </div>

      {processing ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Analyzing document with LegalEase AI
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {stageDetail || 'Processing usually completes in 5–20 seconds depending on document length.'}
              </p>
            </div>
          </div>

          <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-blue-600 to-purple-600"
              initial={{ width: '12%' }}
              animate={{ width: `${Math.min(96, ((stageIdx + 1) / STAGES.length) * 100)}%` }}
              transition={{ duration: 0.5 }}
            />
          </div>

          <div className="space-y-3">
            {STAGES.map((label, idx) => {
              const done = idx < stageIdx;
              const current = idx === stageIdx;
              return (
                <div key={label} className="flex items-center gap-3 text-sm">
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : current ? (
                    <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" />
                  )}
                  <span
                    className={
                      done
                        ? 'text-slate-500 dark:text-slate-400'
                        : current
                        ? 'font-medium text-slate-900 dark:text-white'
                        : 'text-slate-400 dark:text-slate-500'
                    }
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </motion.div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Document Title (optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Vendor Service Agreement 2027"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          {mode === 'file' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) validateAndSetFile(f);
                }}
              />
              {selectedFile ? (
                <div className="space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <FileText className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">{selectedFile.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {(selectedFile.size / 1024).toFixed(1)} KB · Click to replace file
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="w-12 h-12 mx-auto rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Drop your contract here, or click to browse
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    PDF · Scanned PDF · DOCX · TXT · JPG · PNG (max 15 MB)
                  </p>
                  <div className="pt-1 flex items-center justify-center gap-2 text-xs text-blue-600 dark:text-blue-400">
                    <ScanLine className="w-3.5 h-3.5" />
                    Automatic OCR enabled for scanned PDFs and photos
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Contract Text
              </label>
              <textarea
                rows={10}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste the full text of your contract, NDA, lease, or employment agreement here..."
                className="w-full px-3.5 py-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-slate-100 font-serif leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
                {pastedText.length.toLocaleString()} characters
              </p>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => runAnalysis()}
              disabled={mode === 'file' ? !selectedFile : pastedText.trim().length < 40}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Analyze Document
            </button>
          </div>
        </div>
      )}

      {/* Sample Contracts (Real AI Analysis) */}
      {!processing && samples.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Try with a Sample Contract
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Selecting a sample sends its real legal text through the full AI analysis, risk scoring, and RAG indexing pipeline.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {samples.map((sample) => (
              <div
                key={sample.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
              >
                <div>
                  <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">{sample.docType}</p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {sample.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {sample.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => runAnalysis({ sample })}
                  className="self-start text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Run AI Analysis →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

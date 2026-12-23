import type {
  SupportedLanguage,
  DocumentPage,
  ExtractedClause,
  TranslatedExplanations,
  CitationItem,
  DiffItem,
  GlossaryEntry,
} from '../types/legal';

export interface SampleContractDTO {
  id: string;
  title: string;
  docType: string;
  description: string;
  text: string;
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    return data?.error || `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

export async function fetchSampleContracts(): Promise<SampleContractDTO[]> {
  const res = await fetch('/api/sample-contracts');
  if (!res.ok) throw new Error(await parseError(res));
  const data = await res.json();
  return data.samples || [];
}

export interface AnalyzeApiResponse {
  metadata: {
    title: string;
    fileName: string;
    fileType: 'pdf' | 'docx' | 'txt' | 'image' | 'text';
    fileSize: number;
    isScanned: boolean;
    pageCount: number;
    docType: string;
    classificationConfidence: number;
    overallRiskScore: number;
    riskLevel: 'Low' | 'Medium' | 'High';
    clauseCount: number;
    highRiskCount: number;
    mediumRiskCount: number;
    lowRiskCount: number;
    summaryOneSentence: string;
    summaryOneMinute: string;
    summaryExecutive: string;
    summaryBullets: string[];
    nextDeadlineDate?: string;
    nextDeadlineLabel?: string;
  };
  analysis: {
    clauses: ExtractedClause[];
    rights: Array<{ id: string; title: string; description: string; clauseRef: string; pageNumber: number }>;
    responsibilities: Array<{ id: string; title: string; description: string; clauseRef: string; pageNumber: number }>;
    deadlines: Array<{
      id: string;
      type: 'Start Date' | 'Expiry Date' | 'Renewal Date' | 'Payment Due' | 'Notice Period' | 'Milestone';
      label: string;
      date: string;
      detail: string;
      pageNumber: number;
    }>;
    glossary: GlossaryEntry[];
    recommendations: string[];
    pages: DocumentPage[];
  };
}

export async function analyzeFile(file: File, customTitle?: string): Promise<AnalyzeApiResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (customTitle?.trim()) formData.append('title', customTitle.trim());

  const res = await fetch('/api/analyze', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function analyzeText(text: string, title?: string): Promise<AnalyzeApiResponse> {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, title }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export interface ChatApiResponse {
  answer: string;
  confidence: number;
  grounded: boolean;
  citations: CitationItem[];
  retrievedCount: number;
}

export async function askGroundedRag(params: {
  documentId: string;
  question: string;
  language: SupportedLanguage;
  pages: DocumentPage[];
  clauses: ExtractedClause[];
}): Promise<ChatApiResponse> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      documentId: params.documentId,
      question: params.question,
      language: params.language,
      pages: params.pages,
      clauses: params.clauses.map((c) => ({
        title: c.title,
        category: c.category,
        pageNumber: c.pageNumber,
        originalText: c.originalText,
      })),
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function translateDocumentExplanations(params: {
  targetLanguage: 'te' | 'hi' | 'ta';
  summaryOneSentence: string;
  summaryOneMinute: string;
  summaryExecutive: string;
  summaryBullets: string[];
  clauses: ExtractedClause[];
  rights: Array<{ id: string; title: string; description: string }>;
  responsibilities: Array<{ id: string; title: string; description: string }>;
  recommendations: string[];
}): Promise<TranslatedExplanations> {
  const res = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetLanguage: params.targetLanguage,
      summaryOneSentence: params.summaryOneSentence,
      summaryOneMinute: params.summaryOneMinute,
      summaryExecutive: params.summaryExecutive,
      summaryBullets: params.summaryBullets,
      clauses: params.clauses.map((c) => ({
        id: c.id,
        simpleExplanation: c.simpleExplanation,
        realWorldExample: c.realWorldExample,
        riskReason: c.riskReason,
        potentialConsequences: c.potentialConsequences,
        suggestedPrecautions: c.suggestedPrecautions,
      })),
      rights: params.rights.map((r) => ({ id: r.id, title: r.title, description: r.description })),
      responsibilities: params.responsibilities.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
      })),
      recommendations: params.recommendations,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function compareContractsApi(params: {
  leftTitle: string;
  rightTitle: string;
  leftClauses: ExtractedClause[];
  rightClauses: ExtractedClause[];
}): Promise<{
  summary: string;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  diffs: DiffItem[];
}> {
  const res = await fetch('/api/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      leftTitle: params.leftTitle,
      rightTitle: params.rightTitle,
      leftClauses: params.leftClauses.map((c) => ({
        category: c.category,
        title: c.title,
        pageNumber: c.pageNumber,
        originalText: c.originalText,
      })),
      rightClauses: params.rightClauses.map((c) => ({
        category: c.category,
        title: c.title,
        pageNumber: c.pageNumber,
        originalText: c.originalText,
      })),
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function defineGlossaryTerm(
  term: string,
  language: SupportedLanguage
): Promise<GlossaryEntry> {
  const res = await fetch('/api/glossary-define', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ term, language }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

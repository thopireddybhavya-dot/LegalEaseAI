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
  const status = res.status;
  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    try {
      const data = await res.json();
      if (data?.error) return String(data.error);
    } catch {
      // fall through to status-based messages
    }
  } else {
    // Drain non-JSON body safely (e.g., proxy HTML error page)
    await res.text().catch(() => '');
  }

  if (status === 504) {
    return 'The request timed out (504 Gateway Timeout) while analyzing your document. Please try a shorter contract or try again shortly.';
  }
  if (status === 502 || status === 503) {
    return `The analysis service is temporarily unavailable (${status}). Please wait a moment and try again.`;
  }
  if (status === 413) {
    return 'The uploaded file is too large for the server to accept. Please upload a file smaller than 15 MB.';
  }
  if (status === 429) {
    return 'AI rate limit reached. Please wait a moment before trying again.';
  }
  return `Request failed (${status}). Please try again.`;
}

export interface AnalyzeProgressEvent {
  step: number;
  message: string;
}

async function performAnalyzeRequest(
  init: RequestInit,
  onProgress?: (event: AnalyzeProgressEvent) => void
): Promise<AnalyzeApiResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 95000);

  try {
    const res = await fetch('/api/analyze?stream=1', {
      ...init,
      headers: {
        ...(init.headers || {}),
        Accept: 'application/x-ndjson, application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(await parseError(res));
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/x-ndjson') || !res.body) {
      return (await res.json()) as AnalyzeApiResponse;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: AnalyzeApiResponse | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        let event: any;
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        if (event.type === 'stage') {
          onProgress?.({ step: Number(event.step) || 0, message: String(event.message || '') });
        } else if (event.type === 'error') {
          throw new Error(String(event.error || 'Document analysis failed. Please try again.'));
        } else if (event.type === 'result' && event.data) {
          finalResult = event.data as AnalyzeApiResponse;
        }
      }
    }

    if (buffer.trim()) {
      try {
        const event = JSON.parse(buffer.trim());
        if (event.type === 'error') {
          throw new Error(String(event.error || 'Document analysis failed. Please try again.'));
        }
        if (event.type === 'result' && event.data) {
          finalResult = event.data as AnalyzeApiResponse;
        }
      } catch (err: any) {
        if (err?.message && !err.message.includes('JSON')) throw err;
      }
    }

    if (!finalResult) {
      throw new Error('The analysis stream ended before returning results. Please try again.');
    }

    return finalResult;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error(
        'Document analysis timed out after waiting over 90 seconds. Please try a shorter or clearer PDF and try again.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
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

export async function analyzeFile(
  file: File,
  customTitle?: string,
  onProgress?: (event: AnalyzeProgressEvent) => void
): Promise<AnalyzeApiResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (customTitle?.trim()) formData.append('title', customTitle.trim());

  return performAnalyzeRequest({ method: 'POST', body: formData }, onProgress);
}

export async function analyzeText(
  text: string,
  title?: string,
  onProgress?: (event: AnalyzeProgressEvent) => void
): Promise<AnalyzeApiResponse> {
  return performAnalyzeRequest(
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, title }),
    },
    onProgress
  );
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

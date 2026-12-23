import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import mammoth from 'mammoth';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { SAMPLE_CONTRACTS } from './server/samples.ts';

dotenv.config();

const app = express();
const PORT = 3000;

// Trust reverse proxy so rate limiting keys on the real client IP
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// Baseline security headers (omit X-Frame-Options so AI Studio iframe preview works)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Shared Gemini client (server-side only — API key never exposed to browser)
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Per-IP sliding-window rate limiter for public endpoints (abuse & cost protection)
interface RateBucket {
  timestamps: number[];
}

function createRateLimiter(options: { name: string; windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to keep memory bounded
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [ip, bucket] of buckets.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
      if (bucket.timestamps.length === 0) {
        buckets.delete(ip);
      }
    }
  }, 5 * 60 * 1000);
  cleanupTimer.unref?.();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const bucket = buckets.get(ip) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit reached for ${options.name}. Please wait ${retryAfterSec} seconds before trying again.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(ip, bucket);
    next();
  };
}

const generalApiLimiter = createRateLimiter({
  name: 'LegalEase API',
  windowMs: 15 * 60 * 1000,
  maxRequests: 120,
});

const analyzeLimiter = createRateLimiter({
  name: 'document analysis',
  windowMs: 15 * 60 * 1000,
  maxRequests: 12,
});

const aiActionLimiter = createRateLimiter({
  name: 'AI queries',
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
});

app.use('/api', generalApiLimiter);

// Multer in-memory storage with strict size and MIME/extension filtering
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'image/jpeg',
      'image/jpg',
      'image/png',
    ];
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.pdf', '.docx', '.txt', '.jpg', '.jpeg', '.png'];
    if (allowedMimes.includes(file.mimetype) || allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Please upload PDF, DOCX, TXT, JPG, or PNG.'));
    }
  },
});

// Helper: clean JSON extraction from model output
function safeParseJson<T>(rawText: string | undefined, fallback?: T): T {
  const trimmed = (rawText || '').trim();
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch (err) {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      return JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as T;
    }
    if (fallback !== undefined) return fallback;
    throw new Error('AI returned an invalid structured response. Please try again.');
  }
}

// Helper: retry wrapper for transient Gemini errors
async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const status = err?.status || err?.code;
      const retryable = status === 429 || status === 503 || status === 500;
      if (!retryable || attempt === maxRetries) throw err;
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

// Map Gemini API errors into clear user-friendly messages
function handleGeminiError(err: any, res: express.Response) {
  const msg = String(err?.message || err || 'Unexpected server error');
  console.error('[LegalEase Server Error]', msg);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('GEMINI_API_KEY')) {
    res.status(403).json({
      error: 'Gemini API key issue. Please check Settings > Secrets in AI Studio and try again.',
    });
    return;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    res.status(429).json({
      error: 'AI rate limit or quota reached. Please wait a moment and try again.',
    });
    return;
  }
  res.status(500).json({ error: msg.slice(0, 260) });
}

// In-memory LRU vector cache for Grounded RAG embeddings
interface RagChunk {
  id: string;
  pageNumber: number;
  clauseTitle: string;
  text: string;
  embedding?: number[];
}

const vectorCache = new Map<string, { chunks: RagChunk[]; ts: number }>();
const MAX_CACHE_ENTRIES = 25;

function setVectorCache(key: string, chunks: RagChunk[]) {
  if (vectorCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = vectorCache.keys().next().value;
    if (oldestKey) vectorCache.delete(oldestKey);
  }
  vectorCache.set(key, { chunks, ts: Date.now() });
}

function buildChunks(
  pages: Array<{ pageNumber: number; heading: string; text: string }>,
  clauses: Array<{ title: string; category: string; pageNumber: number; originalText: string }>
): RagChunk[] {
  const chunks: RagChunk[] = [];
  let idx = 0;

  for (const clause of clauses) {
    if (clause.originalText && clause.originalText.trim().length > 20) {
      chunks.push({
        id: `c-${idx++}`,
        pageNumber: clause.pageNumber || 1,
        clauseTitle: clause.title || clause.category || 'Clause',
        text: clause.originalText.trim().slice(0, 1400),
      });
    }
  }

  for (const page of pages) {
    const paragraphs = (page.text || '').split(/\n{2,}/).filter((p) => p.trim().length > 30);
    let buffer = '';
    for (const para of paragraphs) {
      if ((buffer + '\n\n' + para).length > 1000 && buffer.length > 150) {
        chunks.push({
          id: `p-${idx++}`,
          pageNumber: page.pageNumber || 1,
          clauseTitle: page.heading || `Page ${page.pageNumber || 1}`,
          text: buffer.trim(),
        });
        buffer = para;
      } else {
        buffer = buffer ? `${buffer}\n\n${para}` : para;
      }
    }
    if (buffer.trim().length > 30) {
      chunks.push({
        id: `p-${idx++}`,
        pageNumber: page.pageNumber || 1,
        clauseTitle: page.heading || `Page ${page.pageNumber || 1}`,
        text: buffer.trim().slice(0, 1400),
      });
    }
  }

  return chunks.slice(0, 60);
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function lexicalScore(query: string, text: string): number {
  const stopWords = new Set(['the', 'and', 'for', 'this', 'that', 'with', 'are', 'what', 'can', 'does', 'have', 'from', 'about', 'there', 'how', 'when', 'where', 'will', 'any', 'into', 'your', 'my', 'is', 'in', 'of', 'to', 'a', 'an', 'on', 'or', 'if', 'be', 'it']);
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !stopWords.has(t));
  if (tokens.length === 0) return 0;
  const hay = text.toLowerCase();
  let matches = 0;
  for (const t of tokens) {
    if (hay.includes(t)) matches += 1;
  }
  return matches / tokens.length;
}

// Helper: split plain text into numbered pages using explicit markers or character chunking
function splitPlainTextToPages(text: string): Array<{ pageNumber: number; heading: string; text: string }> {
  const pageMarkerRegex = /---\s*PAGE\s+(\d+)\s*---/gi;
  const parts = text.split(pageMarkerRegex);
  if (parts.length > 2) {
    const pages: Array<{ pageNumber: number; heading: string; text: string }> = [];
    for (let i = 1; i < parts.length; i += 2) {
      const pageNumber = parseInt(parts[i], 10) || Math.ceil(i / 2);
      const body = (parts[i + 1] || '').trim();
      if (!body) continue;
      const firstLine = body.split('\n').map((l) => l.trim()).find((l) => l.length > 2) || `Page ${pageNumber}`;
      pages.push({ pageNumber, heading: firstLine.slice(0, 80), text: body });
    }
    if (pages.length > 0) return pages;
  }

  const normalized = text.trim();
  const chunkSize = 2600;
  const pages: Array<{ pageNumber: number; heading: string; text: string }> = [];
  let offset = 0;
  let pageNum = 1;
  while (offset < normalized.length && pageNum <= 50) {
    let end = Math.min(offset + chunkSize, normalized.length);
    if (end < normalized.length) {
      const breakIdx = normalized.lastIndexOf('\n\n', end);
      if (breakIdx > offset + 1000) end = breakIdx;
    }
    const body = normalized.slice(offset, end).trim();
    const firstLine = body.split('\n').map((l) => l.trim()).find((l) => l.length > 2) || `Page ${pageNum}`;
    pages.push({ pageNumber: pageNum, heading: firstLine.slice(0, 80), text: body });
    offset = end;
    pageNum++;
  }
  return pages.length ? pages : [{ pageNumber: 1, heading: 'Document Content', text: normalized.slice(0, 3000) }];
}

// Language names
const LANG_FULL: Record<string, string> = {
  en: 'English',
  te: 'Telugu (తెలుగు)',
  hi: 'Hindi (हिन्दी)',
  ta: 'Tamil (தமிழ்)',
};

// ---------------- ROUTES ----------------

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'LegalEase AI' });
});

app.get('/api/sample-contracts', (_req, res) => {
  res.json({ samples: SAMPLE_CONTRACTS });
});

// Structured schema for legal analysis
const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    docType: {
      type: 'string',
      description: 'One of: Employment Contract, Rental Agreement, Loan Agreement, NDA, Service Agreement, Sale Agreement, Partnership Agreement, Other',
    },
    classificationConfidence: { type: 'number', description: 'Confidence 0-100' },
    overallRiskScore: { type: 'number', description: 'Overall contract safety score 0-100 where 100 is safest and 0 is highest risk' },
    riskLevel: { type: 'string', description: 'Low, Medium, or High' },
    summaryOneSentence: { type: 'string' },
    summaryOneMinute: { type: 'string' },
    summaryExecutive: { type: 'string' },
    summaryBullets: { type: 'array', items: { type: 'string' } },
    clauses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          category: { type: 'string' },
          title: { type: 'string' },
          pageNumber: { type: 'integer' },
          originalText: { type: 'string' },
          simpleExplanation: { type: 'string' },
          realWorldExample: { type: 'string' },
          difficulty: { type: 'string', description: 'Easy, Medium, or Hard' },
          riskLevel: { type: 'string', description: 'Low, Medium, or High' },
          riskReason: { type: 'string' },
          potentialConsequences: { type: 'string' },
          suggestedPrecautions: { type: 'string' },
        },
        required: [
          'id', 'category', 'title', 'pageNumber', 'originalText', 'simpleExplanation',
          'realWorldExample', 'difficulty', 'riskLevel', 'riskReason', 'potentialConsequences', 'suggestedPrecautions',
        ],
      },
    },
    rights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          clauseRef: { type: 'string' },
          pageNumber: { type: 'integer' },
        },
        required: ['id', 'title', 'description', 'clauseRef', 'pageNumber'],
      },
    },
    responsibilities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          clauseRef: { type: 'string' },
          pageNumber: { type: 'integer' },
        },
        required: ['id', 'title', 'description', 'clauseRef', 'pageNumber'],
      },
    },
    deadlines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', description: 'Start Date, Expiry Date, Renewal Date, Payment Due, Notice Period, or Milestone' },
          label: { type: 'string' },
          date: { type: 'string' },
          detail: { type: 'string' },
          pageNumber: { type: 'integer' },
        },
        required: ['id', 'type', 'label', 'date', 'detail', 'pageNumber'],
      },
    },
    glossary: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          meaning: { type: 'string' },
          simpleExplanation: { type: 'string' },
          example: { type: 'string' },
        },
        required: ['term', 'meaning', 'simpleExplanation', 'example'],
      },
    },
    recommendations: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'docType', 'classificationConfidence', 'overallRiskScore', 'riskLevel',
    'summaryOneSentence', 'summaryOneMinute', 'summaryExecutive', 'summaryBullets',
    'clauses', 'rights', 'responsibilities', 'deadlines', 'glossary', 'recommendations',
  ],
};

// POST /api/analyze — Supports file upload (PDF, DOCX, TXT, JPG, PNG) OR raw pasted text
app.post('/api/analyze', analyzeLimiter, upload.single('file'), async (req, res) => {
  try {
    const ai = getGeminiClient();
    const file = req.file;
    const rawTextInput = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const customTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

    let pages: Array<{ pageNumber: number; heading: string; text: string }> = [];
    let isScanned = false;
    let fileType: 'pdf' | 'docx' | 'txt' | 'image' | 'text' = 'text';
    let fileName = customTitle ? `${customTitle}.txt` : 'pasted-contract.txt';
    let fileSize = rawTextInput.length;
    let extractedFullText = '';

    if (file) {
      fileName = file.originalname.slice(0, 250);
      fileSize = file.size;
      const ext = path.extname(file.originalname).toLowerCase();
      const mime = file.mimetype;

      if (ext === '.pdf' || mime === 'application/pdf') {
        fileType = 'pdf';
        isScanned = true; // Use Gemini multimodal OCR + page-structure extraction
        const ocrInteraction = await withRetry(() =>
          ai.interactions.create({
            model: 'gemini-helium',
            store: false,
            system_instruction:
              'You are a precise legal document OCR and structure extraction engine. Extract ALL text verbatim from every page of this PDF, preserving exact page numbers, section headings, tables, and numbering. Never summarize or omit clauses. Detect whether the document appears scanned.',
            input: [
              {
                type: 'document',
                mime_type: 'application/pdf',
                data: file.buffer.toString('base64'),
              },
              {
                type: 'text',
                text: 'Extract every page of this legal document verbatim as structured JSON with pageNumber (1-based), heading, and full page text. Also set isScanned to true if this looks like a scanned image PDF.',
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  isScanned: { type: 'boolean' },
                  pages: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        pageNumber: { type: 'integer' },
                        heading: { type: 'string' },
                        text: { type: 'string' },
                      },
                      required: ['pageNumber', 'heading', 'text'],
                    },
                  },
                },
                required: ['isScanned', 'pages'],
              },
            },
          })
        );
        const ocrResult = safeParseJson<{ isScanned: boolean; pages: Array<{ pageNumber: number; heading: string; text: string }> }>(
          ocrInteraction.output_text
        );
        isScanned = Boolean(ocrResult.isScanned);
        pages = (ocrResult.pages || []).slice(0, 60).map((p, i) => ({
          pageNumber: p.pageNumber || i + 1,
          heading: (p.heading || `Page ${i + 1}`).slice(0, 120),
          text: (p.text || '').slice(0, 8000),
        }));
      } else if (ext === '.jpg' || ext === '.jpeg' || ext === '.png' || mime.startsWith('image/')) {
        fileType = 'image';
        isScanned = true;
        const safeMime = mime === 'image/png' ? 'image/png' : 'image/jpeg';
        const ocrInteraction = await withRetry(() =>
          ai.interactions.create({
            model: 'gemini-helium',
            store: false,
            system_instruction:
              'You are a precise legal OCR engine. Transcribe all visible legal text from this image accurately, preserving paragraph structure and headings.',
            input: [
              {
                type: 'image',
                mime_type: safeMime,
                data: file.buffer.toString('base64'),
              },
              {
                type: 'text',
                text: 'Transcribe every line of legal text visible in this image. Return JSON with heading and full text.',
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  heading: { type: 'string' },
                  text: { type: 'string' },
                },
                required: ['heading', 'text'],
              },
            },
          })
        );
        const imgResult = safeParseJson<{ heading: string; text: string }>(ocrInteraction.output_text);
        if (!imgResult.text || imgResult.text.trim().length < 20) {
          res.status(400).json({ error: 'Could not extract readable text from the uploaded image. Please upload a clearer scan.' });
          return;
        }
        pages = [{ pageNumber: 1, heading: (imgResult.heading || 'Scanned Page 1').slice(0, 120), text: imgResult.text.slice(0, 12000) }];
      } else if (ext === '.docx' || mime.includes('wordprocessingml')) {
        fileType = 'docx';
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        const text = result.value?.trim() || '';
        if (text.length < 30) {
          res.status(400).json({ error: 'The DOCX file appears empty or unreadable.' });
          return;
        }
        pages = splitPlainTextToPages(text);
      } else {
        fileType = 'txt';
        const text = file.buffer.toString('utf-8').trim();
        if (text.length < 30) {
          res.status(400).json({ error: 'The text file appears empty or too short to analyze.' });
          return;
        }
        pages = splitPlainTextToPages(text);
      }
    } else if (rawTextInput.length >= 40) {
      fileType = 'text';
      fileName = customTitle ? `${customTitle.replace(/[^a-zA-Z0-9\s\-_]/g, '').slice(0, 60)}.txt` : 'contract-text.txt';
      pages = splitPlainTextToPages(rawTextInput);
    } else {
      res.status(400).json({ error: 'Please upload a valid legal document or paste at least 40 characters of contract text.' });
      return;
    }

    if (pages.length === 0) {
      res.status(400).json({ error: 'No readable content could be extracted from this file.' });
      return;
    }

    extractedFullText = pages
      .map((p) => `--- PAGE ${p.pageNumber} (${p.heading}) ---\n${p.text}`)
      .join('\n\n')
      .slice(0, 75000);

    // Run deep structured legal analysis via Gemini Interactions API
    const analysisInteraction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: `You are LegalEase AI, an expert legal document analysis engine. Analyze the contract strictly using the provided extracted text. Never invent clauses, dates, amounts, or obligations not present in the document.
Rules:
- Classify into one of: Employment Contract, Rental Agreement, Loan Agreement, NDA, Service Agreement, Sale Agreement, Partnership Agreement, Other.
- Calculate an objective overallRiskScore from 0 to 100 (SAFETY SCORE: 100 = completely safe and balanced, 0 = extremely dangerous/one-sided). riskLevel: "Low" if >=75, "Medium" if 45-74, "High" if <45.
- Extract ALL important clauses present (Parties, Payment Terms, Confidentiality, Liability, Indemnity, Intellectual Property, Termination, Renewal, Arbitration, Governing Law, Force Majeure, Dispute Resolution, Signatures, Non-Compete, Deposit, etc.). Include exact verbatim originalText snippets and accurate pageNumber!
- For every clause provide plain-language explanation, a concrete real-world example, difficulty ("Easy" | "Medium" | "Hard"), riskLevel ("Low" | "Medium" | "High"), riskReason, potentialConsequences, and suggestedPrecautions.
- Separate clear rights (for the reviewing/receiving/signing customer, tenant, employee, or party) and responsibilities.
- Extract all dates and deadlines (Start Date, Expiry Date, Renewal Date, Payment Due, Notice Period, Milestone) with exact pageNumber.
- Extract 6–12 legal terms found in the contract for the Legal Glossary.
- Provide 4–7 concrete actionable recommendations.
- Keep output crisp, well-structured, and strictly grounded in the provided pages.`,
        input: `Analyze the following legal document:\n\n${extractedFullText}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_RESPONSE_SCHEMA,
        },
      })
    );

    const parsed = safeParseJson<any>(analysisInteraction.output_text);

    // Sanitize & bound sizes for Firestore safety (1MB document cap)
    const sanitizeStr = (v: unknown, max: number, fb = '') =>
      typeof v === 'string' ? v.trim().slice(0, max) : fb;
    const clampNum = (v: unknown, min: number, max: number, fb: number) => {
      const n = typeof v === 'number' && !Number.isNaN(v) ? v : fb;
      return Math.max(min, Math.min(max, Math.round(n)));
    };

    const clauses = (Array.isArray(parsed.clauses) ? parsed.clauses : []).slice(0, 40).map((c: any, idx: number) => ({
      id: `clause-${idx + 1}`,
      category: sanitizeStr(c.category, 60, 'General'),
      title: sanitizeStr(c.title, 160, `Clause ${idx + 1}`),
      pageNumber: clampNum(c.pageNumber, 1, Math.max(1, pages.length), 1),
      originalText: sanitizeStr(c.originalText, 1800, ''),
      simpleExplanation: sanitizeStr(c.simpleExplanation, 1000, ''),
      realWorldExample: sanitizeStr(c.realWorldExample, 700, ''),
      difficulty: ['Easy', 'Medium', 'Hard'].includes(c.difficulty) ? c.difficulty : 'Medium',
      riskLevel: ['Low', 'Medium', 'High'].includes(c.riskLevel) ? c.riskLevel : 'Low',
      riskReason: sanitizeStr(c.riskReason, 600, ''),
      potentialConsequences: sanitizeStr(c.potentialConsequences, 600, ''),
      suggestedPrecautions: sanitizeStr(c.suggestedPrecautions, 600, ''),
    }));

    const rights = (Array.isArray(parsed.rights) ? parsed.rights : []).slice(0, 25).map((r: any, idx: number) => ({
      id: `right-${idx + 1}`,
      title: sanitizeStr(r.title, 140, `Right ${idx + 1}`),
      description: sanitizeStr(r.description, 500, ''),
      clauseRef: sanitizeStr(r.clauseRef, 80, 'General'),
      pageNumber: clampNum(r.pageNumber, 1, Math.max(1, pages.length), 1),
    }));

    const responsibilities = (Array.isArray(parsed.responsibilities) ? parsed.responsibilities : []).slice(0, 25).map((r: any, idx: number) => ({
      id: `resp-${idx + 1}`,
      title: sanitizeStr(r.title, 140, `Responsibility ${idx + 1}`),
      description: sanitizeStr(r.description, 500, ''),
      clauseRef: sanitizeStr(r.clauseRef, 80, 'General'),
      pageNumber: clampNum(r.pageNumber, 1, Math.max(1, pages.length), 1),
    }));

    const validDeadlineTypes = ['Start Date', 'Expiry Date', 'Renewal Date', 'Payment Due', 'Notice Period', 'Milestone'];
    const deadlines = (Array.isArray(parsed.deadlines) ? parsed.deadlines : []).slice(0, 25).map((d: any, idx: number) => ({
      id: `deadline-${idx + 1}`,
      type: validDeadlineTypes.includes(d.type) ? d.type : 'Milestone',
      label: sanitizeStr(d.label, 140, `Date ${idx + 1}`),
      date: sanitizeStr(d.date, 80, 'See contract'),
      detail: sanitizeStr(d.detail, 400, ''),
      pageNumber: clampNum(d.pageNumber, 1, Math.max(1, pages.length), 1),
    }));

    const glossary = (Array.isArray(parsed.glossary) ? parsed.glossary : []).slice(0, 30).map((g: any) => ({
      term: sanitizeStr(g.term, 80, 'Term'),
      meaning: sanitizeStr(g.meaning, 400, ''),
      simpleExplanation: sanitizeStr(g.simpleExplanation, 400, ''),
      example: sanitizeStr(g.example, 400, ''),
    }));

    const recommendations = (Array.isArray(parsed.recommendations) ? parsed.recommendations : [])
      .slice(0, 15)
      .map((r: any) => sanitizeStr(r, 400, ''))
      .filter(Boolean);

    const summaryBullets = (Array.isArray(parsed.summaryBullets) ? parsed.summaryBullets : [])
      .slice(0, 15)
      .map((b: any) => sanitizeStr(b, 350, ''))
      .filter(Boolean);

    const highRiskCount = clauses.filter((c: any) => c.riskLevel === 'High').length;
    const mediumRiskCount = clauses.filter((c: any) => c.riskLevel === 'Medium').length;
    const lowRiskCount = clauses.filter((c: any) => c.riskLevel === 'Low').length;
    const overallRiskScore = clampNum(parsed.overallRiskScore, 0, 100, 70);
    const riskLevel = overallRiskScore < 45 ? 'High' : overallRiskScore < 75 ? 'Medium' : 'Low';

    // Cap stored page text safely under 1MB total Firestore doc size
    let remainingChars = 120000;
    const boundedPages = pages.slice(0, 50).map((p) => {
      const sliced = p.text.slice(0, Math.max(0, Math.min(8000, remainingChars)));
      remainingChars -= sliced.length;
      return { pageNumber: p.pageNumber, heading: p.heading.slice(0, 120), text: sliced };
    }).filter((p) => p.text.length > 0);

    const defaultTitle =
      customTitle ||
      fileName.replace(/\.(pdf|docx|txt|jpg|jpeg|png)$/i, '').replace(/[-_]+/g, ' ').trim() ||
      sanitizeStr(parsed.docType, 80, 'Legal Document');

    const upcoming = deadlines.find((d: any) => d.date && d.date.length > 2) || deadlines[0];

    res.json({
      metadata: {
        title: defaultTitle.slice(0, 190),
        fileName,
        fileType,
        fileSize,
        isScanned,
        pageCount: Math.max(1, boundedPages.length),
        docType: sanitizeStr(parsed.docType, 80, 'Other'),
        classificationConfidence: clampNum(parsed.classificationConfidence, 0, 100, 88),
        overallRiskScore,
        riskLevel,
        clauseCount: clauses.length,
        highRiskCount,
        mediumRiskCount,
        lowRiskCount,
        summaryOneSentence: sanitizeStr(parsed.summaryOneSentence, 580, 'Summary generated from uploaded contract.'),
        summaryOneMinute: sanitizeStr(parsed.summaryOneMinute, 2400, ''),
        summaryExecutive: sanitizeStr(parsed.summaryExecutive, 5800, ''),
        summaryBullets,
        nextDeadlineDate: upcoming ? sanitizeStr(upcoming.date, 40, '') : undefined,
        nextDeadlineLabel: upcoming ? sanitizeStr(upcoming.label, 150, '') : undefined,
      },
      analysis: {
        clauses,
        rights,
        responsibilities,
        deadlines,
        glossary,
        recommendations,
        pages: boundedPages,
      },
    });
  } catch (err: any) {
    handleGeminiError(err, res);
  }
});

// POST /api/chat — Grounded RAG with gemini-embedding-2 vector retrieval + source citations
const chatSchema = z.object({
  documentId: z.string().min(1).max(128),
  question: z.string().min(2).max(1500),
  language: z.enum(['en', 'te', 'hi', 'ta']).default('en'),
  pages: z.array(z.object({ pageNumber: z.number(), heading: z.string(), text: z.string() })).max(60),
  clauses: z.array(
    z.object({
      title: z.string(),
      category: z.string(),
      pageNumber: z.number(),
      originalText: z.string(),
    })
  ).max(50).optional().default([]),
});

app.post('/api/chat', aiActionLimiter, async (req, res) => {
  try {
    const parsedBody = chatSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Invalid chat request payload.' });
      return;
    }

    const { documentId, question, language, pages, clauses } = parsedBody.data;
    const ai = getGeminiClient();

    // Build cache key incorporating owner, doc, and content hash
    const hash = crypto
      .createHash('sha1')
      .update(pages.map((p) => p.text.slice(0, 120)).join('|') + clauses.length)
      .digest('hex')
      .slice(0, 12);
    const cacheKey = `pub:${documentId}:${hash}`;

    let cached = vectorCache.get(cacheKey);
    if (!cached) {
      const chunks = buildChunks(pages, clauses);
      // Compute real embeddings via gemini-embedding-2 in safe batches
      try {
        const batchSize = 15;
        for (let i = 0; i < chunks.length; i += batchSize) {
          const slice = chunks.slice(i, i + batchSize);
          const embRes = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: slice.map((c) => `${c.clauseTitle} (Page ${c.pageNumber}): ${c.text.slice(0, 900)}`),
          });
          const embeddings = embRes.embeddings || [];
          slice.forEach((chunk, idx) => {
            if (embeddings[idx]?.values) {
              chunk.embedding = embeddings[idx].values;
            }
          });
        }
      } catch (embErr) {
        console.warn('[RAG] Embedding batch fallback to lexical ranking:', (embErr as Error).message);
      }
      cached = { chunks, ts: Date.now() };
      setVectorCache(cacheKey, chunks);
    }

    // Embed the user question
    let queryEmbedding: number[] | undefined;
    try {
      const qRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: [question],
      });
      queryEmbedding = qRes.embeddings?.[0]?.values;
    } catch {
      queryEmbedding = undefined;
    }

    // Hybrid vector cosine similarity + lexical ranking
    const ranked = cached.chunks
      .map((chunk) => {
        const vecScore =
          queryEmbedding && chunk.embedding ? Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding)) : 0;
        const lexScore = lexicalScore(question, `${chunk.clauseTitle} ${chunk.text}`);
        const combined = queryEmbedding && chunk.embedding ? vecScore * 0.72 + lexScore * 0.28 : lexScore;
        return { chunk, score: combined };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const retrievedContext = ranked
      .map(
        (r, i) =>
          `[Source ${i + 1} | Page ${r.chunk.pageNumber} | Clause: ${r.chunk.clauseTitle} | Score: ${(r.score * 100).toFixed(0)}%]\n${r.chunk.text}`
      )
      .join('\n\n');

    const ragInteraction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: `You are LegalEase AI's Grounded RAG Assistant.
STRICT ANTI-HALLUCINATION RULES:
1. Answer ONLY using facts explicitly stated in the Retrieved Contract Excerpts below. Do NOT use outside assumptions or fabricate dates, penalties, or rights.
2. If the retrieved excerpts do NOT contain enough information to answer the question, set "grounded": false and politely state that the uploaded contract does not specify this detail.
3. Write the "answer" clearly in ${LANG_FULL[language] || 'English'}.
4. Keep EVERY citation "excerpt" strictly verbatim in the original contract language (do not translate the quoted source text).
5. Always include pageNumber, clauseTitle, sectionRef, excerpt, and relevanceScore (0-100) for every supporting source used.
6. Set "confidence" (0-100) honestly based on how directly the excerpts answer the question.`,
        input: `Question: ${question}\n\nRetrieved Contract Excerpts:\n${retrievedContext}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              confidence: { type: 'number' },
              grounded: { type: 'boolean' },
              citations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    pageNumber: { type: 'integer' },
                    clauseTitle: { type: 'string' },
                    excerpt: { type: 'string' },
                    relevanceScore: { type: 'number' },
                    sectionRef: { type: 'string' },
                  },
                  required: ['pageNumber', 'clauseTitle', 'excerpt', 'relevanceScore', 'sectionRef'],
                },
              },
            },
            required: ['answer', 'confidence', 'grounded', 'citations'],
          },
        },
      })
    );

    const out = safeParseJson<any>(ragInteraction.output_text);
    const citations = (Array.isArray(out.citations) ? out.citations : []).slice(0, 6).map((c: any) => ({
      pageNumber: Math.max(1, Math.round(Number(c.pageNumber) || 1)),
      clauseTitle: String(c.clauseTitle || 'Clause').slice(0, 140),
      excerpt: String(c.excerpt || '').slice(0, 800),
      relevanceScore: Math.max(0, Math.min(100, Math.round(Number(c.relevanceScore) || 75))),
      sectionRef: String(c.sectionRef || `Page ${c.pageNumber || 1}`).slice(0, 80),
    }));

    res.json({
      answer: String(out.answer || 'I could not locate that detail in this contract.').slice(0, 9000),
      confidence: Math.max(0, Math.min(100, Math.round(Number(out.confidence) || 0))),
      grounded: Boolean(out.grounded),
      citations,
      retrievedCount: ranked.length,
    });
  } catch (err: any) {
    handleGeminiError(err, res);
  }
});

// POST /api/translate — Translates AI explanations (keeping original clauses verbatim)
const translateSchema = z.object({
  targetLanguage: z.enum(['te', 'hi', 'ta']),
  summaryOneSentence: z.string().max(1000),
  summaryOneMinute: z.string().max(3000),
  summaryExecutive: z.string().max(6500),
  summaryBullets: z.array(z.string()).max(20),
  clauses: z.array(
    z.object({
      id: z.string(),
      simpleExplanation: z.string(),
      realWorldExample: z.string(),
      riskReason: z.string(),
      potentialConsequences: z.string(),
      suggestedPrecautions: z.string(),
    })
  ).max(40),
  rights: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })).max(30),
  responsibilities: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })).max(30),
  recommendations: z.array(z.string()).max(20),
});

app.post('/api/translate', aiActionLimiter, async (req, res) => {
  try {
    const body = translateSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'Invalid translation request.' });
      return;
    }
    const data = body.data;
    const targetName = LANG_FULL[data.targetLanguage];
    const ai = getGeminiClient();

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: `You are a professional legal translator. Translate all provided plain-language explanations, summaries, risk advice, rights, responsibilities, and recommendations naturally and accurately into ${targetName}. Preserve all "id" keys verbatim. Do not drop any items.`,
        input: JSON.stringify({
          summaryOneSentence: data.summaryOneSentence,
          summaryOneMinute: data.summaryOneMinute,
          summaryExecutive: data.summaryExecutive,
          summaryBullets: data.summaryBullets,
          clauses: data.clauses,
          rights: data.rights,
          responsibilities: data.responsibilities,
          recommendations: data.recommendations,
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      })
    );

    const translated = safeParseJson<any>(interaction.output_text);
    const clausesMap: Record<string, any> = {};
    for (const c of Array.isArray(translated.clauses) ? translated.clauses : []) {
      if (c.id) {
        clausesMap[c.id] = {
          simpleExplanation: String(c.simpleExplanation || ''),
          realWorldExample: String(c.realWorldExample || ''),
          riskReason: String(c.riskReason || ''),
          potentialConsequences: String(c.potentialConsequences || ''),
          suggestedPrecautions: String(c.suggestedPrecautions || ''),
        };
      }
    }
    const rightsMap: Record<string, any> = {};
    for (const r of Array.isArray(translated.rights) ? translated.rights : []) {
      if (r.id) rightsMap[r.id] = { title: String(r.title || ''), description: String(r.description || '') };
    }
    const respMap: Record<string, any> = {};
    for (const r of Array.isArray(translated.responsibilities) ? translated.responsibilities : []) {
      if (r.id) respMap[r.id] = { title: String(r.title || ''), description: String(r.description || '') };
    }

    res.json({
      language: data.targetLanguage,
      summaryOneSentence: String(translated.summaryOneSentence || data.summaryOneSentence),
      summaryOneMinute: String(translated.summaryOneMinute || data.summaryOneMinute),
      summaryExecutive: String(translated.summaryExecutive || data.summaryExecutive),
      summaryBullets: Array.isArray(translated.summaryBullets) ? translated.summaryBullets.map(String) : data.summaryBullets,
      clauses: clausesMap,
      rights: rightsMap,
      responsibilities: respMap,
      recommendations: Array.isArray(translated.recommendations) ? translated.recommendations.map(String) : data.recommendations,
    });
  } catch (err: any) {
    handleGeminiError(err, res);
  }
});

// POST /api/compare — Side-by-side contract comparison
const compareSchema = z.object({
  leftTitle: z.string().min(1).max(200),
  rightTitle: z.string().min(1).max(200),
  leftClauses: z.array(
    z.object({ category: z.string(), title: z.string(), pageNumber: z.number(), originalText: z.string() })
  ).max(50),
  rightClauses: z.array(
    z.object({ category: z.string(), title: z.string(), pageNumber: z.number(), originalText: z.string() })
  ).max(50),
});

app.post('/api/compare', aiActionLimiter, async (req, res) => {
  try {
    const parsedBody = compareSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Invalid comparison payload.' });
      return;
    }
    const { leftTitle, rightTitle, leftClauses, rightClauses } = parsedBody.data;
    const ai = getGeminiClient();

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: `You are a legal contract redline specialist. Compare Contract A (Original / Baseline) against Contract B (New / Revised).
Identify:
- "added": clauses present in Contract B that are missing from Contract A.
- "removed": clauses present in Contract A that are missing from Contract B.
- "modified": clauses covering the same subject whose obligations, numbers, liability caps, timelines, or legal rights changed meaningfully.
For each difference provide clear leftText/rightText excerpts, page numbers, concise impactSummary, and riskShift ("improved" | "worsened" | "neutral" from the perspective of the reviewing customer/tenant/employee).`,
        input: JSON.stringify({
          contractA: { title: leftTitle, clauses: leftClauses.slice(0, 30) },
          contractB: { title: rightTitle, clauses: rightClauses.slice(0, 30) },
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              diffs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    clauseCategory: { type: 'string' },
                    changeType: { type: 'string', description: 'added, removed, or modified' },
                    title: { type: 'string' },
                    leftText: { type: 'string' },
                    rightText: { type: 'string' },
                    leftPage: { type: 'integer' },
                    rightPage: { type: 'integer' },
                    impactSummary: { type: 'string' },
                    riskShift: { type: 'string', description: 'improved, worsened, or neutral' },
                  },
                  required: ['clauseCategory', 'changeType', 'title', 'leftText', 'rightText', 'impactSummary', 'riskShift'],
                },
              },
            },
            required: ['summary', 'diffs'],
          },
        },
      })
    );

    const out = safeParseJson<any>(interaction.output_text);
    const diffs = (Array.isArray(out.diffs) ? out.diffs : []).slice(0, 40).map((d: any) => ({
      clauseCategory: String(d.clauseCategory || 'General').slice(0, 80),
      changeType: ['added', 'removed', 'modified'].includes(d.changeType) ? d.changeType : 'modified',
      title: String(d.title || 'Clause Difference').slice(0, 160),
      leftText: String(d.leftText || '').slice(0, 1200),
      rightText: String(d.rightText || '').slice(0, 1200),
      leftPage: typeof d.leftPage === 'number' ? d.leftPage : 1,
      rightPage: typeof d.rightPage === 'number' ? d.rightPage : 1,
      impactSummary: String(d.impactSummary || '').slice(0, 500),
      riskShift: ['improved', 'worsened', 'neutral'].includes(d.riskShift) ? d.riskShift : 'neutral',
    }));

    res.json({
      summary: String(out.summary || 'Comparison completed.').slice(0, 3800),
      addedCount: diffs.filter((d: any) => d.changeType === 'added').length,
      removedCount: diffs.filter((d: any) => d.changeType === 'removed').length,
      modifiedCount: diffs.filter((d: any) => d.changeType === 'modified').length,
      diffs,
    });
  } catch (err: any) {
    handleGeminiError(err, res);
  }
});

// POST /api/glossary-define — Instant AI explanation for any legal term
app.post('/api/glossary-define', aiActionLimiter, async (req, res) => {
  try {
    const term = typeof req.body?.term === 'string' ? req.body.term.trim().slice(0, 100) : '';
    const language = ['en', 'te', 'hi', 'ta'].includes(req.body?.language) ? req.body.language : 'en';
    if (!term || term.length < 2) {
      res.status(400).json({ error: 'Please enter a valid legal term.' });
      return;
    }

    const ai = getGeminiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: `Define the requested legal term in ${LANG_FULL[language] || 'English'}. Return clear meaning, simple plain-language explanation, and a short everyday real-world example.`,
        input: `Define the legal term: "${term}"`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              term: { type: 'string' },
              meaning: { type: 'string' },
              simpleExplanation: { type: 'string' },
              example: { type: 'string' },
            },
            required: ['term', 'meaning', 'simpleExplanation', 'example'],
          },
        },
      })
    );

    const out = safeParseJson<any>(interaction.output_text);
    res.json({
      term: String(out.term || term).slice(0, 100),
      meaning: String(out.meaning || '').slice(0, 600),
      simpleExplanation: String(out.simpleExplanation || '').slice(0, 600),
      example: String(out.example || '').slice(0, 600),
    });
  } catch (err: any) {
    handleGeminiError(err, res);
  }
});

// Handle multer errors gracefully
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'File exceeds the 15 MB upload limit.' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  if (err?.message && err.message.includes('Unsupported file format')) {
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});

// Mount Vite middlewares in dev, serve dist/ in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LegalEase AI server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

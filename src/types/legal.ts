export type SupportedLanguage = 'en' | 'te' | 'hi' | 'ta';

export const LANGUAGE_LABELS: Record<SupportedLanguage, { name: string; native: string }> = {
  en: { name: 'English', native: 'English' },
  te: { name: 'Telugu', native: 'తెలుగు' },
  hi: { name: 'Hindi', native: 'हिन्दी' },
  ta: { name: 'Tamil', native: 'தமிழ்' },
};

export type RiskLevel = 'Low' | 'Medium' | 'High';
export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';
export type FileKind = 'pdf' | 'docx' | 'txt' | 'image' | 'text';

export interface DocumentPage {
  pageNumber: number;
  heading: string;
  text: string;
}

export interface ExtractedClause {
  id: string;
  category: string;
  title: string;
  pageNumber: number;
  originalText: string;
  simpleExplanation: string;
  realWorldExample: string;
  difficulty: DifficultyLevel;
  riskLevel: RiskLevel;
  riskReason: string;
  potentialConsequences: string;
  suggestedPrecautions: string;
}

export interface RightOrResponsibility {
  id: string;
  title: string;
  description: string;
  clauseRef: string;
  pageNumber: number;
}

export interface ExtractedDeadline {
  id: string;
  type: 'Start Date' | 'Expiry Date' | 'Renewal Date' | 'Payment Due' | 'Notice Period' | 'Milestone';
  label: string;
  date: string;
  detail: string;
  pageNumber: number;
}

export interface GlossaryEntry {
  term: string;
  meaning: string;
  simpleExplanation: string;
  example: string;
}

export interface LegalDocumentSummary {
  id: string;
  ownerId: string;
  title: string;
  fileName: string;
  fileType: FileKind;
  fileSize: number;
  isScanned: boolean;
  pageCount: number;
  docType: string;
  classificationConfidence: number;
  overallRiskScore: number; // 0-100 safety score (higher = safer)
  riskLevel: RiskLevel;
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
  createdAt: any;
  updatedAt: any;
}

export interface DocumentAnalysisPayload {
  ownerId: string;
  documentId: string;
  clauses: ExtractedClause[];
  rights: RightOrResponsibility[];
  responsibilities: RightOrResponsibility[];
  deadlines: ExtractedDeadline[];
  glossary: GlossaryEntry[];
  recommendations: string[];
  pages: DocumentPage[];
  updatedAt: any;
}

export interface CitationItem {
  pageNumber: number;
  clauseTitle: string;
  excerpt: string;
  relevanceScore: number;
  sectionRef: string;
}

export interface ChatMessageRecord {
  id: string;
  ownerId: string;
  documentId: string;
  role: 'user' | 'assistant';
  content: string;
  language: SupportedLanguage;
  confidence?: number;
  grounded?: boolean;
  citations?: CitationItem[];
  createdAt: any;
}

export interface ActivityRecord {
  id: string;
  ownerId: string;
  type: 'upload' | 'chat' | 'compare' | 'report' | 'translate';
  title: string;
  detail: string;
  documentId?: string;
  createdAt: any;
}

export interface DiffItem {
  clauseCategory: string;
  changeType: 'added' | 'removed' | 'modified';
  title: string;
  leftText: string;
  rightText: string;
  leftPage?: number;
  rightPage?: number;
  impactSummary: string;
  riskShift: 'improved' | 'worsened' | 'neutral';
}

export interface ContractComparisonRecord {
  id: string;
  ownerId: string;
  leftDocId: string;
  rightDocId: string;
  leftTitle: string;
  rightTitle: string;
  summary: string;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  diffs: DiffItem[];
  createdAt: any;
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  preferredLanguage: SupportedLanguage;
  createdAt: any;
  updatedAt: any;
}

export interface TranslatedExplanations {
  language: SupportedLanguage;
  summaryOneSentence: string;
  summaryOneMinute: string;
  summaryExecutive: string;
  summaryBullets: string[];
  clauses: Record<string, {
    simpleExplanation: string;
    realWorldExample: string;
    riskReason: string;
    potentialConsequences: string;
    suggestedPrecautions: string;
  }>;
  rights: Record<string, { title: string; description: string }>;
  responsibilities: Record<string, { title: string; description: string }>;
  recommendations: string[];
}

export type AppView =
  | 'dashboard'
  | 'upload'
  | 'documents'
  | 'workspace'
  | 'chat'
  | 'risks'
  | 'compare'
  | 'glossary'
  | 'reports'
  | 'admin'
  | 'settings';

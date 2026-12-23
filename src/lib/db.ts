import type {
  UserProfileRecord,
  LegalDocumentSummary,
  DocumentAnalysisPayload,
  ChatMessageRecord,
  ActivityRecord,
  ContractComparisonRecord,
  SupportedLanguage,
} from '../types/legal';
import type { AnalyzeApiResponse } from './api';

export const PUBLIC_WORKSPACE_UID = 'public_guest';

const KEYS = {
  profile: 'legalease_public_profile_v1',
  documents: 'legalease_public_documents_v1',
  analyses: 'legalease_public_analyses_v1',
  chats: 'legalease_public_chats_v1',
  activities: 'legalease_public_activities_v1',
  comparisons: 'legalease_public_comparisons_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Handle storage quota gracefully if many huge contracts are stored
    throw new Error(
      'Browser storage is full. Please delete an older document before saving a new analysis.'
    );
  }
}

export function makeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`.slice(0, 80);
}

// ---- Public Guest Workspace Profile ----
export function getLocalProfile(): UserProfileRecord {
  const stored = readJson<UserProfileRecord | null>(KEYS.profile, null);
  if (stored && stored.uid) return stored;
  const created: UserProfileRecord = {
    uid: PUBLIC_WORKSPACE_UID,
    displayName: 'Guest Workspace',
    email: 'Public Access (No Login Required)',
    preferredLanguage: 'en',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  writeJson(KEYS.profile, created);
  return created;
}

export async function updateUserPreferences(
  _uid: string,
  updates: { displayName?: string; preferredLanguage?: SupportedLanguage }
): Promise<void> {
  const current = getLocalProfile();
  const next: UserProfileRecord = {
    ...current,
    ...(updates.displayName?.trim()
      ? { displayName: updates.displayName.trim().slice(0, 120) }
      : {}),
    ...(updates.preferredLanguage ? { preferredLanguage: updates.preferredLanguage } : {}),
    updatedAt: new Date().toISOString(),
  };
  writeJson(KEYS.profile, next);
}

// ---- Documents & Analyses ----
export async function saveAnalyzedDocument(
  uid: string,
  result: AnalyzeApiResponse
): Promise<string> {
  const docId = makeId('doc');
  const now = new Date().toISOString();

  const meta: LegalDocumentSummary = {
    id: docId,
    ownerId: uid,
    title: result.metadata.title.slice(0, 200),
    fileName: result.metadata.fileName.slice(0, 255),
    fileType: result.metadata.fileType,
    fileSize: Math.max(0, Math.round(result.metadata.fileSize)),
    isScanned: Boolean(result.metadata.isScanned),
    pageCount: Math.max(1, Math.round(result.metadata.pageCount)),
    docType: result.metadata.docType.slice(0, 80),
    classificationConfidence: result.metadata.classificationConfidence,
    overallRiskScore: result.metadata.overallRiskScore,
    riskLevel: result.metadata.riskLevel,
    clauseCount: result.metadata.clauseCount,
    highRiskCount: result.metadata.highRiskCount,
    mediumRiskCount: result.metadata.mediumRiskCount,
    lowRiskCount: result.metadata.lowRiskCount,
    summaryOneSentence: result.metadata.summaryOneSentence.slice(0, 600),
    summaryOneMinute: result.metadata.summaryOneMinute.slice(0, 2500),
    summaryExecutive: result.metadata.summaryExecutive.slice(0, 6000),
    summaryBullets: result.metadata.summaryBullets.slice(0, 20),
    ...(result.metadata.nextDeadlineDate
      ? { nextDeadlineDate: result.metadata.nextDeadlineDate.slice(0, 40) }
      : {}),
    ...(result.metadata.nextDeadlineLabel
      ? { nextDeadlineLabel: result.metadata.nextDeadlineLabel.slice(0, 160) }
      : {}),
    createdAt: now,
    updatedAt: now,
  };

  const analysis: DocumentAnalysisPayload = {
    ownerId: uid,
    documentId: docId,
    clauses: result.analysis.clauses.slice(0, 80),
    rights: result.analysis.rights.slice(0, 50),
    responsibilities: result.analysis.responsibilities.slice(0, 50),
    deadlines: result.analysis.deadlines.slice(0, 50),
    glossary: result.analysis.glossary.slice(0, 60),
    recommendations: result.analysis.recommendations.slice(0, 30),
    pages: result.analysis.pages.slice(0, 100),
    updatedAt: now,
  };

  const docs = readJson<LegalDocumentSummary[]>(KEYS.documents, []);
  const analyses = readJson<Record<string, DocumentAnalysisPayload>>(KEYS.analyses, {});

  analyses[docId] = analysis;
  writeJson(KEYS.analyses, analyses);
  writeJson(KEYS.documents, [meta, ...docs].slice(0, 50));

  await logActivity(
    uid,
    'upload',
    `Analyzed ${meta.title}`,
    `${meta.docType} · Safety Score ${meta.overallRiskScore}/100 · ${meta.clauseCount} clauses`,
    docId
  );

  return docId;
}

export async function listUserDocuments(
  _uid: string,
  maxItems = 50
): Promise<LegalDocumentSummary[]> {
  const docs = readJson<LegalDocumentSummary[]>(KEYS.documents, []);
  return docs.slice(0, maxItems);
}

export async function listAllDocumentsAdmin(maxItems = 100): Promise<LegalDocumentSummary[]> {
  return listUserDocuments(PUBLIC_WORKSPACE_UID, maxItems);
}

export async function listAllUsersAdmin(_maxItems = 100): Promise<UserProfileRecord[]> {
  return [getLocalProfile()];
}

export async function getDocumentAnalysis(docId: string): Promise<DocumentAnalysisPayload | null> {
  const analyses = readJson<Record<string, DocumentAnalysisPayload>>(KEYS.analyses, {});
  return analyses[docId] || null;
}

export async function deleteUserDocument(docId: string): Promise<void> {
  const docs = readJson<LegalDocumentSummary[]>(KEYS.documents, []);
  writeJson(
    KEYS.documents,
    docs.filter((d) => d.id !== docId)
  );

  const analyses = readJson<Record<string, DocumentAnalysisPayload>>(KEYS.analyses, {});
  delete analyses[docId];
  writeJson(KEYS.analyses, analyses);

  const chats = readJson<Record<string, ChatMessageRecord[]>>(KEYS.chats, {});
  delete chats[docId];
  writeJson(KEYS.chats, chats);
}

// ---- Chat History ----
export async function listChatMessages(
  _uid: string,
  docId: string
): Promise<ChatMessageRecord[]> {
  const chats = readJson<Record<string, ChatMessageRecord[]>>(KEYS.chats, {});
  return chats[docId] || [];
}

export async function saveChatMessage(
  msg: Omit<ChatMessageRecord, 'id' | 'createdAt'>
): Promise<ChatMessageRecord> {
  const record: ChatMessageRecord = {
    ...msg,
    id: makeId('msg'),
    content: msg.content.slice(0, 10000),
    createdAt: new Date().toISOString(),
  };
  const chats = readJson<Record<string, ChatMessageRecord[]>>(KEYS.chats, {});
  const list = [...(chats[msg.documentId] || []), record].slice(-60);
  chats[msg.documentId] = list;
  writeJson(KEYS.chats, chats);
  return record;
}

// ---- Activities ----
export async function listUserActivities(
  _uid: string,
  maxItems = 25
): Promise<ActivityRecord[]> {
  const acts = readJson<ActivityRecord[]>(KEYS.activities, []);
  return acts.slice(0, maxItems);
}

export async function logActivity(
  uid: string,
  type: ActivityRecord['type'],
  title: string,
  detail: string,
  documentId?: string
): Promise<void> {
  const record: ActivityRecord = {
    id: makeId('act'),
    ownerId: uid,
    type,
    title: title.slice(0, 200),
    detail: detail.slice(0, 400),
    ...(documentId ? { documentId } : {}),
    createdAt: new Date().toISOString(),
  };
  const acts = readJson<ActivityRecord[]>(KEYS.activities, []);
  writeJson(KEYS.activities, [record, ...acts].slice(0, 50));
}

// ---- Comparisons ----
export async function listComparisons(
  _uid: string,
  maxItems = 20
): Promise<ContractComparisonRecord[]> {
  const items = readJson<ContractComparisonRecord[]>(KEYS.comparisons, []);
  return items.slice(0, maxItems);
}

export async function saveComparison(
  comp: Omit<ContractComparisonRecord, 'id' | 'createdAt'>
): Promise<string> {
  const id = makeId('cmp');
  const record: ContractComparisonRecord = {
    ...comp,
    id,
    summary: comp.summary.slice(0, 4000),
    diffs: comp.diffs.slice(0, 100),
    createdAt: new Date().toISOString(),
  };
  const items = readJson<ContractComparisonRecord[]>(KEYS.comparisons, []);
  writeJson(KEYS.comparisons, [record, ...items].slice(0, 25));
  return id;
}

// ---- Clear All Local Workspace Data ----
export function clearLocalWorkspaceData(): void {
  Object.values(KEYS).forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  });
}

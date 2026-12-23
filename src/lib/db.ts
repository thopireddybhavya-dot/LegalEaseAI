import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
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

export function makeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`.slice(0, 80);
}

// ---- User Profile ----
export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<UserProfileRecord> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfileRecord;
    }
    const profile = {
      uid: user.uid,
      displayName: (user.displayName || user.email?.split('@')[0] || 'LegalEase User').slice(0, 120),
      email: (user.email || 'user@legalease.ai').slice(0, 254),
      ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 1000) } : {}),
      preferredLanguage: 'en' as SupportedLanguage,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile as unknown as UserProfileRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: { displayName?: string; preferredLanguage?: SupportedLanguage }
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName) payload.displayName = updates.displayName.trim().slice(0, 120);
    if (updates.preferredLanguage) payload.preferredLanguage = updates.preferredLanguage;
    await updateDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ---- Documents & Atomic Analysis Save ----
export async function saveAnalyzedDocument(
  uid: string,
  result: AnalyzeApiResponse
): Promise<string> {
  const docId = makeId('doc');
  const activityId = makeId('act');
  try {
    const batch = writeBatch(db);
    const metaRef = doc(db, 'documents', docId);
    const analysisRef = doc(db, 'documents', docId, 'analysis', 'core');
    const actRef = doc(db, 'activities', activityId);

    const metaPayload: Record<string, unknown> = {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (result.metadata.nextDeadlineDate) {
      metaPayload.nextDeadlineDate = result.metadata.nextDeadlineDate.slice(0, 40);
    }
    if (result.metadata.nextDeadlineLabel) {
      metaPayload.nextDeadlineLabel = result.metadata.nextDeadlineLabel.slice(0, 160);
    }

    batch.set(metaRef, metaPayload);
    batch.set(analysisRef, {
      ownerId: uid,
      documentId: docId,
      clauses: result.analysis.clauses.slice(0, 80),
      rights: result.analysis.rights.slice(0, 50),
      responsibilities: result.analysis.responsibilities.slice(0, 50),
      deadlines: result.analysis.deadlines.slice(0, 50),
      glossary: result.analysis.glossary.slice(0, 60),
      recommendations: result.analysis.recommendations.slice(0, 30),
      pages: result.analysis.pages.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
    batch.set(actRef, {
      id: activityId,
      ownerId: uid,
      type: 'upload',
      title: `Analyzed ${result.metadata.title.slice(0, 140)}`,
      detail: `${result.metadata.docType} · Safety Score ${result.metadata.overallRiskScore}/100 · ${result.metadata.clauseCount} clauses`,
      documentId: docId,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `documents/${docId}`);
  }
}

export async function listUserDocuments(uid: string, maxItems = 50): Promise<LegalDocumentSummary[]> {
  try {
    const q = query(
      collection(db, 'documents'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LegalDocumentSummary);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'documents');
  }
}

export async function listAllDocumentsAdmin(maxItems = 100): Promise<LegalDocumentSummary[]> {
  try {
    const q = query(collection(db, 'documents'), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LegalDocumentSummary);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'documents');
  }
}

export async function listAllUsersAdmin(maxItems = 100): Promise<UserProfileRecord[]> {
  try {
    const q = query(collection(db, 'users'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfileRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function getDocumentAnalysis(docId: string): Promise<DocumentAnalysisPayload | null> {
  try {
    const snap = await getDoc(doc(db, 'documents', docId, 'analysis', 'core'));
    return snap.exists() ? (snap.data() as DocumentAnalysisPayload) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `documents/${docId}/analysis/core`);
  }
}

export async function deleteUserDocument(docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'documents', docId, 'analysis', 'core'));
    await deleteDoc(doc(db, 'documents', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `documents/${docId}`);
  }
}

// ---- Chat History ----
export async function listChatMessages(uid: string, docId: string): Promise<ChatMessageRecord[]> {
  try {
    const q = query(
      collection(db, 'documents', docId, 'chats'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ChatMessageRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `documents/${docId}/chats`);
  }
}

export async function saveChatMessage(
  msg: Omit<ChatMessageRecord, 'id' | 'createdAt'>
): Promise<ChatMessageRecord> {
  const id = makeId('msg');
  try {
    const payload: Record<string, unknown> = {
      id,
      ownerId: msg.ownerId,
      documentId: msg.documentId,
      role: msg.role,
      content: msg.content.slice(0, 10000),
      language: msg.language,
      createdAt: serverTimestamp(),
    };
    if (typeof msg.confidence === 'number') payload.confidence = msg.confidence;
    if (typeof msg.grounded === 'boolean') payload.grounded = msg.grounded;
    if (Array.isArray(msg.citations)) payload.citations = msg.citations.slice(0, 15);

    await setDoc(doc(db, 'documents', msg.documentId, 'chats', id), payload);
    return { ...msg, id, createdAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `documents/${msg.documentId}/chats/${id}`);
  }
}

// ---- Activities ----
export async function listUserActivities(uid: string, maxItems = 25): Promise<ActivityRecord[]> {
  try {
    const q = query(
      collection(db, 'activities'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ActivityRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'activities');
  }
}

export async function logActivity(
  uid: string,
  type: ActivityRecord['type'],
  title: string,
  detail: string,
  documentId?: string
): Promise<void> {
  const id = makeId('act');
  try {
    const payload: Record<string, unknown> = {
      id,
      ownerId: uid,
      type,
      title: title.slice(0, 200),
      detail: detail.slice(0, 400),
      createdAt: serverTimestamp(),
    };
    if (documentId) payload.documentId = documentId.slice(0, 128);
    await setDoc(doc(db, 'activities', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activities/${id}`);
  }
}

// ---- Comparisons ----
export async function listComparisons(uid: string, maxItems = 20): Promise<ContractComparisonRecord[]> {
  try {
    const q = query(
      collection(db, 'comparisons'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ContractComparisonRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'comparisons');
  }
}

export async function saveComparison(
  comp: Omit<ContractComparisonRecord, 'id' | 'createdAt'>
): Promise<string> {
  const id = makeId('cmp');
  try {
    await setDoc(doc(db, 'comparisons', id), {
      ...comp,
      id,
      summary: comp.summary.slice(0, 4000),
      diffs: comp.diffs.slice(0, 100),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `comparisons/${id}`);
  }
}

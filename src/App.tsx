import React, { useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Scale,
  LayoutDashboard,
  Upload,
  FileText,
  MessageSquare,
  ShieldAlert,
  GitCompare,
  BookOpen,
  FileDown,
  Shield,
  Settings,
  Menu,
  X,
  Search,
  Bell,
  Sun,
  Moon,
  LogOut,
  Loader2,
  AlertOctagon,
  CalendarClock,
} from 'lucide-react';
import { auth, ADMIN_EMAIL, testConnection, isQuotaExceededError } from './lib/firebase';
import {
  ensureUserProfile,
  listUserDocuments,
  listUserActivities,
  getDocumentAnalysis,
  deleteUserDocument,
  logActivity,
} from './lib/db';
import { generateContractPdfReport } from './lib/pdfReport';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/views/DashboardView';
import { UploadView } from './components/views/UploadView';
import { DocumentsView } from './components/views/DocumentsView';
import { WorkspaceView, type WorkspaceTab } from './components/views/WorkspaceView';
import { RagChatView } from './components/views/RagChatView';
import { RiskAnalysisView } from './components/views/RiskAnalysisView';
import { CompareView } from './components/views/CompareView';
import { GlossaryView } from './components/views/GlossaryView';
import { ReportsView } from './components/views/ReportsView';
import { AdminView } from './components/views/AdminView';
import { SettingsView } from './components/views/SettingsView';
import type {
  AppView,
  UserProfileRecord,
  LegalDocumentSummary,
  DocumentAnalysisPayload,
  ActivityRecord,
} from './types/legal';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload & Analyze', icon: Upload },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'chat', label: 'AI Chat (RAG)', icon: MessageSquare },
  { id: 'risks', label: 'Risk Analysis', icon: ShieldAlert },
  { id: 'compare', label: 'Compare', icon: GitCompare },
  { id: 'glossary', label: 'Legal Glossary', icon: BookOpen },
  { id: 'reports', label: 'Reports', icon: FileDown },
  { id: 'admin', label: 'Admin Console', icon: Shield, adminOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'Dashboard',
  upload: 'Upload & Analyze',
  documents: 'Documents',
  workspace: 'Contract Analysis',
  chat: 'AI Chat (Grounded RAG)',
  risks: 'Risk Analysis',
  compare: 'Compare Contracts',
  glossary: 'Legal Glossary',
  reports: 'Reports',
  admin: 'Admin Console',
  settings: 'Settings',
};

function LegalEaseApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('legalease-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [view, setView] = useState<AppView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const [documents, setDocuments] = useState<LegalDocumentSummary[]>([]);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [bannerError, setBannerError] = useState('');

  const [activeDoc, setActiveDoc] = useState<LegalDocumentSummary | null>(null);
  const [activeAnalysis, setActiveAnalysis] = useState<DocumentAnalysisPayload | null>(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('summary');
  const [citationHighlight, setCitationHighlight] = useState<{ pageNumber: number; excerpt?: string } | null>(null);
  const [chatInitialDocId, setChatInitialDocId] = useState<string | null>(null);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('legalease-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  // Close popovers on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Test Firestore connection on boot
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setDocuments([]);
        setActivities([]);
        setActiveDoc(null);
        setActiveAnalysis(null);
        setAuthReady(true);
        return;
      }

      try {
        const userProf = await ensureUserProfile({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
          photoURL: firebaseUser.photoURL,
        });
        setProfile(userProf);
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setBannerError('Firestore daily free-tier quota exceeded. Quota resets at midnight Pacific.');
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const refreshData = useCallback(async (uid: string) => {
    setLoadingData(true);
    setBannerError('');
    try {
      const [docs, acts] = await Promise.all([listUserDocuments(uid), listUserActivities(uid)]);
      setDocuments(docs);
      setActivities(acts);
      return docs;
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        setBannerError('Firestore daily free-tier quota exceeded. Quota resets at midnight Pacific.');
      } else {
        setBannerError('Could not load documents. Please refresh and try again.');
      }
      return [];
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user?.uid) {
      refreshData(user.uid);
    }
  }, [user?.uid, refreshData]);

  const handleOpenDocument = useCallback(
    async (
      docMeta: LegalDocumentSummary,
      tab: string = 'summary',
      highlight?: { pageNumber: number; excerpt?: string } | null
    ) => {
      setActiveDoc(docMeta);
      setWorkspaceTab((tab as WorkspaceTab) || 'summary');
      setCitationHighlight(highlight || null);
      setView('workspace');
      setMobileMenuOpen(false);
      setLoadingAnalysis(true);
      try {
        const payload = await getDocumentAnalysis(docMeta.id);
        setActiveAnalysis(payload);
      } catch {
        setBannerError('Could not load detailed analysis for this document.');
      } finally {
        setLoadingAnalysis(false);
      }
    },
    []
  );

  const handleAnalysisComplete = async (newDocId: string) => {
    if (!user) return;
    const docs = await refreshData(user.uid);
    const created = docs.find((d) => d.id === newDocId);
    if (created) {
      await handleOpenDocument(created, 'summary');
    } else {
      setView('documents');
    }
  };

  const handleDownloadReport = async (docMeta: LegalDocumentSummary) => {
    if (!user) return;
    let payload = activeDoc?.id === docMeta.id ? activeAnalysis : null;
    if (!payload) {
      payload = await getDocumentAnalysis(docMeta.id);
    }
    if (!payload) {
      setBannerError('Unable to generate PDF report: missing analysis payload.');
      return;
    }
    generateContractPdfReport(docMeta, payload);
    logActivity(user.uid, 'report', `Exported PDF report for ${docMeta.title}`, `${docMeta.docType} · Safety ${docMeta.overallRiskScore}/100`, docMeta.id).catch(() => {});
  };

  const handleDeleteDocument = async (docMeta: LegalDocumentSummary) => {
    if (!user) return;
    await deleteUserDocument(docMeta.id);
    setDocuments((prev) => prev.filter((d) => d.id !== docMeta.id));
    if (activeDoc?.id === docMeta.id) {
      setActiveDoc(null);
      setActiveAnalysis(null);
      if (view === 'workspace') setView('documents');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setView('dashboard');
  };

  const isAdmin = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const notifications = [
    ...documents
      .filter((d) => d.riskLevel === 'High')
      .slice(0, 3)
      .map((d) => ({
        id: `risk-${d.id}`,
        title: `High risk flagged: ${d.title}`,
        sub: `Safety score ${d.overallRiskScore}/100 · ${d.highRiskCount} critical clause${d.highRiskCount === 1 ? '' : 's'}`,
        kind: 'risk' as const,
        doc: d,
      })),
    ...documents
      .filter((d) => d.nextDeadlineDate && d.nextDeadlineLabel)
      .slice(0, 3)
      .map((d) => ({
        id: `dl-${d.id}`,
        title: d.nextDeadlineLabel || 'Upcoming deadline',
        sub: `${d.title} · ${d.nextDeadlineDate}`,
        kind: 'deadline' as const,
        doc: d,
      })),
  ];

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          Loading LegalEase AI...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const effectiveProfile: UserProfileRecord = profile || {
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'User',
    email: user.email || '',
    photoURL: user.photoURL || undefined,
    preferredLanguage: 'en',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            LegalEase AI
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = view === item.id || (item.id === 'documents' && view === 'workspace');
            return (
              <button
                key={item.id}
                onClick={() => {
                  setView(item.id);
                  if (item.id === 'chat' && activeDoc) setChatInitialDocId(activeDoc.id);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800">
          <button
            onClick={handleSignOut}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-64 bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800"
            >
              <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                    <Scale className="w-4 h-4" />
                  </div>
                  <span className="text-base font-semibold text-slate-900 dark:text-white">
                    LegalEase AI
                  </span>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active = view === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setView(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400">LegalEase</span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {view === 'workspace' && activeDoc ? activeDoc.title : VIEW_TITLES[view]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Quick Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (globalSearch.trim()) setView('documents');
              }}
              className="hidden md:flex relative w-56 xl:w-64"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search documents..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </form>

            {/* Theme Toggle */}
            <button
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Toggle color theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notification Popover */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Alerts and deadlines"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-blue-600" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 space-y-2 z-40">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white px-2 pt-1">
                    Contract Alerts & Deadlines
                  </p>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 px-2 py-4 text-center">
                      No high-risk alerts or upcoming deadlines yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setNotifOpen(false);
                            handleOpenDocument(n.doc, n.kind === 'risk' ? 'clauses' : 'deadlines');
                          }}
                          className="w-full py-2.5 px-2 text-left flex items-start gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg"
                        >
                          {n.kind === 'risk' ? (
                            <AlertOctagon className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                          ) : (
                            <CalendarClock className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                              {n.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {n.sub}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setProfileMenuOpen((o) => !o)}
                className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {effectiveProfile.photoURL ? (
                  <img
                    src={effectiveProfile.photoURL}
                    alt={effectiveProfile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center">
                    {effectiveProfile.displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="hidden sm:inline text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[110px] truncate">
                  {effectiveProfile.displayName}
                </span>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-2 z-40">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {effectiveProfile.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {effectiveProfile.email}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setView('settings');
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Workspace Settings
                  </button>
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleSignOut();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scroll Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {bannerError && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
              <span>{bannerError}</span>
              <button onClick={() => setBannerError('')} className="text-red-500 hover:underline shrink-0">
                Dismiss
              </button>
            </div>
          )}

          {loadingData && documents.length === 0 ? (
            <div className="flex items-center justify-center py-24 gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              Loading your contracts...
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={view}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {view === 'dashboard' && (
                  <DashboardView
                    documents={documents}
                    activities={activities}
                    onNavigate={setView}
                    onOpenDocument={(doc, tab) => handleOpenDocument(doc, tab)}
                  />
                )}

                {view === 'upload' && (
                  <UploadView uid={user.uid} onAnalysisComplete={handleAnalysisComplete} />
                )}

                {view === 'documents' && (
                  <DocumentsView
                    documents={documents}
                    globalSearch={globalSearch}
                    onUploadClick={() => setView('upload')}
                    onOpenDocument={(doc, tab) => handleOpenDocument(doc, tab)}
                    onOpenChat={(doc) => {
                      setChatInitialDocId(doc.id);
                      setView('chat');
                    }}
                    onDownloadReport={handleDownloadReport}
                    onDeleteDocument={handleDeleteDocument}
                  />
                )}

                {view === 'workspace' && activeDoc && (
                  <WorkspaceView
                    docMeta={activeDoc}
                    analysis={activeAnalysis}
                    loading={loadingAnalysis}
                    defaultLanguage={effectiveProfile.preferredLanguage}
                    initialTab={workspaceTab}
                    highlightTarget={citationHighlight}
                    onBack={() => setView('documents')}
                    onAskChat={() => {
                      setChatInitialDocId(activeDoc.id);
                      setView('chat');
                    }}
                    onDownloadReport={() => handleDownloadReport(activeDoc)}
                    onClearHighlight={() => setCitationHighlight(null)}
                  />
                )}

                {view === 'chat' && (
                  <RagChatView
                    uid={user.uid}
                    documents={documents}
                    initialDocId={chatInitialDocId}
                    defaultLanguage={effectiveProfile.preferredLanguage}
                    onJumpToCitation={(doc, pageNumber, excerpt) => {
                      handleOpenDocument(doc, 'source', { pageNumber, excerpt });
                    }}
                    onNavigateUpload={() => setView('upload')}
                  />
                )}

                {view === 'risks' && (
                  <RiskAnalysisView
                    documents={documents}
                    onOpenDocument={(doc, tab) => handleOpenDocument(doc, tab)}
                    onNavigateUpload={() => setView('upload')}
                  />
                )}

                {view === 'compare' && (
                  <CompareView
                    uid={user.uid}
                    documents={documents}
                    onNavigateUpload={() => setView('upload')}
                  />
                )}

                {view === 'glossary' && (
                  <GlossaryView language={effectiveProfile.preferredLanguage} />
                )}

                {view === 'reports' && (
                  <ReportsView
                    documents={documents}
                    onDownloadReport={handleDownloadReport}
                    onNavigateUpload={() => setView('upload')}
                  />
                )}

                {view === 'admin' && isAdmin && <AdminView />}

                {view === 'settings' && (
                  <SettingsView
                    profile={effectiveProfile}
                    darkMode={darkMode}
                    onToggleTheme={setDarkMode}
                    onProfileUpdated={(updates) =>
                      setProfile((prev) => (prev ? { ...prev, ...updates } : prev))
                    }
                    onSignOut={handleSignOut}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LegalEaseApp />
    </ErrorBoundary>
  );
}

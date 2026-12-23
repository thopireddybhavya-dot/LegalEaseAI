import React from 'react';
import { motion } from 'framer-motion';
import {
  FileText,
  AlertOctagon,
  AlertTriangle,
  ShieldCheck,
  CalendarClock,
  Upload,
  ArrowUpRight,
  MessageSquare,
  GitCompare,
  Download,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import type { LegalDocumentSummary, ActivityRecord, AppView } from '../../types/legal';

interface DashboardViewProps {
  documents: LegalDocumentSummary[];
  activities: ActivityRecord[];
  onNavigate: (view: AppView) => void;
  onOpenDocument: (doc: LegalDocumentSummary, initialTab?: string) => void;
}

const RISK_COLORS = {
  High: '#DC2626',
  Medium: '#D97706',
  Low: '#16A34A',
};

function formatDate(ts: any): string {
  if (!ts) return 'Just now';
  try {
    const d = ts?.toDate ? ts.toDate() : new Date(ts);
    if (Number.isNaN(d.getTime())) return 'Recent';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return 'Recent';
  }
}

export function DashboardView({
  documents,
  activities,
  onNavigate,
  onOpenDocument,
}: DashboardViewProps) {
  const totalDocs = documents.length;
  const highRiskDocs = documents.filter((d) => d.riskLevel === 'High').length;
  const mediumRiskDocs = documents.filter((d) => d.riskLevel === 'Medium').length;
  const safeDocs = documents.filter((d) => d.riskLevel === 'Low').length;
  const avgScore =
    totalDocs > 0
      ? Math.round(documents.reduce((acc, d) => acc + d.overallRiskScore, 0) / totalDocs)
      : 0;

  const pieData = [
    { name: 'Safe (Low Risk)', value: safeDocs, color: RISK_COLORS.Low },
    { name: 'Medium Risk', value: mediumRiskDocs, color: RISK_COLORS.Medium },
    { name: 'High Risk', value: highRiskDocs, color: RISK_COLORS.High },
  ].filter((item) => item.value > 0);

  const barData = documents.slice(0, 7).map((d) => ({
    name: d.title.length > 16 ? `${d.title.slice(0, 14)}…` : d.title,
    score: d.overallRiskScore,
    fill: d.riskLevel === 'High' ? RISK_COLORS.High : d.riskLevel === 'Medium' ? RISK_COLORS.Medium : RISK_COLORS.Low,
  }));

  const upcomingDeadlines = documents
    .filter((d) => d.nextDeadlineDate && d.nextDeadlineLabel)
    .slice(0, 5);

  const stats = [
    {
      label: 'Uploaded Documents',
      value: totalDocs,
      sub: totalDocs ? `Avg safety ${avgScore}/100` : 'No contracts yet',
      icon: FileText,
      accent: 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50',
    },
    {
      label: 'High Risk Documents',
      value: highRiskDocs,
      sub: highRiskDocs === 1 ? 'Needs careful review' : 'Require close attention',
      icon: AlertOctagon,
      accent: 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50',
    },
    {
      label: 'Medium Risk Documents',
      value: mediumRiskDocs,
      sub: 'Contains negotiable terms',
      icon: AlertTriangle,
      accent: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50',
    },
    {
      label: 'Safe Documents',
      value: safeDocs,
      sub: 'Balanced standard terms',
      icon: ShieldCheck,
      accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50',
    },
  ];

  const activityIcon = (type: ActivityRecord['type']) => {
    switch (type) {
      case 'chat':
        return <MessageSquare className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
      case 'compare':
        return <GitCompare className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case 'report':
        return <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      default:
        return <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Portfolio Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track contract safety scores, flagged obligations, and upcoming deadlines across your library.
          </p>
        </div>
        <button
          onClick={() => onNavigate('upload')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-4 h-4" />
          Upload Contract
        </button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.05 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
            >
              <div className="flex items-start justify-between">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${stat.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums font-mono">
                {stat.value}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{stat.sub}</p>
            </motion.div>
          );
        })}
      </div>

      {totalDocs === 0 ? (
        /* Crisp Empty State */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid md:grid-cols-2 items-stretch">
          <div className="p-8 sm:p-10 flex flex-col justify-center space-y-5">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Getting started</p>
            <h2
              className="text-2xl font-semibold text-slate-900 dark:text-white leading-snug"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Analyze your first legal document in under a minute
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Upload a PDF, scanned image, DOCX, or plain-text contract—or try one of our sample agreements to experience plain-language summaries, clause risk scores, and grounded citation chat.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={() => onNavigate('upload')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
              >
                <Upload className="w-4 h-4" />
                Analyze a Document
              </button>
              <button
                onClick={() => onNavigate('glossary')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
              >
                Explore Legal Glossary
              </button>
            </div>
          </div>
          <div className="relative min-h-[240px] bg-slate-100 dark:bg-slate-800">
            <img
              src="/src/assets/images/empty_documents_visual_1798018033088.jpg"
              alt="Clean legal document sheets on a slate desk"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      ) : (
        <>
          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Contract Safety Scores
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Higher score indicates more balanced, lower-risk terms (0–100)
                  </p>
                </div>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: '1px solid #1E293B',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="score" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {barData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Risk Distribution
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Breakdown across {totalDocs} document{totalDocs === 1 ? '' : 's'}
                </p>
              </div>
              <div className="h-48 w-full mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                    >
                      {pieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: '1px solid #1E293B',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-auto space-y-1.5 text-xs">
                {pieData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums font-medium">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Upcoming Deadlines & Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Upcoming Deadlines
                </h2>
                <button
                  onClick={() => onNavigate('documents')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  View library
                </button>
              </div>
              {upcomingDeadlines.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  No dated deadlines extracted yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {upcomingDeadlines.map((doc) => (
                    <button
                      key={doc.id}
                      onClick={() => onOpenDocument(doc, 'deadlines')}
                      className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {doc.nextDeadlineLabel}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {doc.title} · {doc.docType}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                        {doc.nextDeadlineDate}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Recent Activity
                </h2>
                <span className="text-xs text-slate-400 tabular-nums">{activities.length} events</span>
              </div>
              {activities.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  Your recent contract uploads and AI chats will appear here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activities.slice(0, 6).map((act) => (
                    <div key={act.id} className="py-3 flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                        {activityIcon(act.type)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {act.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {act.detail}
                        </p>
                      </div>
                      <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                        {formatDate(act.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Documents Quick Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Recently Analyzed Contracts
              </h2>
              <button
                onClick={() => onNavigate('documents')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                See all ({totalDocs})
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-left">
                    <th className="px-5 py-3 font-medium">Document</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium text-right">Safety Score</th>
                    <th className="px-4 py-3 font-medium">Risk Rating</th>
                    <th className="px-4 py-3 font-medium text-right">Clauses</th>
                    <th className="px-5 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {documents.slice(0, 5).map((doc) => (
                    <tr
                      key={doc.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => onOpenDocument(doc)}
                          className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                        >
                          {doc.title}
                        </button>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {doc.pageCount} page{doc.pageCount === 1 ? '' : 's'} · {doc.isScanned ? 'OCR Extracted' : doc.fileType.toUpperCase()}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300 text-xs">
                        {doc.docType}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {doc.overallRiskScore}/100
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium">
                        <span
                          className={
                            doc.riskLevel === 'High'
                              ? 'text-red-600 dark:text-red-400'
                              : doc.riskLevel === 'Medium'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {doc.riskLevel} Risk
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {doc.clauseCount}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={() => onOpenDocument(doc)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Open <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

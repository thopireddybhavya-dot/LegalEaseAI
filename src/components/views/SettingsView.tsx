import React, { useState } from 'react';
import { Sun, Moon, Globe, Trash2, Check, Loader2 } from 'lucide-react';
import { LANGUAGE_LABELS, type SupportedLanguage, type UserProfileRecord } from '../../types/legal';
import { updateUserPreferences } from '../../lib/db';

interface SettingsViewProps {
  profile: UserProfileRecord;
  darkMode: boolean;
  onToggleTheme: (dark: boolean) => void;
  onProfileUpdated: (updates: Partial<UserProfileRecord>) => void;
  onClearWorkspace: () => void;
}

export function SettingsView({
  profile,
  darkMode,
  onToggleTheme,
  onProfileUpdated,
  onClearWorkspace,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [language, setLanguage] = useState<SupportedLanguage>(profile.preferredLanguage);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await updateUserPreferences(profile.uid, { displayName, preferredLanguage: language });
      onProfileUpdated({ displayName, preferredLanguage: language });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize your workspace label, default AI explanation language, and visual appearance. No account is required.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Workspace Name
          </label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" /> Default Explanation Language
          </label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
          >
            {Object.entries(LANGUAGE_LABELS).map(([code, meta]) => (
              <option key={code} value={code}>
                {meta.native} ({meta.name})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <Check className="w-4 h-4" /> : null}
            {saved ? 'Saved' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Appearance */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Switch between crisp light canvas and low-glare dark mode.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            onClick={() => onToggleTheme(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              !darkMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400'
            }`}
          >
            <Sun className="w-3.5 h-3.5" /> Light
          </button>
          <button
            onClick={() => onToggleTheme(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              darkMode ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500'
            }`}
          >
            <Moon className="w-3.5 h-3.5" /> Dark
          </button>
        </div>
      </div>

      {/* Clear Local Data */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Local Workspace Data</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Documents and chat history are stored privately in this browser. Clear everything at any time.
          </p>
        </div>
        {confirmClear ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setConfirmClear(false)}
              className="px-3 py-2 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                setConfirmClear(false);
                onClearWorkspace();
              }}
              className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
            >
              Confirm Clear
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium transition-colors shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Data
          </button>
        )}
      </div>
    </div>
  );
}

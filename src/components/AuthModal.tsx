import React, { useState } from 'react';
import { Lock, Mail, User, X } from 'lucide-react';
import type { Language, Profile, UserRole } from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';

interface AuthModalProps {
  lang: Language;
  currentProfile: Profile;
  onAuthComplete: (params: { email: string; fullName?: string; role?: UserRole }) => Promise<void>;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  lang,
  currentProfile,
  onAuthComplete,
  onClose,
}) => {
  const t = TRANSLATIONS[lang];
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState(currentProfile.email);
  const [password, setPassword] = useState('••••••••••••');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('sofer');
  const [resetMessage, setResetMessage] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'forgot') {
      setResetMessage(true);
      return;
    }
    await onAuthComplete({
      email: email.trim() || currentProfile.email,
      fullName: mode === 'signup' ? fullName : undefined,
      role: mode === 'signup' ? role : undefined,
    });
    onClose();
  };

  const handleGoogleDemo = async () => {
    await onAuthComplete({
      email: 'sofer.david@ktavvault.studio',
      fullName: 'რაბი დავით ბენ-შლომო',
      role: 'sofer',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md max-h-[85dvh] flex flex-col rounded-xl surface-panel shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-black/8 dark:border-white/8">
          <h2 className="text-base font-semibold text-[#1C1917] dark:text-[#F8F5EE] truncate">
            {mode === 'signin'
              ? t.auth.signInTitle
              : mode === 'signup'
                ? t.auth.signUpTitle
                : t.auth.forgotTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#57534E] dark:text-[#94A3B8] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4 text-xs">
          {mode !== 'forgot' && (
            <button
              type="button"
              onClick={handleGoogleDemo}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-black/15 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.03] font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/60 transition-colors"
            >
              <span className="font-bold text-[#9A7132] dark:text-[#E8C98A]">G</span>
              <span>{t.auth.googleSignIn}</span>
            </button>
          )}

          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
                  {t.auth.fullName}
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#57534E] dark:text-[#94A3B8]" />
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-md border border-black/15 dark:border-white/15 bg-transparent text-[#1C1917] dark:text-[#F8F5EE]"
                    placeholder="Rabbi Avraham Cohen"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
                  {t.auth.roleLabel}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'private_owner', label: 'Private Owner' },
                      { id: 'sofer', label: 'Sofer STAM' },
                      { id: 'machon_admin', label: 'Machon Admin' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRole(r.id)}
                      className={`py-2 px-1.5 rounded border text-[11px] font-medium min-w-0 truncate ${
                        role === r.id
                          ? 'border-[#D4AF6A] bg-[#D4AF6A]/15 text-[#9A7132] dark:text-[#E8C98A]'
                          : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
              {t.auth.email}
            </label>
            <div className="relative">
              <Mail className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#57534E] dark:text-[#94A3B8]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-md border border-black/15 dark:border-white/15 bg-transparent text-[#1C1917] dark:text-[#F8F5EE]"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div>
              <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
                {t.auth.password}
              </label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#57534E] dark:text-[#94A3B8]" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-md border border-black/15 dark:border-white/15 bg-transparent text-[#1C1917] dark:text-[#F8F5EE]"
                />
              </div>
            </div>
          )}

          {resetMessage && (
            <div className="p-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
              {t.auth.resetSent}
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-lg bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] font-semibold hover:opacity-90"
          >
            {mode === 'signin'
              ? t.auth.submitSignIn
              : mode === 'signup'
                ? t.auth.submitSignUp
                : t.auth.submitReset}
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#57534E] dark:text-[#94A3B8]">
            {mode === 'signin' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setResetMessage(false);
                  }}
                  className="hover:text-[#9A7132] dark:hover:text-[#E8C98A]"
                >
                  {t.auth.switchToSignUp}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setResetMessage(false);
                  }}
                  className="hover:text-[#9A7132] dark:hover:text-[#E8C98A]"
                >
                  {t.auth.forgotLink}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setResetMessage(false);
                }}
                className="hover:text-[#9A7132] dark:hover:text-[#E8C98A]"
              >
                {t.auth.switchToSignIn}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

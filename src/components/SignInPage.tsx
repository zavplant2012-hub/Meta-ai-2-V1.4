import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import { sanitizeHandle } from '../lib/meta2Rules';
import {
  OwnerPinStatus,
  PasskeyStatus,
  SavedPasskeyItem,
  deleteOwnerPasskey,
  fetchOwnerPinStatus,
  fetchPasskeyStatus,
  listOwnerPasskeys,
  registerOwnerPasskey,
} from '../utils/chatClient';
import { Meta2Avatar } from './Meta2Avatar';

interface SignInPageProps {
  initialUsername?: string;
  isSignedIn: boolean;
  signedInName?: string | null;
  signedInHandle?: string | null;
  isVerifiedOwner: boolean;
  ownerSessionToken?: string | null;
  onBackToChat: () => void;
  onSubmitSignIn: (params: {
    username: string;
    password: string;
    mode: 'signin' | 'create';
    ownerPasscode?: string;
  }) => Promise<void>;
  onSubmitPinSetup: (params: { username: string; pin: string }) => Promise<void>;
  onSubmitPinSignIn: (pin: string) => Promise<void>;
  onSubmitPasskeySignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SignInPage({
  initialUsername = '',
  isSignedIn,
  signedInName = null,
  signedInHandle = null,
  isVerifiedOwner,
  ownerSessionToken = null,
  onBackToChat,
  onSubmitSignIn,
  onSubmitPinSetup,
  onSubmitPinSignIn,
  onSubmitPasskeySignIn,
  onSignOut,
}: SignInPageProps) {
  const [mode, setMode] = useState<'signin' | 'create' | 'pin'>('signin');
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [showOwnerSection, setShowOwnerSection] = useState(false);
  const [ownerPasscode, setOwnerPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinStatus, setPinStatus] = useState<OwnerPinStatus>({
    pinConfigured: false,
    envConfigured: false,
    ownerUsername: null,
  });
  const [pinStatusLoaded, setPinStatusLoaded] = useState(false);
  const [passkeyStatus, setPasskeyStatus] = useState<PasskeyStatus>({
    hasPasskeys: false,
    countForCurrentSite: 0,
    totalCount: 0,
    supported: false,
  });
  const [savedPasskeys, setSavedPasskeys] = useState<SavedPasskeyItem[]>([]);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyMessage, setPasskeyMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setUsername(initialUsername);
  }, [initialUsername]);

  useEffect(() => {
    let active = true;
    void fetchOwnerPinStatus().then((status) => {
      if (!active) return;
      setPinStatus(status);
      setPinStatusLoaded(true);
    });
    void fetchPasskeyStatus().then((status) => {
      if (!active) return;
      setPasskeyStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isVerifiedOwner) {
      setSavedPasskeys([]);
      return;
    }
    let active = true;
    void listOwnerPasskeys(ownerSessionToken).then((items) => {
      if (!active) return;
      setSavedPasskeys(items);
    });
    return () => {
      active = false;
    };
  }, [isVerifiedOwner, ownerSessionToken]);

  const trimmedUsername = username.trim();
  const previewHandle = trimmedUsername ? sanitizeHandle(trimmedUsername) : '@meta2friend';
  const needsPinSetup = pinStatusLoaded && !pinStatus.pinConfigured;

  const handleAddPasskey = async () => {
    setPasskeyMessage(null);
    setPasskeyBusy(true);
    try {
      const defaultLabel = /iphone|ipad/i.test(navigator.userAgent)
        ? 'iPhone Face / Touch ID'
        : /android/i.test(navigator.userAgent)
          ? 'Android Face / Fingerprint'
          : 'This Device Passkey';
      const created = await registerOwnerPasskey(defaultLabel, ownerSessionToken);
      setSavedPasskeys((prev) => [...prev, created]);
      setPasskeyStatus((prev) => ({
        ...prev,
        hasPasskeys: true,
        countForCurrentSite: prev.countForCurrentSite + 1,
        totalCount: prev.totalCount + 1,
      }));
      setPasskeyMessage({
        type: 'success',
        text: 'Passkey saved! Next time you can unlock owner mode with Face or Fingerprint.',
      });
    } catch (err: unknown) {
      setPasskeyMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not add a Face/Fingerprint passkey right now.',
      });
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleRemovePasskey = async (id: string) => {
    setPasskeyMessage(null);
    setPasskeyBusy(true);
    try {
      await deleteOwnerPasskey(id, ownerSessionToken);
      setSavedPasskeys((prev) => prev.filter((item) => item.id !== id));
      const updated = await fetchPasskeyStatus();
      setPasskeyStatus(updated);
      setPasskeyMessage({ type: 'success', text: 'Passkey removed.' });
    } catch (err: unknown) {
      setPasskeyMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not remove passkey.',
      });
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handlePasskeyUnlock = async () => {
    setError(null);
    setPasskeyBusy(true);
    try {
      await onSubmitPasskeySignIn();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Face/Fingerprint unlock failed. Try your Owner PIN.',
      );
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (mode === 'pin') {
      if (!pinStatusLoaded) {
        return;
      }
      const cleanPin = pin.replace(/\D/g, '');
      if (cleanPin.length < 4 || cleanPin.length > 8) {
        setError('Enter a numeric PIN between 4 and 8 digits.');
        document.getElementById('signin-pin')?.focus();
        return;
      }

      if (needsPinSetup) {
        if (trimmedUsername.length < 2) {
          setError('Enter your owner username (at least 2 characters).');
          document.getElementById('signin-pin-username')?.focus();
          return;
        }
        const cleanConfirm = confirmPin.replace(/\D/g, '');
        if (cleanPin !== cleanConfirm) {
          setError('PINs do not match. Re-enter the same PIN.');
          document.getElementById('signin-pin-confirm')?.focus();
          return;
        }
      }

      setError(null);
      setSubmitting(true);
      try {
        if (needsPinSetup) {
          await onSubmitPinSetup({ username: trimmedUsername, pin: cleanPin });
          setPinStatus((prev) => ({
            ...prev,
            pinConfigured: true,
          }));
        } else {
          await onSubmitPinSignIn(cleanPin);
        }
        setPin('');
        setConfirmPin('');
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not verify your PIN right now. Please try again.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (trimmedUsername.length < 2) {
      setError('Enter a username (at least 2 characters).');
      document.getElementById('signin-username')?.focus();
      return;
    }
    if (password.length < 4) {
      setError('Enter a password (at least 4 characters).');
      document.getElementById('signin-password')?.focus();
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmitSignIn({
        username: trimmedUsername,
        password,
        mode,
        ownerPasscode: ownerPasscode.trim() || undefined,
      });
      setPassword('');
      setOwnerPasscode('');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not sign in right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="signin-page"
      className="h-dvh w-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto overscroll-none"
    >
      <header className="min-h-[3.5rem] pt-[env(safe-area-inset-top)] px-4 sm:px-6 flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 shrink-0">
        <button
          type="button"
          onClick={onBackToChat}
          disabled={submitting}
          className="min-h-[42px] px-3 -ml-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Back to Chat</span>
        </button>

        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Meta Ai 2 v1.1
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-7 shadow-xl space-y-5">
          <div className="flex flex-col items-center text-center gap-3">
            <Meta2Avatar size="lg" />
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Sign in to Meta Ai 2
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                In-app sign-in · stays saved on this device
              </p>
            </div>
          </div>

          {isSignedIn && signedInName ? (
            isVerifiedOwner ? (
              <div className="space-y-3">
                <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/70 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ShieldCheck
                      className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-100 truncate">
                        Verified owner · {signedInName}
                      </div>
                      <div className="text-xs text-emerald-700 dark:text-emerald-300 truncate">
                        Owner mode unlocked · {signedInHandle || sanitizeHandle(signedInName)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onBackToChat}
                    className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    Open Chat
                  </button>
                </div>

                <div
                  data-testid="owner-passkey-panel"
                  className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <Fingerprint
                      className="w-5 h-5 meta-accent-text shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Phone Passkey (Face / Fingerprint)
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Uses your phone&apos;s built-in Face Unlock or Fingerprint. No photo is ever saved or sent anywhere.
                      </p>
                    </div>
                  </div>

                  {savedPasskeys.length > 0 ? (
                    <div className="space-y-1.5">
                      {savedPasskeys.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500">
                              Added {new Date(item.createdAt).toLocaleDateString()}
                              {!item.sameSite ? ' · Another link' : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={passkeyBusy}
                            onClick={() => void handleRemovePasskey(item.id)}
                            aria-label={`Remove ${item.label}`}
                            className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={passkeyBusy || submitting}
                    data-testid="add-passkey-btn"
                    onClick={() => void handleAddPasskey()}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-55 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {passkeyBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Waiting for phone...</span>
                      </>
                    ) : (
                      <>
                        <Fingerprint className="w-4 h-4 meta-accent-text" aria-hidden="true" />
                        <span>Add Face / Fingerprint Passkey</span>
                      </>
                    )}
                  </button>

                  {passkeyMessage ? (
                    <p
                      className={`text-[11px] font-medium ${
                        passkeyMessage.type === 'success'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-red-600 dark:text-red-300'
                      }`}
                    >
                      {passkeyMessage.text}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2
                    className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      Signed in as {signedInName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Owner mode locked · {signedInHandle || sanitizeHandle(signedInName)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMode('pin');
                    setError(null);
                  }}
                  className="min-h-[38px] px-3 rounded-xl meta-accent-btn text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  Owner PIN
                </button>
              </div>
            )
          ) : null}

          <div>
            <div
              role="tablist"
              aria-label="Account mode"
              className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'create'}
                onClick={() => {
                  setMode('create');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'create'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Create
              </button>
              <button
                type="button"
                role="tab"
                data-testid="signin-pin-tab"
                aria-selected={mode === 'pin'}
                title={needsPinSetup ? 'Set up your one-time owner PIN' : 'Owner PIN sign-in'}
                onClick={() => {
                  setMode('pin');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  mode === 'pin'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>PIN</span>
              </button>
            </div>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
            {mode === 'pin' ? (
              <>
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 p-3 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="w-4 h-4 meta-accent-text shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {needsPinSetup
                      ? 'One-time setup: choose your owner username and a 4–8 digit PIN. Once set, it stays protected with salted hashing and automatic lockout.'
                      : passkeyStatus.hasPasskeys
                        ? 'Unlock owner mode with your phone Face / Fingerprint passkey or your Owner PIN.'
                        : 'Enter your Owner PIN to unlock owner mode. Once signed in, you can add your phone Face / Fingerprint passkey.'}
                  </span>
                </div>

                {!needsPinSetup && passkeyStatus.hasPasskeys && passkeyStatus.supported ? (
                  <button
                    type="button"
                    disabled={passkeyBusy || submitting}
                    data-testid="signin-passkey-btn"
                    onClick={() => void handlePasskeyUnlock()}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-55 text-white dark:text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {passkeyBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Checking Face / Fingerprint...</span>
                      </>
                    ) : (
                      <>
                        <Fingerprint className="w-4 h-4" aria-hidden="true" />
                        <span>Unlock with Face / Fingerprint</span>
                      </>
                    )}
                  </button>
                ) : null}

                {needsPinSetup ? (
                  <div>
                    <label
                      htmlFor="signin-pin-username"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Owner Username
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="signin-pin-username"
                        name="ownerUsername"
                        type="text"
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Choose your display name"
                        maxLength={32}
                        autoCapitalize="none"
                        autoCorrect="off"
                        autoComplete="username"
                        className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="signin-pin"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    {needsPinSetup ? 'Choose Owner PIN (4–8 digits)' : 'Owner PIN'}
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="signin-pin"
                      name="ownerPin"
                      data-testid="signin-pin-input"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      value={pin}
                      onChange={(e) => {
                        setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                        if (error) setError(null);
                      }}
                      placeholder="Enter 4–8 digit PIN"
                      autoComplete={needsPinSetup ? 'new-password' : 'one-time-code'}
                      enterKeyHint={needsPinSetup ? 'next' : 'go'}
                      className="w-full min-h-[48px] pl-10 pr-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tracking-[0.25em] font-semibold text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {needsPinSetup ? (
                  <div>
                    <label
                      htmlFor="signin-pin-confirm"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Confirm Owner PIN
                    </label>
                    <input
                      id="signin-pin-confirm"
                      name="confirmOwnerPin"
                      data-testid="signin-pin-confirm"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      value={confirmPin}
                      onChange={(e) => {
                        setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                        if (error) setError(null);
                      }}
                      placeholder="Re-enter your PIN"
                      autoComplete="new-password"
                      enterKeyHint="go"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tracking-[0.25em] font-semibold text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="signin-username"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="signin-username"
                      name="username"
                      type="text"
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter your username"
                      maxLength={32}
                      autoCapitalize="none"
                      autoCorrect="off"
                      autoComplete="username"
                      enterKeyHint="next"
                      className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Chat handle:{' '}
                    <span className="font-medium meta-accent-text">{previewHandle}</span>
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="signin-password"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="signin-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder={
                        mode === 'create'
                          ? 'Create a password (4+ chars)'
                          : 'Enter your password'
                      }
                      maxLength={128}
                      autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                      enterKeyHint="go"
                      className="w-full min-h-[48px] pl-10 pr-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {mode === 'signin'
                      ? 'New here? Just enter a username and password to get started.'
                      : 'Your password is encrypted on the server and never saved in plain text.'}
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowOwnerSection((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isVerifiedOwner
                        ? 'Owner mode unlocked on this session'
                        : showOwnerSection
                          ? 'Hide owner passcode'
                          : 'Have an owner passcode? (Optional)'}
                    </span>
                  </button>

                  {showOwnerSection && !isVerifiedOwner ? (
                    <div className="mt-2.5">
                      <label
                        htmlFor="signin-owner-passcode"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                      >
                        Owner Passcode
                      </label>
                      <input
                        id="signin-owner-passcode"
                        name="ownerPasscode"
                        type="password"
                        value={ownerPasscode}
                        onChange={(e) => {
                          setOwnerPasscode(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Optional owner passcode"
                        autoComplete="off"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  ) : null}
                </div>
              </>
            )}

            {error ? (
              <p
                role="alert"
                data-testid="signin-error"
                className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting || (mode === 'pin' && !pinStatusLoaded)}
              data-testid="signin-submit-btn"
              className="w-full min-h-[48px] px-4 rounded-xl meta-accent-btn disabled:opacity-55 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>
                    {mode === 'pin'
                      ? needsPinSetup
                        ? 'Setting up PIN...'
                        : 'Unlocking...'
                      : mode === 'create'
                        ? 'Creating account...'
                        : 'Signing in...'}
                  </span>
                </>
              ) : mode === 'pin' ? (
                !pinStatusLoaded ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Checking PIN status...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {needsPinSetup ? 'Set Owner PIN & Sign In' : 'Sign In with PIN'}
                    </span>
                  </>
                )
              ) : mode === 'create' ? (
                <>
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Create Account &amp; Chat</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </form>

          {isSignedIn ? (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void onSignOut()}
                className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Sign out from this device</span>
              </button>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

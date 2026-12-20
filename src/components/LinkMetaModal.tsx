import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Infinity as InfinityIcon,
  Link2,
  Lock,
  Share2,
  ShieldCheck,
  Unlink,
  Volume2,
  X,
} from 'lucide-react';
import {
  AppSettings,
  ChatThread,
  formatThreadForMetaAi,
  parseImportedMetaAiText,
  sanitizeHandle,
} from '../lib/meta2Rules';
import { Meta2Avatar } from './Meta2Avatar';

interface LinkMetaModalProps {
  isOpen: boolean;
  settings: AppSettings;
  activeThread: ChatThread | undefined;
  isVerifiedOwner: boolean;
  onClose: () => void;
  onOpenSignIn: () => void;
  onUpdateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  onImportChat: (
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    title?: string,
  ) => void;
  onFetchMetaAiSecret: () => Promise<string>;
  onSpeakMetaAiSecret: (secretMessage: string) => void;
}

export function LinkMetaModal({
  isOpen,
  settings,
  activeThread,
  isVerifiedOwner,
  onClose,
  onOpenSignIn,
  onUpdateSettings,
  onImportChat,
  onFetchMetaAiSecret,
  onSpeakMetaAiSecret,
}: LinkMetaModalProps) {
  const [handleDraft, setHandleDraft] = useState(
    settings.metaAiHandle || settings.handle || '@meta2friend',
  );
  const [importDraft, setImportDraft] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [secretMessage, setSecretMessage] = useState<string | null>(null);
  const [secretLoading, setSecretLoading] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);
  const [secretError, setSecretError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setImportError(null);
      setStatusNote(null);
      setCopied(false);
      setSecretMessage(null);
      setSecretError(null);
      setSecretCopied(false);
      return;
    }
    setHandleDraft(settings.metaAiHandle || settings.handle || '@meta2friend');
  }, [isOpen, settings.handle, settings.metaAiHandle]);

  useEffect(() => {
    if (!isVerifiedOwner) {
      setSecretMessage(null);
      setSecretError(null);
      setSecretCopied(false);
    }
  }, [isVerifiedOwner]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const formattedChat = activeThread ? formatThreadForMetaAi(activeThread) : '';
  const hasMessages = Boolean(formattedChat);

  const handleToggleLink = (e: FormEvent) => {
    e.preventDefault();
    if (settings.metaAiLinked) {
      onUpdateSettings((prev) => ({
        ...prev,
        metaAiLinked: false,
      }));
      setStatusNote('Meta AI link turned off on this device.');
      return;
    }
    const cleanHandle = sanitizeHandle(handleDraft);
    setHandleDraft(cleanHandle);
    onUpdateSettings((prev) => ({
      ...prev,
      metaAiLinked: true,
      metaAiHandle: cleanHandle,
    }));
    setStatusNote(`Linked chats with Meta AI profile ${cleanHandle}.`);
  };

  const handleCopyChat = async () => {
    if (!formattedChat) return;
    try {
      await navigator.clipboard.writeText(formattedChat);
      setCopied(true);
      setStatusNote('Copied conversation! Paste it straight into the Meta AI app.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatusNote('Could not access clipboard here. Try sharing or selecting text manually.');
    }
  };

  const handleNativeShare = async () => {
    if (!formattedChat) return;
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopyChat();
      return;
    }
    try {
      await navigator.share({
        title: `Meta Ai 2 Chat: ${activeThread?.title ?? 'Conversation'}`,
        text: formattedChat,
      });
      setStatusNote('Sent to your device share sheet.');
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      await handleCopyChat();
    }
  };

  const loadSecretForMetaAi = async (): Promise<string | null> => {
    if (!isVerifiedOwner) return null;
    if (secretMessage) return secretMessage;
    setSecretLoading(true);
    setSecretError(null);
    try {
      const fetched = await onFetchMetaAiSecret();
      setSecretMessage(fetched);
      return fetched;
    } catch (err: unknown) {
      setSecretError(
        err instanceof Error ? err.message : 'Could not unlock Meta AI secret handoff.',
      );
      return null;
    } finally {
      setSecretLoading(false);
    }
  };

  const handleSaySecretToMetaAi = async () => {
    const msg = await loadSecretForMetaAi();
    if (!msg) return;
    onSpeakMetaAiSecret(msg);
    setStatusNote('Meta Ai 2 is saying the secret aloud for the Meta AI app now!');
  };

  const handleCopySecretForMetaAi = async () => {
    const msg = await loadSecretForMetaAi();
    if (!msg) return;
    try {
      await navigator.clipboard.writeText(msg);
      setSecretCopied(true);
      setStatusNote('Copied Meta Ai 2’s secret for the Meta AI app! Paste it to Meta AI only.');
      window.setTimeout(() => setSecretCopied(false), 2500);
    } catch {
      setSecretError('Could not access clipboard here. Try Share to Meta AI App instead.');
    }
  };

  const handleShareSecretToMetaAi = async () => {
    const msg = await loadSecretForMetaAi();
    if (!msg) return;
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopySecretForMetaAi();
      return;
    }
    try {
      await navigator.share({
        title: 'Meta Ai 2 Secret for Meta AI App',
        text: msg,
      });
      setStatusNote('Sent secret handoff to your share sheet for Meta AI.');
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      await handleCopySecretForMetaAi();
    }
  };

  const handleImportSubmit = (e: FormEvent) => {
    e.preventDefault();
    setImportError(null);
    const parsed = parseImportedMetaAiText(importDraft);
    if (parsed.length === 0) {
      setImportError('Paste a conversation or message from the Meta AI app first.');
      return;
    }
    const firstUser = parsed.find((m) => m.role === 'user')?.content ?? parsed[0].content;
    onImportChat(parsed, firstUser);
    setImportDraft('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-meta-dialog-title"
      data-testid="link-meta-modal"
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-slate-900/45 backdrop-blur-[2px]"
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[90dvh] sm:max-w-[520px] sm:rounded-3xl bg-[#F2F4F7] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden shadow-2xl border border-slate-200/70 dark:border-slate-800">
        <header className="px-4 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Link with Meta AI"
              className="w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-center text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
            <h2
              id="link-meta-dialog-title"
              className="text-lg font-bold tracking-tight truncate"
            >
              Link with Meta AI App
            </h2>
          </div>

          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium shrink-0 ${
              settings.metaAiLinked
                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {settings.metaAiLinked ? 'Linked' : 'Not linked'}
          </span>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-none px-4 pb-7 space-y-5">
          <form
            onSubmit={handleToggleLink}
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Meta2Avatar size="md" />
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <span>Meta Ai 2</span>
                    <Link2 className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
                    <InfinityIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span>Meta AI</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {settings.metaAiLinked
                      ? `Connected as ${settings.metaAiHandle || settings.handle}`
                      : 'Pair your Meta AI profile to share & continue chats'}
                  </div>
                </div>
              </div>
            </div>

            {!settings.metaAiLinked ? (
              <div>
                <label
                  htmlFor="meta-ai-link-handle"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Meta AI username
                </label>
                <input
                  id="meta-ai-link-handle"
                  type="text"
                  value={handleDraft}
                  onChange={(e) => setHandleDraft(e.target.value)}
                  placeholder="@yourhandle"
                  maxLength={25}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            ) : null}

            <button
              type="submit"
              className={`w-full min-h-[44px] px-4 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                settings.metaAiLinked
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  : 'meta-accent-btn'
              }`}
            >
              {settings.metaAiLinked ? (
                <>
                  <Unlink className="w-4 h-4" aria-hidden="true" />
                  <span>Unlink Meta AI Profile</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                  <span>Link Chats with Meta AI</span>
                </>
              )}
            </button>
          </form>

          {statusNote ? (
            <div
              role="status"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {statusNote}
            </div>
          ) : null}

          <section aria-label="Say secret to Meta AI app" className="space-y-2">
            <div className="px-1 flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Meta Ai 2 Secret for Meta AI App Only
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  isVerifiedOwner
                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isVerifiedOwner ? (
                  <>
                    <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    <span>Owner Verified</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>Owner Only</span>
                  </>
                )}
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3">
              {isVerifiedOwner ? (
                <>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Unlocked for your verified owner account. Have Meta Ai 2 say the secret aloud for
                    Meta AI&apos;s voice mic, or send it straight to the Meta AI app.
                  </p>

                  <button
                    type="button"
                    disabled={secretLoading}
                    onClick={() => void handleSaySecretToMetaAi()}
                    className="w-full min-h-[44px] px-4 rounded-xl meta-accent-btn disabled:opacity-50 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {secretLoading
                        ? 'Unlocking Secret...'
                        : 'Say Secret Aloud (For Meta AI App)'}
                    </span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={secretLoading}
                      onClick={() => void handleShareSecretToMetaAi()}
                      className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Share Secret to Meta AI</span>
                    </button>

                    <button
                      type="button"
                      disabled={secretLoading}
                      onClick={() => void handleCopySecretForMetaAi()}
                      className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      {secretCopied ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                          <span>Copied for Meta AI!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Copy Secret for Meta AI</span>
                        </>
                      )}
                    </button>
                  </div>

                  {secretError ? (
                    <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                      {secretError}
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Meta Ai 2 keeps its secret locked in chat and only says or hands it off to the
                    Meta AI app when you are signed in as the verified owner.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSignIn();
                    }}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Sign in as Owner</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          <section aria-label="Send chat to Meta AI app" className="space-y-2">
            <h3 className="px-1 text-sm font-medium text-slate-500 dark:text-slate-400">
              Send chat to Meta AI app
            </h3>
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {hasMessages
                  ? `Share or copy "${activeThread?.title}" to continue it inside the Meta AI app.`
                  : 'Start a conversation first, then share or copy it straight into the Meta AI app.'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!hasMessages}
                  onClick={() => void handleNativeShare()}
                  className="min-h-[44px] px-3.5 rounded-xl meta-accent-btn disabled:opacity-45 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Share to Meta AI App</span>
                </button>

                <button
                  type="button"
                  disabled={!hasMessages}
                  onClick={() => void handleCopyChat()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-45 text-slate-800 dark:text-slate-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      <span>Copied Chat!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Copy Chat Text</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          <section aria-label="Import chat from Meta AI app" className="space-y-2">
            <h3 className="px-1 text-sm font-medium text-slate-500 dark:text-slate-400">
              Bring a Meta AI chat into Meta Ai 2
            </h3>
            <form
              onSubmit={handleImportSubmit}
              className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3"
            >
              <label
                htmlFor="import-meta-ai-textarea"
                className="block text-xs text-slate-500 dark:text-slate-400 leading-relaxed"
              >
                Paste messages copied from the Meta AI app below (for example: &ldquo;You: ...&rdquo;
                and &ldquo;Meta AI: ...&rdquo;) to continue chatting here.
              </label>
              <textarea
                id="import-meta-ai-textarea"
                rows={4}
                value={importDraft}
                onChange={(e) => {
                  setImportDraft(e.target.value);
                  if (importError) setImportError(null);
                }}
                placeholder={'You: How do I connect my soundbar?\nMeta AI: Use HDMI ARC!'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
              {importError ? (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {importError}
                </p>
              ) : null}
              <button
                type="submit"
                className="w-full min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Import Chat into Meta Ai 2</span>
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

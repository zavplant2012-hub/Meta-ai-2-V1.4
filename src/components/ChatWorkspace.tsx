import { FormEvent, KeyboardEvent, RefObject, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  CheckCircle2,
  Eye,
  FileText,
  Link2,
  Loader2,
  Menu,
  MonitorOff,
  MonitorUp,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  UserCircle2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ChatMessage,
  ChatModelId,
  DAD_ERROR_MESSAGES,
  DEFAULT_APP_SETTINGS,
  QUICK_PROMPT_CHIPS,
  RememberedPerson,
  formatMessageTime,
} from '../lib/meta2Rules';
import { isScreenShareSupported } from '../utils/screenShare';
import { MessageContent } from './MessageContent';
import { Meta2Avatar } from './Meta2Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface ChatWorkspaceProps {
  threadTitle: string;
  messages: ChatMessage[];
  isStreaming: boolean;
  errorMessage: string | null;
  isHelioVoiceEnabled: boolean;
  activeVoiceMessageId: string | null;
  voiceStatus: 'idle' | 'loading' | 'playing';
  voiceError: string | null;
  screenStream: MediaStream | null;
  screenError: string | null;
  screenVideoRef: RefObject<HTMLVideoElement | null>;
  isMetaAiLinked: boolean;
  isSignedIn: boolean;
  isVerifiedOwner?: boolean;
  activeModel?: ChatModelId;
  userDisplayName?: string;
  peopleHere?: RememberedPerson[];
  signInNotice?: string | null;
  onDismissSignInNotice?: () => void;
  onOpenSidebar: () => void;
  onOpenSettings: () => void;
  onOpenLinkMetaAi: () => void;
  onOpenSignIn: () => void;
  onClearChat: () => void;
  onSendMessage: (text: string, attachment?: { name: string; mimeType: string; data: string; isImage: boolean }) => void;
  onStopStreaming: () => void;
  onRetryLast: () => void;
  onToggleHelioVoice: () => void;
  onPlayHelioVoice: (messageId: string, text: string) => void;
  onDismissVoiceError: () => void;
  onToggleScreenShare: () => void;
  onAskAboutScreen: () => void;
  onDismissScreenError: () => void;
}

export function ChatWorkspace({
  threadTitle,
  messages,
  isStreaming,
  errorMessage,
  isHelioVoiceEnabled,
  activeVoiceMessageId,
  voiceStatus,
  voiceError,
  screenStream,
  screenError,
  screenVideoRef,
  isMetaAiLinked,
  isSignedIn,
  isVerifiedOwner = false,
  activeModel = 'default',
  userDisplayName,
  peopleHere = [],
  signInNotice = null,
  onDismissSignInNotice,
  onOpenSidebar,
  onOpenSettings,
  onOpenLinkMetaAi,
  onOpenSignIn,
  onClearChat,
  onSendMessage,
  onStopStreaming,
  onRetryLast,
  onToggleHelioVoice,
  onPlayHelioVoice,
  onDismissVoiceError,
  onToggleScreenShare,
  onAskAboutScreen,
  onDismissScreenError,
}: ChatWorkspaceProps) {
  const [draft, setDraft] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const canShareScreen = isScreenShareSupported();

  useEffect(() => {
    const videoEl = screenVideoRef.current;
    if (!videoEl) return;
    if (screenStream) {
      videoEl.srcObject = screenStream;
      void videoEl.play().catch(() => {
        // Autoplay muted stream may resolve asynchronously
      });
    } else {
      videoEl.srcObject = null;
    }
  }, [screenStream, screenVideoRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isStreaming, errorMessage, voiceError, screenError]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
  }, [draft]);

  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType: string;
    data: string;
    isImage: boolean;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if ((!trimmed && !attachment) || isStreaming) return;
    const currentAttachment = attachment;
    setDraft('');
    setAttachment(null);
    onSendMessage(trimmed || (currentAttachment ? `Look at this file: ${currentAttachment.name}` : ''), currentAttachment ?? undefined);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const trimmed = draft.trim();
      if ((!trimmed && !attachment) || isStreaming) return;
      const currentAttachment = attachment;
      setDraft('');
      setAttachment(null);
      onSendMessage(trimmed || (currentAttachment ? `Look at this file: ${currentAttachment.name}` : ''), currentAttachment ?? undefined);
    }
  };

  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefreshApp = () => {
    setIsRefreshing(true);
    const reloadNow = () => {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('v', String(Date.now()));
      window.location.replace(nextUrl.toString());
    };
    const tasks: Promise<unknown>[] = [];
    if ('caches' in window) {
      tasks.push(
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
          .catch(() => undefined),
      );
    }
    if ('serviceWorker' in navigator) {
      tasks.push(
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((reg) => reg.update().catch(() => undefined))))
          .catch(() => undefined),
      );
    }
    void Promise.race([
      Promise.all(tasks),
      new Promise<void>((resolve) => window.setTimeout(resolve, 700)),
    ]).finally(reloadNow);
  };

  const compressImageToBase64 = (file: File): Promise<{ data: string; mimeType: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that image. Try picking it again.'));
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== 'string') {
          reject(new Error('Could not read that image.'));
          return;
        }
        const img = new Image();
        img.onerror = () => {
          reject(new Error(DAD_ERROR_MESSAGES.photoUploadFailed));
        };
        img.onload = () => {
          const maxDim = 1600;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = maxDim / Math.max(width, height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error(DAD_ERROR_MESSAGES.photoUploadFailed));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          const commaIdx = dataUrl.indexOf(',');
          resolve({
            data: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
            mimeType: 'image/jpeg',
          });
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });

  const processSelectedFile = async (file: File) => {
    setFileError(null);
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpg|jpeg|webp|gif|bmp|heic|heif|avif)$/i.test(file.name);

    if (isImage && file.size > 15_000_000) {
      setFileError(DAD_ERROR_MESSAGES.photoUploadFailed);
      return;
    }
    if (!isImage && file.size > 6_000_000) {
      setFileError(DAD_ERROR_MESSAGES.shareFileFailed);
      return;
    }

    try {
      // Always normalize selected images to clean JPEG so HEIC/GIF/BMP/AVIF/mislabeled bytes never fail server-side
      if (isImage) {
        const normalized = await compressImageToBase64(file);
        setAttachment({
          name: file.name || 'photo.jpg',
          mimeType: normalized.mimeType,
          data: normalized.data,
          isImage: true,
        });
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () =>
          reject(new Error(DAD_ERROR_MESSAGES.shareFileFailed));
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error(DAD_ERROR_MESSAGES.shareFileFailed));
          }
        };
        reader.readAsDataURL(file);
      });

      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      setAttachment({
        name: file.name || (isImage ? 'image.jpg' : 'shared-file'),
        mimeType: file.type || (isImage ? 'image/jpeg' : 'application/octet-stream'),
        data: base64,
        isImage,
      });
    } catch (err: unknown) {
      setFileError(
        err instanceof Error
          ? err.message
          : isImage
            ? DAD_ERROR_MESSAGES.photoUploadFailed
            : DAD_ERROR_MESSAGES.shareFileFailed,
      );
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processSelectedFile(file);
  };

  const handlePrefillImagePrompt = () => {
    setDraft((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return 'Generate an image of ';
      if (/^(?:generate|create|make|draw)/i.test(trimmed)) return prev;
      return `Generate an image of ${trimmed}`;
    });
    textareaRef.current?.focus();
  };

  const hasMessages = messages.length > 0;

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-900 lg:my-3 lg:mr-3 lg:rounded-2xl lg:border lg:border-slate-200 dark:lg:border-slate-800 overflow-hidden">
      <header className="min-h-[3.5rem] pt-[env(safe-area-inset-top)] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Open chat sidebar"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
            {hasMessages ? threadTitle : 'Meta Ai 2'}
          </h1>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleHelioVoice}
            aria-pressed={isHelioVoiceEnabled}
            aria-label={
              isHelioVoiceEnabled
                ? 'Turn off Meta Helio Voice auto-speak'
                : 'Turn on Meta Helio Voice auto-speak'
            }
            className={`min-h-[40px] min-w-[40px] px-2 sm:px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600 ${
              isHelioVoiceEnabled
                ? 'meta-accent-soft'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900'
            }`}
          >
            {isHelioVoiceEnabled ? (
              <Volume2 className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Helio Voice</span>
          </button>

          <PWAInstallButton />

          {!isSignedIn ? (
            <button
              type="button"
              onClick={onOpenSignIn}
              aria-label="Sign in to Meta Ai 2"
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-lg meta-accent-btn text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <UserCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Sign in</span>
            </button>
          ) : isVerifiedOwner ? (
            <button
              type="button"
              onClick={onOpenSignIn}
              data-testid="header-signed-in-badge"
              aria-label={`Verified owner: ${userDisplayName || 'Owner'}`}
              className="min-h-[40px] max-w-[160px] px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/80 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {(userDisplayName || 'Owner').split(/\s+/)[0]}
              </span>
              <span className="hidden sm:inline text-[11px] opacity-80">· Owner</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSignIn}
              data-testid="header-signed-in-badge"
              aria-label={`Signed in as ${userDisplayName || 'Account'} (tap to unlock Owner PIN)`}
              className="min-h-[40px] max-w-[140px] px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <UserCircle2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {(userDisplayName || 'Account').split(/\s+/)[0]}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenLinkMetaAi}
            aria-label="Link chats with Meta AI app"
            className={`min-h-[40px] min-w-[40px] px-2 sm:px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600 ${
              isMetaAiLinked
                ? 'meta-accent-soft'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Link2
              className={`w-4 h-4 shrink-0 ${isMetaAiLinked ? 'meta-accent-text' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden md:inline">
              {isMetaAiLinked ? 'Meta AI Linked' : 'Link Meta AI'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleRefreshApp}
            disabled={isRefreshing}
            data-testid="refresh-app-btn"
            aria-label="Refresh Meta Ai 2"
            title="Refresh Meta Ai 2"
            className="min-h-[40px] min-w-[40px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium flex items-center justify-center whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="min-h-[40px] min-w-[40px] px-2 sm:px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Settings</span>
          </button>

          {hasMessages ? (
            <button
              type="button"
              onClick={onClearChat}
              disabled={isStreaming}
              aria-label="Clear chat"
              className="min-h-[40px] px-2 sm:px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span className="sm:hidden">Clear</span>
              <span className="hidden sm:inline">Clear Chat</span>
            </button>
          ) : null}
        </div>
      </header>

      {signInNotice ? (
        <div
          role="status"
          data-testid="signin-success-notice"
          className="px-4 sm:px-6 py-2 bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-900/80 text-emerald-900 dark:text-emerald-100 text-xs font-medium flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{signInNotice}</span>
          </div>
          {onDismissSignInNotice ? (
            <button
              type="button"
              onClick={onDismissSignInNotice}
              aria-label="Dismiss sign-in notice"
              className="p-1 rounded-lg hover:bg-emerald-200/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-none" data-testid="chat-scroll-region">
        {!hasMessages ? (
          <div className="min-h-full max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col items-center justify-center text-center">
            <Meta2Avatar size="lg" />

            <h2 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              {userDisplayName &&
              userDisplayName !== DEFAULT_APP_SETTINGS.displayName &&
              userDisplayName !== 'Meta 2 Friend' &&
              userDisplayName !== 'Meta Ai 2 Friend'
                ? `Hey ${userDisplayName.split(/\s+/)[0]}! I'm Meta Ai 2.`
                : "Hey there! I'm Meta Ai 2."}
            </h2>
            {peopleHere.length > 0 ? (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                I remember {peopleHere.map((p) => p.name).join(', ')}{' '}
                {peopleHere.length === 1 ? 'is' : 'are'} here with us.
              </p>
            ) : null}
            {activeModel === 'muse-spark-1.3' ? (
              <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                Model: Muse Spark 1.3 (muse-spark-1.3)
              </p>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handlePrefillImagePrompt}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
                <span>Create an image</span>
              </button>

              {!isSignedIn ? (
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="min-h-[42px] px-4 py-2 rounded-xl meta-accent-soft border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <UserCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Sign in</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5" data-testid="message-list">
            {messages.map((message, index) => {
              const isUser = message.role === 'user';
              const isLastAssistant = !isUser && index === messages.length - 1;
              const isPendingEmpty = isLastAssistant && isStreaming && message.content.length === 0;
              const isCurrentlyStreamingMsg = isLastAssistant && isStreaming;
              const isThisVoiceLoading =
                activeVoiceMessageId === message.id && voiceStatus === 'loading';
              const isThisVoicePlaying =
                activeVoiceMessageId === message.id && voiceStatus === 'playing';

              if (isUser) {
                return (
                  <div key={message.id} className="flex flex-col items-end" data-testid="user-message">
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-br-sm meta-accent-bubble px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap">
                      {message.attachment ? (
                        <div className="mb-2.5">
                          {message.attachment.isImage ? (
                            <img
                              src={`data:${message.attachment.mimeType};base64,${message.attachment.data}`}
                              alt={message.attachment.name}
                              className="max-h-56 w-auto rounded-xl border border-white/20 bg-indigo-950/30 object-contain block"
                            />
                          ) : (
                            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-medium">
                              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span className="truncate max-w-[200px]">{message.attachment.name}</span>
                            </div>
                          )}
                        </div>
                      ) : null}
                      {message.screenThumbnail ? (
                        <div className="mb-2.5">
                          <img
                            src={message.screenThumbnail}
                            alt="Shared screen snapshot"
                            className="max-h-44 w-auto rounded-xl border border-white/20 bg-indigo-950/30 object-contain block"
                          />
                        </div>
                      ) : message.hasScreenShare ? (
                        <div className="mb-1.5 inline-flex items-center gap-1.5 text-xs text-indigo-100">
                          <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Shared screen</span>
                        </div>
                      ) : null}
                      {message.content}
                    </div>
                    <span className="mt-1.5 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                      You · {formatMessageTime(message.createdAt)}
                    </span>
                  </div>
                );
              }

              return (
                <div key={message.id} className="flex items-start gap-3" data-testid="assistant-message">
                  <div className="mt-0.5">
                    <Meta2Avatar size="sm" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {activeModel === 'muse-spark-1.3' ? 'Meta Ai 2 · Muse Spark 1.3' : 'Meta Ai 2'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatMessageTime(message.createdAt)}</span>
                    </div>

                    <div className="inline-block max-w-full rounded-2xl rounded-tl-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 px-4 py-3">
                      {isPendingEmpty ? (
                        <div role="status" className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin meta-accent-text shrink-0" aria-hidden="true" />
                          <span>Meta Ai 2 is typing...</span>
                        </div>
                      ) : (
                        <MessageContent text={message.content} />
                      )}
                    </div>

                    {!isPendingEmpty && !isCurrentlyStreamingMsg && message.content.trim() ? (
                      <div className="mt-1.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onPlayHelioVoice(message.id, message.content)}
                          aria-label={
                            isThisVoicePlaying || isThisVoiceLoading
                              ? 'Stop Meta Helio Voice'
                              : `Listen with Meta Helio Voice to reply ${index + 1}`
                          }
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                            isThisVoicePlaying
                              ? 'meta-accent-btn border-transparent'
                              : isThisVoiceLoading
                                ? 'meta-accent-soft'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {isThisVoiceLoading ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                              <span>Loading Helio...</span>
                            </>
                          ) : isThisVoicePlaying ? (
                            <>
                              <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                              <span>Stop Helio Voice</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 meta-accent-text shrink-0" aria-hidden="true" />
                              <span>Meta Helio Voice</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {voiceError ? (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <VolumeX className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <span>{voiceError}</span>
                </div>
                <button
                  type="button"
                  onClick={onDismissVoiceError}
                  aria-label="Dismiss voice notice"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : null}

            {errorMessage ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-red-800"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={onRetryLast}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-100/60 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Try again</span>
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shrink-0">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {fileError ? (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900"
            >
              <span>{fileError}</span>
              <button
                type="button"
                onClick={() => setFileError(null)}
                aria-label="Dismiss file notice"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : null}

          {screenError ? (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900"
            >
              <div className="flex items-center gap-2 min-w-0">
                <MonitorOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>{screenError}</span>
              </div>
              <button
                type="button"
                onClick={onDismissScreenError}
                aria-label="Dismiss screen share notice"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : null}

          {screenStream ? (
            <div
              data-testid="screen-share-preview"
              className="rounded-xl border meta-accent-soft p-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <video
                  ref={screenVideoRef}
                  autoPlay
                  playsInline
                  muted
                  aria-label="Live shared screen preview"
                  className="w-24 h-14 sm:w-28 sm:h-16 rounded-lg bg-slate-900 object-cover border border-indigo-200 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Screen sharing active
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Meta Ai 2 sees your screen when you send a message
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onAskAboutScreen}
                  disabled={isStreaming}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg meta-accent-btn disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Ask Meta Ai 2</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleScreenShare}
                  aria-label="Stop screen sharing"
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <MonitorOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Stop</span>
                </button>
              </div>
            </div>
          ) : null}

          {!hasMessages ? (
            <div
              data-testid="starter-prompt-chips"
              className="flex flex-wrap sm:flex-nowrap items-center gap-2 overflow-x-auto pb-0.5"
            >
              {QUICK_PROMPT_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => onSendMessage(chip.prompt)}
                  data-testid={`starter-chip-${chip.id}`}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  {chip.isImagine ? (
                    <Sparkles className="w-3.5 h-3.5 meta-accent-text shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          ) : null}

          <form
            onSubmit={handleSubmit}
            onDragOver={(e) => {
              if (e.dataTransfer?.types?.includes('Files')) {
                e.preventDefault();
              }
            }}
            onDrop={(e) => {
              const droppedFile = e.dataTransfer?.files?.[0];
              if (droppedFile) {
                e.preventDefault();
                void processSelectedFile(droppedFile);
              }
            }}
            className="space-y-2.5"
          >
            <div
              data-testid="composer-media-bar"
              className="flex items-center gap-2 min-w-0"
            >
              <div
                data-testid="add-photo-btn"
                title="Show Meta Ai 2 a photo"
                className="relative overflow-hidden min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-colors cursor-pointer focus-within:outline-2 focus-within:outline-indigo-600"
              >
                <Plus className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0 pointer-events-none" aria-hidden="true" />
                <span className="pointer-events-none">Photo</span>
                <input
                  id="meta-ai-photo-input"
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Show Meta Ai 2 a photo"
                  onChange={handleFileSelected}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
              </div>

              <div
                data-testid="attach-file-btn"
                title="Share or attach a file"
                className="relative overflow-hidden min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-colors cursor-pointer focus-within:outline-2 focus-within:outline-indigo-600"
              >
                <Paperclip className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 pointer-events-none" aria-hidden="true" />
                <span className="pointer-events-none">Files</span>
                <input
                  id="meta-ai-file-input"
                  ref={fileInputRef}
                  type="file"
                  aria-label="Attach or share a file"
                  onChange={handleFileSelected}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
              </div>

              {canShareScreen ? (
                <button
                  type="button"
                  onClick={onToggleScreenShare}
                  aria-pressed={Boolean(screenStream)}
                  aria-label={
                    screenStream
                      ? 'Stop sharing screen with Meta Ai 2'
                      : 'Share screen with Meta Ai 2'
                  }
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                    screenStream
                      ? 'meta-accent-soft'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900'
                  }`}
                >
                  {screenStream ? (
                    <MonitorOff className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
                  ) : (
                    <MonitorUp className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
                  )}
                  <span>{screenStream ? 'Sharing' : 'Screen'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePrefillImagePrompt}
                  aria-label="Create an image with Pollinations"
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <Sparkles className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
                  <span>Image</span>
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15 px-3 sm:px-3.5 py-2 transition-colors">
              {attachment ? (
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {attachment.isImage ? (
                      <img
                        src={`data:${attachment.mimeType};base64,${attachment.data}`}
                        alt=""
                        className="w-7 h-7 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <FileText className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-medium truncate">{attachment.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    aria-label="Remove attachment"
                    className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : null}

              <div className="flex items-end gap-2 min-w-0">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  enterKeyHint="send"
                  autoCapitalize="sentences"
                  placeholder={
                    attachment
                      ? 'Ask Meta Ai 2 about this file...'
                      : screenStream
                        ? 'Ask Meta Ai 2 about your screen...'
                        : 'Message Meta Ai 2...'
                  }
                  aria-label="Message Meta Ai 2"
                  className="flex-1 min-w-0 resize-none bg-transparent py-2 text-[15px] leading-snug text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none max-h-[140px]"
                />

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    aria-label="Stop response"
                    className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={draft.trim().length === 0 && !attachment}
                    aria-label="Send message"
                    className="min-h-[42px] min-w-[42px] px-3.5 sm:px-4 py-1.5 rounded-xl meta-accent-btn disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                    <span>Send</span>
                  </button>
                )}
              </div>
            </div>
            <p className="hidden sm:block mt-1.5 text-center text-xs text-slate-400 dark:text-slate-500">
              Press Enter to send · Shift+Enter for a new line
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}

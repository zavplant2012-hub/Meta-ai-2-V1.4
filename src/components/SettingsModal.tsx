import { ReactNode, useEffect, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  Bell,
  Check,
  ChevronRight,
  Cpu,
  Fingerprint,
  Glasses,
  HelpCircle,
  Infinity as InfinityIcon,
  Info,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  SmilePlus,
  Store,
  Sun,
  Trash2,
  UserCircle2,
  Volume2,
  X,
} from 'lucide-react';
import {
  ACCENT_COLOUR_OPTIONS,
  AppSettings,
  CHAT_MODEL_OPTIONS,
  CompanionMemory,
  HELIO_SPEED_MAX,
  HELIO_SPEED_MIN,
  HELIO_VOICE_OPTIONS,
  HelioVoiceName,
  clampHelioVoiceSpeed,
  detectQuestDevice,
  matchesSettingQuery,
  sanitizeHandle,
} from '../lib/meta2Rules';
import { ChatModelStatus, fetchModelAvailability } from '../utils/chatClient';
import { Meta2Avatar } from './Meta2Avatar';

type SettingsPage =
  | 'root'
  | 'profile'
  | 'model'
  | 'apps'
  | 'voice'
  | 'likeness'
  | 'locations'
  | 'shop-online'
  | 'shop-store'
  | 'virtual-try-on'
  | 'notifications'
  | 'appearance'
  | 'accent'
  | 'help'
  | 'privacy'
  | 'teen-safety'
  | 'app-info'
  | 'legal'
  | 'meta-account'
  | 'logout';

export interface SettingsAuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  companionMemory: CompanionMemory;
  isHelioVoiceEnabled: boolean;
  threadCount: number;
  authReady: boolean;
  authUser: SettingsAuthUser | null;
  isVerifiedOwner: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onClose: () => void;
  onUpdateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  onSaveProfile: (displayName: string, handle: string) => void;
  onUpdateCompanionMemory: (updater: (prev: CompanionMemory) => CompanionMemory) => void;
  onToggleHelioVoice: () => void;
  onTestVoice: (voiceName: HelioVoiceName) => void;
  onClearAllChats: () => void;
  onOpenLinkMetaAi: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onDismissAuthError: () => void;
}

interface SettingRowProps {
  icon: ReactNode;
  label: string;
  subtitle?: string;
  trailing?: ReactNode;
  onClick: () => void;
  danger?: boolean;
}

function SettingRow({
  icon,
  label,
  subtitle,
  trailing,
  onClick,
  danger = false,
}: SettingRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <span
          className={`shrink-0 ${
            danger ? 'text-red-600 dark:text-red-400' : 'text-slate-800 dark:text-slate-200'
          }`}
          aria-hidden="true"
        >
          {icon}
        </span>
        <div className="min-w-0">
          <div
            className={`text-[15px] font-medium ${
              danger ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {label}
          </div>
          {subtitle ? (
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {trailing}
        <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
      </div>
    </button>
  );
}

interface ToggleSwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleSwitchRow({ title, description, checked, onToggle }: ToggleSwitchRowProps) {
  return (
    <div className="px-4 py-3.5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[15px] font-medium text-slate-900 dark:text-slate-100">{title}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
          {description}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={onToggle}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
          checked ? 'meta-accent-btn' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

const PAGE_TITLES: Record<SettingsPage, string> = {
  root: 'Settings',
  profile: 'View profile',
  model: 'Model',
  apps: 'Apps',
  voice: 'Voice',
  likeness: 'Your likeness',
  locations: 'Saved locations',
  'shop-online': 'Shop online',
  'shop-store': 'Shop in store',
  'virtual-try-on': 'Virtual try-on',
  notifications: 'Notifications',
  appearance: 'App appearance',
  accent: 'Accent colour',
  help: 'Help & support',
  privacy: 'Data & privacy',
  'teen-safety': 'Teen safety settings',
  'app-info': 'App info',
  legal: 'Legal & safety',
  'meta-account': 'Meta Account',
  logout: 'Log out',
};

export function SettingsModal({
  isOpen,
  settings,
  companionMemory,
  isHelioVoiceEnabled,
  threadCount,
  authReady: _authReady,
  authUser,
  isVerifiedOwner,
  isSigningIn,
  authError,
  onClose,
  onUpdateSettings,
  onSaveProfile,
  onUpdateCompanionMemory,
  onToggleHelioVoice,
  onTestVoice,
  onClearAllChats,
  onOpenLinkMetaAi,
  onSignIn,
  onSignOut,
  onDismissAuthError,
}: SettingsModalProps) {
  const [page, setPage] = useState<SettingsPage>('root');
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [nameDraft, setNameDraft] = useState(settings.displayName);
  const [handleDraft, setHandleDraft] = useState(settings.handle);
  const [newLocation, setNewLocation] = useState('');
  const [newPersonName, setNewPersonName] = useState('');
  const [clearedBanner, setClearedBanner] = useState(false);
  const [modelStatuses, setModelStatuses] = useState<ChatModelStatus[]>([]);

  useEffect(() => {
    if (!isOpen) {
      setPage('root');
      setShowSearch(false);
      setSearchQuery('');
      setClearedBanner(false);
      return;
    }
    setNameDraft(settings.displayName);
    setHandleDraft(settings.handle);

    const controller = new AbortController();
    void fetchModelAvailability(controller.signal)
      .then((models) => setModelStatuses(models))
      .catch(() => {
        // Ignore transient or aborted fetch errors
      });
    return () => controller.abort();
  }, [isOpen, settings.displayName, settings.handle]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (page !== 'root') {
          setPage('root');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, page]);

  if (!isOpen) {
    return null;
  }

  const activeAccentOption =
    ACCENT_COLOUR_OPTIONS.find((opt) => opt.id === settings.accentColour) ??
    ACCENT_COLOUR_OPTIONS[0];
  const activeVoiceOption =
    HELIO_VOICE_OPTIONS.find((opt) => opt.id === settings.helioVoiceName) ??
    HELIO_VOICE_OPTIONS[0];
  const questDevice =
    typeof navigator !== 'undefined' ? detectQuestDevice(navigator.userAgent) : null;
  const isStandalone =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(display-mode: standalone)').matches;

  const activeModelOption =
    CHAT_MODEL_OPTIONS.find((opt) => opt.id === settings.chatModel) ?? CHAT_MODEL_OPTIONS[0];
  const museSparkStatus = modelStatuses.find((m) => m.id === 'muse-spark-1.3');
  const museSparkConfigured = museSparkStatus?.available === true;

  const showProfile = matchesSettingQuery(searchQuery, 'View profile', settings.handle, settings.displayName);
  const metaAiRows = [
    {
      id: 'model' as const,
      label: 'Model',
      keywords: 'model muse spark 1.3 default ai engine openrouter meta api',
      icon: <Cpu className="w-5 h-5" strokeWidth={1.75} />,
      trailing: (
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {activeModelOption.label}
        </span>
      ),
    },
    {
      id: 'apps' as const,
      label: 'Apps',
      keywords: 'TVS1 Sony HT-S20R Roblox Quest connected helpers',
      icon: <LayoutGrid className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'voice' as const,
      label: 'Voice',
      keywords: 'Meta Helio Voice audio speech speed 35 75 Puck Charon Kore Fenrir Zephyr',
      icon: <AudioLines className="w-5 h-5" strokeWidth={1.75} />,
      trailing: (
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {isHelioVoiceEnabled
            ? `${activeVoiceOption.label} · ${clampHelioVoiceSpeed(settings.helioVoiceSpeed)}`
            : `Off · ${clampHelioVoiceSpeed(settings.helioVoiceSpeed)}`}
        </span>
      ),
    },
    {
      id: 'likeness' as const,
      label: 'Your likeness',
      keywords: 'greeting hi friendly personality likeness',
      icon: <SmilePlus className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'locations' as const,
      label: 'Saved locations',
      keywords: 'rooms living room TV Quest play space saved locations',
      icon: <MapPin className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'link-meta-ai' as const,
      label: 'Link chats with Meta AI app',
      keywords: 'link meta ai app sync share import export chats',
      icon: <Link2 className="w-5 h-5" strokeWidth={1.75} />,
      trailing: (
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {settings.metaAiLinked ? 'Linked' : 'Not linked'}
        </span>
      ),
    },
  ].filter((row) => matchesSettingQuery(searchQuery, row.label, row.keywords));

  const deviceRows = [
    {
      id: 'shop-online' as const,
      label: 'Shop online',
      keywords: 'Meta Quest 3 Quest 2 Quest Pro store online',
      icon: <ShoppingBag className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'shop-store' as const,
      label: 'Shop in store',
      keywords: 'store retail demo local',
      icon: <Store className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'virtual-try-on' as const,
      label: 'Virtual try-on',
      keywords: 'glasses Quest passthrough virtual try-on',
      icon: <Glasses className="w-5 h-5" strokeWidth={1.75} />,
    },
  ].filter((row) => matchesSettingQuery(searchQuery, row.label, row.keywords));

  const appSettingRows = [
    {
      id: 'notifications' as const,
      label: 'Notifications',
      keywords: 'alerts chime notifications',
      icon: <Bell className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'appearance' as const,
      label: 'App appearance',
      keywords: 'theme light dark mode appearance',
      icon: <Sun className="w-5 h-5" strokeWidth={1.75} />,
      trailing: (
        <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
          {settings.appearance}
        </span>
      ),
    },
    {
      id: 'accent' as const,
      label: 'Accent colour',
      keywords: 'color colour theme accent default blue violet emerald rose',
      icon: <Palette className="w-5 h-5" strokeWidth={1.75} />,
      trailing: (
        <span className="inline-flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <span
            className={`w-3 h-3 rounded-full ${activeAccentOption.swatchClass} ring-1 ring-black/10`}
            aria-hidden="true"
          />
          <span>{activeAccentOption.label}</span>
        </span>
      ),
    },
    {
      id: 'help' as const,
      label: 'Help & support',
      keywords: 'help support screen share voice quest',
      icon: <HelpCircle className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'privacy' as const,
      label: 'Data & privacy',
      keywords: 'data privacy chats storage code secrecy',
      icon: <Lock className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'teen-safety' as const,
      label: 'Teen safety settings',
      keywords: 'teen safety parental controls roblox pin',
      icon: <UserCircle2 className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'app-info' as const,
      label: 'App info',
      keywords: 'version info quest pwa',
      icon: <Info className="w-5 h-5" strokeWidth={1.75} />,
    },
    {
      id: 'legal' as const,
      label: 'Legal & safety',
      keywords: 'legal safety terms privacy',
      icon: <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />,
    },
  ].filter((row) => matchesSettingQuery(searchQuery, row.label, row.keywords));

  const showMetaAccount = matchesSettingQuery(
    searchQuery,
    'Meta Account',
    'Password security personal details cross-profile experiences ad preferences sign in account google',
  );
  const showSignInCard = matchesSettingQuery(
    searchQuery,
    'Sign in to Meta Ai 2',
    'sign in login google account sync save chats',
  );
  const showLogout = matchesSettingQuery(searchQuery, 'Log out', 'sign out reset session');

  const noSearchMatches =
    !showProfile &&
    metaAiRows.length === 0 &&
    deviceRows.length === 0 &&
    appSettingRows.length === 0 &&
    !showMetaAccount &&
    !showSignInCard &&
    !showLogout;

  const renderSubPage = () => {
    if (page === 'profile') {
      return (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 flex items-center gap-3.5">
            <Meta2Avatar size="lg" />
            <div className="min-w-0">
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {settings.displayName}
              </div>
              <div className="text-sm meta-accent-text truncate">{settings.handle}</div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveProfile(nameDraft.trim() || 'Meta Ai 2 Friend', sanitizeHandle(handleDraft));
            }}
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-4"
          >
            <div>
              <label
                htmlFor="profile-display-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Display name
              </label>
              <input
                id="profile-display-name"
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={32}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="profile-handle"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Username
              </label>
              <input
                id="profile-handle"
                type="text"
                value={handleDraft}
                onChange={(e) => setHandleDraft(e.target.value)}
                maxLength={25}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl meta-accent-btn text-sm font-medium transition-colors cursor-pointer"
            >
              Save profile
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3">
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                People Meta Ai 2 remembers
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Meta Ai 2 remembers who is in the room with you across chats.
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = newPersonName.trim().slice(0, 32);
                if (!clean) return;
                onUpdateCompanionMemory((prev) => {
                  const exists = prev.people.some(
                    (p) => p.name.toLowerCase() === clean.toLowerCase(),
                  );
                  const nextPeople = exists
                    ? prev.people.map((p) =>
                        p.name.toLowerCase() === clean.toLowerCase()
                          ? { ...p, isPresent: true, updatedAt: Date.now() }
                          : p,
                      )
                    : [
                        { name: clean, isPresent: true, updatedAt: Date.now() },
                        ...prev.people.slice(0, 19),
                      ];
                  return { ...prev, people: nextPeople };
                });
                setNewPersonName('');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                placeholder="Add someone who's here..."
                aria-label="Add someone who is here"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="min-h-[42px] px-3.5 rounded-xl meta-accent-btn text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </form>

            {companionMemory.people.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Introduce yourself or friends in chat (like &quot;My friend Leo is here&quot;) and Meta Ai 2 will remember automatically.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {companionMemory.people.map((person) => (
                  <div
                    key={person.name}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {person.name}
                      </div>
                      {person.note ? (
                        <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                          {person.note}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCompanionMemory((prev) => ({
                            ...prev,
                            people: prev.people.map((p) =>
                              p.name === person.name
                                ? { ...p, isPresent: !p.isPresent, updatedAt: Date.now() }
                                : p,
                            ),
                          }))
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          person.isPresent
                            ? 'meta-accent-soft'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {person.isPresent ? 'Here now' : 'Away'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Forget ${person.name}`}
                        onClick={() =>
                          onUpdateCompanionMemory((prev) => ({
                            ...prev,
                            people: prev.people.filter((p) => p.name !== person.name),
                          }))
                        }
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (page === 'model') {
      return (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {CHAT_MODEL_OPTIONS.map((option) => {
              const selected = settings.chatModel === option.id;
              const status = modelStatuses.find((m) => m.id === option.id);
              const isMuse = option.id === 'muse-spark-1.3';
              const isAvailable = status ? status.available : !isMuse;

              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({ ...prev, chatModel: option.id }))
                  }
                  className="w-full px-4 py-3.5 flex items-start justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-medium text-slate-900 dark:text-slate-100">
                        {option.label}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {option.modelSlug}
                      </span>
                      {isMuse ? (
                        <span
                          className={`text-[11px] font-medium ${
                            isAvailable
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {isAvailable
                            ? `Connected (${status?.provider ?? 'API'})`
                            : 'Key needed in Secrets'}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      {option.description}
                    </div>
                  </div>
                  {selected ? (
                    <Check className="w-5 h-5 meta-accent-text shrink-0 mt-0.5" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {!museSparkConfigured ? (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-1">
              <div className="font-semibold">Muse Spark 1.3 requires its own API secret</div>
              <p>
                Meta Ai 2 never fakes Muse Spark 1.3 using Gemini. To talk to real{' '}
                <span className="font-mono">muse-spark-1.3</span>, add{' '}
                <span className="font-mono">MODEL_API_KEY</span>,{' '}
                <span className="font-mono">META_API_KEY</span>, or{' '}
                <span className="font-mono">OPENROUTER_API_KEY</span> in Settings &gt; Secrets.
              </p>
            </div>
          ) : null}
        </div>
      );
    }

    if (page === 'apps') {
      const helpers: Array<{
        key: keyof AppSettings['connectedHelpers'];
        title: string;
        desc: string;
      }> = [
        {
          key: 'tvs1',
          title: 'TVS1 Google TV Stick',
          desc: 'Wi-Fi, wall power, HDMI extender & smooth streaming help',
        },
        {
          key: 'soundbar',
          title: 'Sony HT-S20R 5.1 Soundbar',
          desc: 'HDMI ARC, Dolby Digital bitstream & rear speaker balance',
        },
        {
          key: 'roblox',
          title: 'Roblox on Google TV',
          desc: 'Quick Login codes, controller pairing & graphics tweaks',
        },
        {
          key: 'quest',
          title: 'Meta Quest 2 / 3 / Pro',
          desc: 'Horizon OS 2D window, casting to TV & Roblox VR',
        },
      ];

      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {helpers.map((item) => (
            <ToggleSwitchRow
              key={item.key}
              title={item.title}
              description={item.desc}
              checked={settings.connectedHelpers[item.key]}
              onToggle={() =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  connectedHelpers: {
                    ...prev.connectedHelpers,
                    [item.key]: !prev.connectedHelpers[item.key],
                  },
                }))
              }
            />
          ))}
        </div>
      );
    }

    if (page === 'voice') {
      const clampedSpeed = clampHelioVoiceSpeed(settings.helioVoiceSpeed);
      return (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl">
            <ToggleSwitchRow
              title="Auto-speak replies (Meta Helio Voice)"
              description="Automatically read Meta Ai 2 replies aloud while streaming"
              checked={isHelioVoiceEnabled}
              onToggle={onToggleHelioVoice}
            />
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="helio-speed-range"
                  className="text-[15px] font-medium text-slate-900 dark:text-slate-100"
                >
                  Talking speed
                </label>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Range {HELIO_SPEED_MIN} to {HELIO_SPEED_MAX}
                </div>
              </div>
              <span
                data-testid="helio-speed-value"
                className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200"
              >
                {clampedSpeed}
              </span>
            </div>

            <input
              id="helio-speed-range"
              type="range"
              min={HELIO_SPEED_MIN}
              max={HELIO_SPEED_MAX}
              step={1}
              value={clampedSpeed}
              onChange={(e) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  helioVoiceSpeed: clampHelioVoiceSpeed(Number(e.target.value)),
                }))
              }
              className="w-full accent-indigo-600 cursor-pointer"
            />

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              {[
                { val: 35, label: '35 · Relaxed' },
                { val: 55, label: '55 · Balanced' },
                { val: 75, label: '75 · Snappy' },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      helioVoiceSpeed: preset.val,
                    }))
                  }
                  className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                    clampedSpeed === preset.val
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 meta-accent-text font-semibold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
            {HELIO_VOICE_OPTIONS.map((option) => {
              const selected = settings.helioVoiceName === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({ ...prev, helioVoiceName: option.id }))
                  }
                  className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-[15px] font-medium text-slate-900 dark:text-slate-100">
                      {option.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {option.description}
                    </div>
                  </div>
                  {selected ? (
                    <Check className="w-5 h-5 meta-accent-text shrink-0" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onTestVoice(settings.helioVoiceName)}
            className="w-full min-h-[44px] px-4 rounded-2xl meta-accent-btn text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
            <span>Preview {activeVoiceOption.label} Voice</span>
          </button>
        </div>
      );
    }

    if (page === 'likeness') {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          <ToggleSwitchRow
            title='Say "Hi!" greeting first'
            description='Meta Ai 2 always starts with "Hi!" whenever you say hi'
            checked={settings.likenessFriendlyGreeting}
            onToggle={() =>
              onUpdateSettings((prev) => ({
                ...prev,
                likenessFriendlyGreeting: !prev.likenessFriendlyGreeting,
              }))
            }
          />
          <div className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Meta Ai 2 uses its infinity spark logo and keeps its own code private while chatting
            like a supportive friend.
          </div>
        </div>
      );
    }

    if (page === 'locations') {
      return (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newLocation.trim();
              if (!clean) return;
              onUpdateSettings((prev) => ({
                ...prev,
                savedLocations: prev.savedLocations.includes(clean)
                  ? prev.savedLocations
                  : [...prev.savedLocations, clean],
              }));
              setNewLocation('');
            }}
            className="bg-white dark:bg-slate-900 rounded-2xl p-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="Add room or setup spot..."
              aria-label="Add saved location"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              aria-label="Add location"
              className="min-h-[44px] px-3.5 rounded-xl meta-accent-btn text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
            {settings.savedLocations.length === 0 ? (
              <div className="px-4 py-4 text-sm text-slate-500 dark:text-slate-400">
                No saved locations yet.
              </div>
            ) : (
              settings.savedLocations.map((loc) => (
                <div
                  key={loc}
                  className="min-h-[50px] px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 text-sm text-slate-900 dark:text-slate-100">
                    <MapPin className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>{loc}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${loc}`}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        savedLocations: prev.savedLocations.filter((item) => item !== loc),
                      }))
                    }
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      );
    }

    if (page === 'shop-online' || page === 'shop-store' || page === 'virtual-try-on') {
      const copy =
        page === 'shop-online'
          ? {
              title: 'Hardware & Accessories Guide',
              body: 'Compare Meta Quest 3, Quest 2, Quest Pro, TVS1 Google TV sticks, and Sony HT-S20R 5.1 soundbar specs right in chat with Meta Ai 2.',
            }
          : page === 'shop-store'
            ? {
                title: 'Try & Compare In Store',
                body: 'Before picking up a Quest headset or HDMI ARC soundbar locally, ask Meta Ai 2 for an in-store checklist (like checking eARC/ARC ports and 5GHz Wi-Fi support).',
              }
            : {
                title: 'Quest 2 / 3 / Pro & Passthrough Fit',
                body: 'Install Meta Ai 2 into your Horizon OS App Library from Meta Quest Browser to pin the 2D window side-by-side in Mixed Reality Passthrough on Quest 3 and Quest Pro.',
              };

      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-2">
          <div className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
            {copy.title}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{copy.body}</p>
        </div>
      );
    }

    if (page === 'notifications') {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl">
          <ToggleSwitchRow
            title="Show status & voice alerts"
            description="Display helpful banners when screen sharing or voice playback needs attention"
            checked={settings.notificationsEnabled}
            onToggle={() =>
              onUpdateSettings((prev) => ({
                ...prev,
                notificationsEnabled: !prev.notificationsEnabled,
              }))
            }
          />
        </div>
      );
    }

    if (page === 'appearance') {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {(
            [
              { id: 'light', label: 'Light', icon: <Sun className="w-5 h-5" /> },
              { id: 'dark', label: 'Dark', icon: <Moon className="w-5 h-5" /> },
            ] as const
          ).map((mode) => {
            const active = settings.appearance === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onUpdateSettings((prev) => ({ ...prev, appearance: mode.id }))}
                className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
              >
                <div className="flex items-center gap-3 text-[15px] font-medium text-slate-900 dark:text-slate-100">
                  {mode.icon}
                  <span>{mode.label}</span>
                </div>
                {active ? <Check className="w-5 h-5 meta-accent-text" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      );
    }

    if (page === 'accent') {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {ACCENT_COLOUR_OPTIONS.map((option) => {
            const selected = settings.accentColour === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onUpdateSettings((prev) => ({ ...prev, accentColour: option.id }))}
                className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-5 h-5 rounded-full ${option.swatchClass} ring-1 ring-black/10`}
                    aria-hidden="true"
                  />
                  <span className="text-[15px] font-medium text-slate-900 dark:text-slate-100">
                    {option.label}
                  </span>
                </div>
                {selected ? (
                  <Check className="w-5 h-5 meta-accent-text" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      );
    }

    if (page === 'help') {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            <strong>Share Screen:</strong> Press the screen button next to the message box so Meta Ai
            2 can see what is on your screen when you send a question.
          </p>
          <p>
            <strong>Meta Helio Voice:</strong> Turn on Helio Voice in the header to auto-speak
            replies, or click Meta Helio Voice under any message.
          </p>
          <p>
            <strong>Meta Quest App Mode:</strong> Open Meta Ai 2 in Meta Quest Browser and select
            Install / Add to App Library to launch it as a resizable Horizon OS window.
          </p>
        </div>
      );
    }

    if (page === 'privacy') {
      return (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <div className="font-medium text-slate-900 dark:text-slate-100">
              Local chat storage: {threadCount} conversation{threadCount === 1 ? '' : 's'}
            </div>
            <p className="text-xs leading-relaxed">
              Conversations, remembered people, and preferences stay saved on your device even when
              you sign out or start a new chat. Meta Ai 2 never shares its internal code with anyone.
            </p>
          </div>

          {clearedBanner ? (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              All saved conversations were cleared.
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              onClearAllChats();
              setClearedBanner(true);
            }}
            className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 text-sm font-medium border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
          >
            Clear all saved chats
          </button>
        </div>
      );
    }

    if (page === 'teen-safety') {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl">
          <ToggleSwitchRow
            title="Roblox & TV Teen Safety Guide"
            description="Highlight Roblox Account PIN and parental control reminders when helping with TV setups"
            checked={settings.teenSafetyMode}
            onToggle={() =>
              onUpdateSettings((prev) => ({ ...prev, teenSafetyMode: !prev.teenSafetyMode }))
            }
          />
        </div>
      );
    }

    if (page === 'app-info') {
      const nativeShell =
        typeof navigator !== 'undefined' &&
        /;\s*wv\)|\bwv\b|Meta2APK|Capacitor|Cordova/i.test(navigator.userAgent);
      const isAndroid =
        typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          <div className="px-4 py-3 flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">App</span>
            <span className="font-medium">Meta Ai 2 v1.1</span>
          </div>
          <div className="px-4 py-3 flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">Detected device</span>
            <span className="font-medium">
              {questDevice ?? (isAndroid ? 'Android Device' : 'Desktop / Mobile App')}
            </span>
          </div>
          <div className="px-4 py-3 flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">App mode</span>
            <span className="font-medium">
              {nativeShell || isStandalone ? 'Full Screen Native App' : 'App View'}
            </span>
          </div>
        </div>
      );
    }

    if (page === 'legal') {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed space-y-2">
          <p>
            Meta Ai 2 processes screen shares only when you actively turn sharing on and send a
            message, and uses server-side AI processing without storing your screen stream.
          </p>
        </div>
      );
    }

    if (page === 'meta-account') {
      return (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Account status</span>
              <span
                className={`font-medium ${
                  authUser
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {authUser ? 'Signed in' : 'Not signed in'}
              </span>
            </div>
            {authUser?.displayName || authUser?.email ? (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Username</span>
                <span className="font-medium truncate">
                  {authUser.displayName || authUser.email}
                </span>
              </div>
            ) : null}
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Owner security</span>
              <span
                className={`font-medium ${
                  isVerifiedOwner
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {isVerifiedOwner ? 'Verified Owner' : 'Protected (Owner only)'}
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Profile</span>
              <span className="font-medium">{settings.handle}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Voice &amp; speed</span>
              <span className="font-medium">
                {activeVoiceOption.label} ({clampHelioVoiceSpeed(settings.helioVoiceSpeed)})
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Appearance</span>
              <span className="font-medium capitalize">{settings.appearance}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onSignIn();
            }}
            className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Fingerprint className="w-4 h-4 meta-accent-text" aria-hidden="true" />
            <span>
              {isVerifiedOwner
                ? 'Manage Face / Fingerprint Passkey'
                : 'Owner PIN & Passkey Sign-In'}
            </span>
          </button>

          {authUser ? (
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 text-sm font-medium flex items-center justify-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign out of Meta Ai 2</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignIn}
              className="w-full min-h-[44px] px-4 rounded-2xl meta-accent-btn disabled:opacity-50 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogIn className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isSigningIn ? 'Signing in...' : 'Sign in to Meta Ai 2'}</span>
            </button>
          )}
        </div>
      );
    }

    // logout
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-4">
        <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          {authUser
            ? 'Sign out of your account on this device? All of your saved chats and memories will be kept safe so Meta Ai 2 remembers them when you sign back in.'
            : 'You are not signed in right now. All of your saved chats and memories remain safely stored on this device.'}
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPage('root')}
            className="flex-1 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
          >
            Cancel
          </button>
          {authUser ? (
            <button
              type="button"
              onClick={() => {
                onSignOut();
                setPage('root');
                onClose();
              }}
              className="flex-1 min-h-[44px] rounded-xl meta-accent-btn text-sm font-medium cursor-pointer"
            >
              Sign out (keep chats)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPage('root');
                onSignIn();
              }}
              className="flex-1 min-h-[44px] rounded-xl meta-accent-btn text-sm font-medium cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Need to erase chat history? You can do that manually anytime under Settings &gt; Data &amp; privacy.
        </p>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-dialog-title"
      data-testid="settings-modal"
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-slate-900/45 backdrop-blur-[2px]"
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[90dvh] sm:max-w-[520px] sm:rounded-3xl bg-[#F2F4F7] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden shadow-2xl border border-slate-200/70 dark:border-slate-800">
        <header className="px-4 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => (page === 'root' ? onClose() : setPage('root'))}
              aria-label={page === 'root' ? 'Close settings' : 'Back to settings'}
              className="w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-center text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              {page === 'root' ? <X className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
            </button>
            <h2 id="settings-dialog-title" className="text-lg font-bold tracking-tight truncate">
              {PAGE_TITLES[page]}
            </h2>
          </div>

          {page === 'root' ? (
            <button
              type="button"
              onClick={() => {
                setShowSearch((prev) => {
                  const next = !prev;
                  if (!next) setSearchQuery('');
                  return next;
                });
              }}
              aria-label="Search settings"
              aria-expanded={showSearch}
              className="w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-center text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <Search className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-11 shrink-0" aria-hidden="true" />
          )}
        </header>

        {page === 'root' && showSearch ? (
          <div className="px-4 pb-3 shrink-0">
            <div className="flex items-center gap-2 bg-white dark:bg-slate-900 rounded-2xl px-3.5 border border-slate-200/80 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search settings..."
                aria-label="Search settings input"
                autoFocus
                className="flex-1 min-h-[44px] bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto overscroll-none px-4 pb-7 space-y-5">
          {authError ? (
            <div
              role="alert"
              className="rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={onDismissAuthError}
                aria-label="Dismiss sign-in error"
                className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          {page !== 'root' ? (
            renderSubPage()
          ) : (
            <>
              {showProfile ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                  <button
                    type="button"
                    onClick={() => setPage('profile')}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {authUser?.photoURL ? (
                        <img
                          src={authUser.photoURL}
                          alt={authUser.displayName ?? 'Profile photo'}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                        />
                      ) : (
                        <Meta2Avatar size="md" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[15px] font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          <span>View profile</span>
                          {authUser ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                              Signed in
                            </span>
                          ) : null}
                        </div>
                        <div className="text-sm text-blue-600 dark:text-blue-400 truncate">
                          {authUser?.displayName || authUser?.email || settings.handle}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  </button>

                  {!authUser ? (
                    <div className="px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/50">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Sign in with your username and password
                      </div>
                      <button
                        type="button"
                        disabled={isSigningIn}
                        onClick={onSignIn}
                        className="min-h-[38px] px-3.5 rounded-xl meta-accent-btn disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isSigningIn ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{isSigningIn ? 'Signing in...' : 'Sign in'}</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {metaAiRows.length > 0 ? (
                <section aria-label="Meta AI settings">
                  <h3 className="px-1 pb-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                    Meta AI settings
                  </h3>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    {metaAiRows.map((row) => (
                      <SettingRow
                        key={row.id}
                        icon={row.icon}
                        label={row.label}
                        trailing={row.trailing}
                        onClick={() => {
                          if (row.id === 'link-meta-ai') {
                            onClose();
                            onOpenLinkMetaAi();
                          } else {
                            setPage(row.id);
                          }
                        }}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {deviceRows.length > 0 ? (
                <section aria-label="Devices">
                  <h3 className="px-1 pb-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                    Devices
                  </h3>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    {deviceRows.map((row) => (
                      <SettingRow
                        key={row.id}
                        icon={row.icon}
                        label={row.label}
                        onClick={() => setPage(row.id)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {appSettingRows.length > 0 ? (
                <section aria-label="App settings">
                  <h3 className="px-1 pb-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                    App settings
                  </h3>
                  <div className="bg-white dark:bg-slate-900 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    {appSettingRows.map((row) => (
                      <SettingRow
                        key={row.id}
                        icon={row.icon}
                        label={row.label}
                        trailing={row.trailing}
                        onClick={() => setPage(row.id)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {showMetaAccount || showSignInCard || showLogout ? (
                <section aria-label="Your account" className="space-y-3">
                  <h3 className="px-1 text-sm font-medium text-slate-500 dark:text-slate-400">
                    Your account
                  </h3>

                  {showMetaAccount ? (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
                      <SettingRow
                        icon={<InfinityIcon className="w-5 h-5" strokeWidth={1.75} />}
                        label="Meta Account"
                        subtitle={
                          authUser
                            ? `Signed in as ${authUser.email ?? authUser.displayName ?? settings.handle}`
                            : 'Password, security, personal details, cross-profile experiences, ad preferences'
                        }
                        onClick={() => setPage('meta-account')}
                      />
                    </div>
                  ) : null}

                  {!authUser && showSignInCard ? (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
                      <SettingRow
                        icon={<LogIn className="w-5 h-5 meta-accent-text" strokeWidth={1.75} />}
                        label={isSigningIn ? 'Signing in...' : 'Sign in to Meta Ai 2'}
                        subtitle="Sign in in-app with username and password"
                        onClick={() => {
                          if (!isSigningIn) {
                            onSignIn();
                          }
                        }}
                      />
                    </div>
                  ) : null}

                  {authUser && showLogout ? (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
                      <SettingRow
                        icon={<LogOut className="w-5 h-5" strokeWidth={1.75} />}
                        label="Sign out"
                        subtitle="Keeps all saved chats and memories on this device"
                        onClick={() => setPage('logout')}
                      />
                    </div>
                  ) : null}
                </section>
              ) : null}

              {noSearchMatches ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  No settings match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

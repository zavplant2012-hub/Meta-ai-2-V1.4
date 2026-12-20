import {
  AppSettings,
  ChatMessage,
  ChatThread,
  CompanionMemory,
  DEFAULT_APP_SETTINGS,
  EMPTY_COMPANION_MEMORY,
  LocalDeviceAccount,
  clampHelioVoiceSpeed,
  isSupportedChatModel,
  sanitizeHandle,
} from '../lib/meta2Rules';

const STORAGE_KEY = 'meta2_conversations_v1';
const ACTIVE_THREAD_KEY = 'meta2_active_thread_v1';
const HELIO_VOICE_KEY = 'meta2_helio_voice_v1';
const APP_SETTINGS_KEY = 'meta2_settings_v1';
const COMPANION_MEMORY_KEY = 'meta2_companion_memory_v1';
const LOCAL_ACCOUNT_KEY = 'meta2_local_account_v1';

function mergeMessages(primary: ChatMessage[], secondary: ChatMessage[]): ChatMessage[] {
  const seen = new Set<string>();
  const combined: ChatMessage[] = [];
  for (const msg of [...primary, ...secondary]) {
    if (!msg || typeof msg.id !== 'string' || seen.has(msg.id)) continue;
    seen.add(msg.id);
    combined.push(msg);
  }
  return combined.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export function mergeChatThreads(primary: ChatThread[], secondary: ChatThread[]): ChatThread[] {
  const map = new Map<string, ChatThread>();
  for (const t of primary) {
    if (!t || !t.id) continue;
    map.set(t.id, { ...t, messages: [...t.messages] });
  }
  for (const s of secondary) {
    if (!s || !s.id) continue;
    const existing = map.get(s.id);
    if (!existing) {
      if (s.messages.length > 0 || map.size === 0) {
        map.set(s.id, { ...s, messages: [...s.messages] });
      }
      continue;
    }
    const mergedMessages = mergeMessages(existing.messages, s.messages);
    const title =
      existing.title && existing.title !== 'New Chat'
        ? existing.title
        : s.title || existing.title;
    map.set(s.id, {
      ...existing,
      title,
      updatedAt: Math.max(existing.updatedAt || 0, s.updatedAt || 0),
      messages: mergedMessages,
    });
  }
  return Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function loadThreads(): ChatThread[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ChatThread =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ChatThread).id === 'string' &&
          typeof (item as ChatThread).title === 'string' &&
          Array.isArray((item as ChatThread).messages),
      )
      .map((thread) => ({
        ...thread,
        updatedAt: typeof thread.updatedAt === 'number' && Number.isFinite(thread.updatedAt)
          ? thread.updatedAt
          : Date.now(),
        messages: thread.messages
          .filter(
            (msg): msg is ChatThread['messages'][number] =>
              Boolean(msg) &&
              typeof msg === 'object' &&
              typeof msg.id === 'string' &&
              (msg.role === 'user' || msg.role === 'assistant') &&
              typeof msg.content === 'string',
          )
          .map((msg) => ({
            ...msg,
            createdAt:
              typeof msg.createdAt === 'number' && Number.isFinite(msg.createdAt)
                ? msg.createdAt
                : Date.now(),
          })),
      }));
  } catch {
    return [];
  }
}

export function saveThreads(threads: ChatThread[]): void {
  try {
    const compact = threads.slice(0, 50).map((thread, tIdx) => ({
      ...thread,
      messages: thread.messages.map((msg, mIdx) => {
        const isRecent = tIdx < 3 && mIdx >= thread.messages.length - 6;
        if (isRecent || !msg.screenThumbnail) {
          return msg;
        }
        const { screenThumbnail: _dropped, ...rest } = msg;
        return rest;
      }),
    }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Retry without thumbnails and heavy file payloads if storage is tight
    try {
      const bare = threads.slice(0, 35).map((thread) => ({
        ...thread,
        messages: thread.messages.map(({ screenThumbnail: _dropped, attachment: _att, ...rest }) => rest),
      }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bare));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function loadActiveThreadId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_THREAD_KEY);
  } catch {
    return null;
  }
}

export function saveActiveThreadId(threadId: string): void {
  try {
    window.localStorage.setItem(ACTIVE_THREAD_KEY, threadId);
  } catch {
    // Ignore storage errors
  }
}

export function loadHelioVoiceEnabled(): boolean {
  try {
    return window.localStorage.getItem(HELIO_VOICE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveHelioVoiceEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(HELIO_VOICE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadAppSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(APP_SETTINGS_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_APP_SETTINGS;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      chatModel: isSupportedChatModel(parsed.chatModel)
        ? parsed.chatModel
        : DEFAULT_APP_SETTINGS.chatModel,
      helioVoiceSpeed: clampHelioVoiceSpeed(parsed.helioVoiceSpeed),
      connectedHelpers: {
        ...DEFAULT_APP_SETTINGS.connectedHelpers,
        ...(parsed.connectedHelpers && typeof parsed.connectedHelpers === 'object'
          ? parsed.connectedHelpers
          : {}),
      },
      savedLocations: Array.isArray(parsed.savedLocations)
        ? parsed.savedLocations.filter((loc): loc is string => typeof loc === 'string')
        : DEFAULT_APP_SETTINGS.savedLocations,
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  const serialized = JSON.stringify(settings);
  try {
    window.localStorage.setItem(APP_SETTINGS_KEY, serialized);
  } catch {
    try {
      const existing = loadThreads();
      const bare = existing.slice(0, 15).map((thread) => ({
        ...thread,
        messages: thread.messages.map(({ screenThumbnail: _dropped, attachment: _att, ...rest }) => rest),
      }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bare));
      window.localStorage.setItem(APP_SETTINGS_KEY, serialized);
    } catch {
      // Ignore storage errors
    }
  }
}

export function createEmptyThread(): ChatThread {
  return {
    id: `thread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Chat',
    messages: [],
    updatedAt: Date.now(),
  };
}

export function loadCompanionMemory(): CompanionMemory {
  try {
    const raw = window.localStorage.getItem(COMPANION_MEMORY_KEY);
    if (!raw) return EMPTY_COMPANION_MEMORY;
    const parsed = JSON.parse(raw) as Partial<CompanionMemory> | null;
    if (!parsed || typeof parsed !== 'object') return EMPTY_COMPANION_MEMORY;
    const people = Array.isArray(parsed.people)
      ? parsed.people.filter(
          (p): p is CompanionMemory['people'][number] =>
            Boolean(p) &&
            typeof p === 'object' &&
            typeof p.name === 'string' &&
            p.name.trim().length > 0 &&
            typeof p.isPresent === 'boolean',
        )
      : [];
    const facts = Array.isArray(parsed.facts)
      ? parsed.facts.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
      : [];
    return { people, facts };
  } catch {
    return EMPTY_COMPANION_MEMORY;
  }
}

export function saveCompanionMemory(memory: CompanionMemory): void {
  try {
    window.localStorage.setItem(COMPANION_MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCompanionMemory(): void {
  try {
    window.localStorage.removeItem(COMPANION_MEMORY_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function mergeCompanionMemory(
  primary: CompanionMemory,
  secondary: CompanionMemory,
): CompanionMemory {
  const peopleMap = new Map<string, CompanionMemory['people'][number]>();
  for (const person of [...primary.people, ...secondary.people]) {
    if (!person || typeof person.name !== 'string' || !person.name.trim()) continue;
    const key = person.name.trim().toLowerCase();
    const existing = peopleMap.get(key);
    if (!existing || (person.updatedAt || 0) >= (existing.updatedAt || 0)) {
      peopleMap.set(key, person);
    }
  }
  const seenFacts = new Set<string>();
  const facts: string[] = [];
  for (const fact of [...primary.facts, ...secondary.facts]) {
    if (typeof fact !== 'string') continue;
    const clean = fact.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seenFacts.has(key)) {
      seenFacts.add(key);
      facts.push(clean);
    }
  }
  return {
    people: Array.from(peopleMap.values())
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 40),
    facts: facts.slice(0, 60),
  };
}

function parseLocalAccountJson(raw: string | null): LocalDeviceAccount | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalDeviceAccount> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const username = typeof parsed.username === 'string' ? parsed.username.trim().slice(0, 32) : '';
    if (!username) return null;
    return {
      username,
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName.trim().slice(0, 32)
          : username,
      handle: sanitizeHandle(typeof parsed.handle === 'string' ? parsed.handle : username),
      signedInAt:
        typeof parsed.signedInAt === 'number' && Number.isFinite(parsed.signedInAt)
          ? parsed.signedInAt
          : Date.now(),
    };
  } catch {
    return null;
  }
}

export function loadLocalAccount(): LocalDeviceAccount | null {
  try {
    return parseLocalAccountJson(window.localStorage.getItem(LOCAL_ACCOUNT_KEY));
  } catch {
    return null;
  }
}

export function saveLocalAccount(account: LocalDeviceAccount): void {
  const safeProfile: LocalDeviceAccount = {
    username: account.username.trim().slice(0, 32),
    displayName: account.displayName.trim().slice(0, 32) || account.username.trim().slice(0, 32),
    handle: sanitizeHandle(account.handle || account.username),
    signedInAt:
      typeof account.signedInAt === 'number' && Number.isFinite(account.signedInAt)
        ? account.signedInAt
        : Date.now(),
  };
  const serialized = JSON.stringify(safeProfile);
  try {
    window.localStorage.setItem(LOCAL_ACCOUNT_KEY, serialized);
  } catch {
    try {
      const existing = loadThreads();
      const bare = existing.slice(0, 15).map((thread) => ({
        ...thread,
        messages: thread.messages.map(({ screenThumbnail: _dropped, attachment: _att, ...rest }) => rest),
      }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bare));
      window.localStorage.setItem(LOCAL_ACCOUNT_KEY, serialized);
    } catch {
      // Ignore storage quota errors in restricted WebViews
    }
  }
}

export function clearLocalAccount(): void {
  try {
    window.localStorage.removeItem(LOCAL_ACCOUNT_KEY);
  } catch {
    // Ignore storage errors
  }
}

const OWNER_PIN_DEVICE_KEY = 'meta2_owner_pin_device_v1';

export function hasOwnerPinDeviceFlag(): boolean {
  try {
    return window.localStorage.getItem(OWNER_PIN_DEVICE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setOwnerPinDeviceFlag(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(OWNER_PIN_DEVICE_KEY, '1');
    } else {
      window.localStorage.removeItem(OWNER_PIN_DEVICE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

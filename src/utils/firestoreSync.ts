import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ACCENT_COLOUR_OPTIONS,
  AppSettings,
  ChatMessage,
  ChatThread,
  DEFAULT_APP_SETTINGS,
  HELIO_VOICE_OPTIONS,
  clampHelioVoiceSpeed,
  isSupportedChatModel,
  sanitizeHandle,
} from '../lib/meta2Rules';
import { OperationType, db, handleFirestoreError } from '../firebase';

export const BLUEPRINT_LIMITS = {
  idMaxLength: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  emailMaxLength: 256,
  displayNameMaxLength: 64,
  handleMaxLength: 32,
  handlePattern: /^@[a-zA-Z0-9._-]+$/,
  photoUrlMaxLength: 512,
  metaAiHandleMaxLength: 32,
  locationMaxLength: 64,
  maxSavedLocations: 20,
  threadTitleMaxLength: 120,
  messageContentMaxLength: 20000,
  maxMessagesPerThread: 500,
} as const;

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= BLUEPRINT_LIMITS.idMaxLength &&
    BLUEPRINT_LIMITS.idPattern.test(id)
  );
}

export function sanitizeUserAccountFields(
  uid: string,
  email: string,
  photoURL: string,
  settings: AppSettings,
  helioVoiceEnabled: boolean,
) {
  const validVoices = new Set(HELIO_VOICE_OPTIONS.map((v) => v.id));
  const validAccents = new Set(ACCENT_COLOUR_OPTIONS.map((a) => a.id));

  const cleanDisplayName =
    (settings.displayName || 'Meta 2 Friend').trim().slice(0, BLUEPRINT_LIMITS.displayNameMaxLength) ||
    'Meta 2 Friend';
  const cleanHandle = sanitizeHandle(settings.handle).slice(0, BLUEPRINT_LIMITS.handleMaxLength);
  const cleanLocations = settings.savedLocations
    .map((loc) => loc.trim().slice(0, BLUEPRINT_LIMITS.locationMaxLength))
    .filter((loc) => loc.length > 0)
    .slice(0, BLUEPRINT_LIMITS.maxSavedLocations);

  return {
    uid: uid.slice(0, BLUEPRINT_LIMITS.idMaxLength),
    email: email.trim().slice(0, BLUEPRINT_LIMITS.emailMaxLength),
    displayName: cleanDisplayName,
    handle: BLUEPRINT_LIMITS.handlePattern.test(cleanHandle) ? cleanHandle : '@meta2friend',
    photoURL: photoURL.trim().slice(0, BLUEPRINT_LIMITS.photoUrlMaxLength),
    chatModel: isSupportedChatModel(settings.chatModel)
      ? settings.chatModel
      : DEFAULT_APP_SETTINGS.chatModel,
    helioVoiceName: validVoices.has(settings.helioVoiceName)
      ? settings.helioVoiceName
      : DEFAULT_APP_SETTINGS.helioVoiceName,
    helioVoiceSpeed: clampHelioVoiceSpeed(settings.helioVoiceSpeed),
    helioVoiceEnabled: Boolean(helioVoiceEnabled),
    appearance: settings.appearance === 'dark' ? ('dark' as const) : ('light' as const),
    accentColour: validAccents.has(settings.accentColour)
      ? settings.accentColour
      : DEFAULT_APP_SETTINGS.accentColour,
    notificationsEnabled: Boolean(settings.notificationsEnabled),
    teenSafetyMode: Boolean(settings.teenSafetyMode),
    likenessFriendlyGreeting: Boolean(settings.likenessFriendlyGreeting),
    metaAiLinked: Boolean(settings.metaAiLinked),
    metaAiHandle: (settings.metaAiHandle || '').trim().slice(0, BLUEPRINT_LIMITS.metaAiHandleMaxLength),
    savedLocations: cleanLocations,
  };
}

export async function loadOrCreateUserCloudAccount(
  user: User,
  localSettings: AppSettings,
  localHelioVoiceEnabled: boolean,
): Promise<{ settings: AppSettings; helioVoiceEnabled: boolean } | null> {
  if (!isValidFirestoreId(user.uid)) return null;
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const data = existingSnap.data();
    const mergedSettings: AppSettings = {
      ...localSettings,
      displayName:
        typeof data.displayName === 'string' && data.displayName.trim()
          ? data.displayName
          : localSettings.displayName,
      handle:
        typeof data.handle === 'string' && BLUEPRINT_LIMITS.handlePattern.test(data.handle)
          ? data.handle
          : localSettings.handle,
      chatModel: isSupportedChatModel(data.chatModel)
        ? data.chatModel
        : localSettings.chatModel,
      helioVoiceName:
        typeof data.helioVoiceName === 'string'
          ? (data.helioVoiceName as AppSettings['helioVoiceName'])
          : localSettings.helioVoiceName,
      helioVoiceSpeed:
        typeof data.helioVoiceSpeed === 'number'
          ? clampHelioVoiceSpeed(data.helioVoiceSpeed)
          : localSettings.helioVoiceSpeed,
      appearance: data.appearance === 'dark' ? 'dark' : 'light',
      accentColour:
        typeof data.accentColour === 'string'
          ? (data.accentColour as AppSettings['accentColour'])
          : localSettings.accentColour,
      notificationsEnabled:
        typeof data.notificationsEnabled === 'boolean'
          ? data.notificationsEnabled
          : localSettings.notificationsEnabled,
      teenSafetyMode:
        typeof data.teenSafetyMode === 'boolean'
          ? data.teenSafetyMode
          : localSettings.teenSafetyMode,
      likenessFriendlyGreeting:
        typeof data.likenessFriendlyGreeting === 'boolean'
          ? data.likenessFriendlyGreeting
          : localSettings.likenessFriendlyGreeting,
      metaAiLinked:
        typeof data.metaAiLinked === 'boolean' ? data.metaAiLinked : localSettings.metaAiLinked,
      metaAiHandle:
        typeof data.metaAiHandle === 'string' ? data.metaAiHandle : localSettings.metaAiHandle,
      savedLocations: Array.isArray(data.savedLocations)
        ? data.savedLocations.filter((l): l is string => typeof l === 'string')
        : localSettings.savedLocations,
    };
    return {
      settings: mergedSettings,
      helioVoiceEnabled:
        typeof data.helioVoiceEnabled === 'boolean'
          ? data.helioVoiceEnabled
          : localHelioVoiceEnabled,
    };
  }

  const seedSettings: AppSettings = {
    ...localSettings,
    displayName:
      localSettings.displayName === DEFAULT_APP_SETTINGS.displayName && user.displayName
        ? user.displayName.slice(0, BLUEPRINT_LIMITS.displayNameMaxLength)
        : localSettings.displayName,
  };

  const payload = sanitizeUserAccountFields(
    user.uid,
    user.email ?? '',
    user.photoURL ?? '',
    seedSettings,
    localHelioVoiceEnabled,
  );

  try {
    await setDoc(userRef, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  return { settings: seedSettings, helioVoiceEnabled: localHelioVoiceEnabled };
}

export async function saveUserCloudSettings(
  user: User,
  settings: AppSettings,
  helioVoiceEnabled: boolean,
): Promise<void> {
  if (!isValidFirestoreId(user.uid)) return;
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const { uid: _uid, ...mutableFields } = sanitizeUserAccountFields(
    user.uid,
    user.email ?? '',
    user.photoURL ?? '',
    settings,
    helioVoiceEnabled,
  );

  try {
    await updateDoc(userRef, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

function timestampToMs(value: unknown, fallback = Date.now()): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return fallback;
}

export async function loadUserCloudThreads(uid: string): Promise<ChatThread[]> {
  if (!isValidFirestoreId(uid)) return [];
  const threadsPath = `users/${uid}/threads`;

  let threadSnaps;
  try {
    const q = query(
      collection(db, 'users', uid, 'threads'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30),
    );
    threadSnaps = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, threadsPath);
  }

  const threads: ChatThread[] = [];
  for (const threadDoc of threadSnaps.docs) {
    const data = threadDoc.data();
    const threadId = threadDoc.id;
    const messagesPath = `users/${uid}/threads/${threadId}/messages`;

    let messageSnaps;
    try {
      const mq = query(
        collection(db, 'users', uid, 'threads', threadId, 'messages'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'asc'),
        limit(100),
      );
      messageSnaps = await getDocs(mq);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, messagesPath);
    }

    const messages: ChatMessage[] = messageSnaps.docs.map((msgDoc) => {
      const md = msgDoc.data();
      return {
        id: msgDoc.id,
        role: md.role === 'assistant' ? 'assistant' : 'user',
        content: typeof md.content === 'string' ? md.content : '',
        hasScreenShare: Boolean(md.hasScreenShare),
        createdAt: timestampToMs(md.createdAt),
      };
    });

    threads.push({
      id: threadId,
      title: typeof data.title === 'string' ? data.title : 'New Chat',
      messages,
      updatedAt: timestampToMs(data.updatedAt),
    });
  }

  return threads;
}

export async function saveCloudThreadAndMessages(
  uid: string,
  thread: ChatThread,
  newMessages: ChatMessage[],
): Promise<void> {
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(thread.id)) return;
  const threadPath = `users/${uid}/threads/${thread.id}`;
  const threadRef = doc(db, 'users', uid, 'threads', thread.id);

  let existsAlready = false;
  try {
    const snap = await getDoc(threadRef);
    existsAlready = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, threadPath);
  }

  const batch = writeBatch(db);
  const safeTitle =
    (thread.title || 'New Chat').trim().slice(0, BLUEPRINT_LIMITS.threadTitleMaxLength) ||
    'New Chat';
  const safeCount = Math.min(
    BLUEPRINT_LIMITS.maxMessagesPerThread,
    Math.max(0, thread.messages.length),
  );

  if (!existsAlready) {
    batch.set(threadRef, {
      id: thread.id,
      ownerId: uid,
      title: safeTitle,
      messageCount: safeCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(threadRef, {
      title: safeTitle,
      messageCount: safeCount,
      updatedAt: serverTimestamp(),
    });
  }

  for (const msg of newMessages) {
    const safeContent = msg.content.trim().slice(0, BLUEPRINT_LIMITS.messageContentMaxLength);
    if (!safeContent || !isValidFirestoreId(msg.id)) continue;
    const msgRef = doc(db, 'users', uid, 'threads', thread.id, 'messages', msg.id);
    batch.set(msgRef, {
      id: msg.id,
      ownerId: uid,
      threadId: thread.id,
      role: msg.role,
      content: safeContent,
      hasScreenShare: Boolean(msg.hasScreenShare),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, threadPath);
  }
}

export async function deleteCloudThread(uid: string, threadId: string): Promise<void> {
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(threadId)) return;
  const threadPath = `users/${uid}/threads/${threadId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'threads', threadId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, threadPath);
  }
}

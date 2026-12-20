import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { AppSettings, ChatModelId, ChatThread, CompanionMemory, DAD_ERROR_MESSAGES, ScreenImagePayload, ThinkingLevel } from '../lib/meta2Rules';

export interface ChatApiMessage {
  role: 'user' | 'assistant';
  content: string;
  attachment?: {
    name: string;
    mimeType: string;
    data: string;
    isImage: boolean;
  };
}

export interface ChatModelStatus {
  id: ChatModelId;
  available: boolean;
  provider: string | null;
  requiredSecrets?: string[];
}

export async function checkServerHealth(signal?: AbortSignal): Promise<{ ok: boolean; aiReady: boolean }> {
  const response = await fetch('/api/health', {
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    throw new Error(`Meta Ai 2 server returned ${response.status}`);
  }
  const data = (await response.json()) as { ok?: unknown; aiReady?: unknown };
  return {
    ok: data?.ok === true,
    aiReady: data?.aiReady === true,
  };
}

export async function fetchModelAvailability(signal?: AbortSignal): Promise<ChatModelStatus[]> {
  const response = await fetch('/api/models', { signal });
  if (!response.ok) {
    throw new Error(`Could not check model availability (${response.status})`);
  }
  const data = (await response.json()) as { models?: ChatModelStatus[] };
  return Array.isArray(data?.models) ? data.models : [];
}

export async function fetchOwnerVerificationStatus(
  idToken: string | null,
  signal?: AbortSignal,
): Promise<boolean | null> {
  try {
    const response = await fetch('/api/owner/status', {
      credentials: 'include',
      cache: 'no-store',
      ...(idToken
        ? {
            headers: {
              Authorization: `Bearer ${idToken}`,
            },
          }
        : {}),
      signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { verifiedOwner?: unknown };
    return data?.verifiedOwner === true;
  } catch {
    return null;
  }
}

export async function verifyOwnerPasscode(passcode: string): Promise<{ token: string }> {
  const response = await fetch('/api/owner/verify', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    verifiedOwner?: unknown;
    token?: unknown;
    error?: unknown;
  };
  if (!response.ok || data?.verifiedOwner !== true || typeof data?.token !== 'string') {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Could not verify owner passcode.',
    );
  }
  return { token: data.token };
}

export interface InAppSignInResult {
  account: {
    username: string;
    displayName: string;
    handle: string;
    signedInAt: number;
  };
  token: string | null;
  ownerToken: string | null;
  verifiedOwner: boolean;
  offlineFallback: boolean;
  isNewAccount: boolean;
}

export async function signInWithPassword(params: {
  username: string;
  password: string;
  mode: 'signin' | 'create';
  ownerPasscode?: string;
}): Promise<InAppSignInResult> {
  const cleanUsername = params.username.trim().slice(0, 32);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);

  let response: Response;
  try {
    response = await fetch('/api/auth/signin', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: cleanUsername,
        password: params.password,
        mode: params.mode,
        ...(params.ownerPasscode ? { ownerPasscode: params.ownerPasscode } : {}),
      }),
      signal: controller.signal,
    });
  } catch {
    // Only fall back to local profile save when the backend cannot be reached (offline APK WebView).
    // Never store the password on the device.
    const cleanHandle = cleanUsername
      .replace(/^@+/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '')
      .toLowerCase();
    return {
      account: {
        username: cleanUsername,
        displayName: cleanUsername,
        handle: cleanHandle ? `@${cleanHandle.slice(0, 24)}` : '@meta2friend',
        signedInAt: Date.now(),
      },
      token: null,
      ownerToken: null,
      verifiedOwner: false,
      offlineFallback: true,
      isNewAccount: true,
    };
  } finally {
    window.clearTimeout(timer);
  }

  const data = (await response.json().catch(() => ({}))) as {
    ok?: unknown;
    error?: unknown;
    token?: unknown;
    ownerToken?: unknown;
    verifiedOwner?: unknown;
    isNewAccount?: unknown;
    account?: {
      username?: unknown;
      displayName?: unknown;
      handle?: unknown;
      signedInAt?: unknown;
    };
  };

  if (!response.ok || data?.ok !== true || !data.account) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Could not sign in right now. Please try again.',
    );
  }

  return {
    account: {
      username: typeof data.account.username === 'string' ? data.account.username : cleanUsername,
      displayName:
        typeof data.account.displayName === 'string' ? data.account.displayName : cleanUsername,
      handle: typeof data.account.handle === 'string' ? data.account.handle : '@meta2friend',
      signedInAt:
        typeof data.account.signedInAt === 'number' ? data.account.signedInAt : Date.now(),
    },
    token: typeof data.token === 'string' ? data.token : null,
    ownerToken: typeof data.ownerToken === 'string' ? data.ownerToken : null,
    verifiedOwner: data.verifiedOwner === true,
    offlineFallback: false,
    isNewAccount: data.isNewAccount === true,
  };
}

export async function logoutInAppSession(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch {
    // Offline logout still clears local device profile
  }
}

export interface AccountBackupPayload {
  accountKey: string;
  verifiedOwner: boolean;
  account: {
    username: string;
    displayName: string;
    handle: string;
    signedInAt: number;
  };
  threads: ChatThread[];
  companionMemory: CompanionMemory;
  settings: Partial<AppSettings> | null;
  helioVoiceEnabled: boolean | null;
  updatedAt: number;
}

export async function fetchAccountBackup(
  token: string | null,
  signal?: AbortSignal,
): Promise<AccountBackupPayload | null> {
  try {
    const response = await fetch('/api/chats', {
      credentials: 'include',
      cache: 'no-store',
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<AccountBackupPayload> & { ok?: boolean };
    if (!data?.ok || !data.account || typeof data.accountKey !== 'string') {
      return null;
    }
    return {
      accountKey: data.accountKey,
      verifiedOwner: data.verifiedOwner === true,
      account: data.account,
      threads: Array.isArray(data.threads) ? data.threads : [],
      companionMemory:
        data.companionMemory && typeof data.companionMemory === 'object'
          ? {
              people: Array.isArray(data.companionMemory.people)
                ? data.companionMemory.people
                : [],
              facts: Array.isArray(data.companionMemory.facts) ? data.companionMemory.facts : [],
            }
          : { people: [], facts: [] },
      settings: data.settings && typeof data.settings === 'object' ? data.settings : null,
      helioVoiceEnabled:
        typeof data.helioVoiceEnabled === 'boolean' ? data.helioVoiceEnabled : null,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export async function syncAccountBackup(params: {
  token: string | null;
  threads: ChatThread[];
  companionMemory: CompanionMemory;
  settings: AppSettings;
  helioVoiceEnabled: boolean;
  mode?: 'merge' | 'replace';
}): Promise<{ ok: boolean; threads?: ChatThread[]; companionMemory?: CompanionMemory }> {
  try {
    // Strip heavy inline attachment data (>120 KB) before uploading to server backup
    const compactThreads = params.threads.slice(0, 100).map((thread) => ({
      ...thread,
      messages: thread.messages.slice(-500).map((msg) => {
        const cleaned = { ...msg };
        if (cleaned.screenThumbnail && cleaned.screenThumbnail.length > 80_000) {
          delete cleaned.screenThumbnail;
        }
        if (cleaned.attachment && cleaned.attachment.data.length > 160_000) {
          delete cleaned.attachment;
        }
        return cleaned;
      }),
    }));

    const response = await fetch('/api/chats/sync', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(params.token ? { Authorization: `Bearer ${params.token}` } : {}),
      },
      body: JSON.stringify({
        threads: compactThreads,
        companionMemory: params.companionMemory,
        settings: params.settings,
        helioVoiceEnabled: params.helioVoiceEnabled,
        mode: params.mode ?? 'merge',
      }),
    });
    if (!response.ok) return { ok: false };
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      threads?: ChatThread[];
      companionMemory?: CompanionMemory;
    };
    return {
      ok: data?.ok === true,
      threads: Array.isArray(data?.threads) ? data.threads : undefined,
      companionMemory:
        data?.companionMemory && typeof data.companionMemory === 'object'
          ? data.companionMemory
          : undefined,
    };
  } catch {
    return { ok: false };
  }
}

export async function deleteAccountThread(token: string | null, threadId: string): Promise<void> {
  try {
    await fetch(`/api/chats/${encodeURIComponent(threadId)}`, {
      method: 'DELETE',
      credentials: 'include',
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });
  } catch {
    // Offline delete still removes locally
  }
}

export async function clearAccountBackup(token: string | null): Promise<void> {
  try {
    await fetch('/api/chats/clear', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    // Ignore offline clear error
  }
}

export interface OwnerPinStatus {
  pinConfigured: boolean;
  envConfigured: boolean;
  ownerUsername: string | null;
}

export async function fetchOwnerPinStatus(): Promise<OwnerPinStatus> {
  try {
    const response = await fetch('/api/auth/pin-status', { cache: 'no-store' });
    if (!response.ok) {
      return { pinConfigured: false, envConfigured: false, ownerUsername: null };
    }
    const data = (await response.json()) as Partial<OwnerPinStatus>;
    return {
      pinConfigured: data.pinConfigured === true,
      envConfigured: data.envConfigured === true,
      ownerUsername: typeof data.ownerUsername === 'string' ? data.ownerUsername : null,
    };
  } catch {
    return { pinConfigured: false, envConfigured: false, ownerUsername: null };
  }
}

export async function setupOwnerPin(params: {
  username: string;
  pin: string;
}): Promise<InAppSignInResult> {
  const response = await fetch('/api/auth/pin/setup', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: params.username.trim().slice(0, 32) || 'Owner',
      pin: params.pin.trim(),
    }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    ok?: unknown;
    error?: unknown;
    token?: unknown;
    ownerToken?: unknown;
    verifiedOwner?: unknown;
    account?: {
      username?: unknown;
      displayName?: unknown;
      handle?: unknown;
      signedInAt?: unknown;
    };
  };
  if (!response.ok || data?.ok !== true || !data.account) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Could not set up owner PIN right now.',
    );
  }
  return {
    account: {
      username: typeof data.account.username === 'string' ? data.account.username : 'Owner',
      displayName: typeof data.account.displayName === 'string' ? data.account.displayName : 'Owner',
      handle: typeof data.account.handle === 'string' ? data.account.handle : '@owner',
      signedInAt: typeof data.account.signedInAt === 'number' ? data.account.signedInAt : Date.now(),
    },
    token: typeof data.token === 'string' ? data.token : null,
    ownerToken: typeof data.ownerToken === 'string' ? data.ownerToken : null,
    verifiedOwner: data.verifiedOwner === true,
    offlineFallback: false,
    isNewAccount: true,
  };
}

export async function signInWithOwnerPin(pin: string): Promise<InAppSignInResult> {
  const response = await fetch('/api/auth/pin/signin', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: pin.trim() }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    ok?: unknown;
    error?: unknown;
    token?: unknown;
    ownerToken?: unknown;
    verifiedOwner?: unknown;
    account?: {
      username?: unknown;
      displayName?: unknown;
      handle?: unknown;
      signedInAt?: unknown;
    };
  };
  if (!response.ok || data?.ok !== true || !data.account) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Incorrect owner PIN.');
  }
  return {
    account: {
      username: typeof data.account.username === 'string' ? data.account.username : 'Owner',
      displayName: typeof data.account.displayName === 'string' ? data.account.displayName : 'Owner',
      handle: typeof data.account.handle === 'string' ? data.account.handle : '@owner',
      signedInAt: typeof data.account.signedInAt === 'number' ? data.account.signedInAt : Date.now(),
    },
    token: typeof data.token === 'string' ? data.token : null,
    ownerToken: typeof data.ownerToken === 'string' ? data.ownerToken : null,
    verifiedOwner: data.verifiedOwner === true,
    offlineFallback: false,
    isNewAccount: false,
  };
}

export interface PasskeyStatus {
  hasPasskeys: boolean;
  countForCurrentSite: number;
  totalCount: number;
  supported: boolean;
}

export interface SavedPasskeyItem {
  id: string;
  label: string;
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  createdAt: number;
  lastUsedAt: number | null;
  sameSite: boolean;
}

function formatPasskeyError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (err.name === 'NotAllowedError') {
      return 'Face/Fingerprint prompt was cancelled or timed out. Try again when ready.';
    }
    if (err.name === 'InvalidStateError') {
      return 'This device already has a passkey saved for Meta Ai 2.';
    }
    if (err.name === 'NotSupportedError' || err.name === 'SecurityError') {
      return 'Built-in Face/Fingerprint passkeys are blocked or unavailable in this browser/WebView. Use your Owner PIN here, or open Meta Ai 2 in Chrome/Safari.';
    }
    if (err.message) return err.message;
  }
  return fallback;
}

export async function fetchPasskeyStatus(): Promise<PasskeyStatus> {
  const supported = browserSupportsWebAuthn();
  try {
    const response = await fetch('/api/auth/passkey/status', { cache: 'no-store' });
    if (!response.ok) {
      return { hasPasskeys: false, countForCurrentSite: 0, totalCount: 0, supported };
    }
    const data = (await response.json()) as Partial<PasskeyStatus>;
    return {
      hasPasskeys: data.hasPasskeys === true,
      countForCurrentSite:
        typeof data.countForCurrentSite === 'number' ? data.countForCurrentSite : 0,
      totalCount: typeof data.totalCount === 'number' ? data.totalCount : 0,
      supported,
    };
  } catch {
    return { hasPasskeys: false, countForCurrentSite: 0, totalCount: 0, supported };
  }
}

export async function listOwnerPasskeys(ownerToken?: string | null): Promise<SavedPasskeyItem[]> {
  const response = await fetch('/api/auth/passkey/list', {
    credentials: 'include',
    cache: 'no-store',
    headers: ownerToken ? { Authorization: `Bearer ${ownerToken}` } : undefined,
  });
  if (!response.ok) {
    return [];
  }
  const data = (await response.json().catch(() => ({}))) as { passkeys?: unknown };
  return Array.isArray(data.passkeys) ? (data.passkeys as SavedPasskeyItem[]) : [];
}

export async function registerOwnerPasskey(
  label: string,
  ownerToken?: string | null,
): Promise<SavedPasskeyItem> {
  if (!browserSupportsWebAuthn()) {
    throw new Error(
      'This browser or APK WebView does not support Face/Fingerprint passkeys yet. Open Meta Ai 2 in Chrome/Safari or use your Owner PIN.',
    );
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(ownerToken ? { Authorization: `Bearer ${ownerToken}` } : {}),
  };

  const optionsRes = await fetch('/api/auth/passkey/register/options', {
    method: 'POST',
    credentials: 'include',
    headers,
  });
  const optionsData = (await optionsRes.json().catch(() => ({}))) as {
    challengeToken?: unknown;
    options?: PublicKeyCredentialCreationOptionsJSON;
    error?: unknown;
  };
  if (!optionsRes.ok || typeof optionsData.challengeToken !== 'string' || !optionsData.options) {
    throw new Error(
      typeof optionsData.error === 'string'
        ? optionsData.error
        : 'Could not start passkey setup right now.',
    );
  }

  let attResp;
  try {
    attResp = await startRegistration({ optionsJSON: optionsData.options });
  } catch (err: unknown) {
    throw new Error(formatPasskeyError(err, 'Could not complete Face/Fingerprint setup.'));
  }

  const verifyRes = await fetch('/api/auth/passkey/register/verify', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      challengeToken: optionsData.challengeToken,
      response: attResp,
      label: label.trim().slice(0, 48) || 'Phone Face / Fingerprint',
    }),
  });
  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    ok?: unknown;
    passkey?: SavedPasskeyItem;
    error?: unknown;
  };
  if (!verifyRes.ok || verifyData.ok !== true || !verifyData.passkey) {
    throw new Error(
      typeof verifyData.error === 'string'
        ? verifyData.error
        : 'Could not save your Face/Fingerprint passkey.',
    );
  }
  return verifyData.passkey;
}

export async function deleteOwnerPasskey(
  id: string,
  ownerToken?: string | null,
): Promise<void> {
  const response = await fetch(`/api/auth/passkey/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: ownerToken ? { Authorization: `Bearer ${ownerToken}` } : undefined,
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: unknown };
    throw new Error(typeof data.error === 'string' ? data.error : 'Could not remove passkey.');
  }
}

export async function signInWithOwnerPasskey(): Promise<InAppSignInResult> {
  if (!browserSupportsWebAuthn()) {
    throw new Error(
      'Face/Fingerprint passkeys are unavailable in this browser/WebView. Use your Owner PIN instead.',
    );
  }
  const optionsRes = await fetch('/api/auth/passkey/auth/options', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  const optionsData = (await optionsRes.json().catch(() => ({}))) as {
    challengeToken?: unknown;
    options?: PublicKeyCredentialRequestOptionsJSON;
    error?: unknown;
  };
  if (!optionsRes.ok || typeof optionsData.challengeToken !== 'string' || !optionsData.options) {
    throw new Error(
      typeof optionsData.error === 'string'
        ? optionsData.error
        : 'Could not start Face/Fingerprint unlock.',
    );
  }

  let asseResp;
  try {
    asseResp = await startAuthentication({ optionsJSON: optionsData.options });
  } catch (err: unknown) {
    throw new Error(formatPasskeyError(err, 'Face/Fingerprint unlock was cancelled.'));
  }

  const verifyRes = await fetch('/api/auth/passkey/auth/verify', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      challengeToken: optionsData.challengeToken,
      response: asseResp,
    }),
  });
  const data = (await verifyRes.json().catch(() => ({}))) as {
    ok?: unknown;
    error?: unknown;
    token?: unknown;
    ownerToken?: unknown;
    verifiedOwner?: unknown;
    account?: {
      username?: unknown;
      displayName?: unknown;
      handle?: unknown;
      signedInAt?: unknown;
    };
  };
  if (!verifyRes.ok || data.ok !== true || !data.account) {
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : 'Face/Fingerprint unlock failed. Try your Owner PIN.',
    );
  }
  return {
    account: {
      username: typeof data.account.username === 'string' ? data.account.username : 'Owner',
      displayName: typeof data.account.displayName === 'string' ? data.account.displayName : 'Owner',
      handle: typeof data.account.handle === 'string' ? data.account.handle : '@owner',
      signedInAt:
        typeof data.account.signedInAt === 'number' ? data.account.signedInAt : Date.now(),
    },
    token: typeof data.token === 'string' ? data.token : null,
    ownerToken: typeof data.ownerToken === 'string' ? data.ownerToken : null,
    verifiedOwner: data.verifiedOwner === true,
    offlineFallback: false,
    isNewAccount: false,
  };
}

export async function fetchMetaAiSecretHandoff(idToken: string): Promise<string> {
  const response = await fetch('/api/owner/meta-ai-secret', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as {
    secretMessage?: unknown;
    error?: unknown;
  };
  if (!response.ok || typeof data.secretMessage !== 'string') {
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : 'Verified owner unlock is required to share the secret with Meta AI.',
    );
  }
  return data.secretMessage;
}

interface StreamCallbacks {
  onDelta: (chunk: string) => void;
  onReplace: (fullText: string) => void;
  onDone: (fullText: string) => void;
  signal?: AbortSignal;
  screenImage?: ScreenImagePayload | null;
  model?: ChatModelId;
  thinkingLevel?: ThinkingLevel;
  userContext?: {
    displayName?: string;
    handle?: string;
    savedLocations?: string[];
    peopleHere?: Array<{ name: string; note?: string }>;
    knownPeople?: Array<{ name: string; note?: string }>;
    memoryFacts?: string[];
    recentThreadContext?: string[];
  };
  getAuthToken?: () => Promise<string | null>;
}

export async function streamMeta2Reply(
  messages: ChatApiMessage[],
  callbacks: StreamCallbacks,
): Promise<void> {
  const idToken = callbacks.getAuthToken ? await callbacks.getAuthToken().catch(() => null) : null;
  const payloadBody = JSON.stringify({
    messages,
    ...(callbacks.model ? { model: callbacks.model } : {}),
    ...(callbacks.thinkingLevel ? { thinkingLevel: callbacks.thinkingLevel } : {}),
    ...(callbacks.screenImage ? { screenImage: callbacks.screenImage } : {}),
    ...(callbacks.userContext ? { userContext: callbacks.userContext } : {}),
  });

  let response: Response | null = null;
  let lastFetchError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (callbacks.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const candidate = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: payloadBody,
        signal: callbacks.signal,
      });

      if (!candidate.ok && attempt === 0 && (candidate.status >= 502 || candidate.status === 429)) {
        await new Promise((resolve) => setTimeout(resolve, 850));
        continue;
      }
      response = candidate;
      break;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      lastFetchError = err;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 850));
        continue;
      }
    }
  }

  if (!response) {
    throw new Error(DAD_ERROR_MESSAGES.messageNotSent);
  }

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) {
        errorMessage = data.error;
      }
    } catch {
      // Fall back to HTTP status error
    }
    throw new Error(errorMessage);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    const data = (await response.json()) as { reply?: string; error?: string };
    if (data.error) throw new Error(data.error);
    const text = data.reply || '';
    callbacks.onDone(text);
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completed = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';

    for (const block of lines) {
      const dataLine = block
        .split('\n')
        .find((line) => line.startsWith('data: '));
      if (!dataLine) continue;

      const jsonStr = dataLine.slice(6).trim();
      if (!jsonStr) continue;

      const event = JSON.parse(jsonStr) as {
        type: 'delta' | 'replace' | 'done' | 'error';
        text?: string;
        error?: string;
      };

      if (event.type === 'delta' && event.text) {
        callbacks.onDelta(event.text);
      } else if (event.type === 'replace' && typeof event.text === 'string') {
        callbacks.onReplace(event.text);
      } else if (event.type === 'done' && typeof event.text === 'string') {
        completed = true;
        callbacks.onDone(event.text);
      } else if (event.type === 'error') {
        throw new Error(event.error || DAD_ERROR_MESSAGES.chatFailed);
      }
    }
  }

  if (!completed) {
    callbacks.onDone('');
  }
}

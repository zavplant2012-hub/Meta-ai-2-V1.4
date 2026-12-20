/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import { Loader2, RotateCcw, WifiOff } from 'lucide-react';
import { auth } from './firebase';
import {
  deleteCloudThread,
  loadOrCreateUserCloudAccount,
  loadUserCloudThreads,
  saveCloudThreadAndMessages,
  saveUserCloudSettings,
} from './utils/firestoreSync';
import {
  AppSettings,
  ChatMessage,
  ChatThread,
  CompanionMemory,
  DAD_ERROR_MESSAGES,
  DEFAULT_APP_SETTINGS,
  HelioVoiceName,
  LocalDeviceAccount,
  ScreenImagePayload,
  buildRecentCrossThreadSummary,
  createConversationTitle,
  extractCompanionMemoryFromMessage,
  extractSpeakableChunks,
  helioSpeedToPlaybackRate,
  rebuildMemoryFromThreads,
  sanitizeHandle,
} from './lib/meta2Rules';
import {
  AccountBackupPayload,
  InAppSignInResult,
  checkServerHealth,
  clearAccountBackup,
  deleteAccountThread,
  fetchAccountBackup,
  fetchMetaAiSecretHandoff,
  fetchOwnerVerificationStatus,
  logoutInAppSession,
  setupOwnerPin,
  signInWithOwnerPasskey,
  signInWithOwnerPin,
  signInWithPassword,
  streamMeta2Reply,
  syncAccountBackup,
} from './utils/chatClient';
import {
  base64ToAudioBlobUrl,
  fetchHelioVoiceAudio,
  streamHelioVoicePlayback,
  unlockHelioAudioContext,
} from './utils/voiceClient';
import {
  captureScreenFrame,
  startScreenShareStream,
  stopMediaStream,
} from './utils/screenShare';
import {
  clearLocalAccount,
  createEmptyThread,
  loadActiveThreadId,
  loadAppSettings,
  loadCompanionMemory,
  loadHelioVoiceEnabled,
  loadLocalAccount,
  loadThreads,
  mergeChatThreads,
  mergeCompanionMemory,
  saveActiveThreadId,
  saveAppSettings,
  saveCompanionMemory,
  saveHelioVoiceEnabled,
  saveLocalAccount,
  saveThreads,
  setOwnerPinDeviceFlag,
} from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { ChatWorkspace } from './components/ChatWorkspace';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SettingsModal } from './components/SettingsModal';
import { LinkMetaModal } from './components/LinkMetaModal';
import { SignInPage } from './components/SignInPage';
import { Meta2Avatar } from './components/Meta2Avatar';

function makeMessageId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [threads, setThreads] = useState<ChatThread[]>(() => {
    const existing = loadThreads();
    return existing.length > 0 ? existing : [createEmptyThread()];
  });

  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const savedId = loadActiveThreadId();
    const existing = loadThreads();
    if (savedId && existing.some((t) => t.id === savedId)) {
      return savedId;
    }
    return existing[0]?.id ?? '';
  });

  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isLinkMetaOpen, setIsLinkMetaOpen] = useState(false);
  const [activeView, setActiveView] = useState<'chat' | 'signin'>('chat');
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [localAccount, setLocalAccount] = useState<LocalDeviceAccount | null>(() =>
    loadLocalAccount(),
  );
  const [bootStatus, setBootStatus] = useState<'checking' | 'ready' | 'error'>('checking');
  const [bootErrorDetail, setBootErrorDetail] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isHelioVoiceEnabled, setIsHelioVoiceEnabled] = useState<boolean>(() =>
    loadHelioVoiceEnabled(),
  );
  const [activeVoiceMessageId, setActiveVoiceMessageId] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [ownerSessionToken, setOwnerSessionToken] = useState<string | null>(null);
  const [isVerifiedOwner, setIsVerifiedOwner] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signInNotice, setSignInNotice] = useState<string | null>(null);
  const [companionMemory, setCompanionMemory] = useState<CompanionMemory>(() =>
    rebuildMemoryFromThreads(loadThreads(), loadCompanionMemory()),
  );

  const abortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const activeSpeechStopRef = useRef<(() => void) | null>(null);
  const voiceRequestSeqRef = useRef(0);
  const isHelioVoiceEnabledRef = useRef(isHelioVoiceEnabled);
  const settingsRef = useRef(settings);
  const threadsRef = useRef(threads);
  const companionMemoryRef = useRef(companionMemory);
  const localAccountRef = useRef<LocalDeviceAccount | null>(localAccount);
  const authUserRef = useRef<User | null>(null);
  const userSessionTokenRef = useRef<string | null>(null);
  const ownerSessionTokenRef = useRef<string | null>(null);
  const cloudHydratedRef = useRef(false);
  const serverBackupHydratedRef = useRef(false);
  const serverSessionActiveRef = useRef(false);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    ownerSessionTokenRef.current = ownerSessionToken;
  }, [ownerSessionToken]);

  useEffect(() => {
    if (!signInNotice) return;
    const timer = window.setTimeout(() => setSignInNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [signInNotice]);

  const verifyServerConnection = useCallback(async () => {
    setBootStatus('checking');
    setBootErrorDetail(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const health = await checkServerHealth(controller.signal);
      if (!health.ok) {
        throw new Error('Meta Ai 2 backend is still waking up.');
      }
      setBootStatus('ready');
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.name !== 'AbortError'
          ? err.message
          : 'Could not reach the Meta Ai 2 backend right now.';
      setBootErrorDetail(msg);
      setBootStatus('error');
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    void verifyServerConnection();
  }, [verifyServerConnection]);

  useEffect(() => {
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        settings.appearance === 'dark' ? '#020617' : '#ffffff',
      );
    }
  }, [settings.appearance]);

  useEffect(() => {
    isHelioVoiceEnabledRef.current = isHelioVoiceEnabled;
    saveHelioVoiceEnabled(isHelioVoiceEnabled);
  }, [isHelioVoiceEnabled]);

  useEffect(() => {
    settingsRef.current = settings;
    saveAppSettings(settings);
  }, [settings]);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    companionMemoryRef.current = companionMemory;
    saveCompanionMemory(companionMemory);
  }, [companionMemory]);

  useEffect(() => {
    localAccountRef.current = localAccount;
  }, [localAccount]);

  const hydrateFromServerBackup = useCallback(
    async (token: string | null, opts?: { pushMerged?: boolean; restoreProfile?: boolean }) => {
      const backup: AccountBackupPayload | null = await fetchAccountBackup(token);
      if (!backup) return false;

      serverSessionActiveRef.current = true;
      if (backup.verifiedOwner) {
        setIsVerifiedOwner(true);
      }

      if (opts?.restoreProfile) {
        const restoredAccount: LocalDeviceAccount = {
          username: backup.account.username,
          displayName: backup.account.displayName,
          handle: sanitizeHandle(backup.account.handle || backup.account.username),
          signedInAt: backup.account.signedInAt || Date.now(),
        };
        saveLocalAccount(restoredAccount);
        localAccountRef.current = restoredAccount;
        setLocalAccount(restoredAccount);
      }

      if (backup.settings) {
        const mergedSettings: AppSettings = {
          ...settingsRef.current,
          ...backup.settings,
          displayName:
            backup.settings.displayName && backup.settings.displayName !== DEFAULT_APP_SETTINGS.displayName
              ? backup.settings.displayName
              : settingsRef.current.displayName,
          handle:
            backup.settings.handle && backup.settings.handle !== DEFAULT_APP_SETTINGS.handle
              ? backup.settings.handle
              : settingsRef.current.handle,
          connectedHelpers: {
            ...settingsRef.current.connectedHelpers,
            ...(backup.settings.connectedHelpers ?? {}),
          },
        };
        settingsRef.current = mergedSettings;
        saveAppSettings(mergedSettings);
        setSettings(mergedSettings);
      }

      if (typeof backup.helioVoiceEnabled === 'boolean') {
        isHelioVoiceEnabledRef.current = backup.helioVoiceEnabled;
        saveHelioVoiceEnabled(backup.helioVoiceEnabled);
        setIsHelioVoiceEnabled(backup.helioVoiceEnabled);
      }

      const mergedThreads = mergeChatThreads(backup.threads, threadsRef.current);
      const mergedMemory = rebuildMemoryFromThreads(
        mergedThreads,
        mergeCompanionMemory(backup.companionMemory, companionMemoryRef.current),
      );

      if (mergedThreads.length > 0) {
        threadsRef.current = mergedThreads;
        saveThreads(mergedThreads);
        setThreads(mergedThreads);
        setActiveThreadId((currentActive) => {
          const currentThread = mergedThreads.find((t) => t.id === currentActive);
          if (currentThread && currentThread.messages.length > 0) return currentActive;
          const firstWithMessages = mergedThreads.find((t) => t.messages.length > 0);
          return firstWithMessages ? firstWithMessages.id : mergedThreads[0].id;
        });
      }

      companionMemoryRef.current = mergedMemory;
      saveCompanionMemory(mergedMemory);
      setCompanionMemory(mergedMemory);

      serverBackupHydratedRef.current = true;

      if (opts?.pushMerged !== false) {
        void syncAccountBackup({
          token: token ?? userSessionTokenRef.current ?? ownerSessionTokenRef.current,
          threads: mergedThreads,
          companionMemory: mergedMemory,
          settings: settingsRef.current,
          helioVoiceEnabled: isHelioVoiceEnabledRef.current,
          mode: 'merge',
        });
      }
      return true;
    },
    [],
  );

  useEffect(() => {
    let active = true;
    const syncOwnerSession = () => {
      void fetchOwnerVerificationStatus(ownerSessionTokenRef.current).then((verified) => {
        if (!active || verified === null) return;
        if (verified) {
          setIsVerifiedOwner(true);
        } else if (!ownerSessionTokenRef.current) {
          setIsVerifiedOwner(false);
        }
      });
    };
    syncOwnerSession();

    // Restore account profile and saved chats from server cookie session if still signed in
    void hydrateFromServerBackup(userSessionTokenRef.current ?? ownerSessionTokenRef.current, {
      pushMerged: true,
      restoreProfile: true,
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncOwnerSession();
      }
    };
    window.addEventListener('focus', syncOwnerSession);
    window.addEventListener('pageshow', syncOwnerSession);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      window.removeEventListener('focus', syncOwnerSession);
      window.removeEventListener('pageshow', syncOwnerSession);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [hydrateFromServerBackup]);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      authUserRef.current = firebaseUser;
      setAuthUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        cloudHydratedRef.current = false;
        void fetchOwnerVerificationStatus(ownerSessionTokenRef.current).then((verified) => {
          if (authUserRef.current || verified === null) return;
          setIsVerifiedOwner(verified || Boolean(ownerSessionTokenRef.current));
        });
        return;
      }

      void firebaseUser
        .getIdToken()
        .then((token) => fetchOwnerVerificationStatus(token))
        .then((verified) => {
          if (authUserRef.current?.uid === firebaseUser.uid && verified !== null) {
            setIsVerifiedOwner(verified || Boolean(ownerSessionTokenRef.current));
          }
        })
        .catch(() => {
          if (authUserRef.current?.uid === firebaseUser.uid) {
            setIsVerifiedOwner(Boolean(ownerSessionTokenRef.current));
          }
        });

      try {
        const cloudAccount = await loadOrCreateUserCloudAccount(
          firebaseUser,
          settingsRef.current,
          isHelioVoiceEnabledRef.current,
        );
        if (cloudAccount && authUserRef.current?.uid === firebaseUser.uid) {
          cloudHydratedRef.current = false;
          setSettings(cloudAccount.settings);
          setIsHelioVoiceEnabled(cloudAccount.helioVoiceEnabled);
        }

        const cloudThreads = await loadUserCloudThreads(firebaseUser.uid);
        if (cloudThreads.length > 0 && authUserRef.current?.uid === firebaseUser.uid) {
          setThreads((prev) => {
            const merged = mergeChatThreads(cloudThreads, prev);
            setCompanionMemory((prevMem) => rebuildMemoryFromThreads(merged, prevMem));
            return merged;
          });
          setActiveThreadId((currentActive) =>
            cloudThreads.some((t) => t.id === currentActive) ? currentActive : cloudThreads[0].id,
          );
        }
      } catch (err: unknown) {
        console.error('Could not sync Meta Ai 2 account:', err);
      } finally {
        window.setTimeout(() => {
          cloudHydratedRef.current = true;
        }, 50);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !authUser || !cloudHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveUserCloudSettings(authUser, settings, isHelioVoiceEnabled).catch((err) => {
        console.error('Failed to save cloud settings:', err);
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authReady, authUser, settings, isHelioVoiceEnabled]);

  useEffect(() => {
    if (!serverSessionActiveRef.current || !serverBackupHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void syncAccountBackup({
        token: userSessionTokenRef.current ?? ownerSessionTokenRef.current,
        threads: threadsRef.current,
        companionMemory,
        settings,
        helioVoiceEnabled: isHelioVoiceEnabled,
        mode: 'merge',
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [settings, companionMemory, isHelioVoiceEnabled]);

  const stopHelioVoice = useCallback(() => {
    voiceRequestSeqRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    activeSpeechStopRef.current?.();
    activeSpeechStopRef.current = null;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setActiveVoiceMessageId(null);
    setVoiceStatus('idle');
  }, []);

  const stopScreenShare = useCallback(() => {
    stopMediaStream(screenStreamRef.current);
    screenStreamRef.current = null;
    setScreenStream(null);
  }, []);

  const handleToggleScreenShare = useCallback(async () => {
    setScreenError(null);
    if (screenStreamRef.current) {
      stopScreenShare();
      return;
    }

    try {
      const stream = await startScreenShareStream();
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          if (screenStreamRef.current === stream) {
            stopScreenShare();
          }
        });
      }
      screenStreamRef.current = stream;
      setScreenStream(stream);
    } catch (err: unknown) {
      stopScreenShare();
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setScreenError(
          'Screen sharing was cancelled or blocked on this device. You can always attach a screenshot instead!',
        );
      } else {
        setScreenError(
          err instanceof Error
            ? err.message
            : 'Screen sharing is not available on this device. Try attaching a screenshot instead!',
        );
      }
    }
  }, [stopScreenShare]);

  useEffect(() => {
    return () => {
      stopHelioVoice();
      stopScreenShare();
    };
  }, [stopHelioVoice, stopScreenShare]);

  const playMessageWithHelio = useCallback(
    async (messageId: string, text: string, overrideVoice?: HelioVoiceName) => {
      const clean = text.trim();
      if (!clean) return;

      if (!overrideVoice && activeVoiceMessageId === messageId && voiceStatus !== 'idle') {
        stopHelioVoice();
        return;
      }

      unlockHelioAudioContext();
      stopHelioVoice();
      const seq = voiceRequestSeqRef.current;
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      setVoiceError(null);
      setActiveVoiceMessageId(messageId);
      setVoiceStatus('loading');

      const chosenVoice = overrideVoice ?? settingsRef.current.helioVoiceName;
      const chosenSpeed = settingsRef.current.helioVoiceSpeed;

      try {
        const result = await streamHelioVoicePlayback({
          text: clean,
          voice: chosenVoice,
          speed: chosenSpeed,
          signal: controller.signal,
          onStartPlaying: () => {
            if (voiceRequestSeqRef.current === seq) {
              setVoiceStatus('playing');
            }
          },
          onRegisterStopper: (stopper) => {
            if (voiceRequestSeqRef.current === seq) {
              activeSpeechStopRef.current = stopper;
            } else {
              stopper();
            }
          },
        });
        await result.waitForPlaybackEnd();
        if (voiceRequestSeqRef.current === seq) {
          activeSpeechStopRef.current = null;
          setActiveVoiceMessageId(null);
          setVoiceStatus('idle');
        }
      } catch (err: unknown) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (isAbort || voiceRequestSeqRef.current !== seq) {
          return;
        }

        // Fall back to unary WAV playback if Web Audio is unsupported
        if (err instanceof Error && err.message.includes('Web Audio playback is not available')) {
          try {
            const { audioBase64, mimeType } = await fetchHelioVoiceAudio(
              clean,
              controller.signal,
              chosenVoice,
              chosenSpeed,
            );
            if (controller.signal.aborted || voiceRequestSeqRef.current !== seq) {
              return;
            }

            const blobUrl = base64ToAudioBlobUrl(audioBase64, mimeType);
            audioUrlRef.current = blobUrl;
            const audio = new Audio(blobUrl);
            audio.playbackRate = helioSpeedToPlaybackRate(chosenSpeed);
            audioRef.current = audio;

            const cleanupAudio = () => {
              if (voiceRequestSeqRef.current === seq) {
                setActiveVoiceMessageId(null);
                setVoiceStatus('idle');
              }
              if (audioUrlRef.current === blobUrl) {
                URL.revokeObjectURL(blobUrl);
                audioUrlRef.current = null;
              }
              if (audioRef.current === audio) {
                audioRef.current = null;
              }
            };

            audio.addEventListener('ended', cleanupAudio);
            audio.addEventListener('error', () => {
              cleanupAudio();
              if (voiceRequestSeqRef.current === seq) {
                setVoiceError('Could not play Meta Helio Voice audio in this browser.');
              }
            });

            await audio.play();
            if (voiceRequestSeqRef.current === seq) {
              setVoiceStatus('playing');
            }
            return;
          } catch (fallbackErr: unknown) {
            const fallbackAbort =
              fallbackErr instanceof Error && fallbackErr.name === 'AbortError';
            if (fallbackAbort || voiceRequestSeqRef.current !== seq) {
              return;
            }
            err = fallbackErr;
          }
        }

        stopHelioVoice();
        if (err instanceof Error && err.name === 'NotAllowedError') {
          setVoiceError('Tap the Meta Helio Voice button on the reply to start audio playback.');
        } else {
          setVoiceError(
            err instanceof Error
              ? err.message
              : 'Meta Helio Voice ran into a snag playing audio.',
          );
        }
      }
    },
    [activeVoiceMessageId, stopHelioVoice, voiceStatus],
  );

  const handleToggleHelioVoice = useCallback(() => {
    setVoiceError(null);
    setIsHelioVoiceEnabled((prev) => {
      const next = !prev;
      if (next) {
        unlockHelioAudioContext();
      } else {
        stopHelioVoice();
      }
      return next;
    });
  }, [stopHelioVoice]);

  const activeThread = useMemo(() => {
    return threads.find((t) => t.id === activeThreadId) ?? threads[0];
  }, [threads, activeThreadId]);

  useEffect(() => {
    if (activeThread && activeThread.id !== activeThreadId) {
      setActiveThreadId(activeThread.id);
    }
  }, [activeThread, activeThreadId]);

  useEffect(() => {
    saveThreads(threads);
  }, [threads]);

  useEffect(() => {
    if (activeThread?.id) {
      saveActiveThreadId(activeThread.id);
    }
  }, [activeThread?.id]);

  const runAssistantTurn = useCallback(
    async (
      targetThreadId: string,
      conversationHistory: ChatMessage[],
      screenImage?: ScreenImagePayload | null,
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const assistantMsgId = makeMessageId('assistant');
      const placeholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
      };

      setErrorMessage(null);
      setIsStreaming(true);

      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                messages: [...conversationHistory, placeholder],
                updatedAt: Date.now(),
              }
            : t,
        ),
      );

      let speechStarted = false;
      let speechSeq = 0;
      let speechStreamEnded = false;
      try {
        const apiMessages = conversationHistory.map((m) => ({
          role: m.role,
          content: m.content,
          ...(m.attachment ? { attachment: m.attachment } : {}),
        }));

        let speechAbort: AbortController | null = null;
        let speechAccumulated = '';
        let spokenCursor = 0;
        const speechQueue: string[] = [];
        let speechWorkerPromise: Promise<void> | null = null;
        let speechAudioEndTime = 0;
        let lastWaitForEnd: (() => Promise<void>) | null = null;
        const chunkStoppers = new Set<() => void>();

        const ensureSpeechSession = () => {
          if (speechStarted) return;
          speechStarted = true;
          stopHelioVoice();
          speechSeq = voiceRequestSeqRef.current;
          speechAbort = new AbortController();
          ttsAbortRef.current = speechAbort;
          activeSpeechStopRef.current = () => {
            speechAbort?.abort();
            for (const stopFn of chunkStoppers) {
              stopFn();
            }
            chunkStoppers.clear();
          };
          setVoiceError(null);
          setActiveVoiceMessageId(assistantMsgId);
          setVoiceStatus('loading');
        };

        const pumpSpeechQueue = () => {
          if (speechWorkerPromise) return speechWorkerPromise;
          speechWorkerPromise = (async () => {
            try {
              while (true) {
                const nextSentence = speechQueue.shift();
                if (!nextSentence) {
                  if (speechStreamEnded) break;
                  break;
                }
                if (!speechAbort || speechAbort.signal.aborted || voiceRequestSeqRef.current !== speechSeq) {
                  return;
                }
                const result = await streamHelioVoicePlayback({
                  text: nextSentence,
                  voice: settingsRef.current.helioVoiceName,
                  speed: settingsRef.current.helioVoiceSpeed,
                  signal: speechAbort.signal,
                  initialStartTime: speechAudioEndTime,
                  onStartPlaying: () => {
                    if (voiceRequestSeqRef.current === speechSeq) {
                      setVoiceStatus('playing');
                    }
                  },
                  onRegisterStopper: (stopper) => {
                    if (voiceRequestSeqRef.current === speechSeq) {
                      chunkStoppers.add(stopper);
                    } else {
                      stopper();
                    }
                  },
                });
                speechAudioEndTime = result.endTime;
                lastWaitForEnd = result.waitForPlaybackEnd;
              }

              if (speechStreamEnded && speechQueue.length === 0) {
                if (lastWaitForEnd) {
                  await lastWaitForEnd();
                }
                if (voiceRequestSeqRef.current === speechSeq) {
                  activeSpeechStopRef.current = null;
                  setActiveVoiceMessageId(null);
                  setVoiceStatus('idle');
                }
              }
            } catch (err: unknown) {
              const isAbort = err instanceof Error && err.name === 'AbortError';
              if (isAbort || voiceRequestSeqRef.current !== speechSeq) {
                return;
              }
              stopHelioVoice();
              if (err instanceof Error && err.name === 'NotAllowedError') {
                setVoiceError('Tap the Meta Helio Voice button on the reply to start audio playback.');
              } else {
                setVoiceError(
                  err instanceof Error
                    ? err.message
                    : 'Meta Helio Voice ran into a snag playing audio.',
                );
              }
            } finally {
              speechWorkerPromise = null;
              if (
                speechQueue.length > 0 &&
                speechAbort &&
                !speechAbort.signal.aborted &&
                voiceRequestSeqRef.current === speechSeq
              ) {
                void pumpSpeechQueue();
              }
            }
          })();
          return speechWorkerPromise;
        };

        const enqueueSpeakableText = (latestText: string, isFinal: boolean) => {
          if (!isHelioVoiceEnabledRef.current || controller.signal.aborted) return;
          const { chunks, nextCursor } = extractSpeakableChunks(latestText, spokenCursor, isFinal);
          spokenCursor = nextCursor;
          if (chunks.length > 0) {
            ensureSpeechSession();
            if (voiceRequestSeqRef.current !== speechSeq) return;
            speechQueue.push(...chunks);
            if (isFinal) {
              speechStreamEnded = true;
            }
            void pumpSpeechQueue();
          } else if (isFinal && speechStarted) {
            speechStreamEnded = true;
            void pumpSpeechQueue();
          }
        };

        const currentSettings = settingsRef.current;
        const resolvedDisplayName =
          currentSettings.displayName && currentSettings.displayName !== DEFAULT_APP_SETTINGS.displayName
            ? currentSettings.displayName
            : localAccountRef.current?.displayName ||
              authUserRef.current?.displayName ||
              currentSettings.displayName;
        const currentMemory = companionMemoryRef.current;

        await streamMeta2Reply(apiMessages, {
          signal: controller.signal,
          screenImage,
          model: currentSettings.chatModel,
          userContext: {
            displayName: resolvedDisplayName,
            handle: currentSettings.handle,
            savedLocations: currentSettings.savedLocations,
            peopleHere: currentMemory.people
              .filter((p) => p.isPresent)
              .map(({ name, note }) => ({ name, ...(note ? { note } : {}) })),
            knownPeople: currentMemory.people
              .filter((p) => !p.isPresent)
              .map(({ name, note }) => ({ name, ...(note ? { note } : {}) })),
            memoryFacts: currentMemory.facts,
            recentThreadContext: buildRecentCrossThreadSummary(threadsRef.current, targetThreadId),
          },
          getAuthToken: async () => {
            if (ownerSessionTokenRef.current) return ownerSessionTokenRef.current;
            return authUserRef.current ? authUserRef.current.getIdToken() : null;
          },
          onDelta: (chunk) => {
            speechAccumulated += chunk;
            setThreads((prev) =>
              prev.map((t) => {
                if (t.id !== targetThreadId) return t;
                return {
                  ...t,
                  updatedAt: Date.now(),
                  messages: t.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m,
                  ),
                };
              }),
            );
            enqueueSpeakableText(speechAccumulated, false);
          },
          onReplace: (fullText) => {
            speechAccumulated = fullText;
            spokenCursor = 0;
            speechQueue.length = 0;
            if (speechStarted) {
              stopHelioVoice();
              speechStarted = false;
            }
            setThreads((prev) =>
              prev.map((t) => {
                if (t.id !== targetThreadId) return t;
                return {
                  ...t,
                  updatedAt: Date.now(),
                  messages: t.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: fullText } : m,
                  ),
                };
              }),
            );
          },
          onDone: (fullText) => {
            if (!fullText.trim()) {
              speechStreamEnded = true;
              setErrorMessage(DAD_ERROR_MESSAGES.chatFailed);
              setThreads((prev) =>
                prev.map((t) => {
                  if (t.id !== targetThreadId) return t;
                  return {
                    ...t,
                    messages: t.messages.filter(
                      (m) => !(m.id === assistantMsgId && m.content.trim() === ''),
                    ),
                  };
                }),
              );
              return;
            }
            let updatedThreadSnapshot: ChatThread | null = null;
            let completedAssistantMsg: ChatMessage | null = null;
            let updatedThreadsSnapshot: ChatThread[] = threadsRef.current;
            setThreads((prev) => {
              const next = prev.map((t) => {
                if (t.id !== targetThreadId) return t;
                const nextMessages = t.messages.map((m) => {
                  if (m.id === assistantMsgId) {
                    completedAssistantMsg = { ...m, content: fullText };
                    return completedAssistantMsg;
                  }
                  return m;
                });
                updatedThreadSnapshot = {
                  ...t,
                  updatedAt: Date.now(),
                  messages: nextMessages,
                };
                return updatedThreadSnapshot;
              });
              updatedThreadsSnapshot = next;
              threadsRef.current = next;
              return next;
            });
            if (authUserRef.current && updatedThreadSnapshot && completedAssistantMsg) {
              const lastUserMsg = conversationHistory[conversationHistory.length - 1];
              const messagesToPersist = lastUserMsg
                ? [lastUserMsg, completedAssistantMsg]
                : [completedAssistantMsg];
              void saveCloudThreadAndMessages(
                authUserRef.current.uid,
                updatedThreadSnapshot,
                messagesToPersist,
              ).catch((err) => console.error('Failed saving chat turn:', err));
            }
            if (serverSessionActiveRef.current || userSessionTokenRef.current || ownerSessionTokenRef.current) {
              void syncAccountBackup({
                token: userSessionTokenRef.current ?? ownerSessionTokenRef.current,
                threads: updatedThreadsSnapshot,
                companionMemory: companionMemoryRef.current,
                settings: settingsRef.current,
                helioVoiceEnabled: isHelioVoiceEnabledRef.current,
                mode: 'merge',
              });
            }
            if (isHelioVoiceEnabledRef.current && !controller.signal.aborted) {
              if (speechStarted && voiceRequestSeqRef.current === speechSeq) {
                enqueueSpeakableText(fullText, true);
              } else {
                void playMessageWithHelio(assistantMsgId, fullText);
              }
            }
          },
        });
      } catch (err: unknown) {
        speechStreamEnded = true;
        if (speechStarted && voiceRequestSeqRef.current === speechSeq) {
          stopHelioVoice();
        }
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (!isAbort) {
          const msg =
            err instanceof Error
              ? err.message
              : DAD_ERROR_MESSAGES.chatFailed;
          setErrorMessage(msg);
          setThreads((prev) =>
            prev.map((t) => {
              if (t.id !== targetThreadId) return t;
              return {
                ...t,
                messages: t.messages.filter((m) => !(m.id === assistantMsgId && m.content === '')),
              };
            }),
          );
        }
      } finally {
        setIsStreaming(false);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [playMessageWithHelio, stopHelioVoice],
  );

  const handleSendMessage = useCallback(
    (
      rawText: string,
      attachment?: { name: string; mimeType: string; data: string; isImage: boolean },
    ) => {
      const text = rawText.trim();
      if ((!text && !attachment) || !activeThread || isStreaming) return;
      if (isHelioVoiceEnabledRef.current) {
        unlockHelioAudioContext();
      }

      const captured =
        screenStreamRef.current && screenVideoRef.current
          ? captureScreenFrame(screenVideoRef.current)
          : null;

      const userMessage: ChatMessage = {
        id: makeMessageId('user'),
        role: 'user',
        content: text || (attachment ? `Look at this file: ${attachment.name}` : ''),
        createdAt: Date.now(),
        ...(attachment ? { attachment } : {}),
        ...(captured
          ? {
              hasScreenShare: true,
              screenThumbnail: captured.thumbnailDataUrl,
            }
          : {}),
      };

      const nextMemory = extractCompanionMemoryFromMessage(
        userMessage.content,
        companionMemoryRef.current,
        userMessage.createdAt,
      );
      companionMemoryRef.current = nextMemory;
      saveCompanionMemory(nextMemory);
      setCompanionMemory(nextMemory);

      const updatedHistory = [...activeThread.messages, userMessage];
      const nextTitle =
        activeThread.messages.length === 0
          ? createConversationTitle(text)
          : activeThread.title;

      const updatedThreads = threadsRef.current.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              title: nextTitle,
              messages: updatedHistory,
              updatedAt: Date.now(),
            }
          : t,
      );
      threadsRef.current = updatedThreads;
      setThreads(updatedThreads);

      void runAssistantTurn(activeThread.id, updatedHistory, captured?.payload);
    },
    [activeThread, isStreaming, runAssistantTurn],
  );

  const handleAskAboutScreen = useCallback(() => {
    if (!screenStreamRef.current || isStreaming) return;
    handleSendMessage('Look at my screen right now and tell me what you see!');
  }, [handleSendMessage, isStreaming]);

  const handleQuickPrompt = useCallback(
    (prompt: string) => {
      if (isStreaming) return;
      if (isHelioVoiceEnabledRef.current) {
        unlockHelioAudioContext();
      }
      if (!activeThread || activeThread.messages.length === 0) {
        handleSendMessage(prompt);
        return;
      }
      const fresh = createEmptyThread();
      const userMessage: ChatMessage = {
        id: makeMessageId('user'),
        role: 'user',
        content: prompt,
        createdAt: Date.now(),
      };
      const nextMemory = extractCompanionMemoryFromMessage(
        prompt,
        companionMemoryRef.current,
        userMessage.createdAt,
      );
      companionMemoryRef.current = nextMemory;
      saveCompanionMemory(nextMemory);
      setCompanionMemory(nextMemory);

      const newThread: ChatThread = {
        ...fresh,
        title: createConversationTitle(prompt),
        messages: [userMessage],
        updatedAt: Date.now(),
      };
      const updatedThreads = [newThread, ...threadsRef.current];
      threadsRef.current = updatedThreads;
      setThreads(updatedThreads);
      setActiveThreadId(newThread.id);
      void runAssistantTurn(newThread.id, [userMessage]);
    },
    [activeThread, handleSendMessage, isStreaming, runAssistantTurn],
  );

  const handleNewChat = useCallback(() => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    stopHelioVoice();
    setErrorMessage(null);
    setVoiceError(null);
    if (activeThread && activeThread.messages.length === 0) {
      return;
    }
    const fresh = createEmptyThread();
    const updatedThreads = [fresh, ...threadsRef.current];
    threadsRef.current = updatedThreads;
    setThreads(updatedThreads);
    setActiveThreadId(fresh.id);
  }, [activeThread, isStreaming, stopHelioVoice]);

  const handleSelectThread = useCallback(
    (threadId: string) => {
      if (isStreaming) {
        abortRef.current?.abort();
      }
      stopHelioVoice();
      setErrorMessage(null);
      setVoiceError(null);
      setActiveThreadId(threadId);
    },
    [isStreaming, stopHelioVoice],
  );

  const handleDeleteThread = useCallback(
    (threadId: string) => {
      if (isStreaming && threadId === activeThread?.id) {
        abortRef.current?.abort();
      }
      if (threadId === activeThread?.id) {
        stopHelioVoice();
      }
      setErrorMessage(null);
      setThreads((prev) => {
        const remaining = prev.filter((t) => t.id !== threadId);
        if (remaining.length === 0) {
          const fresh = createEmptyThread();
          setActiveThreadId(fresh.id);
          return [fresh];
        }
        if (threadId === activeThread?.id) {
          setActiveThreadId(remaining[0].id);
        }
        return remaining;
      });
      if (authUserRef.current) {
        void deleteCloudThread(authUserRef.current.uid, threadId).catch((err) =>
          console.error('Failed deleting cloud thread:', err),
        );
      }
      if (serverSessionActiveRef.current || userSessionTokenRef.current || ownerSessionTokenRef.current) {
        void deleteAccountThread(
          userSessionTokenRef.current ?? ownerSessionTokenRef.current,
          threadId,
        );
      }
    },
    [activeThread?.id, isStreaming, stopHelioVoice],
  );

  const handleClearChat = useCallback(() => {
    if (!activeThread || isStreaming) return;
    stopHelioVoice();
    setErrorMessage(null);
    setVoiceError(null);
    let nextThreads: ChatThread[] = threadsRef.current;
    setThreads((prev) => {
      nextThreads = prev.map((t) =>
        t.id === activeThread.id
          ? { ...t, title: 'New Chat', messages: [], updatedAt: Date.now() }
          : t,
      );
      threadsRef.current = nextThreads;
      return nextThreads;
    });
    if (serverSessionActiveRef.current || userSessionTokenRef.current || ownerSessionTokenRef.current) {
      void syncAccountBackup({
        token: userSessionTokenRef.current ?? ownerSessionTokenRef.current,
        threads: nextThreads,
        companionMemory: companionMemoryRef.current,
        settings: settingsRef.current,
        helioVoiceEnabled: isHelioVoiceEnabledRef.current,
        mode: 'replace',
      });
    }
  }, [activeThread, isStreaming, stopHelioVoice]);

  const handleStopStreaming = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const handleRetryLast = useCallback(() => {
    if (!activeThread || isStreaming) return;
    const history = activeThread.messages;
    if (history.length === 0) return;
    const last = history[history.length - 1];
    const cleanHistory = last.role === 'assistant' ? history.slice(0, -1) : history;
    if (cleanHistory.length === 0 || cleanHistory[cleanHistory.length - 1].role !== 'user') return;
    void runAssistantTurn(activeThread.id, cleanHistory);
  }, [activeThread, isStreaming, runAssistantTurn]);

  const handleTestVoice = useCallback(
    (voiceName: HelioVoiceName) => {
      void playMessageWithHelio(
        'settings-preview',
        "Hi! I'm Meta Ai 2 speaking with your selected voice.",
        voiceName,
      );
    },
    [playMessageWithHelio],
  );

  const handleClearAllChats = useCallback(() => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    stopHelioVoice();
    setErrorMessage(null);
    setVoiceError(null);
    const fresh = createEmptyThread();
    threadsRef.current = [fresh];
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
    if (serverSessionActiveRef.current || userSessionTokenRef.current || ownerSessionTokenRef.current) {
      void clearAccountBackup(userSessionTokenRef.current ?? ownerSessionTokenRef.current);
    }
  }, [isStreaming, stopHelioVoice]);

  const handleImportMetaAiChat = useCallback(
    (
      importedMessages: Array<{ role: 'user' | 'assistant'; content: string }>,
      titleSeed?: string,
    ) => {
      if (isStreaming) {
        abortRef.current?.abort();
      }
      stopHelioVoice();
      setErrorMessage(null);
      setVoiceError(null);
      const now = Date.now();
      const fresh = createEmptyThread();
      const mappedMessages: ChatMessage[] = importedMessages.map((m, idx) => ({
        id: makeMessageId(m.role),
        role: m.role,
        content: m.content,
        createdAt: now + idx,
      }));
      const newThread: ChatThread = {
        ...fresh,
        title: createConversationTitle(titleSeed || 'Meta AI Chat'),
        messages: mappedMessages,
        updatedAt: now,
      };
      const nextThreads = [newThread, ...threadsRef.current];
      threadsRef.current = nextThreads;
      setThreads(nextThreads);
      setActiveThreadId(newThread.id);
      if (authUserRef.current) {
        void saveCloudThreadAndMessages(authUserRef.current.uid, newThread, mappedMessages).catch(
          (err) => console.error('Failed saving imported chat:', err),
        );
      }
      if (serverSessionActiveRef.current || userSessionTokenRef.current || ownerSessionTokenRef.current) {
        void syncAccountBackup({
          token: userSessionTokenRef.current ?? ownerSessionTokenRef.current,
          threads: nextThreads,
          companionMemory: companionMemoryRef.current,
          settings: settingsRef.current,
          helioVoiceEnabled: isHelioVoiceEnabledRef.current,
          mode: 'merge',
        });
      }
    },
    [isStreaming, stopHelioVoice],
  );

  const handleOpenSignIn = useCallback(() => {
    setAuthError(null);
    setIsSettingsOpen(false);
    setIsLinkMetaOpen(false);
    setIsSidebarOpenMobile(false);
    setActiveView('signin');
  }, []);

  const applyAuthenticatedAccount = useCallback((result: InAppSignInResult, noticeLabel?: string) => {
    const now = result.account.signedInAt || Date.now();
    const nextAccount: LocalDeviceAccount = {
      username: result.account.username,
      displayName: result.account.displayName,
      handle: sanitizeHandle(result.account.handle || result.account.username),
      signedInAt: now,
    };
    const nextSettings: AppSettings = {
      ...settingsRef.current,
      displayName: nextAccount.displayName,
      handle: nextAccount.handle,
    };
    const prevMemory = companionMemoryRef.current;
    const exists = prevMemory.people.some(
      (p) => p.name.toLowerCase() === nextAccount.displayName.toLowerCase(),
    );
    const nextMemory: CompanionMemory = exists
      ? {
          ...prevMemory,
          people: prevMemory.people.map((p) =>
            p.name.toLowerCase() === nextAccount.displayName.toLowerCase()
              ? { ...p, isPresent: true, note: 'You', updatedAt: now }
              : p,
          ),
        }
      : {
          ...prevMemory,
          people: [
            { name: nextAccount.displayName, note: 'You', isPresent: true, updatedAt: now },
            ...prevMemory.people.slice(0, 19),
          ],
        };

    // Keep auth session token strictly in memory; save only non-sensitive profile to localStorage
    userSessionTokenRef.current = result.token;
    serverSessionActiveRef.current = !result.offlineFallback;
    saveLocalAccount(nextAccount);
    saveAppSettings(nextSettings);
    saveCompanionMemory(nextMemory);
    settingsRef.current = nextSettings;
    companionMemoryRef.current = nextMemory;

    setLocalAccount(nextAccount);
    localAccountRef.current = nextAccount;
    setSettings(nextSettings);
    setCompanionMemory(nextMemory);

    if (result.ownerToken && result.verifiedOwner) {
      ownerSessionTokenRef.current = result.ownerToken;
      setOwnerSessionToken(result.ownerToken);
      setIsVerifiedOwner(true);
    }

    if (!result.offlineFallback) {
      void hydrateFromServerBackup(result.token ?? result.ownerToken, {
        pushMerged: true,
        restoreProfile: false,
      });
    }

    setSignInNotice(noticeLabel || `Signed in as ${nextAccount.displayName}`);

    // Navigate directly to Chat after signing in (never redirect to Settings)
    setIsSettingsOpen(false);
    setIsLinkMetaOpen(false);
    setIsSidebarOpenMobile(false);
    setActiveView('chat');
  }, [hydrateFromServerBackup]);

  const handleSubmitLocalSignIn = useCallback(
    async (params: {
      username: string;
      password: string;
      mode: 'signin' | 'create';
      ownerPasscode?: string;
    }) => {
      const cleanName = params.username.trim().slice(0, 32);
      if (cleanName.length < 2) {
        throw new Error('Username must be at least 2 characters.');
      }
      if (params.password.length < 4) {
        throw new Error('Password must be at least 4 characters.');
      }

      setAuthError(null);
      setIsSigningIn(true);
      try {
        const result = await signInWithPassword({
          username: cleanName,
          password: params.password,
          mode: params.mode,
          ownerPasscode: params.ownerPasscode,
        });
        applyAuthenticatedAccount(result);
      } finally {
        setIsSigningIn(false);
      }
    },
    [applyAuthenticatedAccount],
  );

  const handleSubmitPinSetup = useCallback(
    async (params: { username: string; pin: string }) => {
      setAuthError(null);
      setIsSigningIn(true);
      try {
        const result = await setupOwnerPin(params);
        setOwnerPinDeviceFlag(true);
        applyAuthenticatedAccount(
          result,
          `Owner PIN set · signed in as ${result.account.displayName}`,
        );
      } finally {
        setIsSigningIn(false);
      }
    },
    [applyAuthenticatedAccount],
  );

  const handleSubmitPinSignIn = useCallback(
    async (pin: string) => {
      setAuthError(null);
      setIsSigningIn(true);
      try {
        const result = await signInWithOwnerPin(pin);
        setOwnerPinDeviceFlag(true);
        applyAuthenticatedAccount(
          result,
          `Signed in as ${result.account.displayName} (Owner PIN)`,
        );
      } finally {
        setIsSigningIn(false);
      }
    },
    [applyAuthenticatedAccount],
  );

  const handleSubmitPasskeySignIn = useCallback(async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const result = await signInWithOwnerPasskey();
      setOwnerPinDeviceFlag(true);
      applyAuthenticatedAccount(
        result,
        `Signed in as ${result.account.displayName} (Face / Fingerprint)`,
      );
    } finally {
      setIsSigningIn(false);
    }
  }, [applyAuthenticatedAccount]);

  const handleSaveProfile = useCallback((rawDisplayName: string, rawHandle: string) => {
    const cleanName = rawDisplayName.trim().slice(0, 32) || DEFAULT_APP_SETTINGS.displayName;
    const cleanHandle = sanitizeHandle(rawHandle || cleanName);
    const nextSettings: AppSettings = {
      ...settingsRef.current,
      displayName: cleanName,
      handle: cleanHandle,
    };
    const nextAccount: LocalDeviceAccount = {
      username: cleanName,
      displayName: cleanName,
      handle: cleanHandle,
      signedInAt: Date.now(),
    };

    saveLocalAccount(nextAccount);
    saveAppSettings(nextSettings);
    settingsRef.current = nextSettings;

    setLocalAccount(nextAccount);
    localAccountRef.current = nextAccount;
    setSettings(nextSettings);
    setIsSettingsOpen(false);
    setIsLinkMetaOpen(false);
    setIsSidebarOpenMobile(false);
    setActiveView('chat');
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    const activeToken = userSessionTokenRef.current ?? ownerSessionTokenRef.current;
    // Flush latest chats, memories, and settings to the server BEFORE clearing the session
    if (serverSessionActiveRef.current || activeToken) {
      await syncAccountBackup({
        token: activeToken,
        threads: threadsRef.current,
        companionMemory: companionMemoryRef.current,
        settings: settingsRef.current,
        helioVoiceEnabled: isHelioVoiceEnabledRef.current,
        mode: 'merge',
      });
    }
    userSessionTokenRef.current = null;
    serverSessionActiveRef.current = false;
    serverBackupHydratedRef.current = false;
    clearLocalAccount();
    localAccountRef.current = null;
    setLocalAccount(null);
    const resetProfileSettings: AppSettings = {
      ...settingsRef.current,
      displayName: DEFAULT_APP_SETTINGS.displayName,
      handle: DEFAULT_APP_SETTINGS.handle,
    };
    saveAppSettings(resetProfileSettings);
    settingsRef.current = resetProfileSettings;
    setSettings(resetProfileSettings);
    ownerSessionTokenRef.current = null;
    setOwnerSessionToken(null);
    setIsVerifiedOwner(false);
    void logoutInAppSession();
    if (auth?.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore Firebase sign-out error in offline/local mode
      }
    }
  }, []);

  const handleFetchMetaAiSecret = useCallback(async (): Promise<string> => {
    if (ownerSessionTokenRef.current) {
      return fetchMetaAiSecretHandoff(ownerSessionTokenRef.current);
    }
    const user = authUserRef.current;
    if (!user) {
      throw new Error('Verify as the owner in Settings or Sign In first.');
    }
    const idToken = await user.getIdToken();
    return fetchMetaAiSecretHandoff(idToken);
  }, []);

  const handleSpeakMetaAiSecret = useCallback(
    (secretMessage: string) => {
      unlockHelioAudioContext();
      void playMessageWithHelio('meta-ai-secret-handoff', secretMessage);
    },
    [playMessageWithHelio],
  );

  const activeProfileDisplayName =
    settings.displayName && settings.displayName !== DEFAULT_APP_SETTINGS.displayName
      ? settings.displayName
      : localAccount?.displayName || authUser?.displayName || settings.displayName;

  const isSignedInOnDevice = Boolean(localAccount || authUser);
  const effectiveSettingsUser = localAccount
    ? {
        uid: `local-${localAccount.username}`,
        displayName: localAccount.displayName,
        email: localAccount.handle,
        photoURL: null,
      }
    : authUser
      ? {
          uid: authUser.uid,
          displayName: authUser.displayName,
          email: authUser.email,
          photoURL: authUser.photoURL,
        }
      : null;

  if (bootStatus === 'checking') {
    return (
      <div
        data-theme={settings.appearance}
        className="h-dvh flex flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-6"
      >
        <Meta2Avatar size="lg" />
        <div className="text-center space-y-1">
          <div className="font-display text-xl font-bold tracking-tight">Meta Ai 2</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            v1.1 · Connecting to Meta Ai 2...
          </div>
        </div>
        <Loader2 className="w-6 h-6 animate-spin meta-accent-text" aria-hidden="true" />
      </div>
    );
  }

  if (bootStatus === 'error') {
    return (
      <div
        data-theme={settings.appearance}
        data-accent={settings.accentColour}
        className="h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-5"
      >
        <div className="max-w-sm w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4 shadow-xl">
          <div className="flex justify-center">
            <Meta2Avatar size="lg" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-bold">Could not connect to Meta Ai 2</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {bootErrorDetail || 'The server might be waking up or your connection dropped.'}
            </p>
          </div>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => void verifyServerConnection()}
              className="w-full min-h-[46px] px-4 rounded-xl meta-accent-btn text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Retry Connection</span>
            </button>
            <button
              type="button"
              onClick={() => setBootStatus('ready')}
              className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <WifiOff className="w-4 h-4" aria-hidden="true" />
              <span>Open Saved Chats Offline</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeView === 'signin') {
    return (
      <div
        data-theme={settings.appearance}
        data-accent={settings.accentColour}
        className="h-dvh w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden"
      >
        <SignInPage
          initialUsername={
            localAccount?.username ||
            (settings.displayName !== DEFAULT_APP_SETTINGS.displayName ? settings.displayName : '')
          }
          isSignedIn={isSignedInOnDevice}
          signedInName={localAccount?.displayName || authUser?.displayName || null}
          signedInHandle={localAccount?.handle || authUser?.email || null}
          isVerifiedOwner={isVerifiedOwner}
          ownerSessionToken={ownerSessionToken}
          onBackToChat={() => setActiveView('chat')}
          onSubmitSignIn={handleSubmitLocalSignIn}
          onSubmitPinSetup={handleSubmitPinSetup}
          onSubmitPinSignIn={handleSubmitPinSignIn}
          onSubmitPasskeySignIn={handleSubmitPasskeySignIn}
          onSignOut={handleSignOut}
        />
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div
      data-theme={settings.appearance}
      data-accent={settings.accentColour}
      className="h-dvh flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden"
    >
      <Sidebar
        threads={threads}
        activeThreadId={activeThread?.id ?? ''}
        isOpenMobile={isSidebarOpenMobile}
        isMetaAiLinked={settings.metaAiLinked}
        signedInLabel={localAccount ? localAccount.displayName : authUser?.displayName || null}
        onCloseMobile={() => setIsSidebarOpenMobile(false)}
        onNewChat={handleNewChat}
        onSelectThread={handleSelectThread}
        onDeleteThread={handleDeleteThread}
        onQuickPrompt={handleQuickPrompt}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenLinkMetaAi={() => setIsLinkMetaOpen(true)}
        onOpenSignIn={handleOpenSignIn}
      />

      <ChatWorkspace
        threadTitle={activeThread?.title ?? 'Meta Ai 2'}
        messages={activeThread?.messages ?? []}
        isStreaming={isStreaming}
        errorMessage={errorMessage}
        isHelioVoiceEnabled={isHelioVoiceEnabled}
        activeVoiceMessageId={activeVoiceMessageId}
        voiceStatus={voiceStatus}
        voiceError={voiceError}
        screenStream={screenStream}
        screenError={screenError}
        screenVideoRef={screenVideoRef}
        isMetaAiLinked={settings.metaAiLinked}
        isSignedIn={isSignedInOnDevice}
        isVerifiedOwner={isVerifiedOwner}
        activeModel={settings.chatModel}
        userDisplayName={activeProfileDisplayName}
        peopleHere={companionMemory.people.filter((p) => p.isPresent)}
        signInNotice={signInNotice}
        onDismissSignInNotice={() => setSignInNotice(null)}
        onOpenSidebar={() => setIsSidebarOpenMobile(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenLinkMetaAi={() => setIsLinkMetaOpen(true)}
        onOpenSignIn={handleOpenSignIn}
        onClearChat={handleClearChat}
        onSendMessage={handleSendMessage}
        onStopStreaming={handleStopStreaming}
        onRetryLast={handleRetryLast}
        onToggleHelioVoice={handleToggleHelioVoice}
        onPlayHelioVoice={playMessageWithHelio}
        onDismissVoiceError={() => setVoiceError(null)}
        onToggleScreenShare={handleToggleScreenShare}
        onAskAboutScreen={handleAskAboutScreen}
        onDismissScreenError={() => setScreenError(null)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        companionMemory={companionMemory}
        isHelioVoiceEnabled={isHelioVoiceEnabled}
        threadCount={threads.length}
        authReady={authReady}
        authUser={effectiveSettingsUser}
        isSigningIn={isSigningIn}
        isVerifiedOwner={isVerifiedOwner}
        authError={authError}
        onClose={() => setIsSettingsOpen(false)}
        onUpdateSettings={(updater) => setSettings((prev) => updater(prev))}
        onSaveProfile={handleSaveProfile}
        onUpdateCompanionMemory={(updater) => setCompanionMemory((prev) => updater(prev))}
        onToggleHelioVoice={handleToggleHelioVoice}
        onTestVoice={handleTestVoice}
        onClearAllChats={handleClearAllChats}
        onOpenLinkMetaAi={() => setIsLinkMetaOpen(true)}
        onSignIn={handleOpenSignIn}
        onSignOut={() => void handleSignOut()}
        onDismissAuthError={() => setAuthError(null)}
      />

      <LinkMetaModal
        isOpen={isLinkMetaOpen}
        settings={settings}
        activeThread={activeThread}
        isVerifiedOwner={isVerifiedOwner}
        onClose={() => setIsLinkMetaOpen(false)}
        onOpenSignIn={handleOpenSignIn}
        onUpdateSettings={(updater) => setSettings((prev) => updater(prev))}
        onImportChat={handleImportMetaAiChat}
        onFetchMetaAiSecret={handleFetchMetaAiSecret}
        onSpeakMetaAiSecret={handleSpeakMetaAiSecret}
      />

      <OfflineIndicator />
    </div>
  );
}

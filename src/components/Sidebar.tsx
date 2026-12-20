import { useEffect } from 'react';
import {
  Gamepad2,
  Glasses,
  Link2,
  MessageSquarePlus,
  Settings,
  Speaker,
  Trash2,
  Tv,
  UserCircle2,
  X,
} from 'lucide-react';
import { ChatThread, STARTER_TOPICS, formatMessageTime } from '../lib/meta2Rules';
import { Meta2Avatar } from './Meta2Avatar';

interface SidebarProps {
  threads: ChatThread[];
  activeThreadId: string;
  isOpenMobile: boolean;
  isMetaAiLinked: boolean;
  signedInLabel: string | null;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onQuickPrompt: (prompt: string) => void;
  onOpenSettings: () => void;
  onOpenLinkMetaAi: () => void;
  onOpenSignIn: () => void;
}

export function Sidebar({
  threads,
  activeThreadId,
  isOpenMobile,
  isMetaAiLinked,
  signedInLabel,
  onCloseMobile,
  onNewChat,
  onSelectThread,
  onDeleteThread,
  onQuickPrompt,
  onOpenSettings,
  onOpenLinkMetaAi,
  onOpenSignIn,
}: SidebarProps) {
  const specialtyTopics = STARTER_TOPICS.filter((t) => t.category !== 'greeting');

  useEffect(() => {
    if (!isOpenMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpenMobile, onCloseMobile]);

  const getCategoryIcon = (category: string) => {
    if (category === 'tvs1') return <Tv className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
    if (category === 'soundbar') return <Speaker className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
    if (category === 'quest') return <Glasses className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
    return <Gamepad2 className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
  };

  return (
    <>
      {isOpenMobile ? (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      ) : null}

      <aside
        aria-label="Conversations and quick topics"
        className={`fixed inset-y-0 left-0 z-40 w-[272px] bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 ease-out lg:static lg:translate-x-0 lg:border-r-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Meta2Avatar size="md" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Meta Ai 2
            </span>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pb-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="w-full min-h-[42px] px-4 py-2.5 meta-accent-btn text-sm font-medium rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>New Chat</span>
          </button>
        </div>

        <nav aria-label="Chat history" className="flex-1 overflow-y-auto overscroll-none px-3 py-1 space-y-1">
          <p className="px-2 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            Recent Chats
          </p>
          {threads.map((thread) => {
            const isActive = thread.id === activeThreadId;
            return (
              <div key={thread.id} className="group flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onSelectThread(thread.id);
                    onCloseMobile();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex-1 min-w-0 min-h-[42px] px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                    isActive
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 border border-transparent'
                  }`}
                >
                  <div className="text-sm font-medium truncate">{thread.title}</div>
                  <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">
                    {thread.messages.length === 0
                      ? 'Empty chat'
                      : `${thread.messages.length} msg · ${formatMessageTime(thread.updatedAt)}`}
                  </div>
                </button>

                {threads.length > 1 || thread.messages.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.id)}
                    aria-label={`Delete chat "${thread.title}"`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </nav>

        <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 space-y-1">
          <p className="px-2 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            Ask About My Favorites
          </p>
          {specialtyTopics.map((topic) => (
            <button
              key={topic.id}
              type="button"
              onClick={() => {
                onQuickPrompt(topic.prompt);
                onCloseMobile();
              }}
              className="w-full min-h-[42px] px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              {getCategoryIcon(topic.category)}
              <span className="truncate">{topic.title}</span>
            </button>
          ))}

          <div className="pt-1.5 mt-1.5 border-t border-slate-200/80 dark:border-slate-800 space-y-1">
            <button
              type="button"
              onClick={() => {
                onOpenSignIn();
                onCloseMobile();
              }}
              className="w-full min-h-[44px] px-2.5 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 flex items-center justify-between gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <UserCircle2 className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {signedInLabel ? signedInLabel : 'Sign in'}
                </span>
              </span>
              {signedInLabel ? (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                  Saved
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenLinkMetaAi();
                onCloseMobile();
              }}
              className="w-full min-h-[44px] px-2.5 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 flex items-center justify-between gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Link2 className="w-4 h-4 meta-accent-text shrink-0" aria-hidden="true" />
                <span className="truncate">Link Meta AI App</span>
              </span>
              {isMetaAiLinked ? (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                  Linked
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                onCloseMobile();
              }}
              className="w-full min-h-[44px] px-2.5 py-2 rounded-xl text-left text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <Settings className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <span>Settings</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

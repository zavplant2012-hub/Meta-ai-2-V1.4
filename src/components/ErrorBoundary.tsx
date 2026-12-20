import { Component, ErrorInfo, ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Meta2Avatar } from './Meta2Avatar';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Meta Ai 2 boundary caught error:', error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-slate-950 px-5 text-slate-100">
          <div className="max-w-sm w-full bg-slate-900 rounded-3xl border border-slate-800 p-6 text-center space-y-4 shadow-xl">
            <div className="flex justify-center">
              <Meta2Avatar size="lg" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-white">Meta Ai 2 paused for a quick reset</h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                Don&apos;t worry, your saved chats are safe on this device. Tap below to jump right back in.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full min-h-[46px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Retry Meta Ai 2</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

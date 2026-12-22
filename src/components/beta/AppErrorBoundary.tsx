import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { trackBetaAnalyticsEventApi } from '../../services/betaApi';

interface AppErrorBoundaryProps {
  children: ReactNode;
  activeModuleId?: string;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  public state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected interface error occurred.',
    };
  }

  public componentDidCatch(error: Error, _errorInfo: ErrorInfo): void {
    void trackBetaAnalyticsEventApi({
      eventType: 'ERROR_BOUNDARY',
      moduleId: this.props.activeModuleId ?? 'unknown',
      metadataSafe: {
        errorName: error.name || 'Error',
      },
    });
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-[360px] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-lg border border-amber-500/40 bg-[#111620] p-6 text-center space-y-4">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-amber-500/30 bg-amber-950/30 text-amber-300">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Module Recovery Mode
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                {this.state.errorMessage}
              </p>
              <p className="text-[11px] text-slate-500">
                An anonymized error event has been logged without exposing personal information.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Module
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-md border border-slate-700 bg-[#0B0F14] px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

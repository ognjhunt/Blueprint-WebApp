import React, { Component, ErrorInfo, ReactNode } from 'react';
import { errorTracking, addBreadcrumb } from '@/lib/errorTracking';
import { AlertTriangle } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** When this changes (the page's address, say), a shown error is left behind and the children drawn again. */
  resetKey?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  eventId: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    eventId: null,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidUpdate(previous: Props) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, errorInfo: null, eventId: null });
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Generate a unique event ID for reference
    const eventId = `err_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    this.setState({ errorInfo, eventId });

    // Report to error tracking service
    errorTracking.captureException(error, {
      componentStack: errorInfo.componentStack || undefined,
      tags: {
        errorBoundary: 'true',
        eventId,
      },
      level: 'fatal',
    });

    // Call optional error handler
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // Log to console in development
    if (process.env.NODE_ENV === 'development') {
      console.error('ErrorBoundary caught an error:', error);
      console.error('Component stack:', errorInfo.componentStack);
    }
  }

  private handleRetry = () => {
    addBreadcrumb({
      category: 'ui',
      message: 'User clicked retry after error',
      data: { eventId: this.state.eventId },
    });
    this.setState({ hasError: false, error: null, errorInfo: null, eventId: null });
  };

  private handleGoHome = () => {
    addBreadcrumb({
      category: 'navigation',
      message: 'User navigated home after error',
      data: { eventId: this.state.eventId },
    });
    window.location.href = '/';
  };

  private handleReportBug = () => {
    const { error, eventId } = this.state;
    const subject = encodeURIComponent(`Bug Report: ${error?.message || 'Application Error'}`);
    const body = encodeURIComponent(
      `Error ID: ${eventId}\n` +
      `Error: ${error?.message}\n` +
      `URL: ${window.location.href}\n` +
      `Time: ${new Date().toISOString()}\n\n` +
      `Please describe what you were doing when this error occurred:\n\n`
    );
    window.location.href = `mailto:support@tryblueprint.io?subject=${subject}&body=${body}`;
  };

  public render() {
    if (this.state.hasError) {
      // Use custom fallback if provided
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // Default error UI: the site's light look (`.app-error` in bare.css).
      return (
        <div className="app-error" role="alert">
          <div className="app-error-box">
            <div className="app-error-mark">
              <AlertTriangle size={20} aria-hidden="true" />
              <h2>Something went wrong</h2>
            </div>
            <p className="app-error-muted">We've been notified and are working on a fix</p>
            <p className="app-error-message">{this.state.error?.message || 'An unexpected error occurred'}</p>
            {this.state.eventId && (
              <p className="app-error-muted">
                Reference ID: <code>{this.state.eventId}</code>
              </p>
            )}
            <div className="app-error-actions">
              <button type="button" onClick={this.handleRetry}>Try Again</button>
              <button type="button" onClick={this.handleGoHome}>Go Home</button>
            </div>
            <button type="button" className="app-error-link" onClick={this.handleReportBug}>Report this issue</button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

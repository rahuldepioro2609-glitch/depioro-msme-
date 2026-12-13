import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button, Card } from "./ui";

interface Props {
  children: ReactNode;
  /** Changing this key (e.g. pathname or businessId) automatically resets the boundary. */
  resetKey?: string;
  /** Compact mode fits cleanly inside the app shell without taking full viewport height. */
  compact?: boolean;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep console output structured for browser debugging
    console.error("[DEPIORO ErrorBoundary]", error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    const { compact } = this.props;
    return (
      <div className={compact ? "py-10" : "flex min-h-screen items-center justify-center bg-canvas px-4 py-12"}>
        <Card className="mx-auto max-w-md p-6 text-center shadow-elevated">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-red-200">
            <AlertTriangle className="size-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Something went wrong</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            This screen ran into an unexpected error. Your data is safe—try again or reload the page.
          </p>
          {this.state.error.message && (
            <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600 break-words">
              {this.state.error.message}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="brand" onClick={this.handleReset}>
              <RotateCcw className="size-4" /> Try again
            </Button>
            <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
              <RefreshCw className="size-4" /> Reload app
            </Button>
          </div>
        </Card>
      </div>
    );
  }
}

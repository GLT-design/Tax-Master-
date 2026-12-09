import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface SheetErrorBoundaryProps {
  sheetName: string;
  children: React.ReactNode;
}

interface SheetErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class SheetErrorBoundary extends React.Component<
  SheetErrorBoundaryProps,
  SheetErrorBoundaryState
> {
  constructor(props: SheetErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): SheetErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error inside sheet.',
    };
  }

  componentDidUpdate(prevProps: SheetErrorBoundaryProps) {
    if (prevProps.sheetName !== this.props.sheetName && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-950 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <AlertTriangle className="w-4 h-4 text-rose-700" />
            <span>Sheet Diagnostic Recovery — {this.props.sheetName}</span>
          </div>
          <p className="text-xs text-rose-900">
            This schedule encountered an unexpected display error ({this.state.errorMessage}). Other sheets and your return data remain unaffected.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-xs font-bold text-rose-900 hover:bg-rose-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry Sheet</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

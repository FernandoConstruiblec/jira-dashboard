import { Component, type ReactNode } from 'react';
import { Notice } from './ui';

/**
 * Evita que un error al dibujar una vista deje la página en blanco: muestra el error
 * y permite reintentar. `resetKey` (p. ej. la URL) lo reinicia al navegar o cambiar filtros.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="space-y-3">
        <Notice tone="warn">No se pudo mostrar esta vista: {this.state.error.message}</Notice>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm"
        >
          Reintentar
        </button>
      </div>
    );
  }
}

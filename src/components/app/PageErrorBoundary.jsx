import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Contains a rendering failure to the page area: menu, top bar and session stay usable and
 * the user can retry or go back. `resetKey` (the route) clears the error on navigation.
 * Technical details stay in the browser console; nothing is shown that could expose data.
 */
export default class PageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Falha ao exibir a página', error, info?.componentStack);
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey)
      this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section
        role="alert"
        className="mx-auto mt-8 max-w-lg rounded-lg border bg-card p-6 text-center shadow-sm"
      >
        <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-amber-600" aria-hidden="true" />
        <h1 className="text-lg font-semibold">Não foi possível exibir esta tela</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Nenhum dado foi alterado por esta falha. Tente novamente ou volte à tela anterior; o menu
          continua disponível.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={() => this.setState({ error: null })}>Tentar novamente</Button>
          <Button variant="outline" onClick={() => window.history.back()}>
            Voltar
          </Button>
        </div>
      </section>
    );
  }
}

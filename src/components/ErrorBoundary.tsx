// Rede de segurança: sem isto, qualquer erro de render deixa a tela preta
// (o React desmonta a árvore inteira). Aqui o erro fica visível e a
// dashboard continua recuperável com um clique.
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';

interface Props {
  children: ReactNode;
}
interface State {
  erro: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null };

  static getDerivedStateFromError(erro: Error): State {
    return { erro };
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error('Erro na interface:', erro, info.componentStack);
  }

  render() {
    const { erro } = this.state;
    if (!erro) return this.props.children;

    return (
      <div className="min-h-screen grid place-items-center p-6">
        <div className="max-w-lg w-full bg-card border border-line rounded-xl p-6">
          <h1 className="m-0 text-titulo font-semibold text-tx">A tela travou, mas os dados estão salvos</h1>
          <p className="m-0 mt-2 text-corpo text-dim">Nada foi perdido: tudo fica na nuvem. Recarregue para voltar ao normal.</p>
          {/* Fundo leve sem borda: nada de caixa dentro de caixa. */}
          <p className="m-0 mt-4 mono text-legenda text-dim2 bg-card2 rounded-lg px-3 py-2 break-words">
            {erro.message || String(erro)}
          </p>
          <Button variante="principal" Icon={RefreshCw} onClick={() => window.location.reload()} className="mt-5">
            Recarregar a dashboard
          </Button>
        </div>
      </div>
    );
  }
}

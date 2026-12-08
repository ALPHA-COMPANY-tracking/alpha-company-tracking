import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui';

/** Confirmação de exclusão (a única do app). */
export function ConfirmDialog({
  aberto,
  titulo,
  mensagem,
  confirmarLabel = 'Excluir',
  onConfirmar,
  onCancelar,
}: {
  aberto: boolean;
  titulo: string;
  mensagem: string;
  confirmarLabel?: string;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" onClick={onCancelar}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={titulo}
        className="w-full max-w-sm bg-card border border-line2 rounded-xl p-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <TriangleAlert size={16} className="text-red shrink-0" />
          <h3 className="m-0 text-titulo font-semibold text-tx">{titulo}</h3>
        </div>
        <p className="mt-2 mb-0 text-corpo text-dim leading-relaxed">{mensagem}</p>
        <div className="flex justify-end gap-2 mt-5">
          <Button onClick={onCancelar}>Cancelar</Button>
          <Button variante="perigo" onClick={onConfirmar}>
            {confirmarLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

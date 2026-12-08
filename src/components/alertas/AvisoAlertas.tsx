// Aviso no topo da Demonstração de Resultados: pedidos que acabaram de
// chegar do BlueSales com alerta de cliente (duplicado, roubo…). Some
// quando marcado como visto — o registro continua na tela Alerta de Clientes.
import { Check, ChevronRight, ShieldAlert } from 'lucide-react';
import type { Pedido } from '@/types';
import { formatDiaMes } from '@/lib/dates';
import { GRAVIDADE, pedidoEmAberto, textoLimpoDoAlerta } from '@/lib/clientes';
import type { AlertaRegistrado } from '@/lib/alertasRegistro';
import { EtiquetaAlerta } from '@/components/alertas/SeloAlerta';

const MAX = 5;

/** Alertas novos (não vistos) de pedidos que ainda dá tempo de segurar. */
export function alertasNovos(registro: AlertaRegistrado[], pedidos: Pedido[]): { a: AlertaRegistrado; p: Pedido | undefined }[] {
  const porId = new Map(pedidos.map((p) => [p.id, p]));
  return registro
    .filter((a) => !a.visto_em && !a.descartado_em)
    .map((a) => ({ a, p: porId.get(a.pedido_id) }))
    .filter(({ p }) => !p || (!p.removido_em && pedidoEmAberto(p)))
    .sort((x, y) => GRAVIDADE[x.a.nivel] - GRAVIDADE[y.a.nivel] || y.a.criado_em.localeCompare(x.a.criado_em));
}

export function AvisoAlertas({
  registro,
  pedidos,
  onVisto,
  onVerTodos,
}: {
  registro: AlertaRegistrado[];
  pedidos: Pedido[];
  onVisto: (ids: number[]) => void;
  /** Sem ele (Painel do Vendedor), mostra todos e não tem o atalho. */
  onVerTodos?: () => void;
}) {
  const novos = alertasNovos(registro, pedidos);
  const limite = onVerTodos ? MAX : novos.length;
  if (novos.length === 0) return null;
  const temRoubo = novos.some(({ a }) => a.nivel === 'roubo');

  return (
    <section
      className={`rounded-xl border overflow-hidden ${temRoubo ? 'border-red/40 bg-red/10' : 'border-yel/40 bg-yel/10'}`}
    >
      <div className="px-4 lg:px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-line">
        <div className="flex items-center gap-3">
          <ShieldAlert size={18} className={temRoubo ? 'text-red' : 'text-yel'} />
          <div>
            <div className="text-corpo font-semibold text-tx">
              {novos.length} {novos.length === 1 ? 'pedido com alerta de cliente' : 'pedidos com alerta de cliente'}
            </div>
            <div className="text-legenda text-dim">Conferido quando o pedido chegou do BlueSales. Confirme antes de enviar.</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onVisto(novos.map(({ a }) => a.id))}
            className="inline-flex items-center gap-2 h-8 px-3 rounded-lg text-legenda font-semibold text-tx bg-card border border-line2 hover:bg-hover"
          >
            <Check size={14} /> Marcar todos como vistos
          </button>
          {onVerTodos && (
            <button
              onClick={onVerTodos}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-legenda font-semibold text-dim hover:text-tx"
            >
              Ver todos <ChevronRight size={14} />
            </button>
          )}
        </div>
      </div>
      <div>
        {novos.slice(0, limite).map(({ a, p }) => (
          <div key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 lg:px-5 py-3 border-t border-line first:border-t-0">
            <EtiquetaAlerta nivel={a.nivel} />
            <div className="min-w-0 flex-1 basis-[240px]">
              <div className="text-corpo font-semibold text-tx">{p?.cliente || `Pedido #${a.pedido_numero ?? '—'}`}</div>
              <div className="text-legenda text-dim2 leading-snug">
                #{a.pedido_numero ?? '—'}
                {p && ` · ${formatDiaMes(p.data)} · ${p.vendedor || 'sem vendedor'}`}
                {a.texto && ` · ${textoLimpoDoAlerta(a.texto)}`}
              </div>
            </div>
            <button
              onClick={() => onVisto([a.id])}
              className="shrink-0 inline-flex items-center gap-1 h-8 px-3 rounded-lg text-legenda font-semibold text-tx bg-card border border-line2 hover:bg-hover"
            >
              <Check size={14} /> Visto
            </button>
          </div>
        ))}
        {novos.length > limite && (
          <button onClick={onVerTodos} className="w-full py-3 border-t border-line text-legenda font-semibold text-dim hover:text-tx">
            Mais {novos.length - MAX} na tela Alerta de Clientes
          </button>
        )}
      </div>
    </section>
  );
}

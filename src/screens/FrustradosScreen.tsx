import { useMemo, useState } from 'react';
import { Check, Pencil, RotateCcw, TriangleAlert, X } from 'lucide-react';
import type { Pedido, Periodo } from '@/types';
import { formatBRL, reaisToCents } from '@/lib/money';
import { isDentro } from '@/lib/dates';
import { dataFrustracao, ehCancelado, ehFrustracao, pedidosAtivos, statusBucket } from '@/lib/pedidos';
import { MOTIVOS, motivoFrustracao } from '@/lib/indicadores';
import { custoProdutoDoPlano, freteDoPedido, perdaRealDePedido, perdaSemCusto } from '@/lib/custosConfig';
import { useData } from '@/store/DataProvider';
import { Panel } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';

/** 'YYYY-MM-DD' → 'DD/MM'. */
function diaMes(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** Resumo do plano: "6 potes" / "3 potes". */
function planoCurto(plano?: string | null): string {
  // Lê a quantidade do próprio texto: plano novo no BlueSales já aparece
  // certo aqui, sem precisar de mais uma linha de código.
  const m = /(\d+)\s*pote/i.exec(plano ?? '');
  if (!m) return (plano ?? '').trim() || '—';
  return `${m[1]} pote${m[1] === '1' ? '' : 's'}`;
}

/** Por que a perda é essa — as regras do BlueSales. */
function regraDaPerda(p: Pedido, perda: number): string {
  const frete = freteDoPedido(p);
  if (perda === 2 * frete) return 'frete de ida + de volta (devolvido reverso)';
  if (perda === frete) {
    return motivoFrustracao(p) === 'frustrado' ? 'só o frete (frustrado antigo)' : 'só o frete — o produto não se perde';
  }
  return `produto ${formatBRL(reaisToCents(custoProdutoDoPlano(p.produto_plano)))} + frete ${formatBRL(reaisToCents(frete))}`;
}

export function FrustradosScreen({ periodo }: { periodo: Periodo }) {
  const { pedidos, definirPerdaPedido } = useData();
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState(0);

  const frustrados = useMemo(
    () =>
      // Vendas tiradas da plataforma (lixeira) não contam aqui também. O
      // período é o do PEDIDO (mesmo com a baixa depois), como no P&L.
      pedidosAtivos(pedidos)
        .filter((p) => ehFrustracao(p) && isDentro(p.data, periodo.inicio, periodo.fim))
        .sort((a, b) => b.data.localeCompare(a.data)),
    [pedidos, periodo],
  );
  // Perdidos que não entram no P&L (não geraram custo) — como no BlueSales.
  const semCustoLista = useMemo(
    () =>
      pedidosAtivos(pedidos)
        .filter((p) => statusBucket(p.status) === 'frustrado' && !ehCancelado(p) && perdaSemCusto(p) && isDentro(p.data, periodo.inicio, periodo.fim))
        .sort((a, b) => b.data.localeCompare(a.data)),
    [pedidos, periodo],
  );

  const totalPedidos = frustrados.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const totalPerda = frustrados.reduce((s, p) => s + perdaRealDePedido(p), 0);

  // Quantos por motivo — os seis sempre à vista, mesmo zerados.
  const porMotivo = MOTIVOS.map((m) => ({ ...m, qtd: frustrados.filter((p) => motivoFrustracao(p) === m.id).length })).filter(
    (m) => (m.id !== 'outros' && m.id !== 'perda_cobranca') || m.qtd > 0,
  );
  const rotuloMotivo = Object.fromEntries(MOTIVOS.map((m) => [m.id, m.rotulo]));
  const dosCorreios = frustrados.filter((p) => p.passou_correios).length;

  function abrir(p: Pedido) {
    setEditando(p.id);
    setRascunho(reaisToCents(perdaRealDePedido(p)));
  }

  function salvar(id: string) {
    definirPerdaPedido(id, rascunho / 100);
    setEditando(null);
  }

  return (
    <div className="flex flex-col gap-5 w-full">
      <div>
        <h1 className="text-numero lg:text-destaque font-semibold text-tx tracking-tight">Frustrados</h1>
        <p className="text-corpo text-dim mt-0.5">
          Quanto os pedidos não pagos realmente custaram — o frete e o produto que não voltou, não o valor da venda
        </p>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-3 gap-2 lg:gap-4">
        <div className="bg-card border border-line rounded-xl px-3 lg:px-4 py-3 lg:py-4">
          <div className="text-legenda lg:text-legenda text-dim font-medium mb-1 leading-tight">Pedidos frustrados</div>
          <div className="mono text-titulo lg:text-numero font-semibold text-yel">{frustrados.length}</div>
          <div className="text-legenda lg:text-legenda text-dim2 mt-1">no período</div>
        </div>
        <div className="bg-card border border-line rounded-xl px-3 lg:px-4 py-3 lg:py-4">
          <div className="text-legenda lg:text-legenda text-dim font-medium mb-1 leading-tight">Receita frustrada</div>
          <div className="mono text-titulo lg:text-numero font-semibold text-dim truncate">{formatBRL(reaisToCents(totalPedidos))}</div>
          <div className="text-legenda lg:text-legenda text-dim2 mt-1">não entrou</div>
        </div>
        <div className="bg-card border border-red/40 rounded-xl px-3 lg:px-4 py-3 lg:py-4">
          <div className="text-legenda lg:text-legenda text-dim font-medium mb-1 leading-tight">Custo real de frustração</div>
          <div className="mono text-titulo lg:text-numero font-semibold text-red truncate">{formatBRL(reaisToCents(totalPerda))}</div>
          <div className="text-legenda lg:text-legenda text-dim2 mt-1">saiu do caixa · desconta do lucro</div>
        </div>
      </div>

      {/* Por motivo — as mesmas etapas do BlueSales */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 -mb-3">
        {porMotivo.map((m) => (
          <div
            key={m.id}
            className={`rounded-xl border px-3 py-3 ${m.qtd > 0 ? 'border-red/40 bg-red/10' : 'border-line bg-card opacity-60'}`}
          >
            <div className="text-legenda text-dim leading-tight">{m.rotulo}</div>
            <div className={`mono text-numero font-semibold leading-tight mt-0.5 ${m.qtd > 0 ? 'text-red' : 'text-dim2'}`}>{m.qtd}</div>
            <div className="text-legenda text-dim2 leading-snug">{m.nota}</div>
          </div>
        ))}
      </div>
      <div className="text-legenda text-dim px-1">
        Desses, <b className="text-tx">{dosCorreios}</b> {dosCorreios === 1 ? 'veio' : 'vieram'} da retirada nos Correios
        (a cliente não buscou) — já contados acima.
      </div>

      <Panel title="Pedidos frustrados no período" hint="clique no lápis para ajustar a perda">
        <div className="overflow-x-auto">
          <table className="w-full text-corpo min-w-[860px]">
            <thead>
              <tr className="text-dim2 text-legenda uppercase tracking-wide">
                <th className="text-left font-semibold px-3 lg:px-5 py-3">Pedido</th>
                <th className="text-left font-semibold px-3 lg:px-5 py-3">Cliente / pedido</th>
                <th className="text-left font-semibold px-3 lg:px-5 py-3">Motivo</th>
                <th className="text-left font-semibold px-3 lg:px-5 py-3">Plano</th>
                <th className="text-right font-semibold px-3 lg:px-5 py-3">Valor do pedido</th>
                <th className="text-right font-semibold px-3 lg:px-5 py-3">Perda real</th>
                <th className="text-right font-semibold px-3 lg:px-5 py-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {frustrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-dim2">
                    Nenhum pedido frustrado neste período. 🎉
                  </td>
                </tr>
              ) : (
                frustrados.map((p) => {
                  const perda = perdaRealDePedido(p);
                  const ajustado = p.perda_real != null;
                  const semCusto = ajustado && Number(p.perda_real) === 0;
                  const emEdicao = editando === p.id;
                  return (
                    <tr key={p.id} className="border-t border-line hover:bg-hover">
                      <td className="px-3 lg:px-5 py-4 lg:py-4 text-tx font-medium whitespace-nowrap">
                        {diaMes(p.data)}
                        {dataFrustracao(p) !== p.data && (
                          <div className="text-legenda mono text-dim2 font-normal">baixa {diaMes(dataFrustracao(p))}</div>
                        )}
                      </td>
                      <td className="px-3 lg:px-5 py-4 lg:py-4">
                        <div className="text-tx text-legenda truncate max-w-[220px]">{p.cliente ?? '—'}</div>
                        <div className="text-legenda mono text-dim2">
                          {p.internal_id != null && <b className="text-dim">#{p.internal_id} · </b>}
                          {p.id}
                        </div>
                      </td>
                      <td className="px-3 lg:px-5 py-4 lg:py-4">
                        <span className="text-legenda border rounded-full px-2 py-0.5 whitespace-nowrap text-red border-red/40 bg-red/10">
                          {rotuloMotivo[motivoFrustracao(p)]}
                        </span>
                        {p.passou_correios && <div className="text-legenda text-dim2 mt-1">dos Correios</div>}
                      </td>
                      <td className="px-3 lg:px-5 py-4 lg:py-4 text-dim">{planoCurto(p.produto_plano)}</td>
                      <td className="px-3 lg:px-5 py-4 lg:py-4 text-right text-dim mono">{formatBRL(reaisToCents(Number(p.valor) || 0))}</td>
                      <td className="px-3 lg:px-5 py-4 lg:py-4 text-right">
                        {emEdicao ? (
                          <div className="w-[140px] ml-auto">
                            <MoneyInput cents={rascunho} onChange={setRascunho} autoFocus />
                          </div>
                        ) : (
                          <div>
                            <span className={`mono font-semibold ${semCusto ? 'text-dim' : ajustado ? 'text-yel' : 'text-red'}`}>
                              {formatBRL(reaisToCents(perda))}
                            </span>
                            <div className="text-legenda text-dim2 mt-0.5">
                              {semCusto
                                ? 'sem custo — não saiu ou a cliente pagou o frete'
                                : ajustado
                                  ? 'ajustado por você'
                                  : regraDaPerda(p, perda)}
                            </div>
                            {/* As mesmas etiquetas do BlueSales: "Cancelado c/ Custo"
                                (a cliente não pagou o frete) e "s/ Custo" (não saiu,
                                ou a cliente pagou ida e volta → perda zero). */}
                            <div className="inline-flex mt-2 rounded-full border border-line2 overflow-hidden text-legenda">
                              <button
                                onClick={() => definirPerdaPedido(p.id, null)}
                                title="Cancelado com custo: a cliente não pagou o frete"
                                className={`px-2 py-0.5 ${!ajustado ? 'bg-red/10 text-red font-semibold' : 'text-dim2 hover:text-tx'}`}
                              >
                                c/ custo
                              </button>
                              <button
                                onClick={() => definirPerdaPedido(p.id, 0)}
                                title="Cancelado sem custo: não saiu, ou a cliente pagou o frete de ida e volta"
                                className={`px-2 py-0.5 border-l border-line2 ${semCusto ? 'bg-hover text-tx font-semibold' : 'text-dim2 hover:text-tx'}`}
                              >
                                s/ custo
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 lg:px-5 py-4 lg:py-4 text-right whitespace-nowrap">
                        {emEdicao ? (
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => salvar(p.id)}
                              title="Salvar"
                              className="grid place-items-center w-8 h-8 rounded-lg text-grn hover:bg-grn/10"
                            >
                              <Check size={15} />
                            </button>
                            <button
                              onClick={() => setEditando(null)}
                              title="Cancelar"
                              className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover"
                            >
                              <X size={15} />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => abrir(p)}
                              title="Ajustar a perda deste pedido"
                              className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover"
                            >
                              <Pencil size={14} />
                            </button>
                            {ajustado && (
                              <button
                                onClick={() => definirPerdaPedido(p.id, null)}
                                title="Voltar ao cálculo automático"
                                className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-gold hover:bg-gold/10"
                              >
                                <RotateCcw size={14} />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {semCustoLista.length > 0 && (
        <Panel title="Não entram no P&L" hint="não geraram custo — como no BlueSales">
          <div>
            {semCustoLista.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 lg:px-5 py-3 border-t border-line first:border-t-0">
                <span className="text-tx font-medium w-[46px]">{diaMes(p.data)}</span>
                <div className="min-w-0 flex-1 basis-[200px]">
                  <div className="text-tx text-legenda truncate">{p.cliente ?? '—'}</div>
                  <div className="text-legenda mono text-dim2">#{p.internal_id ?? '—'} · {rotuloMotivo[motivoFrustracao(p)]}</div>
                </div>
                <span className="text-legenda text-dim2">
                  {p.perda_real != null
                    ? 'marcado s/ custo'
                    : /recus/i.test(p.status ?? '')
                      ? 'recusado'
                      : 'não saiu para entrega'}
                </span>
                <span className="mono text-legenda text-dim w-[84px] text-right">{formatBRL(reaisToCents(Number(p.valor) || 0))}</span>
                <button
                  onClick={() => definirPerdaPedido(p.id, freteDoPedido(p))}
                  title="Teve custo: entra no P&L perdendo o frete"
                  className="text-legenda font-semibold rounded-full border border-line2 px-3 py-1 text-dim hover:text-tx"
                >
                  c/ custo (frete)
                </button>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="flex items-start gap-3 rounded-xl border border-line2 bg-card2 px-4 py-3">
        <TriangleAlert size={16} className="text-yel shrink-0 mt-0.5" />
        <p className="m-0 text-legenda text-dim leading-relaxed">
          As regras de custo são as do BlueSales: <b className="text-dim">frete + produto</b> quando a mercadoria não volta
          (roubo, perdido, apreendido, perda de cobrança); <b className="text-dim">só o frete</b> no devolvido, voltando,
          aguardando devolução e frustrado antigo já postado; <b className="text-dim">frete de ida e de volta</b>{' '}
          no devolvido reverso. Frustrado antigo que não saiu para entrega (a etiqueta de rastreio sozinha não conta) e recusado{' '}
          <b className="text-dim">não entram</b>. O total daqui é o <b className="text-dim">“Custo real de frustração”</b>{' '}
          que a Demonstração de Resultados desconta do lucro — no <b className="text-dim">mês em que o pedido foi feito</b>,
          mesmo que a baixa venha depois. <b className="text-dim">Cancelado não é frustração</b>: tem card próprio na
          Demonstração.
        </p>
      </div>
    </div>
  );
}

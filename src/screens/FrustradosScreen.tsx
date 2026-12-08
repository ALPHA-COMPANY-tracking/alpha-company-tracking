import { useMemo, useState } from 'react';
import { Check, Pencil, RotateCcw, X } from 'lucide-react';
import type { Pedido, Periodo } from '@/types';
import { formatBRL, reaisToCents } from '@/lib/money';
import { formatPeriodo, isDentro } from '@/lib/dates';
import { dataFrustracao, ehCancelado, ehFrustracao, pedidosAtivos, statusBucket } from '@/lib/pedidos';
import { MOTIVOS, motivoFrustracao } from '@/lib/indicadores';
import { custoProdutoDoPlano, freteDoPedido, perdaRealDePedido, perdaSemCusto } from '@/lib/custosConfig';
import { useData } from '@/store/DataProvider';
import { Button, ComoCalculamos, Faixa, PageTitle, Panel, Stat, TD, TH, Vazio } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';

/** Célula de tabela: a primeira e a última coluna ficam na margem do bloco. */
const CEL = 'px-3 first:pl-4 lg:first:pl-5 last:pr-4 lg:last:pr-5';

/** Botão só com ícone, dentro da linha da tabela. */
const BOTAO_ICONE = 'grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors';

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

/** Por que a perda é essa (as regras do BlueSales). */
function regraDaPerda(p: Pedido, perda: number): string {
  const frete = freteDoPedido(p);
  if (perda === 2 * frete) return 'Frete de ida e de volta (devolvido reverso)';
  if (perda === frete) {
    return motivoFrustracao(p) === 'frustrado' ? 'Só o frete (frustrado antigo)' : 'Só o frete, o produto volta';
  }
  return `Produto ${formatBRL(reaisToCents(custoProdutoDoPlano(p.produto_plano)))} + frete ${formatBRL(reaisToCents(frete))}`;
}

/**
 * "Com custo" / "Sem custo": as mesmas etiquetas do BlueSales ("Cancelado
 * c/ Custo" quando a cliente não pagou o frete; "s/ Custo" quando não saiu
 * ou a cliente pagou ida e volta, perda zero). Seleção em tom neutro: a
 * escolha se repete em toda linha e não é o destaque da tela.
 */
function EscolhaCusto({ ajustado, semCusto, onCom, onSem }: { ajustado: boolean; semCusto: boolean; onCom: () => void; onSem: () => void }) {
  const opcao = (ativo: boolean) =>
    `h-7 px-2 rounded-lg text-legenda transition-colors ${ativo ? 'bg-hover text-tx font-semibold' : 'text-dim2 hover:text-tx font-medium'}`;
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-line2 p-0.5">
      <button type="button" onClick={onCom} aria-pressed={!ajustado} title="Com custo: a cliente não pagou o frete" className={opcao(!ajustado)}>
        Com custo
      </button>
      <button
        type="button"
        onClick={onSem}
        aria-pressed={semCusto}
        title="Sem custo: não saiu, ou a cliente pagou o frete de ida e volta"
        className={opcao(semCusto)}
      >
        Sem custo
      </button>
    </span>
  );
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
  // Perdidos que não entram no P&L (não geraram custo), como no BlueSales.
  const semCustoLista = useMemo(
    () =>
      pedidosAtivos(pedidos)
        .filter((p) => statusBucket(p.status) === 'frustrado' && !ehCancelado(p) && perdaSemCusto(p) && isDentro(p.data, periodo.inicio, periodo.fim))
        .sort((a, b) => b.data.localeCompare(a.data)),
    [pedidos, periodo],
  );

  const totalPedidos = frustrados.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const totalPerda = frustrados.reduce((s, p) => s + perdaRealDePedido(p), 0);

  // Quantos por motivo: os seis sempre à vista, mesmo zerados.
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
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Frustrados" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      {/* Vermelho só na perda, e só quando houve perda. */}
      <Faixa cols="grid-cols-1 sm:grid-cols-3">
        <Stat
          label="Pedidos frustrados"
          value={frustrados.length}
          sub={dosCorreios > 0 ? `${dosCorreios} da retirada nos Correios` : undefined}
        />
        <Stat label="Receita frustrada" value={formatBRL(reaisToCents(totalPedidos))} sub="Não entrou no caixa" />
        <Stat
          label="Custo real de frustração"
          value={formatBRL(reaisToCents(totalPerda))}
          tom={totalPerda > 0 ? 'ruim' : 'neutro'}
          sub="Desconta do lucro"
        />
      </Faixa>

      {/* Por motivo: as mesmas etapas do BlueSales, em contagem neutra. */}
      <Panel title="Por motivo">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 -ml-px -mt-px">
          {porMotivo.map((m) => (
            <Stat key={m.id} label={m.rotulo} value={m.qtd > 0 ? m.qtd : <span className="text-dim2">0</span>} />
          ))}
        </div>
      </Panel>

      <Panel
        title="Pedidos frustrados no período"
        info={
          <>
            <p className="m-0">
              O lápis ajusta a perda de um pedido e a seta volta ao cálculo automático.
            </p>
            <p className="m-0">
              Com custo: a cliente não pagou o frete, e a perda segue as regras abaixo. Sem custo: o pedido não saiu, ou a
              cliente pagou o frete de ida e volta; a perda fica zero.
            </p>
          </>
        }
      >
        <div className="relative overflow-x-auto">
          <table className="w-full whitespace-nowrap">
            <thead>
              <tr className="border-b border-line">
                <th className={`${TH} ${CEL}`}>Pedido</th>
                <th className={`${TH} ${CEL}`}>Cliente</th>
                <th className={`${TH} ${CEL}`}>Motivo</th>
                <th className={`${TH} ${CEL}`}>Plano</th>
                <th className={`${TH} ${CEL} text-right`}>Valor do pedido</th>
                <th className={`${TH} ${CEL} text-right`}>Perda real</th>
                <th className={`${TH} ${CEL}`}>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {frustrados.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <Vazio>Nenhum pedido frustrado neste período.</Vazio>
                  </td>
                </tr>
              ) : (
                frustrados.map((p) => {
                  const perda = perdaRealDePedido(p);
                  const ajustado = p.perda_real != null;
                  const semCusto = ajustado && Number(p.perda_real) === 0;
                  const emEdicao = editando === p.id;
                  return (
                    <tr key={p.id} className="align-top hover:bg-hover transition-colors">
                      <td className={`${TD} ${CEL}`}>
                        <div className="mono">{diaMes(p.data)}</div>
                        {dataFrustracao(p) !== p.data && (
                          <div className="mono text-legenda text-dim2">Baixa {diaMes(dataFrustracao(p))}</div>
                        )}
                      </td>
                      <td className={`${TD} ${CEL}`}>
                        <div className="truncate max-w-56">{p.cliente ?? '—'}</div>
                        <div className="mono text-legenda text-dim2">
                          {p.internal_id != null && `#${p.internal_id} · `}
                          {p.id}
                        </div>
                      </td>
                      <td className={`${TD} ${CEL} text-tx2`}>
                        <div>{rotuloMotivo[motivoFrustracao(p)]}</div>
                        {p.passou_correios && <div className="text-legenda text-dim2">Retirada nos Correios</div>}
                      </td>
                      <td className={`${TD} ${CEL} text-tx2`}>{planoCurto(p.produto_plano)}</td>
                      <td className={`${TD} ${CEL} mono text-right text-tx2`}>{formatBRL(reaisToCents(Number(p.valor) || 0))}</td>
                      <td className={`${TD} ${CEL} text-right`}>
                        {emEdicao ? (
                          <div className="w-36 ml-auto">
                            <MoneyInput cents={rascunho} onChange={setRascunho} autoFocus compacto ariaLabel="Perda real do pedido" />
                          </div>
                        ) : (
                          <>
                            <div className={`mono font-semibold ${perda > 0 ? 'text-red' : 'text-dim'}`}>
                              {formatBRL(reaisToCents(perda))}
                            </div>
                            <div className="text-legenda text-dim2">
                              {semCusto
                                ? 'Sem custo: não saiu ou a cliente pagou o frete'
                                : ajustado
                                  ? 'Ajustado à mão'
                                  : regraDaPerda(p, perda)}
                            </div>
                          </>
                        )}
                      </td>
                      <td className={`${TD} ${CEL} text-right`}>
                        {emEdicao ? (
                          <div className="inline-flex gap-1">
                            <button type="button" onClick={() => salvar(p.id)} title="Salvar" aria-label="Salvar" className={BOTAO_ICONE}>
                              <Check size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditando(null)}
                              title="Cancelar"
                              aria-label="Cancelar"
                              className={BOTAO_ICONE}
                            >
                              <X size={15} />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <EscolhaCusto
                              ajustado={ajustado}
                              semCusto={semCusto}
                              onCom={() => definirPerdaPedido(p.id, null)}
                              onSem={() => definirPerdaPedido(p.id, 0)}
                            />
                            <button
                              type="button"
                              onClick={() => abrir(p)}
                              title="Ajustar a perda deste pedido"
                              aria-label="Ajustar a perda deste pedido"
                              className={BOTAO_ICONE}
                            >
                              <Pencil size={14} />
                            </button>
                            {ajustado && (
                              <button
                                type="button"
                                onClick={() => definirPerdaPedido(p.id, null)}
                                title="Voltar ao cálculo automático"
                                aria-label="Voltar ao cálculo automático"
                                className={BOTAO_ICONE}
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
        <Panel title="Não entram no P&L" hint="Não geraram custo">
          <div className="relative overflow-x-auto">
            <table className="w-full whitespace-nowrap">
              <thead>
                <tr className="border-b border-line">
                  <th className={`${TH} ${CEL}`}>Pedido</th>
                  <th className={`${TH} ${CEL}`}>Cliente</th>
                  <th className={`${TH} ${CEL}`}>Motivo</th>
                  <th className={`${TH} ${CEL}`}>Por que não entra</th>
                  <th className={`${TH} ${CEL} text-right`}>Valor do pedido</th>
                  <th className={`${TH} ${CEL}`}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {semCustoLista.map((p) => (
                  <tr key={p.id} className="hover:bg-hover transition-colors">
                    <td className={`${TD} ${CEL} mono`}>{diaMes(p.data)}</td>
                    <td className={`${TD} ${CEL}`}>
                      <div className="truncate max-w-56">{p.cliente ?? '—'}</div>
                      <div className="mono text-legenda text-dim2">#{p.internal_id ?? '—'}</div>
                    </td>
                    <td className={`${TD} ${CEL} text-tx2`}>{rotuloMotivo[motivoFrustracao(p)]}</td>
                    <td className={`${TD} ${CEL} text-dim`}>
                      {p.perda_real != null
                        ? 'Marcado sem custo'
                        : /recus/i.test(p.status ?? '')
                          ? 'Recusado'
                          : 'Não saiu para entrega'}
                    </td>
                    <td className={`${TD} ${CEL} mono text-right text-tx2`}>{formatBRL(reaisToCents(Number(p.valor) || 0))}</td>
                    <td className={`${TD} ${CEL} text-right`}>
                      <Button
                        pequeno
                        onClick={() => definirPerdaPedido(p.id, freteDoPedido(p))}
                        title="Teve custo: entra no P&L perdendo o frete"
                      >
                        Com custo (frete)
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* As regras de custo são as do BlueSales (custosConfig.perdaRealDePedido). */}
      <ComoCalculamos>
        <p className="m-0">
          O custo real é o que os pedidos não pagos custaram de verdade: o frete e o produto que não voltou, não o valor da
          venda.
        </p>
        <p className="m-0">
          Frete e produto quando a mercadoria não volta (roubo, perdido, apreendido, perda de cobrança). Só o frete no
          devolvido, voltando, aguardando devolução e frustrado antigo já postado. Frete de ida e de volta no devolvido
          reverso.
        </p>
        <p className="m-0">
          Não entram: frustrado antigo que não saiu para entrega (a etiqueta de rastreio sozinha não conta) e recusado.
        </p>
        <p className="m-0">
          O total é o Custo real de frustração que a Demonstração de resultados desconta do lucro, no mês em que o pedido foi
          feito, mesmo que a baixa venha depois. Cancelado não é frustração: tem card próprio na Demonstração.
        </p>
      </ComoCalculamos>
    </div>
  );
}

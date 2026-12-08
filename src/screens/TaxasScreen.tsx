import { useMemo, useState } from 'react';
import { Check, Pencil, RotateCcw, X } from 'lucide-react';
import type { AfterpayDaily, Periodo } from '@/types';
import { formatBRL, reaisToCents } from '@/lib/money';
import { diasDaTabelaDeTaxas, pagamentosPorDia, type TaxaDoDia } from '@/lib/taxas';
import { ehBoleto, TAXA_BOLETO } from '@/lib/custosConfig';
import { formatPeriodo, hojeIso } from '@/lib/dates';
import { useData } from '@/store/DataProvider';
import { ComoCalculamos, Faixa, PageTitle, Panel, Stat, TD, TH, Vazio } from '@/components/ui';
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

/** 'YYYY-MM-DD' → 'seg', 'ter'… — ajuda a achar o dia na lista do mês. */
function diaDaSemana(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/**
 * De onde veio a taxa do dia, em poucas palavras (coluna Origem). Antes era
 * um raio verde + "veio do BlueSales" repetido em cada um dos 30 dias.
 */
function origem(l: TaxaDoDia): string {
  if (l.fonte === 'pagamento') {
    // Só mostra a conta quando nem todo pagamento do dia trouxe a taxa.
    return l.qtd_com_taxa < l.qtd_pagamentos ? `BlueSales · ${l.qtd_com_taxa} de ${l.qtd_pagamentos}` : 'BlueSales';
  }
  if (l.fonte === 'regra') {
    return l.qtd_com_taxa === 0 ? 'Automática · sem boleto' : `Automática · ${l.qtd_com_taxa} boleto${l.qtd_com_taxa === 1 ? '' : 's'}`;
  }
  if (l.fonte === 'dia') return 'Lançada à mão';
  return '—';
}

function zeroDaily(data: string): AfterpayDaily {
  return {
    data,
    receita_aprovada: 0, qtd_pagamentos: 0, taxas_plataforma: 0, custo_produtos: 0,
    frete: 0, comissoes_vendedor: 0, comissoes_cobranca: 0, investimento_ads: 0,
    taxas_investimento: 0, valor_frustrado: 0, qtd_frustrados: 0, valor_agendado: 0,
    qtd_agendados: 0, leads: 0,
  };
}

export function TaxasScreen({ periodo }: { periodo: Periodo }) {
  const { pedidos, dailies, lancarDaily } = useData();
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState(0);

  // Todos os dias (1 ao 30/31 em "Este mês"), como uma planilha do mês.
  const linhas = useMemo(() => diasDaTabelaDeTaxas(pedidos, dailies, periodo), [pedidos, dailies, periodo]);
  const porDia = useMemo(() => pagamentosPorDia(pedidos, periodo), [pedidos, periodo]);
  const hoje = hojeIso();

  const total = linhas.reduce((s, l) => s + l.cents, 0);
  const pagamentos = linhas.reduce((s, l) => s + l.qtd_pagamentos, 0);
  const boletos = [...porDia.values()].flat().filter(ehBoleto).length;
  const taxaBoleto = formatBRL(reaisToCents(TAXA_BOLETO));

  function abrir(data: string, cents: number) {
    setEditando(data);
    setRascunho(cents);
  }

  function salvar(data: string) {
    // Parte do que já existe: gravar do zero apagaria Ads e leads do dia.
    const base = dailies.find((d) => d.data === data) ?? zeroDaily(data);
    // Marca como conferido mesmo quando o valor é R$ 0,00: é resposta,
    // não ausência de resposta. O lançado passa a valer no lugar da regra.
    lancarDaily({ ...base, taxas_plataforma: rascunho / 100, taxa_conferida: true });
    setEditando(null);
  }

  /** Tira o lançamento à mão: o dia volta a ser calculado pelos boletos. */
  function voltarAoAutomatico(data: string) {
    const base = dailies.find((d) => d.data === data) ?? zeroDaily(data);
    lancarDaily({ ...base, taxas_plataforma: 0, taxa_conferida: false });
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Taxas de plataforma" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      {/* Taxa é custo esperado: fica sem vermelho. O total é o destaque dourado da tela. */}
      <Faixa cols="grid-cols-1 sm:grid-cols-3">
        <Stat label="Taxa no período" value={formatBRL(total)} tom="marca" sub="Deduzida da receita" />
        <Stat label="Pagamentos aprovados" value={pagamentos} />
        <Stat label="Boletos pagos" value={boletos} sub={`${taxaBoleto} de taxa cada`} />
      </Faixa>

      <Panel
        title="Taxa por dia"
        info={
          <>
            <p className="m-0">
              Origem: BlueSales quando a taxa veio junto com o pagamento (esse dia não se edita aqui); automática quando é
              calculada pelos boletos pagos no dia; lançada à mão quando foi corrigida no lápis.
            </p>
            <p className="m-0">O lápis corrige a taxa de um dia e a seta volta o dia para o automático.</p>
          </>
        }
      >
        <div className="relative overflow-x-auto">
          <table className="w-full whitespace-nowrap">
            <thead>
              <tr className="border-b border-line">
                <th className={`${TH} ${CEL}`}>Data</th>
                <th className={`${TH} ${CEL} text-right`}>Pagamentos</th>
                <th className={`${TH} ${CEL} text-right`}>Receita do dia</th>
                <th className={`${TH} ${CEL} text-right`}>Taxa</th>
                <th className={`${TH} ${CEL}`}>Origem</th>
                <th className={`${TH} ${CEL}`}>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {linhas.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <Vazio>Nenhum pagamento aprovado neste período.</Vazio>
                  </td>
                </tr>
              ) : (
                linhas.map((l) => {
                  const receita = (porDia.get(l.data) ?? []).reduce((s, p) => s + (Number(p.valor) || 0), 0);
                  const emEdicao = editando === l.data;
                  // Dia que já veio taxado pelo BlueSales não se edita aqui:
                  // o valor está preso a cada pagamento.
                  const doBlueSales = l.fonte === 'pagamento';
                  const futuro = l.data > hoje;
                  const ehHoje = l.data === hoje;
                  // Lançado à mão num dia com pagamento: dá para voltar à regra.
                  const podeVoltar = l.fonte === 'dia' && l.qtd_pagamentos > 0;
                  return (
                    <tr
                      key={l.data}
                      className={`transition-colors ${futuro ? 'opacity-40' : ''} ${ehHoje ? 'bg-card2' : 'hover:bg-hover'}`}
                    >
                      <td className={`${TD} ${CEL}`}>
                        <span className="mono">{diaMes(l.data)}</span>
                        <span className="ml-2 text-legenda text-dim2">{diaDaSemana(l.data)}</span>
                        {ehHoje && <span className="ml-2 text-legenda font-medium text-tx">Hoje</span>}
                      </td>
                      <td className={`${TD} ${CEL} mono text-right text-tx2`}>{l.qtd_pagamentos}</td>
                      <td className={`${TD} ${CEL} mono text-right text-tx2`}>{formatBRL(reaisToCents(receita))}</td>
                      <td className={`${TD} ${CEL} text-right`}>
                        {emEdicao ? (
                          <div className="w-36 ml-auto">
                            <MoneyInput cents={rascunho} onChange={setRascunho} autoFocus compacto ariaLabel="Taxa do dia" />
                          </div>
                        ) : (
                          <span className={`mono font-medium ${!futuro && l.cents > 0 ? 'text-tx' : 'text-dim2'}`}>
                            {futuro ? '—' : formatBRL(l.cents)}
                          </span>
                        )}
                      </td>
                      <td className={`${TD} ${CEL} text-legenda text-dim`}>{futuro ? 'Ainda não chegou' : origem(l)}</td>
                      <td className={`${TD} ${CEL} text-right`}>
                        {emEdicao ? (
                          <div className="inline-flex gap-1">
                            <button type="button" onClick={() => salvar(l.data)} title="Salvar" aria-label="Salvar" className={BOTAO_ICONE}>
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
                        ) : doBlueSales || futuro ? null : (
                          <div className="inline-flex gap-1">
                            {podeVoltar && (
                              <button
                                type="button"
                                onClick={() => voltarAoAutomatico(l.data)}
                                title={`Voltar ao automático (${taxaBoleto} por boleto)`}
                                aria-label="Voltar ao automático"
                                className={BOTAO_ICONE}
                              >
                                <RotateCcw size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => abrir(l.data, l.cents)}
                              title="Corrigir a taxa deste dia"
                              aria-label="Corrigir a taxa deste dia"
                              className={BOTAO_ICONE}
                            >
                              <Pencil size={14} />
                            </button>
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

      <ComoCalculamos>
        <p className="m-0">
          O BlueSales cobra {taxaBoleto} por pagamento no boleto; pix e cartão não pagam. Quando o pagamento não traz a taxa,
          ela é calculada pelos boletos pagos em cada dia. Se o valor de um dia estiver diferente, corrija no lápis.
        </p>
        <p className="m-0">
          Na linha Comissões dos vendedores da Demonstração de resultados, cada vendedor desconta a taxa dos boletos das
          próprias vendas. Na comissão que o vendedor recebe, nada é descontado.
        </p>
      </ComoCalculamos>
    </div>
  );
}

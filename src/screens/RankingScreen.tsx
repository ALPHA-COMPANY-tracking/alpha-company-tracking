import { useMemo } from 'react';
import type { Periodo } from '@/types';
import { formatBRL, formatBRLCompact, formatPercent, safeDiv } from '@/lib/money';
import { formatPeriodo } from '@/lib/dates';
import {
  type LinhaRanking,
  type MetricaRanking,
  chaveVendedor,
  comparativoPorPeriodo,
  deFora,
  ordenar,
  rankingVendedores,
  temMovimento,
  valorDaMetrica,
} from '@/lib/ranking';
import { useData } from '@/store/DataProvider';
import { MARGEM, PageTitle, Panel, TD, TH, Vazio } from '@/components/ui';
import { BarsVertical } from '@/components/viz/BarsVertical';

// Margem das colunas: a primeira e a última alinham com o título do bloco.
const PRIMEIRA = 'pl-4 lg:pl-5 pr-3';
const MEIO = 'px-3';
const ULTIMA = 'pl-3 pr-4 lg:pr-5';
/** Classe da coluna `i` de `n` colunas depois da primeira. */
const coluna = (i: number, n: number) => (i === n - 1 ? ULTIMA : MEIO);

/** Como cada métrica é escrita. */
function formatar(valor: number, metrica: MetricaRanking): string {
  return metrica === 'qtd_agendados' ? String(valor) : formatBRL(valor);
}

/**
 * Um ranking fechado: a lista ordenada por uma métrica, com a barra
 * mostrando a distância de cada um para o líder. Os quatro aparecem lado a
 * lado — trocar de aba escondia boa parte da resposta. O líder tem o "1º"
 * e a barra em dourado; os valores ficam na cor do texto (lucro negativo
 * em vermelho).
 */
function BlocoRanking({
  titulo,
  hint,
  metrica,
  linhas,
}: {
  titulo: string;
  hint: string;
  metrica: MetricaRanking;
  linhas: LinhaRanking[];
}) {
  const ordenadas = ordenar(linhas, metrica);
  const total = ordenadas.reduce((s, l) => s + valorDaMetrica(l, metrica), 0);
  const lider = valorDaMetrica(ordenadas[0] ?? ({} as LinhaRanking), metrica) || 0;
  // Todos os que tiveram movimento no período aparecem nos blocos, mesmo
  // zerados num deles: as linhas ficam alinhadas e dá para comparar na
  // horizontal. Zerado em "Aprovado" é informação, não ausência dela.
  const visiveis = ordenadas.filter(temMovimento);
  const ehLucro = metrica === 'lucro';

  return (
    <Panel title={titulo} hint={hint}>
      {visiveis.length === 0 ? (
        <Vazio>Nada neste período.</Vazio>
      ) : (
        <div className={`${MARGEM} py-4 flex flex-col gap-3`}>
          {visiveis.map((l, i) => {
            const v = valorDaMetrica(l, metrica);
            const zerado = v === 0;
            const negativo = v < 0;
            const primeiro = i === 0 && !zerado && !negativo;
            // Lucro: o "%" é a margem (lucro ÷ aprovado dele); nos outros,
            // a fatia de cada um no total.
            const pct = ehLucro ? l.margem_lucro : safeDiv(v, total);
            return (
              <div key={l.nome}>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <span className="flex items-baseline gap-2 min-w-0">
                    <span className={`mono text-legenda w-5 shrink-0 ${primeiro ? 'text-gold2 font-semibold' : 'text-dim2'}`}>
                      {zerado ? '—' : `${i + 1}º`}
                    </span>
                    <span className={`text-corpo truncate ${zerado ? 'text-dim2' : 'text-tx'}`}>{l.nome}</span>
                  </span>
                  <span className="flex items-baseline gap-2 shrink-0">
                    <span
                      className={`mono text-corpo font-semibold whitespace-nowrap ${
                        zerado ? 'text-dim2' : negativo ? 'text-red' : 'text-tx'
                      }`}
                    >
                      {formatar(v, metrica)}
                    </span>
                    {!zerado && pct != null && <span className="mono text-legenda text-dim2">{formatPercent(pct)}</span>}
                  </span>
                </div>
                {/* A barra é relativa ao líder: dá a distância de um bate-olho. */}
                <div className="h-1 rounded-full bg-trilha overflow-hidden">
                  <div
                    className={`h-full rounded-full ${i === 0 ? 'bg-gold' : 'bg-dim2'}`}
                    style={{ width: `${v <= 0 || lider <= 0 ? 0 : Math.max(3, (v / lider) * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

/** As linhas da conta do lucro, na ordem da Demonstração de Resultados. */
const PARTES_DO_LUCRO: { rotulo: string; valor: (l: LinhaRanking) => number }[] = [
  { rotulo: 'Recebido (valor cheio)', valor: (l) => l.aprovado },
  { rotulo: 'Taxa de plataforma', valor: (l) => -l.custos.taxas },
  { rotulo: 'Produto', valor: (l) => -l.custos.produto },
  { rotulo: 'Frete', valor: (l) => -l.custos.frete },
  { rotulo: 'Comissão (após a taxa)', valor: (l) => -l.custos.comissao },
  { rotulo: 'Cobrança (1%)', valor: (l) => -l.custos.cobranca },
  { rotulo: 'Parte no anúncio', valor: (l) => -l.custos.anuncio },
];

/** De onde sai o lucro de cada vendedor — a conta inteira à vista. */
function ComoSaiOLucro({ linhas }: { linhas: LinhaRanking[] }) {
  // Os mesmos que dividem o anúncio (temMovimento): a soma à vista fecha.
  const com = ordenar(linhas, 'lucro').filter(temMovimento);
  if (com.length === 0) return null;
  const anuncio = com.reduce((s, l) => s + l.custos.anuncio, 0);
  const dividem = com.length;

  return (
    <details className="border-t border-line">
      <summary className={`${MARGEM} py-3 cursor-pointer select-none text-corpo text-dim hover:text-tx`}>
        Como sai o lucro de cada um
      </summary>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className={`${TH} ${PRIMEIRA}`} />
              {com.map((l, i) => (
                <th key={l.nome} className={`${TH} ${coluna(i, com.length)} text-right`}>
                  {l.nome}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PARTES_DO_LUCRO.map((parte) => (
              <tr key={parte.rotulo} className="border-t border-line">
                <td className={`${TD} ${PRIMEIRA} text-dim whitespace-nowrap`}>{parte.rotulo}</td>
                {com.map((l, i) => {
                  const v = parte.valor(l);
                  return (
                    <td
                      key={l.nome}
                      className={`${TD} ${coluna(i, com.length)} text-right mono whitespace-nowrap ${
                        v === 0 ? 'text-dim2' : v < 0 ? 'text-tx2' : 'text-tx'
                      }`}
                    >
                      {v === 0 ? '—' : formatBRL(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-t border-line2">
              <td className={`${TD} ${PRIMEIRA} font-semibold`}>Lucro</td>
              {com.map((l, i) => (
                <td
                  key={l.nome}
                  className={`${TD} ${coluna(i, com.length)} text-right mono font-semibold whitespace-nowrap ${
                    l.lucro < 0 ? 'text-red' : 'text-tx'
                  }`}
                >
                  {formatBRL(l.lucro)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className={`${MARGEM} py-4 border-t border-line text-legenda text-dim leading-relaxed space-y-2`}>
        <p className="m-0">
          O lucro de cada um é o que entrou dos pagamentos dele, pelo valor cheio da venda (o juro do cartão é da empresa),
          menos taxa, produto, frete, comissão e cobrança desses pedidos, e menos a parte dele no anúncio: o anúncio do período
          ({formatBRL(anuncio)}) dividido igual entre os {dividem} vendedor{dividem === 1 ? '' : 'es'} que tiveram movimento.
        </p>
        <p className="m-0">
          A comissão desta conta é sobre o que sobra depois da taxa de plataforma (a linha da Demonstração de resultados); a
          coluna Comissão acima é o valor cheio que o vendedor recebe. Custos variáveis e frustração ficam fora (a frustração
          está na coluna Frustrados e na Demonstração de resultados). Venda que a planilha de pagamentos dá a outro vendedor
          conta para ele.
        </p>
        <p className="m-0">
          Diferenças para o BlueSales, as mesmas da Demonstração de resultados: aqui a cobrança é 1% de tudo que entra (lá é
          menos), e o recebido é o valor da venda, sem os juros e a taxa do cartão que o BlueSales soma e desconta.
        </p>
      </div>
    </details>
  );
}

export function RankingScreen({ periodo }: { periodo: Periodo }) {
  const { pedidos, dailies } = useData();

  const linhas = useMemo(() => rankingVendedores(pedidos, dailies, periodo), [pedidos, dailies, periodo]);
  const foraDaDisputa = useMemo(() => deFora(pedidos, dailies, periodo), [pedidos, dailies, periodo]);
  // O comparativo entre janelas é por agendamentos, como o Ranking do
  // BlueSales ("classificado por agendamentos").
  const colunas = useMemo(() => comparativoPorPeriodo(pedidos, dailies, 'qtd_agendados'), [pedidos, dailies]);

  const vendeu = linhas.filter(temMovimento);
  const totalAgendamentos = linhas.reduce((s, l) => s + l.qtd_agendados, 0);
  const totalValor = linhas.reduce((s, l) => s + l.agendado, 0);
  const qtdVendedores = linhas.filter((l) => l.qtd_agendados > 0).length;

  const barrasValor = ordenar(linhas, 'agendado')
    .filter((l) => l.agendado > 0)
    .map((l) => ({ label: l.nome, value: l.agendado, display: formatBRLCompact(l.agendado) }));
  const barrasQtd = ordenar(linhas, 'qtd_agendados')
    .filter((l) => l.qtd_agendados > 0)
    .map((l) => ({ label: l.nome, value: l.qtd_agendados, display: String(l.qtd_agendados) }));

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Ranking de vendas" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      {vendeu.length === 0 ? (
        <Panel>
          <Vazio>
            {foraDaDisputa.length > 0
              ? 'Nenhuma venda de quem disputa o ranking neste período; as vendas estão em Fora do ranking, logo abaixo.'
              : 'Nenhuma venda neste período.'}
          </Vazio>
        </Panel>
      ) : (
        <>
          {/* Os quatro rankings, juntos. O total da equipe vai no subtítulo. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4 lg:gap-5">
            <BlocoRanking
              titulo="Agendamentos"
              hint={`${totalAgendamentos} pedidos de ${qtdVendedores} vendedor${qtdVendedores === 1 ? '' : 'es'}`}
              metrica="qtd_agendados"
              linhas={linhas}
            />
            <BlocoRanking titulo="Valor bruto" hint={`${formatBRL(totalValor)} agendados`} metrica="agendado" linhas={linhas} />
            <BlocoRanking titulo="Faturamento aprovado" hint="O que já foi pago" metrica="aprovado" linhas={linhas} />
            <BlocoRanking titulo="Lucro" hint="% sobre o aprovado de cada um" metrica="lucro" linhas={linhas} />
          </div>

          {/* Tabela completa */}
          <Panel
            title="Desempenho no período"
            hint="Em ordem de agendamentos"
            info={
              <>
                <p className="m-0">
                  Agendamentos e valor bruto contam todo pedido que o vendedor fez no período, inclusive o que depois voltou
                  ou foi roubado e o antecipado já pago. Ficam fora o cancelado, o recusado, o que ainda aguarda pagamento e o
                  excluído em Vendas agendadas. Por isso o total pode passar do Faturamento agendado da Demonstração de
                  resultados, que tira o antecipado pago.
                </p>
                <p className="m-0">
                  Aprovado conta pela data em que o cliente pagou. A conversão olha só o que ele agendou no período: de tudo
                  que vendeu, quanto já foi pago.
                </p>
              </>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={`${TH} ${PRIMEIRA}`}>#</th>
                    <th className={`${TH} ${MEIO}`}>Vendedor</th>
                    <th className={`${TH} ${MEIO} text-right`}>Agendamentos</th>
                    <th className={`${TH} ${MEIO} text-right`}>Aprovado</th>
                    <th className={`${TH} ${MEIO} text-right`}>Lucro</th>
                    <th className={`${TH} ${MEIO} text-right`}>Conversão</th>
                    <th className={`${TH} ${MEIO} text-right`}>Ticket médio</th>
                    <th className={`${TH} ${MEIO} text-right`}>Frustrados</th>
                    <th className={`${TH} ${ULTIMA} text-right`}>Comissão</th>
                  </tr>
                </thead>
                <tbody>
                  {ordenar(linhas, 'qtd_agendados').map((l, i) => {
                    const ativo = temMovimento(l);
                    return (
                      <tr key={l.nome} className={`border-t border-line hover:bg-hover ${ativo ? '' : 'opacity-50'}`}>
                        <td className={`${TD} ${PRIMEIRA} mono ${ativo && i === 0 ? 'font-semibold' : 'text-dim2'}`}>
                          {ativo ? `${i + 1}º` : '—'}
                        </td>
                        <td className={`${TD} ${MEIO} whitespace-nowrap`}>
                          <div className="font-medium">{l.nome}</div>
                          <div className="text-legenda mono text-dim2">{formatPercent(l.pct)} de comissão</div>
                        </td>
                        <td className={`${TD} ${MEIO} text-right whitespace-nowrap`}>
                          <div className="mono font-medium">{l.qtd_agendados}</div>
                          <div className="text-legenda mono text-dim2">{formatBRL(l.agendado)}</div>
                        </td>
                        <td className={`${TD} ${MEIO} text-right whitespace-nowrap`}>
                          <div className="mono font-medium">{formatBRL(l.aprovado)}</div>
                          <div className="text-legenda text-dim2">
                            {l.qtd_aprovados} pago{l.qtd_aprovados === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className={`${TD} ${MEIO} text-right whitespace-nowrap`}>
                          {ativo ? (
                            <>
                              <div className={`mono font-medium ${l.lucro < 0 ? 'text-red' : ''}`}>{formatBRL(l.lucro)}</div>
                              <div className="text-legenda mono text-dim2">
                                {l.margem_lucro != null ? formatPercent(l.margem_lucro) : 'Sem aprovado'}
                              </div>
                            </>
                          ) : (
                            <span className="text-dim2">—</span>
                          )}
                        </td>
                        <td className={`${TD} ${MEIO} text-right whitespace-nowrap`}>
                          <div className={`mono ${l.qtd_agendados > 0 ? '' : 'text-dim2'}`}>
                            {l.qtd_agendados > 0 ? formatPercent(l.conversao) : '—'}
                          </div>
                          {l.qtd_agendados > 0 && (
                            <div className="text-legenda text-dim2">
                              {l.qtd_agendados_pagos} de {l.qtd_agendados}
                            </div>
                          )}
                        </td>
                        <td className={`${TD} ${MEIO} text-right mono whitespace-nowrap ${l.qtd_agendados > 0 ? '' : 'text-dim2'}`}>
                          {l.qtd_agendados > 0 ? formatBRL(l.ticket_medio) : '—'}
                        </td>
                        <td className={`${TD} ${MEIO} text-right whitespace-nowrap`}>
                          {l.qtd_frustrados > 0 ? (
                            <>
                              {/* Perda: vermelho só quando há frustrado. */}
                              <div className="mono text-red">{formatBRL(l.frustrado)}</div>
                              <div className="text-legenda text-dim2">
                                {l.qtd_frustrados} pedido{l.qtd_frustrados === 1 ? '' : 's'}
                              </div>
                            </>
                          ) : (
                            <span className="text-dim2">—</span>
                          )}
                        </td>
                        <td className={`${TD} ${ULTIMA} text-right mono whitespace-nowrap`}>{formatBRL(l.comissao)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ComoSaiOLucro linhas={linhas} />
          </Panel>

          {/* Posição em cada período */}
          <Panel title="Posição em cada período" hint="Por agendamentos">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={`${TH} ${PRIMEIRA}`}>Vendedor</th>
                    {colunas.map((c, i) => (
                      <th key={c.label} className={`${TH} ${coluna(i, colunas.length)} text-right`}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ordenar(linhas, 'qtd_agendados').map((l) => {
                    const k = chaveVendedor(l.nome);
                    return (
                      <tr key={l.nome} className="border-t border-line hover:bg-hover">
                        <td className={`${TD} ${PRIMEIRA} font-medium whitespace-nowrap`}>{l.nome}</td>
                        {colunas.map((c, i) => {
                          const pos = c.posicao.get(k);
                          const dele = c.linha.get(k);
                          return (
                            <td key={c.label} className={`${TD} ${coluna(i, colunas.length)} text-right whitespace-nowrap`}>
                              {pos ? (
                                <>
                                  <div className={`mono ${pos === 1 ? 'font-semibold text-tx' : 'font-medium text-tx2'}`}>{pos}º</div>
                                  <div className="text-legenda text-dim">{dele?.qtd_agendados ?? 0} agend.</div>
                                  <div className="text-legenda mono text-dim2">{formatBRL(dele?.agendado ?? 0)}</div>
                                </>
                              ) : (
                                <span className="text-dim2">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Gráficos */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
            <Panel title="Valor bruto por vendedor">
              <BarsVertical data={barrasValor} gradId="rank-valor" />
            </Panel>
            <Panel title="Agendamentos por vendedor">
              <BarsVertical data={barrasQtd} gradId="rank-qtd" />
            </Panel>
          </div>
        </>
      )}

      {/* Quem vende mas não disputa posição (FORA_DO_RANKING): as vendas
          aparecem aqui para nada sumir calado. */}
      {foraDaDisputa.length > 0 && (
        <Panel title="Fora do ranking" hint="As vendas continuam no P&L e nas comissões.">
          <div className="divide-y divide-line">
            {foraDaDisputa.map((l) => (
              <div key={l.nome} className={`${MARGEM} py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1`}>
                <span className="text-corpo text-tx">{l.nome}</span>
                <span className="mono text-corpo text-tx2">
                  {[
                    l.qtd_agendados > 0 &&
                      `${l.qtd_agendados} agendamento${l.qtd_agendados === 1 ? '' : 's'} · ${formatBRL(l.agendado)}`,
                    l.qtd_aprovados > 0 && `${formatBRL(l.aprovado)} aprovado`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

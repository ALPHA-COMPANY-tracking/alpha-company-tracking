import { useMemo } from 'react';
import { BadgeCheck, CalendarClock, Info, ShoppingCart, Trophy, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Periodo } from '@/types';
import { formatBRL, formatBRLCompact, formatPercent, safeDiv } from '@/lib/money';
import { formatDiaMes } from '@/lib/dates';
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
import { Panel } from '@/components/ui';
import { BarsVertical } from '@/components/viz/BarsVertical';
import { HEX, alfa } from '@/lib/cores';

const MEDALHA = ['🥇', '🥈', '🥉'];

/** Como cada métrica é escrita. */
function formatar(valor: number, metrica: MetricaRanking): string {
  return metrica === 'qtd_agendados' ? String(valor) : formatBRL(valor);
}

/**
 * Um ranking fechado: a lista ordenada por uma métrica, com a barra
 * mostrando a fatia de cada um. Os três aparecem lado a lado — trocar de
 * aba escondia dois terços da resposta.
 */
function BlocoRanking({
  titulo,
  hint,
  Icon,
  cor,
  metrica,
  linhas,
}: {
  titulo: string;
  hint: string;
  Icon: LucideIcon;
  cor: string;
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
    <div className="bg-card border border-line rounded-card overflow-hidden">
      <div className="flex items-center gap-2.5 px-4 pt-3.5 pb-3 border-b border-line">
        <span className="w-[26px] h-[26px] rounded-[8px] grid place-items-center shrink-0" style={{ background: alfa(cor, 12), color: cor }}>
          <Icon size={14} strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <div className="text-[13px] font-bold text-tx leading-tight">{titulo}</div>
          <div className="text-[10.5px] text-dim2">{hint}</div>
        </div>
      </div>

      <div className="px-4 py-3 flex flex-col gap-3">
        {visiveis.length === 0 ? (
          <div className="text-[12px] text-dim2 py-3 text-center">Nada neste período.</div>
        ) : (
          visiveis.map((l, i) => {
            const v = valorDaMetrica(l, metrica);
            const zerado = v === 0;
            const negativo = v < 0;
            // Lucro: o "%" é o do BlueSales (lucro ÷ aprovado dele); nos
            // outros, a fatia de cada um no total.
            const pct = ehLucro ? l.margem_lucro : safeDiv(v, total);
            return (
              <div key={l.nome}>
                <div className="flex items-center justify-between gap-2 mb-[5px]">
                  <span className="flex items-center gap-[7px] min-w-0">
                    <span className="text-[13px] leading-none shrink-0 w-[17px] text-center">
                      {zerado ? (
                        <span className="text-dim2 text-[11px]">—</span>
                      ) : i < 3 && !negativo ? (
                        MEDALHA[i]
                      ) : (
                        <span className="text-dim2 text-[11px]">{i + 1}º</span>
                      )}
                    </span>
                    <span
                      className={`text-[12.5px] truncate ${
                        zerado ? 'text-dim2' : i === 0 && !negativo ? 'text-gold font-bold' : 'text-tx2'
                      }`}
                    >
                      {l.nome}
                    </span>
                  </span>
                  <span className="flex items-baseline gap-1.5 shrink-0">
                    <span
                      className={`mono text-[13px] font-bold ${
                        zerado ? 'text-dim2' : negativo ? 'text-red' : i === 0 ? 'text-gold' : 'text-tx'
                      }`}
                    >
                      {formatar(v, metrica)}
                    </span>
                    {!zerado && pct != null && (
                      <span className={`text-[10px] ${negativo ? 'text-red/80' : 'text-dim2'}`}>{formatPercent(pct)}</span>
                    )}
                  </span>
                </div>
                {/* A barra é relativa ao líder: dá a distância de um bate-olho. */}
                <div className="h-[5px] rounded-full bg-trilha overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${v <= 0 || lider <= 0 ? 0 : Math.max(3, (v / lider) * 100)}%`,
                      background: i === 0 ? `linear-gradient(90deg, ${alfa(HEX.ouro, 45)}, ${HEX.ouro})` : alfa(cor, 70),
                    }}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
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
    <details className="border-t border-line/70 px-2 sm:px-3 lg:px-5 py-3">
      <summary className="cursor-pointer text-[12px] text-dim hover:text-tx select-none">
        Como sai o lucro de cada um
      </summary>
      <div className="overflow-x-auto mt-3">
        <table className="w-full text-[12px] min-w-[420px]">
          <thead>
            <tr className="text-dim2 text-[10.5px] uppercase tracking-wide">
              <th className="text-left font-semibold py-1.5 pr-3" />
              {com.map((l) => (
                <th key={l.nome} className="text-right font-semibold py-1.5 px-2 whitespace-nowrap">
                  {l.nome}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PARTES_DO_LUCRO.map((parte) => (
              <tr key={parte.rotulo} className="border-t border-line/50">
                <td className="py-1.5 pr-3 text-dim whitespace-nowrap">{parte.rotulo}</td>
                {com.map((l) => {
                  const v = parte.valor(l);
                  return (
                    <td key={l.nome} className={`py-1.5 px-2 text-right mono ${v < 0 ? 'text-dim' : 'text-tx2'}`}>
                      {v === 0 ? '—' : formatBRL(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-t border-line2">
              <td className="py-2 pr-3 text-tx font-semibold">Lucro</td>
              {com.map((l) => (
                <td key={l.nome} className={`py-2 px-2 text-right mono font-bold ${l.lucro < 0 ? 'text-red' : 'text-grn'}`}>
                  {formatBRL(l.lucro)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="m-0 mt-3 text-[11.5px] text-dim2 leading-relaxed">
        A mesma conta do Ranking do BlueSales: o que entrou dos pagamentos de cada um — pelo{' '}
        <b className="text-dim">valor cheio da venda</b>, nunca o juro do cartão, que é da empresa — menos taxa, produto, frete,
        comissão e cobrança desses pedidos, e menos a parte dele no anúncio — o
        anúncio do período ({formatBRL(anuncio)}) dividido <b className="text-dim">igual</b> entre os {dividem}{' '}
        vendedor{dividem === 1 ? '' : 'es'} que tiveram movimento. A comissão desta conta é sobre o que sobra depois da
        taxa de plataforma (a linha da Demonstração de Resultados); a coluna Comissão acima é o valor cheio que o vendedor
        recebe. Sem custos variáveis e sem a frustração, como lá (a frustração fica na coluna Frustrados e na
        Demonstração de Resultados). O que ainda pode diferir
        do BlueSales são as diferenças que já existem na Demonstração de Resultados: aqui a cobrança é 1% de tudo que entra
        (lá é menos), e o recebido é o valor da venda, sem os juros e a taxa do cartão que o BlueSales soma e desconta. A
        venda que a planilha de pagamentos dá a outro vendedor conta para ele (a planilha manda).
      </p>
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
  const lider = ordenar(linhas, 'qtd_agendados')[0];
  const liderValor = ordenar(linhas, 'agendado')[0];

  const barrasValor = ordenar(linhas, 'agendado')
    .filter((l) => l.agendado > 0)
    .map((l) => ({ label: l.nome, value: l.agendado, display: formatBRLCompact(l.agendado) }));
  const barrasQtd = ordenar(linhas, 'qtd_agendados')
    .filter((l) => l.qtd_agendados > 0)
    .map((l) => ({ label: l.nome, value: l.qtd_agendados, display: String(l.qtd_agendados) }));

  return (
    <div className="flex flex-col gap-4 lg:gap-5 w-full">
      <div>
        <h1 className="text-[21px] lg:text-[26px] font-extrabold text-tx tracking-tight">Ranking de Vendas</h1>
        <p className="text-[13px] text-dim mt-0.5">
          Como cada vendedor está performando — {formatDiaMes(periodo.inicio)} a {formatDiaMes(periodo.fim)}
          {totalAgendamentos > 0 && (
            <>
              {' '}· {qtdVendedores} vendedor{qtdVendedores === 1 ? '' : 'es'} · {totalAgendamentos} agendamento
              {totalAgendamentos === 1 ? '' : 's'} · {formatBRL(totalValor)}
            </>
          )}
        </p>
      </div>

      {vendeu.length === 0 ? (
        <Panel>
          <div className="p-10 text-center">
            <div className="text-[15px] font-semibold text-tx mb-2">
              {foraDaDisputa.length > 0 ? 'Nenhuma venda de quem disputa o ranking neste período' : 'Nenhuma venda neste período'}
            </div>
            <div className="text-[13px] text-dim">
              {foraDaDisputa.length > 0
                ? 'As vendas do período estão logo abaixo, em "Fora do ranking".'
                : 'Escolha outro período no topo para ver o ranking.'}
            </div>
          </div>
        </Panel>
      ) : (
        <>
          {/* Os três rankings, juntos */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 lg:gap-[14px]">
            <BlocoRanking
              titulo="Agendamentos"
              hint="quantidade de pedidos · como no BlueSales"
              Icon={ShoppingCart}
              cor={HEX.ouroPalido}
              metrica="qtd_agendados"
              linhas={linhas}
            />
            <BlocoRanking
              titulo="Valor bruto"
              hint="quanto cada um agendou · como no BlueSales"
              Icon={CalendarClock}
              cor={HEX.ouro}
              metrica="agendado"
              linhas={linhas}
            />
            <BlocoRanking
              titulo="Faturamento Aprovado"
              hint="o que já foi pago"
              Icon={BadgeCheck}
              cor="#34d399"
              metrica="aprovado"
              linhas={linhas}
            />
            <BlocoRanking
              titulo="Lucro"
              hint="% sobre o aprovado dele · como no BlueSales"
              Icon={Wallet}
              cor={HEX.ouro}
              metrica="lucro"
              linhas={linhas}
            />
          </div>

          {/* Tabela completa */}
          <Panel title="Desempenho no período" hint="classificado por agendamentos, como no BlueSales">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] min-w-[340px] lg:min-w-[860px]">
                <thead>
                  <tr className="text-dim2 text-[11px] uppercase tracking-wide">
                    <th className="text-left font-semibold px-2 sm:px-3 lg:px-5 py-3">#</th>
                    <th className="text-left font-semibold px-2 sm:px-3 lg:px-5 py-3">Vendedor</th>
                    <th className="text-right font-semibold px-2 sm:px-3 lg:px-5 py-3">Agendamentos</th>
                    <th className="hidden lg:table-cell text-right font-semibold px-3 lg:px-5 py-3">Aprovado</th>
                    <th className="text-right font-semibold px-2 sm:px-3 lg:px-5 py-3">Lucro</th>
                    <th className="hidden lg:table-cell text-right font-semibold px-3 lg:px-5 py-3">Conversão</th>
                    <th className="hidden lg:table-cell text-right font-semibold px-3 lg:px-5 py-3">Ticket médio</th>
                    <th className="hidden lg:table-cell text-right font-semibold px-3 lg:px-5 py-3">Frustrados</th>
                    <th className="hidden sm:table-cell text-right font-semibold px-3 lg:px-5 py-3">Comissão</th>
                  </tr>
                </thead>
                <tbody>
                  {ordenar(linhas, 'qtd_agendados').map((l, i) => {
                    const ativo = temMovimento(l);
                    return (
                      <tr
                        key={l.nome}
                        className={`border-t border-line/70 hover:bg-white/[0.015] ${ativo ? '' : 'opacity-50'}`}
                      >
                        <td className="px-2 sm:px-3 lg:px-5 py-3.5 lg:py-4 mono text-dim2">
                          {ativo ? (i < 3 ? MEDALHA[i] : `${i + 1}º`) : '—'}
                        </td>
                        <td className="px-2 sm:px-3 lg:px-5 py-3.5 lg:py-4">
                          <div className="text-tx font-medium truncate max-w-[80px] sm:max-w-none">{l.nome}</div>
                          <div className="text-[10px] mono text-dim2 mt-[2px]">{formatPercent(l.pct)} de comissão</div>
                        </td>
                        <td className="px-2 sm:px-3 lg:px-5 py-3.5 lg:py-4 text-right">
                          <div className="mono font-bold text-gold2">{l.qtd_agendados}</div>
                          <div className="text-[10px] mono text-dim2 mt-[2px]">{formatBRL(l.agendado)}</div>
                        </td>
                        <td className="hidden lg:table-cell px-3 lg:px-5 py-3.5 lg:py-4 text-right">
                          <div className="mono font-bold text-grn">{formatBRL(l.aprovado)}</div>
                          <div className="text-[10px] text-dim2 mt-[2px]">
                            {l.qtd_aprovados} pago{l.qtd_aprovados === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="px-2 sm:px-3 lg:px-5 py-3.5 lg:py-4 text-right">
                          {ativo ? (
                            <>
                              <div className={`mono font-bold whitespace-nowrap ${l.lucro < 0 ? 'text-red' : 'text-grn'}`}>
                                {formatBRL(l.lucro)}
                              </div>
                              <div className="text-[10px] mono text-dim2 mt-[2px]">
                                {l.margem_lucro != null ? formatPercent(l.margem_lucro) : 'sem aprovado'}
                              </div>
                            </>
                          ) : (
                            <span className="text-dim2">—</span>
                          )}
                        </td>
                        <td className="hidden lg:table-cell px-3 lg:px-5 py-3.5 lg:py-4 text-right">
                          <span
                            className={`mono ${l.conversao >= 0.5 ? 'text-grn' : l.conversao > 0 ? 'text-yel' : 'text-dim2'}`}
                          >
                            {l.qtd_agendados > 0 ? formatPercent(l.conversao) : '—'}
                          </span>
                          <div className="text-[10px] text-dim2 mt-[2px]">
                            {l.qtd_agendados > 0 ? `${l.qtd_agendados_pagos} de ${l.qtd_agendados}` : ''}
                          </div>
                        </td>
                        <td className="hidden lg:table-cell px-3 lg:px-5 py-3.5 lg:py-4 text-right mono text-dim">
                          {l.qtd_agendados > 0 ? formatBRL(l.ticket_medio) : '—'}
                        </td>
                        <td className="hidden lg:table-cell px-3 lg:px-5 py-3.5 lg:py-4 text-right">
                          {l.qtd_frustrados > 0 ? (
                            <>
                              <div className="mono text-red">{formatBRL(l.frustrado)}</div>
                              <div className="text-[10px] text-dim2 mt-[2px]">
                                {l.qtd_frustrados} pedido{l.qtd_frustrados === 1 ? '' : 's'}
                              </div>
                            </>
                          ) : (
                            <span className="text-dim2">—</span>
                          )}
                        </td>
                        <td className="hidden sm:table-cell px-3 lg:px-5 py-3.5 lg:py-4 text-right mono text-dim">
                          {formatBRL(l.comissao)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ComoSaiOLucro linhas={linhas} />
          </Panel>

          {/* Posição em cada período */}
          <Panel title="Posição em cada período" hint="por agendamentos, como no BlueSales">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] min-w-[520px]">
                <thead>
                  <tr className="text-dim2 text-[11px] uppercase tracking-wide">
                    <th className="text-left font-semibold px-2 sm:px-3 lg:px-5 py-3">Vendedor</th>
                    {colunas.map((c) => (
                      <th key={c.label} className="text-right font-semibold px-2 sm:px-3 lg:px-5 py-3 whitespace-nowrap">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ordenar(linhas, 'qtd_agendados').map((l) => {
                    const k = chaveVendedor(l.nome);
                    return (
                      <tr key={l.nome} className="border-t border-line/70 hover:bg-white/[0.015]">
                        <td className="px-2 sm:px-3 lg:px-5 py-3.5 text-tx font-medium truncate max-w-[110px] sm:max-w-none">
                          {l.nome}
                        </td>
                        {colunas.map((c) => {
                          const pos = c.posicao.get(k);
                          const dele = c.linha.get(k);
                          return (
                            <td key={c.label} className="px-2 sm:px-3 lg:px-5 py-3.5 text-right whitespace-nowrap">
                              {pos ? (
                                <>
                                  <div
                                    className={`mono font-bold ${
                                      pos === 1 ? 'text-gold' : pos === 2 ? 'text-tx2' : 'text-dim'
                                    }`}
                                  >
                                    {pos <= 3 ? MEDALHA[pos - 1] : `${pos}º`}
                                  </div>
                                  <div className="text-[10.5px] text-tx2 mt-[2px]">
                                    {dele?.qtd_agendados ?? 0} agend.
                                  </div>
                                  <div className="text-[10px] mono text-dim2">{formatBRL(dele?.agendado ?? 0)}</div>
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel
              title="Valor bruto por Vendedor"
              hint={`${formatDiaMes(periodo.inicio)} a ${formatDiaMes(periodo.fim)} · R$`}
            >
              <BarsVertical data={barrasValor} gradId="rank-valor" />
            </Panel>
            <Panel title="Agendamentos por Vendedor" hint="quantidade de pedidos">
              <BarsVertical data={barrasQtd} gradId="rank-qtd" />
            </Panel>
          </div>

          {lider && lider.qtd_agendados > 0 && (
            <div className="flex items-start gap-3 rounded-[12px] border border-gold/25 bg-card2 px-4 py-[13px]">
              <Trophy size={16} className="text-gold shrink-0 mt-[2px]" />
              <p className="m-0 text-[12.5px] text-dim leading-relaxed">
                <b className="text-gold">{lider.nome}</b> lidera em agendamentos com{' '}
                <b className="text-tx">{lider.qtd_agendados}</b> —{' '}
                {formatPercent(safeDiv(lider.qtd_agendados, totalAgendamentos))} de tudo que a equipe agendou no período.
                {liderValor && liderValor.nome !== lider.nome && liderValor.agendado > 0 && (
                  <>
                    {' '}No valor bruto, quem lidera é <b className="text-tx">{liderValor.nome}</b>, com{' '}
                    <b className="text-tx">{formatBRL(liderValor.agendado)}</b>.
                  </>
                )}
              </p>
            </div>
          )}
        </>
      )}

      {foraDaDisputa.length > 0 && (
        <div className="flex items-start gap-3 rounded-[12px] border border-line2 bg-card2 px-4 py-[13px]">
          <Info size={16} className="text-dim2 shrink-0 mt-[2px]" />
          <p className="m-0 text-[12.5px] text-dim leading-relaxed">
            <b className="text-dim">Fora do ranking</b>, como no BlueSales (lá não aparecem como vendedores):{' '}
            {foraDaDisputa.map((l, i) => (
              <span key={l.nome}>
                {i > 0 && '; '}
                <b className="text-tx2">{l.nome}</b> —{' '}
                {[
                  l.qtd_agendados > 0 &&
                    `${l.qtd_agendados} agendamento${l.qtd_agendados === 1 ? '' : 's'} · ${formatBRL(l.agendado)}`,
                  l.qtd_aprovados > 0 && `${formatBRL(l.aprovado)} aprovado`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            ))}
            . Essas vendas continuam no P&L e nas comissões.
          </p>
        </div>
      )}

      <div className="flex items-start gap-3 rounded-[12px] border border-line2 bg-card2 px-4 py-[13px]">
        <Info size={16} className="text-gold shrink-0 mt-[2px]" />
        <p className="m-0 text-[12.5px] text-dim leading-relaxed">
          <b className="text-dim">Agendamentos</b> e <b className="text-dim">Valor bruto</b> contam como o Ranking do
          BlueSales: todo pedido que o vendedor fez no período, inclusive o que depois voltou ou foi roubado e o
          antecipado já pago. Ficam fora o cancelado, o recusado, o que ainda aguarda pagamento e o excluído em Vendas
          Agendadas.
          Por isso o total aqui pode passar do Faturamento Agendado da Demonstração de Resultados, que tira o
          antecipado pago (o card &quot;Vendas&quot; do BlueSales também tira). <b className="text-dim">Aprovado</b> conta pela data em que o
          cliente pagou. A <b className="text-dim">conversão</b> olha só o que ele agendou no período: de tudo que
          vendeu, quanto já foi pago.
        </p>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import type { CategoriaCusto, CustoVariavel, Periodo } from '@/types';
import type { Cents } from '@/lib/money';
import { formatBRL, formatPercent, safeDiv } from '@/lib/money';
import { type PnlResult, custoNoPeriodo } from '@/lib/pnl';
import { COMISSAO_COBRANCA, RESPONSAVEL_COBRANCA } from '@/lib/custosConfig';
import { COR_GRUPO, type DegrauCascata, type GrupoDRE, degrausCascata, montarDRE } from '@/lib/dre';
import { corDaCategoria } from '@/lib/cores';
import { Ajuda, MARGEM } from '@/components/ui';

/** "− R$ 322,50" para custo; "R$ 0,00" quando zerado. */
function saida(cents: Cents): string {
  return cents > 0 ? `− ${formatBRL(cents)}` : formatBRL(0);
}

/** Percentual da comissão, ao lado do nome (texto, sem pílula). */
function Pct({ pct }: { pct: number }) {
  return <span className="mono text-legenda text-dim2 shrink-0">{formatPercent(pct)}</span>;
}

// ─────────────────────────────── Cascata ───────────────────────────────

/**
 * A receita "descendo" até o lucro. No computador, barras verticais em
 * cascata; no celular a mesma cascata deitada, uma linha por etapa.
 */
function Cascata({ degraus, receita }: { degraus: DegrauCascata[]; receita: Cents }) {
  const pct = (d: DegrauCascata) => formatPercent(safeDiv(Math.abs(d.valor), receita));
  const valor = (d: DegrauCascata) => (d.tipo === 'saida' ? saida(d.valor) : formatBRL(d.valor));
  const corValor = (d: DegrauCascata) =>
    d.id === 'receita' ? 'text-tx' : d.id === 'lucro' ? (d.valor >= 0 ? 'text-grn' : 'text-red') : d.valor > 0 ? 'text-tx' : 'text-dim2';

  return (
    <>
      {/* Computador */}
      <div className="hidden xl:grid gap-0" style={{ gridTemplateColumns: `repeat(${degraus.length}, minmax(0, 1fr))` }}>
        {degraus.map((d, i) => {
          // Nível onde a próxima barra começa: topo da receita, ou o que
          // sobrou depois de uma saída.
          const nivel = d.tipo === 'total' ? d.base + d.altura : d.base;
          return (
            <div key={d.id} className="min-w-0 px-1">
              <div className="relative h-[170px]">
                <div className="absolute inset-x-0 bottom-0 border-b border-line2" />
                <div
                  className="absolute left-[16%] right-[16%] rounded"
                  style={{
                    bottom: `${d.base * 100}%`,
                    height: `${Math.max(d.altura * 100, d.valor !== 0 ? 1.4 : 0)}%`,
                    background: d.cor,
                  }}
                />
                {i < degraus.length - 1 && (
                  <div
                    className="absolute left-[84%] -right-[16%] border-t border-dashed border-dim2/50"
                    style={{ bottom: `${nivel * 100}%` }}
                  />
                )}
              </div>
              <div className="mt-3 text-center">
                <div className="text-legenda text-dim leading-snug">{d.nome}</div>
                <div className={`mono text-legenda 2xl:text-corpo font-semibold mt-1 ${corValor(d)}`}>{valor(d)}</div>
                <div className="mono text-legenda text-dim2">{pct(d)}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Celular: cascata deitada */}
      <div className="xl:hidden flex flex-col gap-3">
        {degraus.map((d) => (
          <div key={d.id}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-corpo text-tx2">
                {d.tipo === 'saida' ? '− ' : d.id === 'lucro' ? '= ' : ''}
                {d.nome}
              </span>
              <span className="flex items-baseline gap-2">
                <span className={`mono text-corpo font-semibold whitespace-nowrap ${corValor(d)}`}>{valor(d)}</span>
                <span className="mono text-legenda text-dim2 w-12 text-right">{pct(d)}</span>
              </span>
            </div>
            <div className="relative h-2 mt-1 rounded-full bg-trilha overflow-hidden">
              <div
                className="absolute top-0 bottom-0 rounded-full"
                style={{
                  left: `${d.base * 100}%`,
                  width: `${Math.max(d.altura * 100, d.valor !== 0 ? 1 : 0)}%`,
                  background: d.cor,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ─────────────────────────────── Blocos ───────────────────────────────

/** Um grupo de custo: cabeçalho com total e peso, e as linhas embaixo. */
function Bloco({
  grupo,
  descricao,
  totalRotulo,
  info,
  children,
  rodape,
}: {
  grupo: GrupoDRE;
  descricao: string;
  /** Troca o total do cabeçalho (ex.: perdas mostradas, mas não descontadas). */
  totalRotulo?: React.ReactNode;
  /** Regra do grupo: abre no "?" ao lado do nome. */
  info?: React.ReactNode;
  children: React.ReactNode;
  rodape?: React.ReactNode;
}) {
  return (
    <div className="bg-card2 border border-line rounded-xl overflow-hidden">
      <div className="px-4 py-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            {/* Quebra linha em vez de cortar: no celular o total divide a largura. */}
            <span className="text-corpo font-semibold text-tx leading-snug">{grupo.nome}</span>
            {info && <Ajuda>{info}</Ajuda>}
          </div>
          <div className="text-legenda text-dim2 leading-snug mt-1">{descricao}</div>
        </div>
        <div className="text-right shrink-0">
          {totalRotulo ?? (
            <>
              <div className={`mono text-titulo font-semibold ${grupo.total > 0 ? 'text-tx' : 'text-dim2'}`}>{saida(grupo.total)}</div>
              <div className="mono text-legenda text-dim2">{formatPercent(grupo.pctReceita)} da receita</div>
            </>
          )}
        </div>
      </div>
      <div className="border-t border-line divide-y divide-line">{children}</div>
      {rodape}
    </div>
  );
}

/** Linha dentro de um bloco: rótulo, valor e o peso na receita. */
function Linha({
  rotulo,
  nota,
  cents,
  receita,
  cor,
  children,
}: {
  rotulo: string;
  nota?: string;
  cents: Cents;
  receita: Cents;
  cor: string;
  children?: React.ReactNode;
}) {
  const pct = safeDiv(cents, receita);
  return (
    <div className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`text-corpo ${cents > 0 ? 'text-tx' : 'text-dim'}`}>{rotulo}</div>
          {nota && <div className="text-legenda text-dim2 mt-1">{nota}</div>}
        </div>
        <div className={`mono text-corpo font-semibold shrink-0 ${cents > 0 ? 'text-tx' : 'text-dim2'}`}>{saida(cents)}</div>
      </div>
      <div className="flex items-center gap-3 mt-2">
        <div className="flex-1 h-1 rounded-full bg-trilha overflow-hidden">
          <div
            className="h-full rounded-full"
            style={{ width: `${cents > 0 ? Math.max(1.5, Math.min(100, pct * 100)) : 0}%`, background: cor }}
          />
        </div>
        <span className="mono text-legenda text-dim2 w-14 text-right shrink-0">{formatPercent(pct)}</span>
      </div>
      {children}
    </div>
  );
}

/** Quebra por pessoa: recuada com um fio à esquerda (sem caixa). */
function Quebra({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 ml-1 pl-3 border-l border-line2 flex flex-col gap-3">{children}</div>;
}

// ─────────────────────────────── Principal ───────────────────────────────

export function Demonstrativo({
  pnl,
  categorias,
  custos,
  periodo,
  onAddCusto,
}: {
  pnl: PnlResult;
  categorias: CategoriaCusto[];
  custos: CustoVariavel[];
  periodo: Periodo;
  onAddCusto: () => void;
}) {
  const [aberta, setAberta] = useState<Set<string | null>>(new Set());
  const catMap = new Map(categorias.map((c) => [c.id, c]));
  const receita = pnl.receita_aprovada;
  const dre = useMemo(() => montarDRE(pnl), [pnl]);
  // Quem decide se a frustração desconta é o cálculo (a tela usa sempre 'real').
  const descontando = pnl.modo_frustrados === 'real';
  const degraus = useMemo(() => degrausCascata(dre, descontando), [dre, descontando]);
  const { grupos } = dre;
  const lucroPositivo = pnl.lucro_real >= 0;

  function toggleCat(id: string | null) {
    setAberta((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const corCategoria = (id: string | null) =>
    corDaCategoria(catMap.get(id ?? '')?.cor, categorias.findIndex((c) => c.id === id));

  const taxaNasComissoes = pnl.comissoes_por_vendedor.reduce((s, v) => s + v.taxa_descontada, 0);

  // Para onde foi cada real: grupos com valor + o lucro.
  const destinos = [
    ...Object.values(grupos).filter((g) => g.total > 0),
    ...(pnl.lucro_real > 0
      ? [{ id: 'lucro', nome: 'Lucro real', total: pnl.lucro_real, pctReceita: pnl.margem_real, cor: COR_GRUPO.lucro }]
      : []),
  ];
  const somaDestinos = destinos.reduce((s, d) => s + d.total, 0) || 1;

  return (
    <section className="bg-card border border-line rounded-xl overflow-hidden">
      {/* Cabeçalho */}
      <header className={`${MARGEM} py-3 lg:py-4 border-b border-line`}>
        <h2 className="m-0 text-titulo font-semibold text-tx">Demonstrativo de resultados</h2>
        <p className="m-0 text-legenda text-dim mt-1">Da receita ao lucro, etapa por etapa</p>
      </header>

      {/* 1 · Cascata + subtotais */}
      <div className={`${MARGEM} py-4 lg:py-5 border-b border-line`}>
        <Cascata degraus={degraus} receita={receita} />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          {[dre.receitaLiquida, dre.margemContribuicao, dre.resultadoOperacional, dre.lucroReal].map((s, i, arr) => {
            const final = i === arr.length - 1;
            const cor = final ? (s.valor >= 0 ? 'text-grn' : 'text-red') : 'text-tx';
            return (
              <div key={s.nome} className="rounded-lg bg-card2 px-4 py-3 min-w-0">
                <div className="text-legenda text-dim leading-snug">
                  <span className="text-dim2 mr-1">=</span>
                  {s.nome}
                </div>
                <div className={`mono text-titulo lg:text-numero font-semibold mt-1 whitespace-nowrap ${cor}`}>{formatBRL(s.valor)}</div>
                <div className="flex items-center gap-2 mt-2">
                  <div className="flex-1 h-1 rounded-full bg-trilha overflow-hidden">
                    <div
                      className={`h-full rounded-full ${final ? (s.valor >= 0 ? 'bg-grn' : 'bg-red') : 'bg-gold'}`}
                      style={{ width: `${Math.max(0, Math.min(100, s.pctReceita * 100))}%` }}
                    />
                  </div>
                  <span className="mono text-legenda text-dim2">{formatPercent(s.pctReceita)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Receita: o ponto de partida dos blocos */}
      <div className={`${MARGEM} py-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line`}>
        <div className="min-w-0">
          <div className="text-corpo font-semibold text-tx">Receita aprovada</div>
          <div className="text-legenda text-dim2">
            {pnl.qtd_pagamentos} pagamento{pnl.qtd_pagamentos === 1 ? '' : 's'} confirmado{pnl.qtd_pagamentos === 1 ? '' : 's'}
          </div>
        </div>
        <div className="mono text-numero font-semibold text-tx tracking-tight whitespace-nowrap">{formatBRL(receita)}</div>
      </div>

      {/* 2 · Blocos: à esquerda o que vai até a margem de contribuição,
            à direita o que vem depois dela. */}
      <div className={`${MARGEM} py-4 lg:py-5 grid grid-cols-1 xl:grid-cols-2 gap-4 items-start`}>
        <div className="flex flex-col gap-4">
          <Bloco grupo={grupos.deducoes} descricao="Cobrado pelo BlueSales sobre os pagamentos">
            <Linha rotulo="Taxas de plataforma" cents={pnl.taxas_plataforma} receita={receita} cor={grupos.deducoes.cor} />
          </Bloco>

          <Bloco grupo={grupos.operacao} descricao="Produto e frete dos pedidos pagos">
            <Linha rotulo="Custo dos produtos" cents={pnl.custo_produtos} receita={receita} cor={grupos.operacao.cor} />
            <Linha rotulo="Frete" cents={pnl.frete} receita={receita} cor={grupos.operacao.cor} />
          </Bloco>

          <Bloco grupo={grupos.comissoes} descricao="Vendedores e cobrança">
            <Linha
              rotulo="Comissões dos vendedores"
              // Na linha do P&L o BlueSales tira a taxa de plataforma antes de
              // comissionar. Mostrar a base deixa qualquer divergência visível.
              nota={`Sobre ${formatBRL(receita - pnl.taxas_plataforma)} (receita menos taxas de plataforma)`}
              cents={pnl.comissoes_vendedor}
              receita={receita}
              cor={grupos.comissoes.cor}
            >
              {pnl.comissoes_por_vendedor.length > 0 && (
                <Quebra>
                  {pnl.comissoes_por_vendedor.map((v) => (
                    <div key={v.nome} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-legenda font-medium text-tx2">{v.nome}</span>
                          <Pct pct={v.pct} />
                        </div>
                        {/* Agendado explica o "R$ 0,00": vendeu, mas ainda não
                            recebeu; a comissão só entra com o pagamento. */}
                        <div className="text-legenda text-dim2">
                          Agendou {formatBRL(v.agendado)}
                          {v.qtd_agendados > 0 && ` (${v.qtd_agendados})`} · aprovado {formatBRL(v.receita)}
                        </div>
                      </div>
                      <div className="mono text-legenda font-semibold text-tx2 shrink-0">{formatBRL(v.comissao)}</div>
                    </div>
                  ))}
                  {/* O vendedor recebe o valor cheio; a linha do P&L tira a
                      parte da taxa. Esta linha fecha a conta. */}
                  {taxaNasComissoes > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-legenda text-dim">Parte da taxa de plataforma</div>
                        <div className="text-legenda text-dim2">Descontada só no P&L; o vendedor recebe o valor cheio</div>
                      </div>
                      <div className="mono text-legenda font-semibold text-dim shrink-0">{saida(taxaNasComissoes)}</div>
                    </div>
                  )}
                </Quebra>
              )}
            </Linha>
            <Linha rotulo="Comissão da cobrança" cents={pnl.comissoes_cobranca} receita={receita} cor={grupos.comissoes.cor}>
              <Quebra>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-2 min-w-0">
                    <span className="text-legenda font-medium text-tx2">{RESPONSAVEL_COBRANCA}</span>
                    <Pct pct={COMISSAO_COBRANCA} />
                    <span className="text-legenda text-dim2">de {formatBRL(receita)}</span>
                  </div>
                  <div className="mono text-legenda font-semibold text-tx2 shrink-0">{formatBRL(pnl.comissoes_cobranca)}</div>
                </div>
              </Quebra>
            </Linha>
          </Bloco>
        </div>

        <div className="flex flex-col gap-4">
          <Bloco grupo={grupos.marketing} descricao="Anúncios do Meta">
            <Linha rotulo="Investimento em anúncios" cents={pnl.investimento_ads} receita={receita} cor={grupos.marketing.cor} />
            <Linha rotulo="Taxas sobre o investimento" cents={pnl.taxas_investimento} receita={receita} cor={grupos.marketing.cor} />
          </Bloco>

          <Bloco
            grupo={grupos.variaveis}
            descricao={
              pnl.qtd_lancamentos > 0
                ? `${pnl.custos_variaveis_por_categoria.length} categorias · ${pnl.qtd_lancamentos} lançamentos`
                : 'Lançados na tela Custos'
            }
            rodape={
              <button
                onClick={onAddCusto}
                className="w-full flex items-center justify-center gap-2 py-3 text-corpo font-medium text-dim border-t border-line hover:text-tx hover:bg-hover transition-colors"
              >
                <Plus size={15} /> Adicionar custo
              </button>
            }
          >
            {pnl.custos_variaveis_por_categoria.length === 0 ? (
              <div className="px-4 py-5 text-center text-corpo text-dim">Nenhum custo lançado neste período.</div>
            ) : (
              <>
                {/* Peso de cada categoria no total dos variáveis */}
                <div className="px-4 py-3">
                  <div className="flex h-2 rounded-full overflow-hidden gap-0.5 bg-trilha">
                    {pnl.custos_variaveis_por_categoria.map((agg) => (
                      <div
                        key={String(agg.categoria_id)}
                        className="h-full first:rounded-l-full last:rounded-r-full"
                        style={{ width: `${safeDiv(agg.total, pnl.custos_variaveis_total) * 100}%`, background: corCategoria(agg.categoria_id) }}
                      />
                    ))}
                  </div>
                </div>
                {pnl.custos_variaveis_por_categoria.map((agg) => {
                  const cat = catMap.get(agg.categoria_id ?? '');
                  const cor = corCategoria(agg.categoria_id);
                  const isOpen = aberta.has(agg.categoria_id);
                  const share = safeDiv(agg.total, pnl.custos_variaveis_total);
                  const lancs = custos
                    .filter((c) => c.categoria_id === agg.categoria_id && custoNoPeriodo(c, periodo) > 0)
                    .map((c) => ({ c, valor: custoNoPeriodo(c, periodo) as Cents }));
                  return (
                    <div key={String(agg.categoria_id)}>
                      <button
                        onClick={() => toggleCat(agg.categoria_id)}
                        className="w-full text-left px-4 py-3 hover:bg-hover transition-colors"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-3 min-w-0">
                            {isOpen ? (
                              <ChevronDown size={14} className="text-dim2 shrink-0" />
                            ) : (
                              <ChevronRight size={14} className="text-dim2 shrink-0" />
                            )}
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: cor }} />
                            <span className="text-corpo text-tx leading-snug">{cat?.nome ?? 'Sem categoria'}</span>
                            <span className="text-legenda text-dim2 shrink-0">
                              {agg.qtd} lançamento{agg.qtd === 1 ? '' : 's'}
                            </span>
                          </span>
                          <span className="text-right shrink-0">
                            <span className="mono text-corpo font-semibold text-tx block">{saida(agg.total)}</span>
                            <span className="mono text-legenda text-dim2">{formatPercent(share)} dos variáveis</span>
                          </span>
                        </div>
                      </button>
                      {isOpen &&
                        lancs.map(({ c, valor }) => (
                          <div key={c.id} className="flex items-center justify-between gap-3 pl-12 pr-4 py-2 border-t border-line">
                            <span className="text-legenda text-dim min-w-0">
                              {c.descricao}
                              <span className="text-dim2 ml-2 mono">{c.data.split('-').reverse().slice(0, 2).join('/')}</span>
                              {c.recorrencia === 'mensal' && <span className="text-dim2"> · mensal</span>}
                            </span>
                            <span className="mono text-legenda text-dim shrink-0">{saida(valor)}</span>
                          </div>
                        ))}
                    </div>
                  );
                })}
              </>
            )}
          </Bloco>

          {/* Perdas: o custo real da frustração sai do Lucro Real. */}
          <Bloco
            grupo={grupos.perdas}
            descricao={`${pnl.qtd_frustrados} pedido${pnl.qtd_frustrados === 1 ? '' : 's'} frustrado${pnl.qtd_frustrados === 1 ? '' : 's'}`}
            // Sempre descontado (decisão do Jonas, 22/10/2026). As regras são
            // as de custosConfig.perdaRealDePedido, iguais às do BlueSales.
            info={
              <p className="m-0">
                Sempre descontado do lucro real. Roubo, perdido ou perda de cobrança: produto + frete. Devolvido, voltando,
                aguardando devolução e frustrado antigo que saiu: só o frete (o produto volta). Devolvido reverso: frete de ida
                e de volta. Cancelado não é frustração.
              </p>
            }
            totalRotulo={
              descontando ? (
                <>
                  <div className="mono text-titulo font-semibold text-red">{saida(pnl.desconto_frustrados)}</div>
                  <div className="mono text-legenda text-dim2">{formatPercent(grupos.perdas.pctReceita)} da receita</div>
                </>
              ) : (
                <>
                  <div className="mono text-titulo font-semibold text-dim2">{formatBRL(0)}</div>
                  <div className="text-legenda text-dim2">Mostrado, não descontado</div>
                </>
              )
            }
          >
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-corpo text-tx">Valor perdido</div>
                <div className="text-legenda text-dim2 mt-1">Receita que não entrou (informativo)</div>
              </div>
              <div className="mono text-corpo font-semibold text-dim shrink-0">{formatBRL(pnl.valor_frustrado)}</div>
            </div>
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className={`text-corpo text-tx ${descontando ? 'font-semibold' : ''}`}>Custo real de frustração</div>
                <div className="text-legenda text-dim2 mt-1">
                  Produto + frete{descontando ? ', descontado do lucro' : ''}
                </div>
              </div>
              <div className={`mono text-corpo font-semibold shrink-0 ${descontando ? 'text-red' : 'text-dim'}`}>
                {descontando ? saida(pnl.perda_real_frustrados) : formatBRL(pnl.perda_real_frustrados)}
              </div>
            </div>
          </Bloco>
        </div>
      </div>

      {/* 3 · Resultado */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] border-t border-line">
        {/* Para onde foi o dinheiro: o valor do período de cada grupo (o Jonas
            não quer os centavos por real — 16/11/2026) e o % do recebido. */}
        <div className={`${MARGEM} py-4 lg:py-5`}>
          <div className="text-corpo font-semibold text-tx">Para onde foi o dinheiro</div>
          <div className="text-legenda text-dim2 mt-1">Quanto do recebido no período foi para cada grupo</div>
          <div className="flex h-3 rounded-full overflow-hidden gap-0.5 mt-4 bg-trilha">
            {destinos.map((d) => (
              <div
                key={d.id}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(d.total / somaDestinos) * 100}%`, background: d.cor }}
                title={d.nome}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-3 mt-4">
            {destinos.map((d) => (
              <div key={d.id} className="flex items-start gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full mt-1 shrink-0" style={{ background: d.cor }} />
                <div className="min-w-0">
                  <div className="text-legenda text-dim">{d.nome}</div>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className={`mono text-corpo font-semibold ${d.id === 'lucro' ? 'text-grn' : 'text-tx'}`}>
                      {formatBRL(d.total)}
                    </span>
                    <span className="mono text-legenda text-dim2">{formatPercent(safeDiv(d.total, receita))}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Lucro real: o número principal da tela */}
        <div className={`${MARGEM} py-5 flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-line bg-card2`}>
          <div className="text-corpo font-medium text-dim">{lucroPositivo ? 'Lucro real' : 'Prejuízo real'}</div>
          <div className={`mono text-destaque font-bold tracking-tight mt-1 whitespace-nowrap ${lucroPositivo ? 'text-grn' : 'text-red'}`}>
            {formatBRL(pnl.lucro_real)}
          </div>
          <div className="mono text-corpo text-tx2 mt-1">Margem {formatPercent(pnl.margem_real)}</div>
          <div className="text-legenda text-dim2 mt-3 leading-relaxed">
            Resultado operacional {formatBRL(dre.resultadoOperacional.valor)} menos custos variáveis {formatBRL(grupos.variaveis.total)}
            {descontando && ` menos perda real dos frustrados ${formatBRL(pnl.desconto_frustrados)}`}
          </div>
        </div>
      </div>
    </section>
  );
}

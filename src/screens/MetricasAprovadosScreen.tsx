// ─────────────────────────────────────────────────────────────
// Métricas Aprovados (Gerenciamento Administrativo — Jonas, 23/11/2026).
// "A cobradora está recebendo o bastante para sustentar a empresa?"
//   1. O mínimo do mês (ponto de equilíbrio) × previsão × o que já entrou.
//   2. Recebido por dia × o mínimo por dia.
//   3. Conversão dos pedidos do período (safra).
//   4. De onde veio o dinheiro: na entrega, pela cobrança, antecipado.
//   5. Carteira da cobrança hoje (entregues sem pagar, por idade).
//   6. Conversão por forma de pagamento e por vendedor.
// Contas em src/lib/metricasAprovados.ts (testes ao lado).
//
// Visual (Unslop, 12/2026): um número principal (a projeção do mês) e um
// destaque dourado (a taxa de conversão, a mesma do BlueSales). A conta
// do mínimo fica uma vez só, no "Como calculamos" do fim da tela.
// ─────────────────────────────────────────────────────────────

import { Fragment, useEffect, useMemo, useState } from 'react';
import { MoneyInput } from '@/components/MoneyInput';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronRight } from 'lucide-react';
import type { Periodo } from '@/types';
import { useData } from '@/store/DataProvider';
import { ComoCalculamos, MARGEM, PageTitle, Panel, Stat, TD, TH, TOOLTIP, Vazio } from '@/components/ui';
import { HEX } from '@/lib/cores';
import { formatBRL, reaisToCents } from '@/lib/money';
import { formatDiaMes, formatPeriodo, hojeIso, parseYmd, primeiroDiaMes } from '@/lib/dates';
import { rotuloMetodo, vendasAprovadasPorDia } from '@/lib/pedidos';
import { FAIXAS, filaDeCobranca } from '@/lib/cobranca';
import { nomeDoMes } from '@/lib/metasLucro';
import {
  type Conversao,
  type ConversaoGrupo,
  conversaoDaSafra,
  conversaoDoPeriodo,
  conversaoPorGrupo,
  type EquilibrioMes,
  equilibrioDoMes,
  origemDosPagamentos,
  quantoPrecisaEntrar,
} from '@/lib/metricasAprovados';

const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
/** Reais → "R$ 1.234,56". */
const brl = (reais: number) => formatBRL(reaisToCents(reais));
/** 0,4567 → "45,7%"; null → "—". */
const pct = (v: number | null | undefined, casas = 1) =>
  ok(v) ? `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%` : '—';
const dias = (v: number | null) => (ok(v) ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dia${v === 1 ? '' : 's'}` : '—');
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
/** "R$ 31,25" a partir da sobra em fração (0,3125). */
const sobraDe100 = (margem: number) =>
  `R$ ${(margem * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Lucro: verde se não for prejuízo, vermelho se for. */
const tomLucro = (v: number | null): 'neutro' | 'bom' | 'ruim' => (v == null ? 'neutro' : v < 0 ? 'ruim' : 'bom');
/** "31/12" do último dia do mês. */
const fimDoMesDe = (eq: EquilibrioMes) => `${eq.diasMes}/${eq.mes.slice(5, 7)}`;

/** Grade de números dentro de um bloco (as linhas finas da Faixa, sem a borda de fora). */
const GRADE = 'grid -ml-px -mt-px';
/** Número que ocupa a linha inteira no celular (o grande não cabe em meia largura). */
const LARGA = 'col-span-2 xl:col-span-1 grid';

export function MetricasAprovadosScreen({ periodo }: { periodo: Periodo }) {
  const { dailies, custos, pedidos } = useData();
  const hoje = hojeIso();

  const eq = useMemo(() => equilibrioDoMes(dailies, custos, pedidos, hoje), [dailies, custos, pedidos, hoje]);
  const safra = useMemo(() => conversaoDaSafra(pedidos, periodo), [pedidos, periodo]);
  const conversao = useMemo(() => conversaoDoPeriodo(pedidos, periodo), [pedidos, periodo]);
  const origem = useMemo(() => origemDosPagamentos(pedidos, periodo), [pedidos, periodo]);
  const porMetodo = useMemo(() => conversaoPorGrupo(pedidos, periodo, (p) => rotuloMetodo(p.metodo_pagamento)), [pedidos, periodo]);
  const porVendedor = useMemo(
    () => conversaoPorGrupo(pedidos, periodo, (p) => (p.vendedor ?? '').trim().toUpperCase() || 'Sem vendedor'),
    [pedidos, periodo],
  );
  const fila = useMemo(() => filaDeCobranca(pedidos, hoje), [pedidos, hoje]);

  // Recebido de cada dia do mês até hoje (dia sem pagamento = 0).
  const porDia = useMemo(() => {
    const { y, m, d } = parseYmd(hoje);
    const inicio = primeiroDiaMes(y, m);
    const pagos = new Map(vendasAprovadasPorDia(pedidos, { inicio, fim: hoje }).map((x) => [x.data, x.total]));
    return Array.from({ length: d }, (_, i) => {
      const data = `${inicio.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
      return { data, rotulo: String(i + 1), valor: pagos.get(data) ?? 0 };
    });
  }, [pedidos, hoje]);

  const partes = (v: number) => pct(origem.total.valor ? v / origem.total.valor : null);

  return (
    <div className="flex flex-col gap-4 lg:gap-5 w-full">
      <PageTitle title="Métricas aprovados" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      <BlocoEquilibrio eq={eq} />

      <SairDoNegativo eq={eq} />

      <Panel
        title="Recebido por dia"
        hint={`Mês de ${nomeDoMes(eq.mes)}${eq.minimoPorDia != null ? ` · linha: mínimo de ${formatBRL(eq.minimoPorDia)} por dia` : ''}`}
        info={
          <p className="m-0">
            Barra verde: o dia passou do mínimo por dia. Barra dourada: ficou abaixo. O mínimo por dia é o mínimo do mês
            dividido pelos dias do mês.
          </p>
        }
      >
        <GraficoDias dados={porDia} minimoDia={eq.minimoPorDia != null ? eq.minimoPorDia / 100 : null} />
      </Panel>

      {/* Conversão do período: a mesma "Taxa de conversão" do BlueSales. */}
      <Panel
        title="Conversão do período"
        info={
          <>
            <p className="m-0">
              Os pagamentos que entraram no período (de pedidos de qualquer dia, pagos na entrega ou pela cobrança)
              divididos pelos agendamentos do mesmo período.
            </p>
            <p className="m-0">
              A venda antecipada fica de fora porque não foi agendada e aparece à parte. Com ela, o recebido do período soma{' '}
              <span className="mono text-tx">{brl(conversao.pagos.valor + conversao.antecipado.valor)}</span> (
              {plural(conversao.pagos.qtd + conversao.antecipado.qtd, 'pagamento', 'pagamentos')}).
            </p>
          </>
        }
      >
        <div className={`${GRADE} grid-cols-2 xl:grid-cols-4`}>
          <Stat
            label="Taxa de conversão"
            value={pct(conversao.pct_qtd)}
            tom="marca"
            sub={`${plural(conversao.pagos.qtd, 'pagamento', 'pagamentos')} ÷ ${plural(conversao.agendados.qtd, 'agendamento', 'agendamentos')}`}
          />
          <Stat
            label="Conversão em R$"
            value={pct(conversao.pct_valor)}
            sub={`${brl(conversao.pagos.valor)} ÷ ${brl(conversao.agendados.valor)}`}
          />
          <Stat
            label="Recebido na entrega e pela cobrança"
            value={brl(conversao.pagos.valor)}
            sub={plural(conversao.pagos.qtd, 'pagamento', 'pagamentos')}
          />
          <Stat
            label="Vendas antecipadas"
            value={brl(conversao.antecipado.valor)}
            sub={`${plural(conversao.antecipado.qtd, 'pagamento', 'pagamentos')}, fora da conversão`}
          />
        </div>
      </Panel>

      {/* Conversão da safra (pedidos feitos no período escolhido) */}
      <Panel
        title="Conversão dos pedidos do período"
        hint="Só o que os pedidos feitos no período já pagaram"
        info={
          <>
            <p className="m-0">
              Aqui só entram os pedidos feitos no período e o que eles já pagaram; não conta o pagamento de pedido do mês
              anterior. Por isso fica abaixo da conversão do período: pedido recente ainda não teve tempo de pagar, e a
              conversão de um período recente sobe com os dias.
            </p>
            <p className="m-0">"Dos resolvidos" compara só quem já pagou com quem já frustrou.</p>
          </>
        }
      >
        <div className={`${GRADE} grid-cols-2 xl:grid-cols-4`}>
          <Stat label="Conversão em R$" value={pct(safra.pct_valor)} sub={`${brl(safra.recebido)} de ${brl(safra.valor)} agendados`} />
          <Stat
            label="Pedidos que pagaram"
            value={pct(safra.pct_qtd)}
            sub={`${plural(safra.pagos, 'pago', 'pagos')} de ${plural(safra.qtd, 'pedido', 'pedidos')}`}
          />
          <Stat
            label="Dos resolvidos, pagaram"
            value={pct(safra.pct_resolvidos)}
            sub={`${plural(safra.pagos, 'pago', 'pagos')}, ${plural(safra.perdidos, 'frustrado', 'frustrados')}`}
          />
          <Stat
            label="Ainda em aberto"
            value={brl(safra.emAberto.valor)}
            sub={`${plural(safra.emAberto.qtd, 'pedido ainda pode', 'pedidos ainda podem')} pagar`}
          />
        </div>
      </Panel>

      {/* De onde veio o dinheiro (pagamentos do período) */}
      <Panel
        title="De onde veio o dinheiro"
        hint={
          origem.semDado.qtd > 0
            ? `${brl(origem.semDado.valor)} de pedidos sem o dia da entrega ficaram fora da divisão`
            : undefined
        }
        info={
          <>
            <p className="m-0">
              "Pago pela cobrança" é o pedido que chegou a entregue ou cobrado antes de pagar: a cliente não pagou na hora e
              foi cobrada. "Na entrega" pagou sem passar por essa etapa.
            </p>
            <p className="m-0">O recebido do período é o mesmo dos Pagamentos aprovados da Demonstração.</p>
            {origem.semDado.qtd > 0 && (
              <p className="m-0">
                {brl(origem.semDado.valor)} ({plural(origem.semDado.qtd, 'pagamento', 'pagamentos')}) são de pedidos de antes
                de 28/08, sem o dia da entrega, e ficaram fora dessa divisão.
              </p>
            )}
          </>
        }
      >
        <div className={`${GRADE} grid-cols-2 lg:grid-cols-3`}>
          <Stat label="Recebido no período" value={brl(origem.total.valor)} sub={plural(origem.total.qtd, 'pagamento', 'pagamentos')} />
          <Stat
            label="Pago na entrega"
            value={brl(origem.naEntrega.valor)}
            sub={`${partes(origem.naEntrega.valor)} · ${plural(origem.naEntrega.qtd, 'pagamento', 'pagamentos')}`}
          />
          <Stat
            label="Pago pela cobrança"
            value={brl(origem.cobranca.valor)}
            sub={`${partes(origem.cobranca.valor)} · ${plural(origem.cobranca.qtd, 'pagamento', 'pagamentos')}`}
          />
          <Stat label="Venda antecipada" value={brl(origem.antecipado.valor)} sub={plural(origem.antecipado.qtd, 'pagamento', 'pagamentos')} />
          <Stat label="Do pedido ao pagamento" value={dias(origem.diasAtePagar)} sub="Mediana de todos os pagamentos" />
          <Stat label="Da entrega ao pagamento" value={dias(origem.diasDaEntregaAoPagamento)} sub="Mediana dos pagos pela cobrança" />
        </div>
      </Panel>

      <CarteiraCobranca fila={fila} />

      {/* Lado a lado só em tela bem larga: as cinco colunas não cabem em meia tela. */}
      <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4 lg:gap-5">
        <TabelaConversao titulo="Conversão por forma de pagamento" coluna="Forma de pagamento" linhas={porMetodo} total={safra} />
        <TabelaConversao titulo="Conversão por vendedor" coluna="Vendedor" linhas={porVendedor} total={safra} />
      </div>

      <ComoECalculado eq={eq} />
    </div>
  );
}

// ── 1. O que entra cobre a empresa? ──────────────────────────

function BlocoEquilibrio({ eq }: { eq: EquilibrioMes }) {
  const veredito =
    eq.minimo == null
      ? 'Ainda sem base para o mínimo do mês'
      : eq.cobre
        ? 'No ritmo atual, o mês cobre o mínimo'
        : `No ritmo atual, o mês não cobre o mínimo: faltam ${formatBRL(Math.max(0, eq.minimo - eq.projecao))}`;
  const progresso = eq.minimo ? Math.min(1, eq.recebido / eq.minimo) : 0;
  const ritmo =
    eq.ritmoDe === 'mes_anterior' ? 'No ritmo do mês anterior' : eq.ritmoDe === 'dias_fechados' ? 'No ritmo dos dias já fechados' : 'Sem dias fechados ainda';

  return (
    <Panel
      title="Mínimo do mês"
      hint={`Mês de ${nomeDoMes(eq.mes)}`}
      info={
        <>
          <p className="m-0">
            Mínimo é o recebido que deixa o lucro real da Demonstração em zero: os custos do mês que não dependem do
            recebido divididos pelo que sobra de cada real que entra.
          </p>
          <p className="m-0">
            A projeção é o recebido do mês inteiro no mesmo ritmo dos anúncios. A conta completa está em "Como calculamos",
            no fim da tela.
          </p>
        </>
      }
    >
      <div className={`${MARGEM} py-3 lg:py-4 text-titulo font-medium text-tx`}>{veredito}</div>

      <div className={`${GRADE} grid-cols-2 xl:grid-cols-4`}>
        <div className={LARGA}>
          <Stat label="Projeção do mês" value={formatBRL(eq.projecao)} grande tom={eq.cobre == null ? 'neutro' : eq.cobre ? 'bom' : 'ruim'} sub={ritmo} />
        </div>
        <Stat label="Mínimo para empatar" value={eq.minimo != null ? formatBRL(eq.minimo) : '—'} sub="Recebido que zera o lucro real" />
        <Stat label="Já entrou" value={formatBRL(eq.recebido)} sub={`Até hoje, dia ${eq.diaHoje} de ${eq.diasMes}`} />
        <div className={LARGA}>
          {eq.minimo == null ? (
            <Stat label="Falta para o mínimo" value="—" />
          ) : eq.falta > 0 ? (
            <Stat
              label="Falta para o mínimo"
              value={formatBRL(eq.falta)}
              sub={`${formatBRL(eq.faltaPorDia)} por dia nos ${plural(eq.diasRestantes, 'dia que falta', 'dias que faltam')}, hoje incluído`}
            />
          ) : (
            <Stat label="Falta para o mínimo" value={formatBRL(0)} tom="bom" sub="O que já entrou passou do mínimo" />
          )}
        </div>
      </div>

      {eq.conversaoMinima != null && (
        <div className={`${GRADE} grid-cols-2 xl:grid-cols-4`}>
          <Stat
            label="Conversão mínima para empatar"
            value={pct(eq.conversaoMinima)}
            sub={`${brl(eq.conversaoMinima * 100)} de cada R$ 100 agendados`}
          />
          <Stat label="Agendado do mês no ritmo" value={formatBRL(eq.agendadoProjetado)} sub="Se as vendas seguirem assim" />
          <Stat label="Conversão do mês anterior" value={pct(eq.conversaoMesAnterior)} />
          <Stat label="Conversão do mês até agora" value={pct(eq.conversaoMes)} />
        </div>
      )}

      {eq.minimo != null && (
        <div className={`${MARGEM} py-4 border-t border-line flex items-center gap-3`}>
          <span className="flex-1 h-2 rounded-full bg-trilha overflow-hidden">
            <span className={`block h-full rounded-full ${progresso >= 1 ? 'bg-grn' : 'bg-gold'}`} style={{ width: `${progresso * 100}%` }} />
          </span>
          <span className="mono text-legenda text-dim shrink-0">{pct(progresso, 0)} do mínimo</span>
        </div>
      )}
    </Panel>
  );
}

// ── 1b. Sair do negativo: quanto precisa entrar ──────────────

const KEY_LUCRO_ALVO = 'afterpay-pnl:lucro-alvo';
const LUCRO_ALVO_PADRAO = 10_000_00;

function lerLucroAlvo(): number {
  try {
    const v = Number(localStorage.getItem(KEY_LUCRO_ALVO));
    return v > 0 ? v : LUCRO_ALVO_PADRAO;
  } catch {
    return LUCRO_ALVO_PADRAO;
  }
}

/**
 * Parte do Lucro Real da Demonstração (Jonas, 23/11/2026: "quanto eu preciso
 * receber para sair desse negativo e para um certo valor positivo?").
 */
function SairDoNegativo({ eq }: { eq: EquilibrioMes }) {
  const [alvo, setAlvo] = useState(lerLucroAlvo);
  useEffect(() => {
    try {
      localStorage.setItem(KEY_LUCRO_ALVO, String(alvo));
    } catch {
      /* sem armazenamento: vale só enquanto a página estiver aberta */
    }
  }, [alvo]);
  const { categorias } = useData();
  const nomeCategoria = new Map(categorias.map((c) => [c.id, c.nome]));
  const zero = quantoPrecisaEntrar(eq, 0);
  const meta = quantoPrecisaEntrar(eq, alvo);
  const { ateHoje: custosAteHoje, aVencer, contas } = eq.custosDoMes;
  const fimDoMes = fimDoMesDe(eq);

  return (
    <Panel
      title="Sair do negativo"
      hint={`Mês de ${nomeDoMes(eq.mes)}`}
      info={
        <>
          <p className="m-0">
            Parte do lucro real da Demonstração em "Este mês", que já desconta os custos variáveis até hoje (os mesmos de
            Custos variáveis em "Este mês").
          </p>
          <p className="m-0">
            A conta lançada em Custos variáveis com data entre amanhã e {fimDoMes} aparece em "Contas a pagar" e entra na
            conta sozinha; a lançada com data de hoje ou de antes já está no lucro real até hoje.
          </p>
          <p className="m-0">
            "O mês fecha em" é o recebido do mês no ritmo atual, menos anúncio, custos variáveis do mês inteiro e
            frustração.
          </p>
        </>
      }
    >
      <div className={`${GRADE} grid-cols-2 xl:grid-cols-4`}>
        <Stat label="Lucro real até hoje" value={formatBRL(eq.lucroHoje)} tom={tomLucro(eq.lucroHoje)} />
        <Stat
          label="Custos variáveis do mês"
          value={formatBRL(custosAteHoje + aVencer)}
          sub={`${formatBRL(custosAteHoje)} até hoje + ${formatBRL(aVencer)} até ${fimDoMes}`}
        />
        <Stat
          label="De cada R$ 100 que entram, sobram"
          value={eq.margem != null ? sobraDe100(eq.margem) : '—'}
          sub="Depois de produto, frete, taxa e comissões"
        />
        <Stat
          label="No ritmo atual, o mês fecha em"
          value={eq.lucroProjetado != null ? formatBRL(eq.lucroProjetado) : '—'}
          tom={tomLucro(eq.lucroProjetado)}
          sub={`Com ${formatBRL(eq.projecao)} recebidos no mês`}
        />
      </div>

      <ContasAPagar contas={contas} total={aVencer} fimDoMes={fimDoMes} nomeCategoria={nomeCategoria} />

      <label className={`${MARGEM} py-4 border-t border-line flex flex-wrap items-center gap-3`}>
        <span className="text-corpo font-medium text-tx">Lucro desejado no mês</span>
        <span className="w-44">
          <MoneyInput cents={alvo} onChange={(c) => setAlvo(c)} compacto ariaLabel="Lucro desejado no mês" />
        </span>
      </label>

      {meta.mes == null ? (
        <div className={`${MARGEM} py-4 border-t border-line text-corpo text-dim`}>
          Sem pagamento no mês nem no mês anterior: ainda não dá para calcular.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 border-t border-line">
          <ColunaMeta titulo="Para sair do negativo (lucro zero)" q={zero} eq={eq} destaque={(zero.agora ?? 0) > 0} />
          <ColunaMeta
            titulo={`Para lucro de ${formatBRL(alvo)}`}
            q={meta}
            eq={eq}
            className="border-t md:border-t-0 md:border-l border-line"
          />
        </div>
      )}
    </Panel>
  );
}

/**
 * A conta à vista, uma vez só, no fim da tela (Jonas, 23/11/2026: "a gente
 * investe todo dia em tráfego, não sabe quanto vai ficar o CPA nem quanto vai
 * investir naquele dia — como é calculado isso?"). Junta o que antes aparecia
 * no bloco do mínimo e no "Sair do negativo".
 */
function ComoECalculado({ eq }: { eq: EquilibrioMes }) {
  const margem = eq.margem;
  const temMargem = margem != null && margem > 0;
  const fator = temMargem ? `${(margem * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` : 'essa sobra';
  const fimDoMes = fimDoMesDe(eq);
  const { diasFechados, gastoFechado, porDia, diasQueFaltam } = eq.anuncio;
  const media =
    eq.ritmoDe === 'mes_anterior'
      ? 'média por dia do mês anterior (este mês ainda tem poucos dias fechados)'
      : `média dos ${plural(diasFechados, 'dia fechado', 'dias fechados')}`;
  const forte = 'font-medium text-tx';
  const valor = 'mono text-tx';

  return (
    <ComoCalculamos>
      <p className="m-0">
        <span className={forte}>Sobra de cada real.</span> De cada R$ 100 recebidos sobram{' '}
        <span className={valor}>{margem != null ? sobraDe100(margem) : '—'}</span> depois de produto, frete, taxa de boleto e
        comissões (vendedor e cobrança). Base:{' '}
        {eq.margemDe === 'mes_anterior' ? 'mês anterior, porque este mês ainda não tem pagamento' : 'este mês até hoje'}.
        {temMargem && ` Então, para cobrir um custo, precisa entrar o custo ÷ ${fator}.`}
      </p>

      <div>
        <div className={forte}>Custos do mês inteiro (não dependem do recebido)</div>
        <div className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <span>Anúncio já gasto ({plural(diasFechados, 'dia fechado', 'dias fechados')}, com as taxas do anúncio)</span>
          <span className={`${valor} text-right`}>{formatBRL(gastoFechado)}</span>
          <span>
            Anúncio dos {plural(diasQueFaltam, 'dia que falta', 'dias que faltam')}, hoje incluído: {formatBRL(porDia)} por dia, a{' '}
            {media}
          </span>
          <span className={`${valor} text-right`}>{formatBRL(eq.fixos.anuncios - gastoFechado)}</span>
          <span>Custos variáveis do mês inteiro (já lançados e a pagar)</span>
          <span className={`${valor} text-right`}>{formatBRL(eq.fixos.custosVariaveis)}</span>
          <span>Perda com frustração (a maior: mês anterior inteiro ou este mês)</span>
          <span className={`${valor} text-right`}>{formatBRL(eq.fixos.frustracao)}</span>
          <span className={`${forte} border-t border-line pt-1`}>Custos do mês inteiro</span>
          <span className={`${valor} font-semibold text-right border-t border-line pt-1`}>{formatBRL(eq.fixos.total)}</span>
        </div>
      </div>

      <p className="m-0">
        <span className={forte}>Mínimo do mês</span> = custos do mês inteiro ÷ {fator}. É o recebido que deixa o lucro real da
        Demonstração em zero. Para um lucro desejado, soma o lucro ÷ {fator}.
      </p>

      <p className="m-0">
        <span className={forte}>Projeção do mês.</span> O veredito compara o mínimo com a projeção do recebido do mês
        inteiro, no mesmo ritmo dos anúncios: o mínimo já paga o anúncio dos dias que faltam, então a projeção conta as
        vendas que esse anúncio traz. O dia de hoje fica fora do ritmo porque ainda está pela metade.
      </p>

      {temMargem && (
        <>
          <p className="m-0">
            <span className={forte}>Com o que já foi gasto e as contas do mês</span> = (lucro real até hoje − contas a pagar
            até {fimDoMes}) ÷ {fator}. É a foto de agora: supõe que nenhum anúncio novo seja feito. Como o tráfego roda todo
            dia, esse número sobe com o anúncio do dia (na média, uns{' '}
            <span className={valor}>{formatBRL(Math.round(porDia / margem))}</span> a mais por dia) e desce com cada pagamento
            que entra.
          </p>
          <p className="m-0">
            <span className={forte}>E se investir mais ou menos que a média?</span> Cada {formatBRL(1000_00)} a mais em
            anúncio pede <span className={valor}>{formatBRL(Math.round(1000_00 / margem))}</span> a mais recebidos; investindo
            menos, o número desce. A conta se refaz a cada sincronização do Meta, com o gasto real, e no último dia do mês
            vira o valor exato.
          </p>
        </>
      )}

      <p className="m-0">
        <span className={forte}>E o CPA?</span> Ele não muda o quanto precisa entrar: decide quantas vendas o anúncio traz e,
        com isso, se o mês chega lá. Isso está na projeção do mês, no bloco "Mínimo do mês" ({formatBRL(eq.projecao)} no
        ritmo de hoje).
      </p>
      <p className="m-0 text-dim2">Lançou, mudou ou apagou um custo em Custos variáveis? Os números desta tela mudam juntos.</p>
    </ComoCalculamos>
  );
}

/** As contas de Custos Variáveis que vencem depois de hoje, ainda neste mês. */
function ContasAPagar({
  contas,
  total,
  fimDoMes,
  nomeCategoria,
}: {
  contas: EquilibrioMes['custosDoMes']['contas'];
  total: number;
  fimDoMes: string;
  nomeCategoria: Map<string, string>;
}) {
  if (contas.length === 0) {
    return (
      <div className={`${MARGEM} py-3 border-t border-line text-corpo text-dim`}>
        Nenhuma conta a pagar até {fimDoMes} lançada em Custos variáveis.
      </div>
    );
  }
  return (
    <details className="group border-t border-line" open={contas.length <= 6}>
      <summary
        className={`${MARGEM} py-3 cursor-pointer select-none list-none flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 hover:bg-hover transition-colors`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <ChevronRight size={14} className="text-dim2 shrink-0 self-center group-open:rotate-90" />
          <span className="text-corpo font-medium text-tx">Contas a pagar até {fimDoMes}</span>
          <span className="text-legenda text-dim">{plural(contas.length, 'conta', 'contas')}, já nos números abaixo</span>
        </span>
        <span className="mono text-corpo font-semibold text-tx whitespace-nowrap">{formatBRL(total)}</span>
      </summary>
      <div className={`${MARGEM} pb-4 grid grid-cols-[auto_1fr_auto] gap-x-4 gap-y-2 text-corpo`}>
        {contas.map((c) => (
          <Fragment key={`${c.custoId}-${c.dia}`}>
            <span className="mono text-dim">{formatDiaMes(c.dia)}</span>
            <span className="min-w-0 text-tx2 break-words">
              {c.descricao}
              <span className="block text-legenda text-dim2">{(c.categoria_id && nomeCategoria.get(c.categoria_id)) || 'Sem categoria'}</span>
            </span>
            <span className="mono text-right text-tx whitespace-nowrap">{formatBRL(c.valor)}</span>
          </Fragment>
        ))}
      </div>
    </details>
  );
}

function ColunaMeta({
  titulo,
  q,
  eq,
  destaque,
  className = '',
}: {
  titulo: string;
  q: ReturnType<typeof quantoPrecisaEntrar>;
  eq: EquilibrioMes;
  destaque?: boolean;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${MARGEM} py-4 ${destaque ? 'bg-card2' : ''} ${className}`}>
      <div className="text-corpo font-semibold text-tx">{titulo}</div>

      <div className="mt-3 text-legenda text-dim">Falta entrar, com o que já foi gasto e as contas do mês já lançadas</div>
      {q.agora === 0 ? (
        <div className="mono mt-1 text-numero font-semibold text-grn">Já chegou</div>
      ) : (
        <div className="mono mt-1 text-numero font-semibold tracking-tight text-tx">{q.agora != null ? formatBRL(q.agora) : '—'}</div>
      )}

      <div className="mt-3 pt-3 border-t border-line text-legenda text-dim">O mês precisa receber, com o anúncio dos dias que faltam</div>
      <div className="mono mt-1 text-numero font-semibold tracking-tight text-tx">{q.mes != null ? formatBRL(q.mes) : '—'}</div>
      <div className="mt-1 text-legenda text-dim2">
        {q.faltaMes === 0 ? (
          <span className="text-grn">Já entrou o suficiente</span>
        ) : (
          <>
            Faltam <span className="mono text-tx2">{q.faltaMes != null ? formatBRL(q.faltaMes) : '—'}</span>,{' '}
            <span className="mono text-tx2">{q.porDia != null ? formatBRL(q.porDia) : '—'}</span> por dia nos{' '}
            {plural(eq.diasRestantes, 'dia que falta', 'dias que faltam')}
          </>
        )}
      </div>
    </div>
  );
}

// ── 2. Recebido por dia × mínimo por dia ─────────────────────

function GraficoDias({ dados, minimoDia }: { dados: { data: string; rotulo: string; valor: number }[]; minimoDia: number | null }) {
  const compacto = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : `${Math.round(v)}`);
  return (
    <div className="px-2 lg:px-3 pt-4 pb-2">
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={HEX.grade} />
          <XAxis dataKey="rotulo" tick={{ fill: HEX.eixo, fontSize: 12 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis tick={{ fill: HEX.eixo, fontSize: 12 }} tickLine={false} axisLine={false} width={38} tickFormatter={compacto} />
          <Tooltip
            cursor={{ fill: HEX.eixo, fillOpacity: 0.12 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as { data: string; valor: number };
              return (
                <div className={TOOLTIP}>
                  <div className="text-dim2">{formatDiaMes(d.data)}</div>
                  <div className="mono font-semibold">{brl(d.valor)}</div>
                </div>
              );
            }}
          />
          {/* extendDomain: a linha aparece mesmo quando todos os dias ficam abaixo dela. */}
          {minimoDia != null && (
            <ReferenceLine y={minimoDia} ifOverflow="extendDomain" stroke={HEX.neutro} strokeDasharray="5 4" strokeWidth={1.5} />
          )}
          {/* Verde quando o dia passou do mínimo (cor com significado); dourado quando ficou abaixo. */}
          <Bar dataKey="valor" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {dados.map((d) => (
              <Cell key={d.data} fill={minimoDia != null && d.valor >= minimoDia ? HEX.verde : HEX.ouro} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 5. Carteira da cobrança hoje ─────────────────────────────

function CarteiraCobranca({ fila }: { fila: ReturnType<typeof filaDeCobranca> }) {
  return (
    <Panel
      title="Carteira da cobrança"
      hint={`Hoje · ${plural(fila.total.qtd, 'entregue', 'entregues')} sem pagar, ${brl(fila.total.valor)}`}
      info={
        <>
          <p className="m-0">
            Pedidos entregues ou em cobrança que ainda não pagaram, por dias desde a entrega
            {fila.semDiaDaEntrega > 0 && ` (${plural(fila.semDiaDaEntrega, 'conta', 'contam')} do dia do pedido, sem o dia da entrega)`}.
            Quanto mais velho, mais difícil de receber: acima de 15 dias é o que mais escapa.
          </p>
          <p className="m-0">"Devem entrar" é 80% do valor dos entregues sem pagar.</p>
        </>
      }
    >
      <div className={`${GRADE} grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6`}>
        {FAIXAS.map((f) => {
          const x = fila.porFaixa[f.id];
          const velho = f.id === '16+';
          return (
            <Stat
              key={f.id}
              label={f.rotulo}
              value={brl(x.valor)}
              tom={velho && x.qtd > 0 ? 'ruim' : 'neutro'}
              sub={plural(x.qtd, 'pedido', 'pedidos')}
            />
          );
        })}
        <Stat
          label="Negociação ou jurídico"
          value={brl(fila.totalNegociacao.valor)}
          tom={fila.totalNegociacao.qtd > 0 ? 'aviso' : 'neutro'}
          sub={plural(fila.totalNegociacao.qtd, 'pedido', 'pedidos')}
        />
        <Stat label="Devem entrar (80%)" value={brl(fila.total.valor * 0.8)} sub="Dos entregues sem pagar" />
      </div>
    </Panel>
  );
}

// ── 6. Conversão por grupo ───────────────────────────────────

function TabelaConversao({
  titulo,
  coluna,
  linhas,
  total,
}: {
  titulo: string;
  coluna: string;
  linhas: ConversaoGrupo[];
  total: Conversao;
}) {
  // Pinta a conversão em R$ só com significado: bem abaixo da média vermelho, bem acima verde.
  const corDe = (v: number | null) =>
    v == null || total.pct_valor == null ? 'text-tx' : v < total.pct_valor - 0.05 ? 'text-red' : v > total.pct_valor + 0.05 ? 'text-grn' : 'text-tx';
  return (
    <Panel
      title={titulo}
      hint="Pedidos feitos no período"
      info={
        <p className="m-0">
          Conversão = R$ recebido ÷ R$ agendado. Em vermelho, mais de 5 pontos abaixo do total; em verde, mais de 5 acima.
        </p>
      }
    >
      {linhas.length === 0 ? (
        <Vazio>Nenhum pedido no período.</Vazio>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap">
            <thead>
              <tr>
                <th className={`${TH} ${MARGEM}`}>{coluna}</th>
                <th className={`${TH} text-right px-3`}>Agendado</th>
                <th className={`${TH} text-right px-3`}>Recebido</th>
                <th className={`${TH} text-right px-3`}>Conversão</th>
                <th className={`${TH} text-right ${MARGEM}`}>Dos resolvidos</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.grupo} className="border-t border-line hover:bg-hover transition-colors">
                  <td className={`${TD} ${MARGEM} font-medium`}>
                    <span className="block max-w-40 truncate">{l.grupo}</span>
                  </td>
                  <td className={`${TD} px-3 text-right`}>
                    <div className="mono">{brl(l.valor)}</div>
                    <div className="text-legenda text-dim2">{plural(l.qtd, 'pedido', 'pedidos')}</div>
                  </td>
                  <td className={`${TD} px-3 text-right mono`}>{brl(l.recebido)}</td>
                  <td className={`${TD} px-3 text-right mono font-semibold ${corDe(l.pct_valor)}`}>{pct(l.pct_valor)}</td>
                  <td className={`${TD} ${MARGEM} text-right`}>
                    <div className="mono">{pct(l.pct_resolvidos)}</div>
                    <div className="text-legenda text-dim2">
                      {l.pagos} pagos · {l.perdidos} frustr.
                    </div>
                  </td>
                </tr>
              ))}
              <tr className="border-t border-line bg-card2">
                <td className={`${TD} ${MARGEM} font-semibold`}>Total</td>
                <td className={`${TD} px-3 text-right mono font-semibold`}>{brl(total.valor)}</td>
                <td className={`${TD} px-3 text-right mono font-semibold`}>{brl(total.recebido)}</td>
                <td className={`${TD} px-3 text-right mono font-semibold`}>{pct(total.pct_valor)}</td>
                <td className={`${TD} ${MARGEM} text-right mono font-semibold`}>{pct(total.pct_resolvidos)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

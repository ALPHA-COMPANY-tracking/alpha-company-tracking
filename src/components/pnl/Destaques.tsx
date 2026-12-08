import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, Pencil, Plus, X } from 'lucide-react';
import type { AfterpayDaily, CustoVariavel, Pedido, Periodo } from '@/types';
import type { PnlResult, PnlOptions } from '@/lib/pnl';
import { calcularPnl } from '@/lib/pnl';
import { formatBRL, formatPercent, safeDiv } from '@/lib/money';
import { diasInclusivos, hojeIso } from '@/lib/dates';
import { HEX } from '@/lib/cores';
import {
  legendaSerie,
  periodoAnterior,
  rotuloComparacao,
  serieTendencia,
  variacao,
} from '@/lib/tendencia';
import { AreaTendencia, type PontoArea } from '@/components/viz/AreaTendencia';
import { MoneyInput } from '@/components/MoneyInput';

const KEY_META = 'afterpay-pnl:meta-diaria';

function lerMeta(): number {
  try {
    return Number(localStorage.getItem(KEY_META)) || 0;
  } catch {
    return 0;
  }
}

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Rótulo do card e, embaixo, a contagem (sem ícone nem selo: o período está no topo). */
function Cabecalho({ rotulo, sub }: { rotulo: string; sub: string }) {
  return (
    <div className="min-w-0">
      <div className="text-corpo font-medium text-dim">{rotulo}</div>
      <div className="text-legenda text-dim2">{sub}</div>
    </div>
  );
}

/**
 * "↘ 63%  vs. ontem R$ 6.380,00". A seta segue o número; a COR segue o
 * que é bom para o negócio — gastar menos em anúncio é seta para baixo
 * em verde.
 */
function Variacao({
  atual,
  anterior,
  maiorEhMelhor,
  rotulo,
}: {
  atual: number;
  anterior: number;
  maiorEhMelhor: boolean;
  rotulo: string;
}) {
  const v = variacao(atual, anterior);
  const subiu = atual >= anterior;
  const bom = atual === anterior ? true : subiu === maiorEhMelhor;
  const cor = bom ? 'text-grn' : 'text-red';
  const Seta = subiu ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2 text-legenda">
      {v === null ? (
        <span className="font-semibold text-dim2">—</span>
      ) : (
        <span className={`inline-flex items-center gap-0.5 font-semibold ${cor}`}>
          <Seta size={14} strokeWidth={2.4} />
          {formatPercent(Math.abs(v)).replace(',0%', '%')}
        </span>
      )}
      <span className="text-dim2 whitespace-nowrap">
        {rotulo}: <span className="mono text-tx2">{formatBRL(anterior)}</span>
      </span>
    </div>
  );
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-card border border-line rounded-xl p-4 lg:p-5 flex flex-col ${className}`}>{children}</div>;
}

/** Barra de meta dentro do card de pagamentos. A meta fica salva neste aparelho. */
function MetaDiaria({ aprovado, dias }: { aprovado: number; dias: number }) {
  const [meta, setMeta] = useState(lerMeta);
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState(meta);

  function salvar() {
    try {
      localStorage.setItem(KEY_META, String(rascunho));
    } catch {
      /* ignora */
    }
    setMeta(rascunho);
    setEditando(false);
  }

  // Num período de vários dias a meta vira meta diária × dias.
  const alvo = meta * dias;
  const pct = alvo > 0 ? Math.min(1, aprovado / alvo) : 0;
  const rotulo = dias === 1 ? 'Meta diária' : `Meta de ${dias} dias`;

  if (editando) {
    return (
      <div className="mt-4 pt-4 border-t border-line flex items-center gap-2">
        <span className="text-legenda font-medium text-tx shrink-0">Meta diária</span>
        <div className="flex-1 min-w-0">
          <MoneyInput cents={rascunho} onChange={setRascunho} autoFocus />
        </div>
        <button onClick={salvar} title="Salvar" aria-label="Salvar" className="grid place-items-center w-8 h-8 rounded-lg text-tx hover:bg-hover shrink-0">
          <Check size={15} />
        </button>
        <button onClick={() => setEditando(false)} title="Cancelar" aria-label="Cancelar" className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover shrink-0">
          <X size={15} />
        </button>
      </div>
    );
  }

  if (meta <= 0) {
    return (
      <button
        onClick={() => {
          setRascunho(0);
          setEditando(true);
        }}
        className="mt-4 pt-4 border-t border-line flex items-center gap-2 text-legenda font-medium text-dim hover:text-tx transition-colors"
      >
        <Plus size={14} /> Definir meta diária
      </button>
    );
  }

  return (
    <button
      onClick={() => {
        setRascunho(meta);
        setEditando(true);
      }}
      title="Alterar a meta"
      className="group mt-4 pt-4 border-t border-line flex flex-col gap-2 text-left"
    >
      {/* Duas linhas: em card estreito os valores não cabem ao lado da barra. */}
      <span className="flex items-center justify-between gap-2">
        <span className="text-legenda font-medium text-tx whitespace-nowrap">
          {rotulo} <Pencil size={12} className="inline text-dim2 opacity-0 group-hover:opacity-100 -mt-0.5" />
        </span>
        <span className="mono text-legenda font-semibold text-tx shrink-0">{Math.round(pct * 100)}%</span>
      </span>
      <span className="block h-2 rounded-full bg-trilha overflow-hidden">
        <span className="block h-full rounded-full bg-gold" style={{ width: `${pct * 100}%` }} />
      </span>
      <span className="block mono text-legenda text-dim2">
        {formatBRL(aprovado)} de {formatBRL(alvo)}
      </span>
    </button>
  );
}

/**
 * Topo da Demonstração de Resultados, no modelo de dashboard com
 * tendência: agendado e pagamentos em destaque, anúncios e lucro ao lado.
 */
export function Destaques({
  pnl,
  periodo,
  dailies,
  custos,
  pedidos,
  opts,
}: {
  pnl: PnlResult;
  periodo: Periodo;
  dailies: AfterpayDaily[];
  custos: CustoVariavel[];
  pedidos: Pedido[];
  opts: PnlOptions;
}) {
  const hoje = hojeIso();
  const comparar = rotuloComparacao(periodo, hoje);
  const legenda = legendaSerie(periodo);
  const dias = diasInclusivos(periodo.inicio, periodo.fim);

  const antes = useMemo(
    () => calcularPnl(dailies, custos, periodoAnterior(periodo), opts, pedidos),
    [dailies, custos, periodo, opts, pedidos],
  );
  const serie = useMemo(() => serieTendencia(dailies, custos, pedidos, periodo, opts), [dailies, custos, pedidos, periodo, opts]);

  const pontos = (campo: 'agendado' | 'aprovado' | 'ads' | 'lucro'): PontoArea[] =>
    serie.map((p) => ({ rotulo: dm(p.data), valor: p[campo] / 100, exibir: formatBRL(p[campo]) }));

  // Como o BlueSales: sem os custos variáveis (o Demonstrativo abaixo tem o lucro completo).
  const lucroPositivo = pnl.lucro_sem_variaveis >= 0;
  const corLucro = lucroPositivo ? HEX.verde : HEX.vermelho;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 lg:gap-5">
      {/* Faturamento agendado: o destaque dourado da tela. */}
      <Card className="xl:col-span-4 2xl:col-span-5">
        <Cabecalho rotulo="Faturamento agendado" sub={`${pnl.qtd_agendados} agendamento${pnl.qtd_agendados === 1 ? '' : 's'}`} />
        <div className="mono text-destaque font-semibold tracking-tight mt-4 text-gold2">{formatBRL(pnl.valor_agendado)}</div>
        <Variacao atual={pnl.valor_agendado} anterior={antes.valor_agendado} maiorEhMelhor rotulo={comparar} />
        <div className="mt-auto pt-4 -mx-1">
          <AreaTendencia dados={pontos('agendado')} cor={HEX.ouro} id="tend-agendado" altura={150} />
        </div>
        <div className="text-legenda text-dim2 mt-1">{legenda}</div>
      </Card>

      {/* Pagamentos aprovados: dinheiro que entrou, em verde. */}
      <Card className="xl:col-span-4">
        <Cabecalho
          rotulo="Pagamentos aprovados"
          sub={`${pnl.qtd_pagamentos} pagamento${pnl.qtd_pagamentos === 1 ? '' : 's'} aprovado${pnl.qtd_pagamentos === 1 ? '' : 's'}`}
        />
        <div className="mono text-destaque font-semibold tracking-tight mt-4 text-grn">{formatBRL(pnl.receita_aprovada)}</div>
        <Variacao atual={pnl.receita_aprovada} anterior={antes.receita_aprovada} maiorEhMelhor rotulo={comparar} />
        <div className="mt-auto pt-4 -mx-1">
          <AreaTendencia dados={pontos('aprovado')} cor={HEX.verde} id="tend-aprovado" altura={110} />
        </div>
        <div className="text-legenda text-dim2 mt-1">{legenda}</div>
        <MetaDiaria aprovado={pnl.receita_aprovada} dias={dias} />
      </Card>

      {/* Coluna da direita: anúncios e lucro */}
      <div className="md:col-span-2 xl:col-span-4 2xl:col-span-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4 lg:gap-5">
        <Card>
          <Cabecalho
            rotulo="Gastos em anúncios"
            sub={pnl.investimento_ads > 0 ? `${formatPercent(safeDiv(pnl.investimento_ads, pnl.valor_agendado))} do agendado` : 'Nenhum registro'}
          />
          <div className="flex items-end justify-between gap-3 mt-auto pt-4">
            <div className="min-w-0">
              <div className="mono text-numero font-semibold tracking-tight text-tx whitespace-nowrap">{formatBRL(pnl.investimento_ads)}</div>
              <Variacao atual={pnl.investimento_ads} anterior={antes.investimento_ads} maiorEhMelhor={false} rotulo={comparar} />
            </div>
            <div className="w-[38%] max-w-[150px] shrink-0">
              <AreaTendencia dados={pontos('ads')} cor={HEX.neutro} id="tend-ads" altura={56} eixo={false} ponto={false} />
            </div>
          </div>
        </Card>

        <Card>
          <Cabecalho
            rotulo={lucroPositivo ? 'Lucro total' : 'Prejuízo total'}
            sub={`Sem custos variáveis e frustração · margem ${formatPercent(pnl.margem_sem_variaveis)}`}
          />
          <div className="flex items-end justify-between gap-3 mt-auto pt-4">
            <div className="min-w-0">
              <div className={`mono text-numero font-semibold tracking-tight whitespace-nowrap ${lucroPositivo ? 'text-grn' : 'text-red'}`}>
                {formatBRL(pnl.lucro_sem_variaveis)}
              </div>
              <Variacao atual={pnl.lucro_sem_variaveis} anterior={antes.lucro_sem_variaveis} maiorEhMelhor rotulo={comparar} />
            </div>
            <div className="w-[38%] max-w-[150px] shrink-0">
              <AreaTendencia dados={pontos('lucro')} cor={corLucro} id="tend-lucro" altura={56} eixo={false} ponto={false} />
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

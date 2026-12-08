import { formatBRL, formatPercent } from '@/lib/money';
import type { PnlResult } from '@/lib/pnl';
import type { Fatia, Situacao } from '@/lib/indicadores';
import { MARGEM, Panel } from '@/components/ui';

/**
 * Do agendado ao aprovado. Em rota e o resto sem pagar saem da ETAPA de
 * cada pedido agendado no período (a mesma conta da Visualização), e não
 * de "agendado − aprovado": o aprovado tem pagamentos de pedidos agendados
 * antes do período, que não fazem parte deste agendado.
 */
export function GapBlock({
  pnl,
  situacao,
  pagosDeAntes,
  conversao,
  antecipados = 0,
}: {
  pnl: PnlResult;
  situacao: Record<Situacao, Fatia>;
  pagosDeAntes: number;
  /** Pagamentos sem os antecipados ÷ agendamentos — como o P&L do BlueSales (conversaoDoGap). */
  conversao: number;
  /** Pagamentos de venda antecipada no período (fora da conversão). */
  antecipados?: number;
}) {
  const pct = Math.min(100, Math.max(0, conversao * 100));
  const { rota, preparo, aguardando, negociacao, frustracao } = situacao;
  // Sem pagar e fora da rua: ainda não saiu, já foi entregue e não pagou,
  // ou travou na negociação/jurídico.
  const foraDaRota = {
    qtd: preparo.qtd + aguardando.qtd + negociacao.qtd,
    valor: preparo.valor + aguardando.valor + negociacao.valor,
  };

  return (
    <Panel
      title="Gap entre agendado e aprovado"
      hint={`${formatPercent(conversao)} de conversão${antecipados > 0 ? `, sem ${antecipados} venda${antecipados === 1 ? '' : 's'} antecipada${antecipados === 1 ? '' : 's'}` : ''}`}
      info={
        <>
          <p className="m-0">
            Em rota é só o que está na rua: enviado, saiu para entrega ou para retirar nos Correios (o mesmo número da
            Visualização). Fora da rota, sem pagar: {preparo.qtd} a enviar, {aguardando.qtd} entregues ou cobrados e{' '}
            {negociacao.qtd} em negociação ou jurídico. Frustração (roubo, devolução, cancelado) não entra em nenhum dos dois.
          </p>
          {pagosDeAntes > 0 && (
            <p className="m-0">
              O aprovado inclui {pagosDeAntes} pagamentos de pedidos agendados antes do período. Por isso agendado menos
              aprovado não é o que falta receber.
            </p>
          )}
          {antecipados > 0 && <p className="m-0">A conversão não conta as vendas antecipadas.</p>}
        </>
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 -ml-px -mt-px">
        <Num label="Agendado" value={formatBRL(pnl.valor_agendado)} sub={`${pnl.qtd_agendados} pedidos`} />
        <Num
          label="Aprovado"
          value={formatBRL(pnl.receita_aprovada)}
          sub={`${pnl.qtd_pagamentos} pagamentos${pagosDeAntes > 0 ? `, ${pagosDeAntes} de pedidos de antes` : ''}`}
          color={pnl.receita_aprovada > 0 ? 'text-grn' : undefined}
        />
        <Num label="Frustrado" value={formatBRL(frustracao.valor)} sub={`${frustracao.qtd} pedidos, não entra`} color={frustracao.valor > 0 ? 'text-red' : undefined} />
        <Num label="Sem pagar, fora da rota" value={formatBRL(foraDaRota.valor)} sub={`${foraDaRota.qtd} pedidos`} color={foraDaRota.valor > 0 ? 'text-yel' : undefined} />
        {/* Ocupa a sobra da última fileira (2 e 3 colunas) para a grade fechar. */}
        <Num label="Em rota" value={formatBRL(rota.valor)} sub={`${rota.qtd} pedidos na rua`} className="col-span-2 xl:col-span-1" />
      </div>

      <div className={`${MARGEM} py-4 border-t border-line flex items-center gap-3`}>
        <div className="flex-1 h-2 bg-trilha rounded-full overflow-hidden">
          <div className="h-full rounded-full bg-grn" style={{ width: `${pct}%` }} />
        </div>
        <span className="mono text-legenda text-dim2 shrink-0">{formatPercent(conversao)}</span>
      </div>
    </Panel>
  );
}

function Num({
  label,
  value,
  sub,
  color = 'text-tx',
  className = '',
}: {
  label: string;
  value: string;
  sub: string;
  color?: string;
  className?: string;
}) {
  return (
    <div className={`border-l border-t border-line ${MARGEM} py-3 lg:py-4 min-w-0 ${className}`}>
      <div className="text-legenda text-dim">{label}</div>
      <div className={`mono text-numero font-semibold mt-1 whitespace-nowrap ${color}`}>{value}</div>
      <div className="text-legenda text-dim2 mt-1">{sub}</div>
    </div>
  );
}

import { useMemo } from 'react';
import { BadgeCheck, Ban, BarChart3, Crosshair, PackageX, Target, TriangleAlert, TrendingDown } from 'lucide-react';
import type { Periodo } from '@/types';
import { formatBRL, formatBRLCompact, formatMultiplier, formatPercent, reaisToCents, safeDiv } from '@/lib/money';
import { formatDiaMes } from '@/lib/dates';
import { calcularPnl } from '@/lib/pnl';
import { agregarPedidos, CANCELADO_NO_AGENDADO } from '@/lib/pedidos';
import { pagosDaSafra, situacaoDosAgendados } from '@/lib/indicadores';
import { conversaoDoGap, conversaoDoPeriodo } from '@/lib/metricasAprovados';
import { FRUSTRACAO_PREVISTA } from '@/lib/previsao';
import { planosSemCusto } from '@/lib/custosConfig';
import { useData } from '@/store/DataProvider';
import { KpiCard, Panel } from '@/components/ui';
import { Demonstrativo } from '@/components/pnl/Demonstrativo';
import { GapBlock } from '@/components/pnl/GapBlock';
import { BarsVertical } from '@/components/viz/BarsVertical';
import { Destaques } from '@/components/pnl/Destaques';
import { COR } from '@/lib/cores';
import { saudacao } from '@/lib/saudacao';
import type { RegistroAlertas } from '@/store/useRegistroAlertas';
import { AvisoAlertas } from '@/components/alertas/AvisoAlertas';

// O Lucro Real SEMPRE desconta o custo real de frustração (produto + frete,
// pelas regras de custo), como o Lucro Líquido do BlueSales desde 30/09/2026.
// Jonas, 22/10/2026: o resultado tem que ser o positivo/negativo de verdade —
// a opção "Nada" (frustrados fora do lucro) saiu da tela. Fora do componente
// para ser sempre o mesmo objeto: os gráficos do topo refazem o P&L dia a dia.
const OPCOES_PNL = { descontarFrustrados: 'real' } as const;

export function PnlScreen({
  nome = 'Jonas',
  periodo,
  onAddCusto,
  onLancarManual,
  alertas,
  onVerAlertas,
}: {
  /** Quem está logado — para a saudação no celular. */
  nome?: string;
  periodo: Periodo;
  onAddCusto: () => void;
  onLancarManual?: () => void;
  /** Registro de alertas de clientes (aviso no topo). */
  alertas?: RegistroAlertas;
  onVerAlertas?: () => void;
}) {
  const { dailies, custos, categorias, pedidos } = useData();
  const opts = OPCOES_PNL;
  const pnl = useMemo(() => calcularPnl(dailies, custos, periodo, opts, pedidos), [dailies, custos, periodo, opts, pedidos]);

  const vazio = pnl.receita_aprovada === 0 && pnl.custos_totais_reais === 0;

  // Onde está cada pedido agendado no período — a mesma conta da Visualização.
  const situacao = useMemo(() => situacaoDosAgendados(pedidos, periodo), [pedidos, periodo]);
  const pagosDeAntes = useMemo(() => pnl.qtd_pagamentos - pagosDaSafra(pedidos, periodo), [pnl.qtd_pagamentos, pedidos, periodo]);
  // Conversão do Gap = a do P&L do BlueSales (sem as vendas antecipadas).
  const conversaoPeriodo = useMemo(() => conversaoDoPeriodo(pedidos, periodo), [pedidos, periodo]);

  // Desempenho por vendedor no período (fonte: pedidos do BlueSales).
  const agg = useMemo(() => agregarPedidos(pedidos, periodo), [pedidos, periodo]);
  // Dos agendamentos do período, quantos frustraram (mesma safra: a
  // frustração conta no mês do pedido). Cancelado não entra (card próprio).
  const taxaFrustracao = safeDiv(pnl.qtd_frustrados, pnl.qtd_agendados);
  // Filtra quem ficou zerado: um vendedor entra na lista só por ter tido
  // pagamento no período, e apareceria como barra vazia.
  const barrasAgendado = useMemo(
    () =>
      [...agg.porAtendente]
        .filter((a) => a.valor_agendado > 0)
        .sort((a, b) => b.valor_agendado - a.valor_agendado)
        .map((a) => ({ label: a.nome, value: a.valor_agendado, display: formatBRLCompact(reaisToCents(a.valor_agendado)) })),
    [agg],
  );
  const barrasPedidos = useMemo(
    () =>
      [...agg.porAtendente]
        .filter((a) => a.pedidos > 0)
        .sort((a, b) => b.pedidos - a.pedidos)
        .map((a) => ({ label: a.nome, value: a.pedidos, display: String(a.pedidos) })),
    [agg],
  );

  // Plano sem custo cadastrado entra na conta valendo ZERO e infla o
  // lucro sem nada denunciar. Melhor um aviso feio do que um número
  // bonito e errado.
  const semCusto = useMemo(() => planosSemCusto(pedidos, periodo), [pedidos, periodo]);

  return (
    <div className="flex flex-col gap-4">
      {/* Pedido que chegou do BlueSales com alerta de cliente (duplicado, roubo…) */}
      {alertas?.registro && (
        <AvisoAlertas
          registro={alertas.registro}
          pedidos={pedidos}
          onVisto={alertas.marcarVisto}
          onVerTodos={() => onVerAlertas?.()}
        />
      )}
      {semCusto.length > 0 && (
        <div className="flex items-start gap-3 rounded-[12px] border border-yel/40 bg-yel/[0.07] px-4 py-[13px]">
          <TriangleAlert size={17} className="text-yel shrink-0 mt-[1px]" />
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-yel">
              {semCusto.length === 1 ? 'Um plano vendido não tem custo cadastrado' : `${semCusto.length} planos vendidos não têm custo cadastrado`}
            </div>
            <div className="text-[12.5px] text-dim mt-[3px] leading-relaxed">
              Enquanto isso, {semCusto.length === 1 ? 'ele entra' : 'eles entram'} na conta com{' '}
              <b className="text-tx">custo de produto R$ 0,00</b> — o lucro e a margem estão acima do real. Me avise
              para eu cadastrar:
              <span className="block mono text-[11.5px] text-tx2 mt-1.5">{semCusto.join(' · ')}</span>
            </div>
          </div>
        </div>
      )}

      {/* Saudação no celular — no computador ela fica na barra do topo. */}
      <div className="lg:hidden px-0.5">
        <div className="text-[19px] font-extrabold text-tx tracking-tight">{saudacao()}, {nome}! 👋</div>
        <div className="text-[12.5px] text-dim mt-0.5">Aqui está o resumo da sua operação.</div>
      </div>

      {/* Topo com tendência: agendado, pagamentos, anúncios e lucro. */}
      <Destaques pnl={pnl} periodo={periodo} dailies={dailies} custos={custos} pedidos={pedidos} opts={opts} />

      {vazio ? (
        <Panel>
          <div className="p-10 text-center">
            {agg.qtd_agendados > 0 ? (
              <>
                <div className="text-[15px] font-semibold text-tx mb-2">Nenhum pagamento aprovado ainda</div>
                <div className="text-[13px] text-dim mb-5">
                  Você tem <b className="text-tx">{agg.qtd_agendados} agendamento{agg.qtd_agendados > 1 ? 's' : ''}</b>{' '}
                  somando <b className="text-gold2">{formatBRL(reaisToCents(agg.valor_agendado))}</b>. O P&L aparece
                  quando o primeiro pagamento entrar.
                </div>
              </>
            ) : (
              <>
                <div className="text-[15px] font-semibold text-tx mb-2">Nenhum dado neste período</div>
                <div className="text-[13px] text-dim mb-5">
                  Escolha outro período no topo, sincronize com o Afterpay ou lance os números manualmente.
                </div>
              </>
            )}
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {onLancarManual && (
                <button
                  onClick={onLancarManual}
                  className="px-4 py-[9px] rounded-[10px] text-[13px] font-semibold text-[#15120a] bg-gold-metal"
                >
                  Lançar Ads (Meta)
                </button>
              )}
              <button
                onClick={onAddCusto}
                className="px-4 py-[9px] rounded-[10px] text-[13px] font-semibold text-dim border border-line2 hover:text-tx"
              >
                Adicionar custo
              </button>
            </div>
          </div>
        </Panel>
      ) : (
        <>
          {/* Indicadores. Agendado, pagamentos, anúncios e lucro subiram
              para o topo; aqui fica o que complementa. Número com cor só
              quando a cor significa algo (custo, perda) — o resto em branco
              com o ícone dourado. */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 lg:gap-[14px]">
            <KpiCard
              Icon={TrendingDown}
              color={COR.vermelho}
              label="Custos Totais Reais"
              value={formatBRL(pnl.custos_totais_reais)}
              sub={`Afterpay ${formatBRL(pnl.custos_afterpay)} + var. ${formatBRL(pnl.custos_variaveis_total)}`}
            />
            {/* Sobre a MESMA safra do CPA e do ROAS: o que foi agendado no
                período e os custos que esses pedidos geram. É projeção — o
                caixa de verdade fica no Lucro Real, lá em cima. */}
            <KpiCard
              Icon={Target}
              color={COR.ouro}
              valueColor={COR.texto}
              label="Margem do agendado"
              value={formatPercent(pnl.margem_agendado)}
              sub={`${formatBRL(pnl.lucro_agendado)} de lucro projetado`}
            />
            <KpiCard
              Icon={TriangleAlert}
              color={COR.ambar}
              label="Frustrados"
              value={formatBRL(pnl.valor_frustrado)}
              sub={
                pnl.qtd_frustrados > 0
                  ? `${pnl.qtd_frustrados} pedido${pnl.qtd_frustrados === 1 ? '' : 's'} perdido${pnl.qtd_frustrados === 1 ? '' : 's'}`
                  : 'nenhum no período'
              }
            />
            {/* Cancelados criados no período. Desde 26/11/2026 ficam FORA do
                Faturamento Agendado, como no BlueSales (CANCELADO_NO_AGENDADO). */}
            <KpiCard
              Icon={Ban}
              color={COR.vermelho}
              label="Cancelados"
              value={formatBRL(reaisToCents(agg.valor_cancelados))}
              sub={
                agg.qtd_cancelados > 0
                  ? `${agg.qtd_cancelados} pedido${agg.qtd_cancelados === 1 ? '' : 's'} · ${CANCELADO_NO_AGENDADO ? 'dentro' : 'fora'} do agendado`
                  : 'nenhum no período'
              }
            />
            <KpiCard
              Icon={BadgeCheck}
              color={COR.ouro}
              valueColor={COR.texto}
              label="Ticket Médio"
              value={pnl.qtd_agendados ? formatBRL(Math.round(pnl.valor_agendado / pnl.qtd_agendados)) : '—'}
              sub={`sobre ${pnl.qtd_agendados} pedido${pnl.qtd_agendados === 1 ? '' : 's'} agendado${pnl.qtd_agendados === 1 ? '' : 's'}`}
            />
            <KpiCard
              Icon={Crosshair}
              color={COR.ouro}
              valueColor={COR.texto}
              label="CPA por agendamento"
              value={formatBRL(pnl.cpa)}
              sub={`sobre ${pnl.qtd_agendados} agendamento${pnl.qtd_agendados === 1 ? '' : 's'}`}
            />
            <KpiCard
              Icon={BarChart3}
              color={COR.ouro}
              valueColor={COR.texto}
              label="ROAS agendado"
              value={formatMultiplier(pnl.roas)}
              sub={`ROI real ${formatPercent(pnl.roi_real)}`}
            />
            {/* Os MESMOS pedidos do card Frustrados ÷ agendamentos do período.
                Âmbar até o limite de 20% (o da Previsão); acima, vermelho. */}
            <KpiCard
              Icon={PackageX}
              color={taxaFrustracao > FRUSTRACAO_PREVISTA ? COR.vermelho : COR.ambar}
              label="Taxa de frustração"
              value={formatPercent(taxaFrustracao)}
              sub={`${pnl.qtd_frustrados} de ${pnl.qtd_agendados} agendamentos · ${formatBRL(pnl.valor_frustrado)}`}
            />
          </div>

          <Demonstrativo
            pnl={pnl}
            categorias={categorias}
            custos={custos}
            periodo={periodo}
            onAddCusto={onAddCusto}
          />

          <GapBlock
            pnl={pnl}
            situacao={situacao}
            pagosDeAntes={pagosDeAntes}
            conversao={conversaoDoGap(pnl.conversao_agendado, conversaoPeriodo)}
            antecipados={conversaoPeriodo.antecipado.qtd}
          />
        </>
      )}

      {/* Desempenho dos vendedores — aparece sempre que houver agendamentos,
          mesmo antes do primeiro pagamento aprovado do período. */}
      {agg.qtd_agendados > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="Faturamento Agendado por Vendedor" hint={`${formatDiaMes(periodo.inicio)} a ${formatDiaMes(periodo.fim)} · R$`}>
            <BarsVertical data={barrasAgendado} gradId="pnl-vend-valor" />
          </Panel>

          <Panel title="Agendamentos por Vendedor" hint="quantidade de pedidos">
            <BarsVertical data={barrasPedidos} gradId="pnl-vend-qtd" />
          </Panel>
        </div>
      )}
    </div>
  );
}

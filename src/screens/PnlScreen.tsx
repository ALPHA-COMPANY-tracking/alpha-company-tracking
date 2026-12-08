import { useMemo } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { Periodo } from '@/types';
import { formatBRL, formatBRLCompact, formatMultiplier, formatPercent, reaisToCents, safeDiv } from '@/lib/money';
import { formatPeriodo } from '@/lib/dates';
import { calcularPnl } from '@/lib/pnl';
import { agregarPedidos, CANCELADO_NO_AGENDADO } from '@/lib/pedidos';
import { pagosDaSafra, situacaoDosAgendados } from '@/lib/indicadores';
import { conversaoDoGap, conversaoDoPeriodo } from '@/lib/metricasAprovados';
import { FRUSTRACAO_PREVISTA } from '@/lib/previsao';
import { planosSemCusto } from '@/lib/custosConfig';
import { useData } from '@/store/DataProvider';
import { Aviso, Button, Faixa, PageTitle, Panel, Stat } from '@/components/ui';
import { Demonstrativo } from '@/components/pnl/Demonstrativo';
import { GapBlock } from '@/components/pnl/GapBlock';
import { BarsVertical } from '@/components/viz/BarsVertical';
import { Destaques } from '@/components/pnl/Destaques';
import type { RegistroAlertas } from '@/store/useRegistroAlertas';
import { AvisoAlertas } from '@/components/alertas/AvisoAlertas';

// O Lucro Real SEMPRE desconta o custo real de frustração (produto + frete,
// pelas regras de custo), como o Lucro Líquido do BlueSales desde 30/09/2026.
// Jonas, 22/10/2026: o resultado tem que ser o positivo/negativo de verdade —
// a opção "Nada" (frustrados fora do lucro) saiu da tela. Fora do componente
// para ser sempre o mesmo objeto: os gráficos do topo refazem o P&L dia a dia.
const OPCOES_PNL = { descontarFrustrados: 'real' } as const;

export function PnlScreen({
  periodo,
  onAddCusto,
  onLancarManual,
  alertas,
  onVerAlertas,
}: {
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
    <div className="flex flex-col gap-4 lg:gap-5">
      {/* Pedido que chegou do BlueSales com alerta de cliente (duplicado, roubo…) */}
      {alertas?.registro && (
        <AvisoAlertas
          registro={alertas.registro}
          pedidos={pedidos}
          onVisto={alertas.marcarVisto}
          onVerTodos={() => onVerAlertas?.()}
        />
      )}
      <PageTitle title="Demonstração de resultados" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      {semCusto.length > 0 && (
        <Aviso
          tom="aviso"
          Icon={TriangleAlert}
          titulo={semCusto.length === 1 ? 'Um plano vendido não tem custo cadastrado' : `${semCusto.length} planos vendidos não têm custo cadastrado`}
        >
          Até o custo ser cadastrado, {semCusto.length === 1 ? 'ele entra' : 'eles entram'} na conta com custo de produto
          R$ 0,00, e o lucro e a margem ficam acima do real.
          <span className="block mono text-legenda text-tx2 mt-2">{semCusto.join(' · ')}</span>
        </Aviso>
      )}

      {/* Topo com tendência: agendado, pagamentos, anúncios e lucro. */}
      <Destaques pnl={pnl} periodo={periodo} dailies={dailies} custos={custos} pedidos={pedidos} opts={opts} />

      {vazio ? (
        <Panel>
          <div className="px-4 py-10 text-center">
            {agg.qtd_agendados > 0 ? (
              <>
                <div className="text-titulo font-semibold text-tx mb-2">Nenhum pagamento aprovado ainda</div>
                <div className="text-corpo text-dim mb-5">
                  {agg.qtd_agendados} agendamento{agg.qtd_agendados > 1 ? 's' : ''} somando{' '}
                  <span className="mono text-tx">{formatBRL(reaisToCents(agg.valor_agendado))}</span>. O P&L aparece quando o
                  primeiro pagamento entrar.
                </div>
              </>
            ) : (
              <>
                <div className="text-titulo font-semibold text-tx mb-2">Nenhum dado neste período</div>
                <div className="text-corpo text-dim mb-5">Escolha outro período no topo ou lance os números manualmente.</div>
              </>
            )}
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {onLancarManual && (
                <Button variante="principal" onClick={onLancarManual}>
                  Lançar anúncios (Meta)
                </Button>
              )}
              <Button onClick={onAddCusto}>Adicionar custo</Button>
            </div>
          </div>
        </Panel>
      ) : (
        <>
          {/* Indicadores que complementam o topo, numa faixa só. Cor só onde
              quer dizer algo: frustração é perda. */}
          <Faixa>
            <Stat
              label="Custos totais reais"
              value={formatBRL(pnl.custos_totais_reais)}
              sub={`Afterpay ${formatBRL(pnl.custos_afterpay)} + variáveis ${formatBRL(pnl.custos_variaveis_total)}`}
            />
            {/* Sobre a MESMA safra do CPA e do ROAS: o que foi agendado no
                período e os custos que esses pedidos geram. É projeção; o
                caixa de verdade fica no Lucro Real. */}
            <Stat
              label="Margem do agendado"
              value={formatPercent(pnl.margem_agendado)}
              sub={`${formatBRL(pnl.lucro_agendado)} de lucro projetado`}
            />
            <Stat
              label="Frustrados"
              value={formatBRL(pnl.valor_frustrado)}
              tom={pnl.qtd_frustrados > 0 ? 'ruim' : 'neutro'}
              sub={
                pnl.qtd_frustrados > 0
                  ? `${pnl.qtd_frustrados} pedido${pnl.qtd_frustrados === 1 ? '' : 's'}`
                  : 'Nenhum no período'
              }
            />
            {/* Cancelados criados no período. Desde 26/11/2026 ficam FORA do
                Faturamento Agendado (CANCELADO_NO_AGENDADO). */}
            <Stat
              label="Cancelados"
              value={formatBRL(reaisToCents(agg.valor_cancelados))}
              sub={
                agg.qtd_cancelados > 0
                  ? `${agg.qtd_cancelados} pedido${agg.qtd_cancelados === 1 ? '' : 's'}, ${CANCELADO_NO_AGENDADO ? 'dentro' : 'fora'} do agendado`
                  : 'Nenhum no período'
              }
            />
            <Stat
              label="Ticket médio"
              value={pnl.qtd_agendados ? formatBRL(Math.round(pnl.valor_agendado / pnl.qtd_agendados)) : '—'}
              sub={`${pnl.qtd_agendados} pedido${pnl.qtd_agendados === 1 ? '' : 's'} agendado${pnl.qtd_agendados === 1 ? '' : 's'}`}
            />
            <Stat label="CPA por agendamento" value={formatBRL(pnl.cpa)} />
            <Stat label="ROAS agendado" value={formatMultiplier(pnl.roas)} sub={`ROI real ${formatPercent(pnl.roi_real)}`} />
            {/* Os MESMOS pedidos do Frustrados ÷ agendamentos do período.
                Âmbar até o limite de 20% (o da Previsão); acima, vermelho. */}
            <Stat
              label="Taxa de frustração"
              value={formatPercent(taxaFrustracao)}
              tom={taxaFrustracao > FRUSTRACAO_PREVISTA ? 'ruim' : taxaFrustracao > 0 ? 'aviso' : 'neutro'}
              sub={`${pnl.qtd_frustrados} de ${pnl.qtd_agendados} agendamentos`}
            />
          </Faixa>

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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
          <Panel title="Faturamento agendado por vendedor">
            <BarsVertical data={barrasAgendado} gradId="pnl-vend-valor" />
          </Panel>

          <Panel title="Agendamentos por vendedor">
            <BarsVertical data={barrasPedidos} gradId="pnl-vend-qtd" />
          </Panel>
        </div>
      )}
    </div>
  );
}

import { useMemo } from 'react';
import type { Periodo } from '@/types';
import { formatBRL, formatBRLCompact } from '@/lib/money';
import { formatPeriodo } from '@/lib/dates';
import { calcularPnl } from '@/lib/pnl';
import { useData } from '@/store/DataProvider';
import { LogoMark, Wordmark } from '@/components/Logo';
import { Faixa, PageTitle, Panel, Stat, Vazio } from '@/components/ui';
import { BarsVertical } from '@/components/viz/BarsVertical';

/**
 * Tela para o print do Instagram: marca, período e os números do período,
 * sem nada de operação. O faturamento agendado é o único destaque dourado.
 */
export function InstagramScreen({ periodo }: { periodo: Periodo }) {
  const { dailies, custos, pedidos } = useData();

  const pnl = useMemo(
    () => calcularPnl(dailies, custos, periodo, { descontarFrustrados: 'real' }, pedidos),
    [dailies, custos, periodo, pedidos],
  );
  // Barras por atendente pela MESMA regra dos números ao lado (Faturamento
  // Agendado / Total de Pedidos): somam o que eles mostram. O Ranking usa a
  // regra do Ranking do BlueSales, que conta também o antecipado pago.
  const porAtendente = pnl.comissoes_por_vendedor;

  const porQtd = porAtendente
    .filter((l) => l.qtd_agendados > 0)
    .sort((a, b) => b.qtd_agendados - a.qtd_agendados)
    .map((l) => ({ label: l.nome, value: l.qtd_agendados, display: String(l.qtd_agendados) }));

  const porValor = porAtendente
    .filter((l) => l.agendado > 0)
    .sort((a, b) => b.agendado - a.agendado)
    .map((l) => ({ label: l.nome, value: l.agendado, display: formatBRLCompact(l.agendado) }));

  const semDados = pnl.qtd_agendados === 0;

  return (
    <div className="flex flex-col gap-4 lg:gap-5 w-full">
      {/* Cabeçalho da postagem: título, período e a marca */}
      <PageTitle
        title="Resultado"
        sub={formatPeriodo(periodo.inicio, periodo.fim)}
        right={
          <div className="flex items-center gap-3">
            <Wordmark sub={false} />
            <LogoMark size={36} />
          </div>
        }
      />

      {semDados ? (
        <Panel>
          <Vazio>Nenhum agendamento neste período. Escolha outro período no topo para montar o print.</Vazio>
        </Panel>
      ) : (
        <>
          {/* O número principal numa linha só; os quatro de apoio embaixo. */}
          <Faixa>
            <div className="col-span-2 lg:col-span-4">
              <Stat grande tom="marca" label="Faturamento agendado" value={formatBRL(pnl.valor_agendado)} />
            </div>
            <Stat
              label="Lucro projetado"
              value={formatBRL(pnl.lucro_agendado)}
              tom={pnl.lucro_agendado < 0 ? 'ruim' : pnl.lucro_agendado > 0 ? 'bom' : 'neutro'}
            />
            <Stat label="Tráfego" value={formatBRL(pnl.investimento_ads)} />
            <Stat label="Total de pedidos" value={String(pnl.qtd_agendados)} />
            <Stat label="CPA" value={formatBRL(pnl.cpa)} />
          </Faixa>

          {/* Os dois gráficos por atendente */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
            <Panel title="Agendamentos por atendente">
              <BarsVertical data={porQtd} gradId="ig-qtd" altura={230} />
            </Panel>
            <Panel title="Valor agendado por atendente">
              <BarsVertical data={porValor} gradId="ig-valor" altura={230} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { HEX } from '@/lib/cores';
import { TOOLTIP } from '@/components/ui';

export interface PontoArea {
  /** 'DD/MM' */
  rotulo: string;
  valor: number;
  /** Texto do tooltip: "R$ 1.470,00". */
  exibir: string;
}

/**
 * Gráfico de área dos cards do topo. `cor` precisa ser HEX: é usada em
 * atributo SVG, que não resolve var().
 */
export function AreaTendencia({
  dados,
  cor,
  id,
  altura,
  eixo = true,
  ponto = true,
}: {
  dados: PontoArea[];
  cor: string;
  /** Único na página (chave do gráfico). */
  id: string;
  altura: number;
  /** Datas embaixo. Os cards pequenos escondem. */
  eixo?: boolean;
  /** Bolinha no último ponto, como na referência. */
  ponto?: boolean;
}) {
  const ultimo = dados.length - 1;
  return (
    <ResponsiveContainer key={id} width="100%" height={altura}>
      <AreaChart data={dados} margin={{ top: 8, right: 6, left: 6, bottom: 0 }}>
        {eixo && (
          <XAxis
            dataKey="rotulo"
            tick={{ fill: HEX.eixo, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={18}
          />
        )}
        <Tooltip
          cursor={{ stroke: HEX.eixo, strokeDasharray: '3 3' }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as PontoArea;
            return (
              <div className={TOOLTIP}>
                <div className="text-legenda text-dim2">{p.rotulo}</div>
                <div className="mono text-legenda font-semibold text-tx">{p.exibir}</div>
              </div>
            );
          }}
        />
        <Area
          type="monotone"
          dataKey="valor"
          stroke={cor}
          strokeWidth={2}
          fill={cor}
          fillOpacity={0.1}
          isAnimationActive={false}
          dot={(props) => {
            const { cx, cy, index } = props as { cx: number; cy: number; index: number };
            if (!ponto || index !== ultimo) return <g key={index} />;
            return <circle key={index} cx={cx} cy={cy} r={3.5} fill={cor} stroke={HEX.vazio} strokeWidth={2} />;
          }}
          activeDot={{ r: 4, fill: cor, stroke: HEX.vazio, strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

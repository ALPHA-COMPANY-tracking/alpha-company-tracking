// ─────────────────────────────────────────────────────────────
// Mapa de Frustração: o mapa do Brasil pintado pelas perdas e, ao lado,
// os estados e cidades com mais roubo / frustração. Alimentado pelos
// pedidos que chegam do BlueSales (estado e cidade da entrega).
// ─────────────────────────────────────────────────────────────

import { type ReactNode, useMemo, useState } from 'react';
import type { Periodo } from '@/types';
import { formatBRL, formatPercent } from '@/lib/money';
import { formatPeriodo } from '@/lib/dates';
import { useData } from '@/store/DataProvider';
import { Aviso, Faixa, Filtros, MARGEM, PageTitle, Panel, Stat } from '@/components/ui';
import { MapaBrasil, type ValorEstado } from '@/components/mapa/MapaBrasil';
import { ESTADOS, type LinhaRegiao, perdasPorRegiao } from '@/lib/regiao';

type Metrica = 'roubo' | 'frustracao';

const METRICAS = [
  { id: 'roubo', label: 'Roubo' },
  { id: 'frustracao', label: 'Frustração' },
] as const;

const qtdDe = (l: LinhaRegiao, m: Metrica) => (m === 'roubo' ? l.roubos : l.frustrados);
const pctDe = (l: LinhaRegiao, m: Metrica) => (m === 'roubo' ? l.pct_roubo : l.pct_frustracao);

export function MapaScreen({ periodo }: { periodo: Periodo }) {
  const { pedidos } = useData();
  const dados = useMemo(() => perdasPorRegiao(pedidos, periodo), [pedidos, periodo]);
  const [metrica, setMetrica] = useState<Metrica>('roubo');
  const [uf, setUf] = useState<string | null>(null);
  const nomeMetrica = metrica === 'roubo' ? 'roubo' : 'frustração';
  const plural = metrica === 'roubo' ? 'roubos' : 'frustrações';

  const valores = useMemo(() => {
    const v: Record<string, ValorEstado> = {};
    for (const e of dados.estados) v[e.uf] = { qtd: qtdDe(e, metrica), pedidos: e.pedidos, pct: pctDe(e, metrica) };
    return v;
  }, [dados, metrica]);

  const ordem = (a: LinhaRegiao, b: LinhaRegiao) =>
    qtdDe(b, metrica) - qtdDe(a, metrica) || pctDe(b, metrica) - pctDe(a, metrica) || b.pedidos - a.pedidos;
  const estados = dados.estados.filter((e) => qtdDe(e, metrica) > 0).sort(ordem);
  const cidades = dados.cidades.filter((c) => (!uf || c.uf === uf) && qtdDe(c, metrica) > 0).sort(ordem).slice(0, 8);
  const foco = uf ? dados.estados.find((e) => e.uf === uf) : undefined;
  const pior = estados[0];

  return (
    <div className="flex flex-col gap-4 lg:gap-5 w-full">
      <PageTitle title="Mapa de frustração" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      {dados.semRegiao > 0 && (
        <Aviso>
          {dados.semRegiao} de {dados.total} pedidos do período estão sem estado: o endereço não veio do BlueSales. Ficam fora do mapa.
        </Aviso>
      )}

      {/* Perda em vermelho só quando há perda. */}
      <Faixa>
        <Stat label="Pedidos no mapa" value={String(dados.brasil.pedidos)} sub={`De ${dados.total} agendados`} />
        <Stat
          label="Roubos"
          value={String(dados.brasil.roubos)}
          tom={dados.brasil.roubos > 0 ? 'ruim' : 'neutro'}
          sub={`${formatPercent(dados.brasil.pct_roubo)} dos pedidos`}
        />
        <Stat
          label="Frustração (tudo)"
          value={String(dados.brasil.frustrados)}
          tom={dados.brasil.frustrados > 0 ? 'ruim' : 'neutro'}
          sub={`${formatPercent(dados.brasil.pct_frustracao)}, perda de ${formatBRL(dados.brasil.perda)}`}
        />
        <Stat
          label={`Estado com mais ${nomeMetrica}`}
          value={pior ? pior.uf : '—'}
          sub={pior ? `${qtdDe(pior, metrica)} de ${pior.pedidos} pedidos` : 'Nenhum no período'}
        />
      </Faixa>

      <Panel
        title="Perdas por região"
        info={
          <>
            <p className="m-0">
              Frustração: roubo, devolvido, voltando, aguardando devolução e frustrado, os mesmos pedidos do número de Frustrados
              (cancelado não entra).
            </p>
            <p className="m-0">
              A cor do estado segue a quantidade; a porcentagem é sobre os pedidos agendados nele (com poucos pedidos, ela diz pouco). Toque
              num estado para ver as cidades dele.
            </p>
          </>
        }
        right={<Filtros opcoes={METRICAS} valor={metrica} onChange={setMetrica} />}
      >
        <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* Mapa */}
          <div className={`${MARGEM} py-4 lg:py-5 min-w-0`}>
            <MapaBrasil valores={valores} selecionado={uf} onSelecionar={setUf} nomeMetrica={plural} />
          </div>

          {/* Ranking: listas com linha fina, sem caixinhas */}
          <div className="min-w-0 border-t lg:border-t-0 lg:border-l border-line">
            <Cabecalho titulo="Estados" direita={<span className="text-legenda text-dim2">Mais {plural}</span>} />
            {estados.length === 0 ? (
              <Vazio texto={`Nenhum ${nomeMetrica} no período.`} />
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-line border-t border-line">
                {estados.map((e, i) => (
                  <Item
                    key={e.uf}
                    pos={i + 1}
                    titulo={ESTADOS[e.uf]?.nome ?? e.uf}
                    sub={`${e.pedidos} pedidos · perda ${formatBRL(e.perda)}`}
                    qtd={qtdDe(e, metrica)}
                    rotulo={plural}
                    pct={pctDe(e, metrica)}
                    ativo={uf === e.uf}
                    onClick={() => setUf(uf === e.uf ? null : e.uf)}
                  />
                ))}
              </div>
            )}

            <div className="border-t border-line">
              <Cabecalho
                titulo={`Cidades · ${foco ? ESTADOS[foco.uf]?.nome : 'Brasil'}`}
                direita={
                  uf ? (
                    <button onClick={() => setUf(null)} className="text-legenda font-medium text-dim hover:text-tx transition-colors">
                      Ver Brasil
                    </button>
                  ) : (
                    <span className="text-legenda text-dim2">Mais {plural}</span>
                  )
                }
              />
              {cidades.length === 0 ? (
                <Vazio texto={uf ? `Nenhum ${nomeMetrica} em ${ESTADOS[uf]?.nome ?? uf} no período.` : `Nenhum ${nomeMetrica} no período.`} />
              ) : (
                <div className="divide-y divide-line border-t border-line">
                  {cidades.map((c, i) => (
                    <Item
                      key={c.chave}
                      pos={i + 1}
                      titulo={`${c.cidade}`}
                      sub={`${c.uf} · ${c.pedidos} pedido${c.pedidos === 1 ? '' : 's'}`}
                      qtd={qtdDe(c, metrica)}
                      rotulo={plural}
                      pct={pctDe(c, metrica)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function Cabecalho({ titulo, direita }: { titulo: string; direita: ReactNode }) {
  return (
    <div className={`${MARGEM} py-3 flex items-baseline justify-between gap-2`}>
      <h3 className="m-0 text-corpo font-semibold text-tx">{titulo}</h3>
      {direita}
    </div>
  );
}

function Item(p: {
  pos: number;
  titulo: string;
  sub: string;
  qtd: number;
  rotulo: string;
  pct: number;
  ativo?: boolean;
  onClick?: () => void;
}) {
  const Tag = p.onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={p.onClick}
      aria-pressed={p.onClick ? !!p.ativo : undefined}
      className={`w-full text-left flex items-center gap-3 ${MARGEM} py-3 transition-colors ${p.ativo ? 'bg-gold/10' : ''} ${
        p.onClick && !p.ativo ? 'hover:bg-hover cursor-pointer' : ''
      }`}
    >
      <span className="w-5 text-center mono text-corpo text-dim2">{p.pos}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-corpo font-medium text-tx truncate">{p.titulo}</span>
        <span className="block text-legenda text-dim2">{p.sub}</span>
      </span>
      <span className="text-right shrink-0">
        <span className="block mono text-titulo font-semibold text-red">{p.qtd}</span>
        <span className="block text-legenda text-dim2 whitespace-nowrap">
          {p.rotulo} · {formatPercent(p.pct, 0)}
        </span>
      </span>
    </Tag>
  );
}

function Vazio({ texto }: { texto: string }) {
  return <div className={`${MARGEM} pb-4 text-corpo text-dim`}>{texto}</div>;
}

// Metas × operação, gargalo e tratamentos — mês contra mês (tela Visualização).
import { useMemo, useState } from 'react';
import { CircleAlert, Pencil, TriangleAlert } from 'lucide-react';
import type { Pedido } from '@/types';
import { Button, CAMPO, Filtros, MARGEM, Panel, Stat, TD, TH, Vazio } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';
import { type Cents, formatBRL, formatMultiplier, formatPercent } from '@/lib/money';
import { variacao } from '@/lib/tendencia';
import {
  type Diagnostico,
  type Fotografia,
  type LinhaTratamento,
  type Metas,
  METAS,
  mesAnterior,
  mixDeTratamentos,
  periodoDoMes,
  rotuloPeriodo,
  simularCpa,
} from '@/lib/metasOperacao';

type Cor = 'grn' | 'yel' | 'red' | null;
const COR_TEXTO: Record<Exclude<Cor, null>, string> = { grn: 'text-grn', yel: 'text-yel', red: 'text-red' };

/** Verde na meta, âmbar entre a meta e o empate, vermelho pior que o empate. */
function corPorMeta(bateMeta: boolean, pagaAConta: boolean): Cor {
  return bateMeta ? 'grn' : pagaAConta ? 'yel' : 'red';
}

interface Linha {
  rotulo: string;
  /** Linha curta embaixo do rótulo, só quando muda a leitura. */
  nota?: string;
  atual: string;
  anterior: string;
  meta?: string;
  empate?: string;
  cor: Cor;
  /** Variação contra o mês anterior e se subir é bom (null = nem bom nem ruim). */
  delta: number | null;
  sobeEhBom: boolean | null;
}

export function PainelMetas({
  atual,
  anterior,
  metas,
  onSalvar,
  onRestaurar,
}: {
  atual: Fotografia;
  anterior: Fotografia;
  metas: Metas;
  onSalvar: (m: Metas) => void;
  onRestaurar: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const temAnuncio = atual.anuncio > 0;
  const linhas: Linha[] = [
    {
      rotulo: 'Faturamento agendado',
      nota: `${atual.qtd_agendados} agendamentos (antes ${anterior.qtd_agendados})`,
      atual: formatBRL(atual.valor_agendado),
      anterior: formatBRL(anterior.valor_agendado),
      cor: null,
      delta: variacao(atual.valor_agendado, anterior.valor_agendado),
      sobeEhBom: true,
    },
    {
      rotulo: 'Ticket médio agendado',
      nota: 'Faturamento agendado ÷ agendamentos',
      atual: formatBRL(atual.ticket_agendado),
      anterior: formatBRL(anterior.ticket_agendado),
      cor: null,
      delta: variacao(atual.ticket_agendado, anterior.ticket_agendado),
      sobeEhBom: true,
    },
    {
      rotulo: 'Recebido',
      nota: `${atual.qtd_pagamentos} pagamentos (antes ${anterior.qtd_pagamentos})`,
      atual: formatBRL(atual.receita),
      anterior: formatBRL(anterior.receita),
      cor: null,
      delta: variacao(atual.receita, anterior.receita),
      sobeEhBom: true,
    },
    {
      rotulo: 'Ticket médio recebido',
      nota: 'Recebido ÷ pagamentos',
      atual: formatBRL(atual.ticket_recebido),
      anterior: formatBRL(anterior.ticket_recebido),
      cor: null,
      delta: variacao(atual.ticket_recebido, anterior.ticket_recebido),
      sobeEhBom: true,
    },
    {
      rotulo: 'Investimento em anúncios',
      atual: formatBRL(atual.anuncio),
      anterior: formatBRL(anterior.anuncio),
      cor: null,
      delta: variacao(atual.anuncio, anterior.anuncio),
      sobeEhBom: null,
    },
    {
      rotulo: 'CPA por agendamento',
      nota: 'Anúncio ÷ agendamentos',
      atual: formatBRL(atual.cpa_agendamento),
      anterior: formatBRL(anterior.cpa_agendamento),
      meta: `até ${formatBRL(metas.cpa_agendamento)}`,
      empate: atual.anuncio_empate > 0 ? `até ${formatBRL(atual.cpa_empate)}` : 'sem empate',
      cor: temAnuncio ? corPorMeta(atual.cpa_agendamento <= metas.cpa_agendamento, atual.cpa_agendamento <= atual.cpa_empate) : null,
      delta: variacao(atual.cpa_agendamento, anterior.cpa_agendamento),
      sobeEhBom: false,
    },
    {
      rotulo: 'ROAS agendado',
      nota: 'Agendado ÷ anúncio',
      atual: formatMultiplier(atual.roas_agendado),
      anterior: formatMultiplier(anterior.roas_agendado),
      meta: `mín. ${formatMultiplier(metas.roas_agendado)}`,
      empate: Number.isFinite(atual.roas_agendado_empate) ? `mín. ${formatMultiplier(atual.roas_agendado_empate)}` : 'sem empate',
      cor: temAnuncio ? corPorMeta(atual.roas_agendado >= metas.roas_agendado, atual.roas_agendado >= atual.roas_agendado_empate) : null,
      delta: variacao(atual.roas_agendado, anterior.roas_agendado),
      sobeEhBom: true,
    },
    {
      rotulo: 'ROAS aprovado',
      nota: 'Recebido ÷ anúncio',
      atual: formatMultiplier(atual.roas_aprovado),
      anterior: formatMultiplier(anterior.roas_aprovado),
      meta: `mín. ${formatMultiplier(metas.roas_aprovado)}`,
      empate: Number.isFinite(atual.roas_aprovado_empate) ? `mín. ${formatMultiplier(atual.roas_aprovado_empate)}` : 'sem empate',
      cor: temAnuncio ? corPorMeta(atual.roas_aprovado >= metas.roas_aprovado, atual.roas_aprovado >= atual.roas_aprovado_empate) : null,
      delta: variacao(atual.roas_aprovado, anterior.roas_aprovado),
      sobeEhBom: true,
    },
    {
      rotulo: 'Pagamentos ÷ agendamentos',
      nota: `${atual.entregues_sem_pagar.qtd} entregues sem pagar · ${formatBRL(atual.entregues_sem_pagar.valor)}`,
      atual: formatPercent(atual.pct_pagos),
      anterior: formatPercent(anterior.pct_pagos),
      cor: null,
      delta: variacao(atual.pct_pagos, anterior.pct_pagos),
      sobeEhBom: true,
    },
    {
      rotulo: 'Frustração',
      nota: 'Devolvido, roubo e outros, dos agendados (sem cancelado)',
      atual: formatPercent(atual.pct_frustracao),
      anterior: formatPercent(anterior.pct_frustracao),
      meta: `até ${formatPercent(metas.frustracao, 0)}`,
      cor: atual.qtd_agendados ? (atual.pct_frustracao <= metas.frustracao ? 'grn' : 'red') : null,
      delta: variacao(atual.pct_frustracao, anterior.pct_frustracao),
      sobeEhBom: false,
    },
    {
      rotulo: 'Lucro real',
      nota: `Margem ${formatPercent(atual.margem_real)} (antes ${formatPercent(anterior.margem_real)})`,
      atual: formatBRL(atual.lucro_real),
      anterior: formatBRL(anterior.lucro_real),
      cor: atual.lucro_real >= 0 ? 'grn' : 'red',
      delta: variacao(atual.lucro_real, anterior.lucro_real),
      sobeEhBom: true,
    },
  ];

  return (
    <Panel
      title="Metas × operação"
      hint={`${rotuloPeriodo(atual.periodo)} contra ${rotuloPeriodo(anterior.periodo)}`}
      info={
        <>
          <p className="m-0">
            Empate: com o que a operação converteu, custou e frustrou neste período, até onde o anúncio pode ir sem dar
            prejuízo (lucro real zero, já com os custos variáveis).
          </p>
          <p className="m-0">Verde: na meta. Âmbar: fora da meta, mas ainda no lucro. Vermelho: dando prejuízo.</p>
          <p className="m-0">
            Mês em andamento: parte dos pedidos ainda está na rua, então pagamentos e frustração sobem até ele se resolver.
          </p>
        </>
      }
      right={
        <Button pequeno Icon={Pencil} onClick={() => setEditando((v) => !v)} aria-expanded={editando}>
          Editar metas
        </Button>
      }
    >
      {editando && (
        <EditorMetas
          metas={metas}
          onSalvar={(m) => {
            onSalvar(m);
            setEditando(false);
          }}
          onRestaurar={() => {
            onRestaurar();
            setEditando(false);
          }}
          onCancelar={() => setEditando(false)}
        />
      )}
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap">
          <thead>
            <tr>
              <th className={`${TH} ${MARGEM}`}>Indicador</th>
              <th className={`${TH} px-3 text-right`}>{rotuloPeriodo(atual.periodo)}</th>
              <th className={`${TH} px-3 text-right`}>{rotuloPeriodo(anterior.periodo)}</th>
              <th className={`${TH} px-3 text-right`}>Meta</th>
              <th
                className={`${TH} ${MARGEM} text-right`}
                title="Com a conversão e os custos deste período, o ponto em que o lucro real zera"
              >
                Empate
              </th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.rotulo} className="border-t border-line">
                {/* Só esta coluna quebra linha: o número do mês fica à vista no celular. */}
                <td className={`${TD} ${MARGEM} whitespace-normal min-w-48`}>
                  <div>{l.rotulo}</div>
                  {l.nota && <div className="text-legenda text-dim2">{l.nota}</div>}
                </td>
                <td className={`${TD} px-3 text-right`}>
                  <div className={`mono font-semibold ${l.cor ? COR_TEXTO[l.cor] : 'text-tx'}`}>{l.atual}</div>
                  <Delta valor={l.delta} sobeEhBom={l.sobeEhBom} />
                </td>
                <td className={`${TD} px-3 text-right mono`}>
                  <span className="text-dim">{l.anterior}</span>
                </td>
                <td className={`${TD} px-3 text-right mono`}>
                  <span className="text-dim">{l.meta ?? '—'}</span>
                </td>
                <td className={`${TD} ${MARGEM} text-right mono`}>
                  <span className="text-dim">{l.empate ?? '—'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** "2,5" / "2.5" → 2.5; vazio ou inválido → NaN (volta para o padrão ao salvar). */
const numero = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));
const decimal = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** As metas, editáveis. Ficam guardadas neste navegador. */
function EditorMetas({
  metas,
  onSalvar,
  onRestaurar,
  onCancelar,
}: {
  metas: Metas;
  onSalvar: (m: Metas) => void;
  onRestaurar: () => void;
  onCancelar: () => void;
}) {
  const [roasAgendado, setRoasAgendado] = useState(decimal(metas.roas_agendado));
  const [cpa, setCpa] = useState(metas.cpa_agendamento);
  const [roasAprovado, setRoasAprovado] = useState(decimal(metas.roas_aprovado));
  const [frustracao, setFrustracao] = useState(decimal(metas.frustracao * 100));
  const campo = `${CAMPO} w-full mono`;
  return (
    // Fundo leve, sem borda: o editor abre dentro do bloco.
    <div className={`${MARGEM} py-4 border-b border-line bg-card2`}>
      {/* items-end: rótulo de duas linhas não desalinha os campos. */}
      <div className="grid grid-cols-2 lg:grid-cols-4 items-end gap-3">
        <label className="flex flex-col gap-1 min-w-0">
          <span className="text-legenda text-dim">ROAS agendado mínimo</span>
          <input inputMode="decimal" value={roasAgendado} onChange={(e) => setRoasAgendado(e.target.value)} className={campo} />
          <span className="text-legenda text-dim2">Padrão {formatMultiplier(METAS.roas_agendado)}</span>
        </label>
        <label className="flex flex-col gap-1 min-w-0">
          <span className="text-legenda text-dim">CPA por agendamento máximo</span>
          <MoneyInput cents={cpa} onChange={setCpa} compacto />
          <span className="text-legenda text-dim2">Padrão {formatBRL(METAS.cpa_agendamento)}</span>
        </label>
        <label className="flex flex-col gap-1 min-w-0">
          <span className="text-legenda text-dim">ROAS aprovado mínimo</span>
          <input inputMode="decimal" value={roasAprovado} onChange={(e) => setRoasAprovado(e.target.value)} className={campo} />
          <span className="text-legenda text-dim2">Padrão {formatMultiplier(METAS.roas_aprovado)}</span>
        </label>
        <label className="flex flex-col gap-1 min-w-0">
          <span className="text-legenda text-dim">Frustração máxima (%)</span>
          <input inputMode="decimal" value={frustracao} onChange={(e) => setFrustracao(e.target.value)} className={campo} />
          <span className="text-legenda text-dim2">Padrão {formatPercent(METAS.frustracao, 0)}</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-4">
        <Button
          variante="principal"
          pequeno
          onClick={() =>
            onSalvar({
              roas_agendado: numero(roasAgendado),
              cpa_agendamento: cpa,
              roas_aprovado: numero(roasAprovado),
              frustracao: numero(frustracao) / 100,
            })
          }
        >
          Salvar metas
        </Button>
        <Button variante="discreto" pequeno onClick={onCancelar}>
          Cancelar
        </Button>
        <Button variante="discreto" pequeno onClick={onRestaurar} className="ml-auto">
          Voltar ao padrão
        </Button>
      </div>
      <div className="text-legenda text-dim2 mt-2">As metas ficam guardadas neste navegador.</div>
    </div>
  );
}

function Delta({ valor, sobeEhBom }: { valor: number | null; sobeEhBom: boolean | null }) {
  if (valor == null || Math.abs(valor) < 0.0005) return <div className="text-legenda text-dim2 mono">—</div>;
  const bom = sobeEhBom == null ? null : (valor > 0) === sobeEhBom;
  const cor = bom == null ? 'text-dim2' : bom ? 'text-grn' : 'text-red';
  return (
    <div className={`text-legenda mono ${cor}`}>
      {valor > 0 ? '↑' : '↓'} {formatPercent(Math.abs(valor))}
    </div>
  );
}

/** Só O gargalo — o pior problema da operação agora (pedido do Jonas: uma
 *  única resposta, não a lista do pior para o melhor). */
export function PainelGargalo({ diagnosticos, foto, metas }: { diagnosticos: Diagnostico[]; foto: Fotografia; metas: Metas }) {
  const gargalo = diagnosticos.find((d) => d.nivel !== 'ok');
  const ruim = gargalo?.nivel === 'ruim';
  // Ícone e fundo só quando há risco; tudo na meta fica só no texto verde.
  const Icone = ruim ? TriangleAlert : CircleAlert;
  const cor = !gargalo ? 'text-grn' : ruim ? 'text-red' : 'text-yel';
  const fundo = !gargalo ? '' : ruim ? 'bg-red/10' : 'bg-yel/10';
  return (
    <Panel
      title="Onde está o gargalo"
      info={
        <p className="m-0">
          Resolver o problema usa os mesmos {foto.qtd_agendados} agendamentos, a mesma conversão em pagamento e os mesmos custos e
          frustração do período. Só o custo do anúncio muda.
        </p>
      }
    >
      <div className={`${MARGEM} py-4 lg:py-5 flex items-start gap-3 ${fundo}`}>
        {gargalo && <Icone size={16} className={`${cor} shrink-0 mt-0.5`} />}
        <div className="min-w-0">
          <div className={`text-legenda font-medium ${cor}`}>{gargalo ? 'O gargalo agora' : 'Tudo dentro das metas'}</div>
          <div className="text-titulo font-semibold text-tx mt-1">
            {gargalo ? gargalo.titulo : 'Nenhuma meta fora do lugar neste período'}
          </div>
          {gargalo && <div className="text-corpo text-dim mt-2 leading-relaxed">{gargalo.texto}</div>}
        </div>
      </div>
      <ResolverProblema foto={foto} metas={metas} />
    </Panel>
  );
}

/** "E se o CPA fosse X?" — os dados do período com outro custo por
 *  agendamento (a meta, o empate ou um valor digitado). */
function ResolverProblema({ foto, metas }: { foto: Fotografia; metas: Metas }) {
  const [cpa, setCpa] = useState(metas.cpa_agendamento);
  const sim = useMemo(() => simularCpa(foto, cpa), [foto, cpa]);
  const semDados = foto.qtd_agendados === 0;
  const atalhos = [
    { rotulo: `Meta ${formatBRL(metas.cpa_agendamento)}`, valor: metas.cpa_agendamento },
    ...(foto.anuncio_empate > 0 ? [{ rotulo: `Empate ${formatBRL(foto.cpa_empate)}`, valor: foto.cpa_empate }] : []),
  ];
  // Atalho aceso quando o valor digitado é o dele.
  const atalhoAtivo = atalhos.find((a) => a.valor === cpa)?.rotulo ?? '';
  const tomMeta = (bate: boolean): 'bom' | 'ruim' => (bate ? 'bom' : 'ruim');
  return (
    <div className="border-t border-line">
      <div className={`${MARGEM} py-4`}>
        <div className="text-corpo font-semibold text-tx">Resolver o problema</div>
        <div className="text-legenda text-dim mt-1">E se cada agendamento custasse:</div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <div className="w-40">
            <MoneyInput cents={cpa} onChange={setCpa} compacto ariaLabel="Custo por agendamento simulado" />
          </div>
          <Filtros
            opcoes={atalhos.map((a) => ({ id: a.rotulo, label: a.rotulo }))}
            valor={atalhoAtivo}
            onChange={(id) => {
              const a = atalhos.find((x) => x.rotulo === id);
              if (a) setCpa(a.valor);
            }}
          />
        </div>
        {(semDados || cpa <= 0) && (
          <div className="text-legenda text-dim2 mt-3">{semDados ? 'Sem agendamentos no período para simular.' : 'Digite um valor.'}</div>
        )}
      </div>

      {!semDados && cpa > 0 && (
        <>
          <div className="grid grid-cols-2 -ml-px">
            <Stat
              label="Anúncio no período"
              value={formatBRL(sim.anuncio)}
              sub={
                sim.economia >= 0
                  ? `${formatBRL(sim.economia)} a menos que o real (${formatBRL(foto.anuncio)})`
                  : `${formatBRL(-sim.economia)} a mais que o real (${formatBRL(foto.anuncio)})`
              }
            />
            <Stat
              label="Lucro real"
              value={formatBRL(sim.lucro_real)}
              tom={sim.lucro_real >= 0 ? 'bom' : 'ruim'}
              sub={`Margem ${formatPercent(sim.margem)} · hoje ${formatBRL(foto.lucro_real)}`}
            />
            <Stat
              label="ROAS agendado"
              value={formatMultiplier(sim.roas_agendado)}
              tom={tomMeta(sim.roas_agendado >= metas.roas_agendado)}
              sub={`Meta ${formatMultiplier(metas.roas_agendado)} · hoje ${formatMultiplier(foto.roas_agendado)}`}
            />
            <Stat
              label="ROAS aprovado"
              value={formatMultiplier(sim.roas_aprovado)}
              tom={tomMeta(sim.roas_aprovado >= metas.roas_aprovado)}
              sub={`Meta ${formatMultiplier(metas.roas_aprovado)} · hoje ${formatMultiplier(foto.roas_aprovado)}`}
            />
          </div>
          {foto.anuncio > 0 && (
            <div className={`${MARGEM} py-3 border-t border-line text-corpo text-dim leading-relaxed`}>
              Com os mesmos {formatBRL(foto.anuncio)} de anúncio, esse CPA daria{' '}
              <span className="font-medium text-tx">{sim.agendamentos_mesmo_anuncio} agendamentos</span> no período
              {sim.agendamentos_mesmo_anuncio > foto.qtd_agendados &&
                ` (${sim.agendamentos_mesmo_anuncio - foto.qtd_agendados} a mais que os ${foto.qtd_agendados} de hoje)`}
              .
            </div>
          )}
        </>
      )}
    </div>
  );
}

type Escolha = 'atual' | 'anterior' | 'faixa';
const ESCOLHAS: { id: Escolha; label: string }[] = [
  { id: 'atual', label: 'Mês atual' },
  { id: 'anterior', label: 'Mês anterior' },
  { id: 'faixa', label: 'Personalizado' },
];

/** 'YYYY-MM' do mês anterior a 'YYYY-MM'. */
function mesAntes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Mais vendidos do mês atual (até hoje), do mês anterior ou de um período à
 *  escolha (do dia X ao dia Y) — contra o período de antes. Independente do
 *  período do topo da tela. */
export function PainelTratamentos({ pedidos, hoje }: { pedidos: Pedido[]; hoje: string }) {
  const mesAtual = hoje.slice(0, 7);
  const [escolha, setEscolha] = useState<Escolha>('atual');
  // Personalizado começa no mês anterior inteiro; daí ajusta o dia inicial e o final.
  const [faixa, setFaixa] = useState(() => periodoDoMes(mesAntes(mesAtual), hoje));
  const periodo = useMemo(
    () => (escolha === 'faixa' ? faixa : periodoDoMes(escolha === 'atual' ? mesAtual : mesAntes(mesAtual), hoje)),
    [escolha, faixa, mesAtual, hoje],
  );
  const periodoAntes = useMemo(() => mesAnterior(periodo), [periodo]);
  const atual = useMemo(() => mixDeTratamentos(pedidos, periodo), [pedidos, periodo]);
  const anterior = useMemo(() => mixDeTratamentos(pedidos, periodoAntes), [pedidos, periodoAntes]);
  const rotuloAnterior = rotuloPeriodo(periodoAntes);
  const maisVendido = atual.reduce<LinhaTratamento | null>((m, l) => (!m || l.qtd > m.qtd ? l : m), null);
  const pctAntes = (meses: number | null) => anterior.find((l) => l.meses === meses)?.pct ?? 0;
  return (
    <Panel
      title="Tratamentos mais vendidos"
      hint={`${rotuloPeriodo(periodo)} contra ${rotuloAnterior}`}
      info={
        <>
          <p className="m-0">Pelos pedidos agendados no período escolhido (os mesmos do Faturamento agendado).</p>
          <p className="m-0">Já pagos é dos agendados deste período: em mês em andamento ainda sobe.</p>
          <p className="m-0">
            A última coluna mostra se o tratamento ganhou ou perdeu espaço no mix, em pontos percentuais.
          </p>
        </>
      }
    >
      <div className={`${MARGEM} py-3 border-b border-line flex flex-wrap items-center gap-2`}>
        <Filtros opcoes={ESCOLHAS} valor={escolha} onChange={setEscolha} />
        {escolha === 'faixa' && (
          // Do dia X ao dia Y — o mesmo jeito do "Custom" do topo.
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={faixa.inicio}
              max={faixa.fim}
              onChange={(e) => e.target.value && setFaixa((f) => ({ ...f, inicio: e.target.value }))}
              aria-label="Do dia"
              className={CAMPO}
            />
            <span className="text-legenda text-dim2">a</span>
            <input
              type="date"
              value={faixa.fim}
              min={faixa.inicio}
              max={hoje}
              onChange={(e) => e.target.value && setFaixa((f) => ({ ...f, fim: e.target.value }))}
              aria-label="Até o dia"
              className={CAMPO}
            />
          </div>
        )}
      </div>
      {atual.length === 0 ? (
        <Vazio>Nenhum agendamento em {rotuloPeriodo(periodo)}.</Vazio>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap">
            <thead>
              <tr>
                <th className={`${TH} ${MARGEM}`}>Tratamento</th>
                <th className={`${TH} px-3 text-right`}>Pedidos</th>
                <th className={`${TH} px-3 text-right`}>Ticket</th>
                <th className={`${TH} px-3 text-right`}>Já pagos</th>
                <th className={`${TH} ${MARGEM} text-right`}>vs {rotuloAnterior}</th>
              </tr>
            </thead>
            <tbody>
              {atual.map((l) => {
                const diff = l.pct - pctAntes(l.meses);
                return (
                  <tr key={String(l.meses)} className="border-t border-line">
                    <td className={`${TD} ${MARGEM}`}>
                      <div className="flex items-baseline gap-2">
                        <span className="font-medium">{l.rotulo}</span>
                        {l === maisVendido && <span className="text-legenda text-dim">Mais vendido</span>}
                      </div>
                      {/* Barra: a fatia do tratamento nos agendamentos. */}
                      <div className="h-1 rounded-full bg-trilha mt-2 w-full max-w-44 overflow-hidden">
                        <div className="h-full rounded-full bg-gold" style={{ width: `${Math.round(l.pct * 100)}%` }} />
                      </div>
                      <div className="text-legenda text-dim2 mt-1 mono">
                        {formatBRL(l.valor)}
                        {l.promo > 0 && ` · ${l.promo} promo`}
                        {l.frustrados > 0 && ` · ${l.frustrados} frustrado${l.frustrados === 1 ? '' : 's'}`}
                      </div>
                    </td>
                    <td className={`${TD} px-3 text-right`}>
                      <div className="mono font-semibold">{l.qtd}</div>
                      <div className="text-legenda text-dim2 mono">{formatPercent(l.pct)}</div>
                    </td>
                    <td className={`${TD} px-3 text-right mono`}>{formatBRL(l.ticket as Cents)}</td>
                    <td className={`${TD} px-3 text-right`}>
                      <div className="mono">{formatPercent(l.pct_pagos)}</div>
                      <div className="text-legenda text-dim2 mono">{l.pagos} pagos</div>
                    </td>
                    <td className={`${TD} ${MARGEM} text-right mono`}>
                      {Math.abs(diff) < 0.005 ? (
                        <span className="text-dim2">igual</span>
                      ) : (
                        <span className={diff > 0 ? 'text-tx' : 'text-dim'}>
                          {diff > 0 ? '+' : '−'}
                          {(Math.abs(diff) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

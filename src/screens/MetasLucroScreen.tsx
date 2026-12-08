// ─────────────────────────────────────────────────────────────
// Metas & Lucro: simulador mensal (pedido do Jonas, 02/11/2026).
// Premissas do mês → o mês fecha no lucro? Quanto de bônus e se cabe?
// Mais o comparativo mês anterior × mês atual × meta salva.
// Cálculo em src/lib/metasLucro.ts (testes de aceite lá).
//
// Visual (Unslop, 12/2026): o resultado do mês fica no topo, numa faixa
// só. Número principal: o lucro projetado. Destaque dourado: o faturamento
// agendado (a meta que puxa o resto).
// ─────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Save, Trash2, TriangleAlert } from 'lucide-react';
import { useData } from '@/store/DataProvider';
import { Aviso, Button, CAMPO, Filtros, MARGEM, PageTitle, Panel, Stat, Status, TD, TH, Vazio } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';
import { CurvaLucro } from '@/components/metas/CurvaLucro';
import { hojeIso } from '@/lib/dates';
import {
  FAIXAS_PADRAO,
  type CustoDaDash,
  type Faixa,
  type Faixas,
  type MetaMensal,
  type Premissas,
  type Resultado,
  comCustosDaDash,
  curvaPorTaxa,
  custosDaDashNoMes,
  faixaAtingida,
  mesAntes,
  nomeDoMes,
  periodoDoMesInteiro,
  premissasIniciais,
  projetarPeloRitmo,
  realizado,
  referenciasDe,
  simular,
  taxasDe,
} from '@/lib/metasLucro';

// ── Formatação pt-BR (null/NaN = "—") ───────────────────────

const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const r0 = (v: number | null | undefined) =>
  ok(v) ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0, minimumFractionDigits: 0 }) : '—';
const r2 = (v: number | null | undefined) => (ok(v) ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—');
const pct = (v: number | null | undefined) =>
  ok(v) ? `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : '—';
const n1 = (v: number | null | undefined) => (ok(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—');
const corSinal = (v: number | null | undefined) => (!ok(v) ? 'text-dim2' : v < 0 ? 'text-red' : 'text-grn');
const taxaTxt = (t: number | null) => (!ok(t) ? '—' : t > 1 ? 'mais de 100%' : pct(t));
const cpaTxt = (c: number | null) => (!ok(c) ? '—' : c <= 0 ? 'nenhum CPA fecha' : r2(c));
/** "novembro/2026" → "Novembro/2026", para começo de frase. */
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function MetasLucroScreen() {
  const { dailies, custos, pedidos, carregarMetaMensal, salvarMetaMensal } = useData();
  const hoje = hojeIso();
  const mesAtual = hoje.slice(0, 7);
  const [mes, setMes] = useState(mesAtual);

  // O último mês fechado antes do mês escolhido: de onde vêm as premissas iniciais.
  const refAnterior = useMemo(
    () => referenciasDe(realizado(dailies, custos, pedidos, periodoDoMesInteiro(mesAntes(mes)))),
    [dailies, custos, pedidos, mes],
  );
  const refRef = useRef(refAnterior);
  refRef.current = refAnterior;

  const [premissas, setPremissas] = useState<Premissas>(() => premissasIniciais(refAnterior));
  const [faixas, setFaixas] = useState<Faixas>(FAIXAS_PADRAO);
  const [salva, setSalva] = useState<MetaMensal | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  // Depois de salvar, o botão diz "Meta salva" por 2,5 s (além da data nova no subtítulo).
  const [salvoAgora, setSalvoAgora] = useState(false);
  useEffect(() => {
    if (!salvoAgora) return;
    const t = setTimeout(() => setSalvoAgora(false), 2500);
    return () => clearTimeout(t);
  }, [salvoAgora]);
  // Mudou um campo ou o mês: o "Meta salva" sai na hora.
  useEffect(() => {
    setSalvoAgora(false);
  }, [premissas, faixas, mes]);

  // Ao abrir (e ao trocar o mês): a meta salva do mês, ou os valores iniciais.
  useEffect(() => {
    let vivo = true;
    setAviso(null);
    carregarMetaMensal(`${mes}-01`)
      .then((m) => {
        if (!vivo) return;
        setSalva(m);
        setPremissas(m ? m.premissas : premissasIniciais(refRef.current));
        setFaixas(m ? m.faixas : FAIXAS_PADRAO);
      })
      .catch((e) => {
        if (!vivo) return;
        setSalva(null);
        setPremissas(premissasIniciais(refRef.current));
        setFaixas(FAIXAS_PADRAO);
        setAviso({ tipo: 'erro', texto: `Não deu para ler a meta salva (${String(e?.message ?? e)}). Rode a migração 0031 no Supabase.` });
      });
    return () => {
      vivo = false;
    };
  }, [mes, carregarMetaMensal]);

  // A meta salva do MÊS ATUAL, para a coluna do comparativo.
  const [metaDoMesAtual, setMetaDoMesAtual] = useState<MetaMensal | null>(null);
  useEffect(() => {
    let vivo = true;
    carregarMetaMensal(`${mesAtual}-01`)
      .then((m) => vivo && setMetaDoMesAtual(m))
      .catch(() => vivo && setMetaDoMesAtual(null));
    return () => {
      vivo = false;
    };
  }, [mesAtual, carregarMetaMensal]);

  // Custos fixos: os da tela Custos que caem no mês (ao vivo) + os manuais daqui.
  const daDash = useMemo(() => custosDaDashNoMes(custos, mes), [custos, mes]);
  const pSim = useMemo(() => comCustosDaDash(premissas, daDash), [premissas, daDash]);
  const res = useMemo(() => simular(pSim, faixas), [pSim, faixas]);
  const curva = useMemo(() => curvaPorTaxa(pSim, faixas), [pSim, faixas]);
  const set = (patch: Partial<Premissas>) => setPremissas((p) => ({ ...p, ...patch }));

  async function salvar() {
    if (!res) return;
    try {
      const meta: MetaMensal = { mes: `${mes}-01`, premissas, faixas, resultado: res };
      await salvarMetaMensal(meta);
      setSalva({ ...meta, atualizado_em: new Date().toISOString() });
      if (mes === mesAtual) setMetaDoMesAtual(meta);
      setAviso(null);
      setSalvoAgora(true);
    } catch (e) {
      setSalvoAgora(false);
      setAviso({ tipo: 'erro', texto: `Não salvou (${String((e as Error)?.message ?? e)}). Rode a migração 0031 no Supabase.` });
    }
  }

  function voltarAoPadrao() {
    setPremissas(premissasIniciais(refAnterior));
    setFaixas(FAIXAS_PADRAO);
  }

  // A linha de baixo do título diz de onde vêm os campos. Depois de salvar, a
  // data da meta salva muda nela: é a confirmação (sem um selo à parte).
  const origemDosCampos = salva
    ? `Meta de ${nomeDoMes(mes)} salva${salva.atualizado_em ? ` em ${new Date(salva.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}. Os campos vêm dela.`
    : `Sem meta salva para ${nomeDoMes(mes)}: valores iniciais (ticket, CPA e custos de ${nomeDoMes(mesAntes(mes))}).`;

  return (
    <div className="flex flex-col gap-4 lg:gap-5 w-full">
      <PageTitle
        title="Metas e lucro"
        sub={origemDosCampos}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={mes}
              onChange={(e) => e.target.value && setMes(e.target.value)}
              aria-label="Mês da meta"
              className={CAMPO}
            />
            <Button onClick={voltarAoPadrao}>Voltar ao padrão</Button>
            <Button variante="principal" Icon={salvoAgora ? Check : Save} onClick={salvar} disabled={!res}>
              {salvoAgora ? 'Meta salva' : `Salvar meta de ${nomeDoMes(mes)}`}
            </Button>
          </div>
        }
      />

      {aviso?.tipo === 'erro' && (
        <Aviso tom="perigo" Icon={TriangleAlert}>
          {aviso.texto}
        </Aviso>
      )}

      {/* 1. Resultado do mês: o veredito e os números principais */}
      <ResultadoDoMes res={res} p={premissas} lucroAnterior={refAnterior.lucro_real} />

      {/* 2. Premissas */}
      <FormPremissas p={premissas} res={res} refAnterior={refAnterior} daDash={daDash} mes={mes} set={set} />
      <FormFaixas faixas={faixas} setFaixas={setFaixas} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
        {/* 3. Do agendado ao lucro */}
        <Cascata res={res} />
        {/* 4. O que destrava o lucro */}
        <Destrava res={res} p={premissas} curva={curva} />
      </div>

      {/* 5. Bônus do cenário */}
      <TabelaBonus res={res} p={premissas} faixas={faixas} />

      {/* 6. Comparativo */}
      <Comparativo hoje={hoje} meta={metaDoMesAtual} />
    </div>
  );
}

// ── 1. Resultado do mês ─────────────────────────────────────

function ResultadoDoMes({ res, p, lucroAnterior }: { res: Resultado | null; p: Premissas; lucroAnterior: number | null }) {
  const veredito = !res
    ? null
    : res.status === 'liberado'
      ? { tom: 'bom' as const, titulo: 'Bônus liberado' }
      : res.status === 'abaixo'
        ? { tom: 'aviso' as const, titulo: 'Mês positivo, mas abaixo do desejado: segure os bônus' }
        : { tom: 'ruim' as const, titulo: 'Prejuízo' };
  return (
    <Panel title="Resultado do mês">
      {!res || !veredito ? (
        <div className={`${MARGEM} py-3 lg:py-4 text-corpo text-dim`}>
          Preencha o ticket e o CPA (e a meta ou a verba) para simular o mês.
        </div>
      ) : (
        <div className={`${MARGEM} py-3 lg:py-4`}>
          <Status tom={veredito.tom}>{veredito.titulo}</Status>
          <p className="m-0 mt-2 text-corpo text-tx2 leading-relaxed max-w-[80ch]">
            {res.status === 'liberado' &&
              `Com ${r0(res.M)} agendados e ${pct(p.taxa_recebimento)} de recebimento, o mês fecha com lucro projetado de ${r0(res.LF)}, acima do desejado de ${r0(p.lucro_desejado)}, já pagando ${r0(res.B)} de bônus.`}
            {res.status === 'abaixo' &&
              `Lucro projetado de ${r0(res.LF)} contra ${r0(p.lucro_desejado)} desejados, já com ${r0(res.B)} de bônus. Para liberar, a taxa de recebimento precisaria ser ${taxaTxt(res.taxa_necessaria)} ou o CPA no máximo ${cpaTxt(res.cpa_max)}.`}
            {res.status === 'prejuizo' &&
              `O mês fecha com ${r0(res.LF)}. Para chegar ao lucro desejado de ${r0(p.lucro_desejado)}, a taxa de recebimento precisaria ser ${taxaTxt(res.taxa_necessaria)} (hoje ${pct(p.taxa_recebimento)}) ou o CPA no máximo ${cpaTxt(res.cpa_max)} (hoje ${r2(p.cpa)}).`}
          </p>
        </div>
      )}

      <div className="grid -ml-px -mt-px grid-cols-2 xl:grid-cols-5">
        {/* No celular o número principal ocupa a linha inteira: em meia largura não cabe. */}
        <div className="col-span-2 xl:col-span-1 grid">
          <Stat
            label="Lucro projetado"
            value={r0(res?.LF)}
            grande
            tom={!res ? 'neutro' : res.LF < 0 ? 'ruim' : 'bom'}
            sub={`Desejado ${r0(p.lucro_desejado)} · mês anterior ${r0(lucroAnterior)}`}
          />
        </div>
        <Stat label="Faturamento agendado" value={r0(res?.M)} tom="marca" sub={`${n1(res?.N)} agendamentos`} />
        <Stat label="Recebido" value={r0(res?.R)} sub={`Taxa de ${pct(p.taxa_recebimento)}`} />
        <Stat label="Anúncios" value={r0(res?.A)} sub={`${pct(res && res.R ? res.A / res.R : null)} do recebido`} />
        <Stat label="Bônus" value={r0(res?.B)} sub={res ? (res.status === 'liberado' ? 'Liberado' : 'Bloqueado') : undefined} />
      </div>
    </Panel>
  );
}

// ── 2. Premissas ────────────────────────────────────────────

function Campo({
  rotulo,
  nota,
  extra,
  grupo = false,
  className = '',
  children,
}: {
  rotulo: string;
  nota?: string;
  extra?: React.ReactNode;
  /** Grupo de botões (Filtros): <div>, para o clique no rótulo não acionar o primeiro botão. */
  grupo?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const Tag = grupo ? 'div' : 'label';
  return (
    <Tag className={`flex flex-col gap-1 min-w-0 ${className}`}>
      <span className="flex items-center gap-2 text-legenda text-dim">
        {rotulo}
        {extra}
      </span>
      {children}
      {nota && <span className="text-legenda text-dim2">{nota}</span>}
    </Tag>
  );
}

/** Campo grande do simulador: o mesmo tamanho do MoneyInput ao lado. */
const ENTRADA = 'w-full bg-card2 border border-line2 rounded-lg px-3 py-3 text-tx text-titulo outline-none focus:border-gold';

function Reais({ valor, onChange, compacto, rotulo }: { valor: number; onChange: (v: number) => void; compacto?: boolean; rotulo?: string }) {
  return <MoneyInput cents={Math.round((Number(valor) || 0) * 100)} onChange={(c) => onChange(c / 100)} compacto={compacto} ariaLabel={rotulo} />;
}

/** Percentual digitado em "%" (11,43) e guardado em fração (0,1143). */
function Pct({ valor, onChange }: { valor: number; onChange: (v: number) => void }) {
  const fmt = (v: number) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  const [txt, setTxt] = useState(fmt(valor));
  const [foco, setFoco] = useState(false);
  useEffect(() => {
    if (!foco) setTxt(fmt(valor));
  }, [valor, foco]);
  return (
    <div className="relative">
      <input
        inputMode="decimal"
        value={txt}
        onFocus={() => setFoco(true)}
        onBlur={() => setFoco(false)}
        onChange={(e) => {
          setTxt(e.target.value);
          const n = Number(e.target.value.replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
          if (Number.isFinite(n)) onChange(n / 100);
        }}
        className={`${ENTRADA} mono pr-8`}
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-dim2 text-corpo">%</span>
    </div>
  );
}

function Inteiro({ valor, onChange }: { valor: number; onChange: (v: number) => void }) {
  return (
    <input
      inputMode="numeric"
      value={String(valor)}
      onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)}
      className={`${ENTRADA} mono`}
    />
  );
}

/** Ao lado do rótulo: o campo foi calculado a partir do outro (meta ↔ verba). */
const Calculado = () => <span className="text-legenda text-dim2">calculado</span>;

/** Botão só com ícone de lixeira, para tirar uma linha. */
function Remover({ onClick, rotulo, pequeno = false }: { onClick: () => void; rotulo: string; pequeno?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={rotulo}
      aria-label={rotulo}
      className={`grid place-items-center shrink-0 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors ${
        pequeno ? 'w-8 h-8' : 'w-9 h-9'
      }`}
    >
      <Trash2 size={pequeno ? 14 : 15} />
    </button>
  );
}

function FormPremissas({
  p,
  res,
  refAnterior,
  daDash,
  mes,
  set,
}: {
  p: Premissas;
  res: Resultado | null;
  refAnterior: ReturnType<typeof referenciasDe>;
  daDash: CustoDaDash[];
  mes: string;
  set: (patch: Partial<Premissas>) => void;
}) {
  const totalFixos = daDash.reduce((s, c) => s + c.valor, 0) + p.fixos.reduce((s, f) => s + (Number(f.valor) || 0), 0);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-5">
      <Panel title="Meta, verba e funil" padded>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Meta de agendado" extra={p.modo === 'verba' ? <Calculado /> : undefined}>
            <Reais valor={p.modo === 'meta' ? p.meta_agendado : (res?.M ?? 0)} onChange={(v) => set({ modo: 'meta', meta_agendado: v })} />
          </Campo>
          <Campo rotulo="Verba de anúncios" extra={p.modo === 'meta' ? <Calculado /> : undefined}>
            <Reais valor={p.modo === 'verba' ? p.verba_anuncios : (res?.A ?? 0)} onChange={(v) => set({ modo: 'verba', verba_anuncios: v })} />
          </Campo>
          <Campo rotulo="Taxa de recebimento" nota={`Real do mês anterior: ${pct(refAnterior.taxa_recebimento_real)}`}>
            <Pct valor={p.taxa_recebimento} onChange={(v) => set({ taxa_recebimento: v })} />
          </Campo>
          <Campo rotulo="Ticket médio" nota={`Mês anterior: ${r2(refAnterior.ticket)}`}>
            <Reais valor={p.ticket} onChange={(v) => set({ ticket: v })} />
          </Campo>
          <Campo rotulo="CPA por agendamento" nota={`Mês anterior: ${r2(refAnterior.cpa)}`}>
            <Reais valor={p.cpa} onChange={(v) => set({ cpa: v })} />
          </Campo>
        </div>
      </Panel>

      <Panel
        title="Custos"
        padded
        info={
          <p className="m-0">
            Os custos da tela Custos entram sozinhos: os mensais cheios no dia deles e os avulsos com data no mês. Para mudar
            um deles, edite lá. Os manuais valem só aqui.
          </p>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Produto, frete, taxas e comissões" nota={`% do recebido · mês anterior ${pct(refAnterior.outros_pct)}`}>
            <Pct valor={p.outros_pct} onChange={(v) => set({ outros_pct: v })} />
          </Campo>
          <Campo rotulo="Imposto" nota="% do recebido">
            <Pct valor={p.imposto_pct} onChange={(v) => set({ imposto_pct: v })} />
          </Campo>
          <Campo rotulo="Frustração" nota={`% dos agendados · real do mês anterior: ${pct(refAnterior.taxa_frustracao_real)}`}>
            <Pct valor={p.frustracao_pct} onChange={(v) => set({ frustracao_pct: v })} />
          </Campo>
          <Campo rotulo="Custo por pedido frustrado" nota="Frete de ida e volta e perdas">
            <Reais valor={p.custo_frustrado} onChange={(v) => set({ custo_frustrado: v })} />
          </Campo>
          <div className="sm:col-span-2 flex flex-col gap-2">
            <span className="flex items-baseline justify-between gap-2 text-legenda text-dim">
              Custos fixos do mês
              <span className="mono text-tx2">{r2(totalFixos)}</span>
            </span>
            {daDash.length > 0 ? (
              <div className="divide-y divide-line border-y border-line">
                {daDash.map((c) => (
                  <div key={c.id} title="Vem da tela Custos. Para mudar, edite lá." className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-corpo text-tx2">{c.nome}</div>
                      <div className="text-legenda text-dim2">
                        Tela Custos · {c.mensal ? `mensal, dia ${c.dia}` : `avulso, dia ${c.dia}`}
                      </div>
                    </div>
                    <span className="mono text-corpo text-tx2 shrink-0 whitespace-nowrap">{r2(c.valor)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-legenda text-dim2">Nenhum custo cadastrado na tela Custos cai em {nomeDoMes(mes)}.</div>
            )}
            {p.fixos.map((f, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  value={f.nome}
                  onChange={(e) => set({ fixos: p.fixos.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) })}
                  aria-label="Nome do custo fixo"
                  className={`${ENTRADA} flex-1 min-w-0`}
                />
                <div className="w-36 shrink-0">
                  <Reais valor={f.valor} onChange={(v) => set({ fixos: p.fixos.map((x, j) => (j === i ? { ...x, valor: v } : x)) })} />
                </div>
                <Remover rotulo="Remover custo" onClick={() => set({ fixos: p.fixos.filter((_, j) => j !== i) })} />
              </div>
            ))}
            <Button
              pequeno
              Icon={Plus}
              className="self-start"
              onClick={() => set({ fixos: [...p.fixos, { nome: 'Novo custo', valor: 0 }] })}
            >
              Adicionar custo manual
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Lucro e equipe" padded>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo rotulo="Lucro desejado">
            <Reais valor={p.lucro_desejado} onChange={(v) => set({ lucro_desejado: v })} />
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Vendedores">
              <Inteiro valor={p.vendedores} onChange={(v) => set({ vendedores: v })} />
            </Campo>
            <Campo rotulo="Cobradores">
              <Inteiro valor={p.cobradores} onChange={(v) => set({ cobradores: v })} />
            </Campo>
          </div>
          <Campo rotulo="Bônus do vendedor sobre" grupo className="sm:col-span-2">
            <Filtros
              valor={p.base_vendedor}
              opcoes={[
                { id: 'agendado', label: 'Agendado' },
                { id: 'recebido', label: 'Recebido' },
              ]}
              onChange={(v) => set({ base_vendedor: v })}
            />
          </Campo>
          <Campo rotulo="Bônus da meta empresarial" grupo className="sm:col-span-2">
            <Filtros
              valor={p.modo_bonus_empresa}
              opcoes={[
                { id: 'pessoa', label: 'Por pessoa' },
                { id: 'time', label: 'Para o time' },
              ]}
              onChange={(v) => set({ modo_bonus_empresa: v })}
            />
          </Campo>
        </div>
      </Panel>
    </div>
  );
}

function FormFaixas({ faixas, setFaixas }: { faixas: Faixas; setFaixas: (f: Faixas) => void }) {
  const equipes: { id: keyof Faixas; titulo: string; base: string }[] = [
    { id: 'vendedor', titulo: 'Vendedor', base: 'faturamento individual' },
    { id: 'cobranca', titulo: 'Cobrança', base: 'recebido individual' },
    { id: 'empresa', titulo: 'Meta empresarial', base: 'faturamento total' },
  ];
  const mudar = (id: keyof Faixas, lista: Faixa[]) => setFaixas({ ...faixas, [id]: lista });
  return (
    <Panel title="Faixas de bônus" hint="Vale a maior faixa atingida" padded>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {equipes.map((e) => (
          <div key={e.id} className="min-w-0">
            <div className="text-corpo text-tx font-semibold">{e.titulo}</div>
            <div className="text-legenda text-dim2 mb-2">Sobre o {e.base}</div>
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-[1fr_100px_32px] gap-2 text-legenda text-dim2">
                <span>A partir de</span>
                <span>Bônus</span>
              </div>
              {faixas[e.id].map((f, i) => (
                <div key={i} className="grid grid-cols-[1fr_100px_32px] items-center gap-2">
                  <Reais
                    compacto
                    rotulo={`${e.titulo}: a partir de`}
                    valor={f.a_partir}
                    onChange={(v) => mudar(e.id, faixas[e.id].map((x, j) => (j === i ? { ...x, a_partir: v } : x)))}
                  />
                  <Reais
                    compacto
                    rotulo={`${e.titulo}: bônus`}
                    valor={f.bonus}
                    onChange={(v) => mudar(e.id, faixas[e.id].map((x, j) => (j === i ? { ...x, bonus: v } : x)))}
                  />
                  <Remover pequeno rotulo="Remover faixa" onClick={() => mudar(e.id, faixas[e.id].filter((_, j) => j !== i))} />
                </div>
              ))}
              <Button
                variante="discreto"
                pequeno
                Icon={Plus}
                className="self-start"
                onClick={() => mudar(e.id, [...faixas[e.id], { a_partir: 0, bonus: 0 }])}
              >
                Adicionar faixa
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── 3. Do agendado ao lucro ─────────────────────────────────

const SEM_SIMULACAO = 'Preencha o ticket e o CPA para ver a simulação.';

function Cascata({ res }: { res: Resultado | null }) {
  if (!res)
    return (
      <Panel title="Do agendado ao lucro">
        <Vazio>{SEM_SIMULACAO}</Vazio>
      </Panel>
    );
  // Barra dourada no que entra, neutra no custo esperado (anúncio, produto,
  // imposto, fixos, bônus) e vermelha só na perda (frustração). O resultado
  // fica verde ou vermelho conforme o sinal.
  const linhas: { rotulo: string; valor: number; sinal: '' | '−' | '='; barra: string; texto: string }[] = [
    { rotulo: 'Agendado', valor: res.M, sinal: '', barra: 'bg-gold', texto: 'text-tx' },
    { rotulo: 'Recebido', valor: res.R, sinal: '', barra: 'bg-gold', texto: 'text-tx' },
    { rotulo: 'Anúncios', valor: -res.A, sinal: '−', barra: 'bg-dim2', texto: 'text-tx' },
    { rotulo: 'Produto, frete, taxas e comissões', valor: -res.O, sinal: '−', barra: 'bg-dim2', texto: 'text-tx' },
    { rotulo: 'Imposto', valor: -res.I, sinal: '−', barra: 'bg-dim2', texto: 'text-tx' },
    {
      rotulo: `Frustração (${n1(res.NF)} pedidos)`,
      valor: -res.FR,
      sinal: '−',
      barra: 'bg-red',
      texto: res.FR > 0 ? 'text-red' : 'text-tx',
    },
    { rotulo: 'Custos fixos', valor: -res.FX, sinal: '−', barra: 'bg-dim2', texto: 'text-tx' },
    { rotulo: 'Lucro antes dos bônus', valor: res.LB, sinal: '=', barra: res.LB >= 0 ? 'bg-grn' : 'bg-red', texto: corSinal(res.LB) },
    { rotulo: 'Bônus', valor: -res.B, sinal: '−', barra: 'bg-dim2', texto: 'text-tx' },
    { rotulo: 'Lucro projetado', valor: res.LF, sinal: '=', barra: res.LF >= 0 ? 'bg-grn' : 'bg-red', texto: corSinal(res.LF) },
  ];
  const base = Math.max(res.M, 1);
  return (
    <Panel title="Do agendado ao lucro">
      <div className="divide-y divide-line">
        {linhas.map((l) => (
          <div key={l.rotulo} className={`${MARGEM} py-3 ${l.sinal === '=' ? 'bg-card2' : ''}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className={`text-corpo ${l.sinal === '=' ? 'text-tx font-semibold' : 'text-tx2'}`}>
                <span className="mono text-dim2 inline-block w-3">{l.sinal}</span> {l.rotulo}
              </span>
              <span className={`mono text-corpo font-semibold shrink-0 whitespace-nowrap ${l.texto}`}>
                {r0(Math.abs(l.valor) < 0.5 ? 0 : l.valor)}
              </span>
            </div>
            <div className="h-1 rounded-full bg-trilha mt-2 overflow-hidden">
              <div className={`h-full rounded-full ${l.barra}`} style={{ width: `${Math.min(100, (Math.abs(l.valor) / base) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── 4. O que destrava o lucro ───────────────────────────────

function Destrava({ res, p, curva }: { res: Resultado | null; p: Premissas; curva: { taxa: number; lucro: number }[] }) {
  return (
    <Panel title="O que destrava o lucro" hint="Cada alavanca sozinha, com o bônus fixo">
      {!res ? (
        <Vazio>{SEM_SIMULACAO}</Vazio>
      ) : (
        <>
          <div className="grid -ml-px -mt-px grid-cols-2">
            <Stat
              label="Taxa de recebimento necessária"
              value={taxaTxt(res.taxa_necessaria)}
              tom={ok(res.taxa_necessaria) && res.taxa_necessaria <= p.taxa_recebimento ? 'bom' : 'ruim'}
              sub={`Atual ${pct(p.taxa_recebimento)}`}
            />
            <Stat
              label="CPA máximo"
              value={cpaTxt(res.cpa_max)}
              tom={ok(res.cpa_max) && res.cpa_max > 0 && p.cpa <= res.cpa_max ? 'bom' : 'ruim'}
              sub={`Atual ${r2(p.cpa)}`}
            />
          </div>
          <div className={`${MARGEM} py-4 border-t border-line flex flex-col gap-4`}>
            {ok(res.sobra_pct) && (
              <p className="m-0 text-corpo text-dim leading-relaxed">
                {res.sobra_pct >= 0 ? (
                  <>
                    De cada R$ 1 agendado sobram <span className="mono font-semibold text-grn">{pct(res.sobra_pct)}</span> antes dos
                    custos fixos: crescer o volume ajuda a pagar os fixos.
                  </>
                ) : (
                  <>
                    De cada R$ 1 agendado sobram <span className="mono font-semibold text-red">{pct(res.sobra_pct)}</span> antes dos
                    custos fixos: <span className="font-medium text-red">crescer o volume assim aumenta o prejuízo</span>.
                  </>
                )}
              </p>
            )}
            <CurvaLucro pontos={curva} desejado={p.lucro_desejado} taxaAtual={p.taxa_recebimento} lucroAtual={res.LF} />
          </div>
        </>
      )}
    </Panel>
  );
}

// ── 5. Bônus do cenário ─────────────────────────────────────

function TabelaBonus({ res, p, faixas }: { res: Resultado | null; p: Premissas; faixas: Faixas }) {
  if (!res) return null;
  const faixaTxt = (lista: Faixa[], v: number | null) => {
    const f = faixaAtingida(lista, v);
    return f ? `a partir de ${r0(f.a_partir)}` : 'nenhuma';
  };
  const V = Math.max(0, Math.floor(p.vendedores));
  const C = Math.max(0, Math.floor(p.cobradores));
  const linhas = [
    { equipe: 'Vendedores', pessoas: String(V), por: r0(res.indV), faixa: faixaTxt(faixas.vendedor, res.indV), unit: res.faixaV, total: res.bV },
    { equipe: 'Cobrança', pessoas: String(C), por: r0(res.indC), faixa: faixaTxt(faixas.cobranca, res.indC), unit: res.faixaC, total: res.bC },
    {
      equipe: 'Meta empresarial',
      pessoas: p.modo_bonus_empresa === 'pessoa' ? String(V + C) : '1 (time)',
      por: `${r0(res.M)} (total)`,
      faixa: faixaTxt(faixas.empresa, res.M),
      unit: res.faixaE,
      total: res.bE,
    },
  ];
  return (
    <Panel
      title="Bônus do cenário"
      hint={res.status === 'liberado' ? 'Cabe no lucro: liberado' : 'Não cabe no lucro desejado: bloqueado'}
    >
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap">
          <thead>
            <tr>
              <th className={`${TH} ${MARGEM}`}>Equipe</th>
              <th className={`${TH} text-right px-3`}>Pessoas</th>
              <th className={`${TH} text-right px-3`}>Resultado por pessoa</th>
              <th className={`${TH} px-3`}>Faixa</th>
              <th className={`${TH} text-right px-3`}>Bônus unitário</th>
              <th className={`${TH} text-right ${MARGEM}`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.equipe} className="border-t border-line">
                <td className={`${TD} ${MARGEM}`}>{l.equipe}</td>
                <td className={`${TD} px-3 text-right mono text-tx2`}>{l.pessoas}</td>
                <td className={`${TD} px-3 text-right mono text-tx2`}>{l.por}</td>
                <td className={`${TD} px-3 text-dim`}>{l.faixa}</td>
                <td className={`${TD} px-3 text-right mono text-tx2`}>{r0(l.unit)}</td>
                <td className={`${TD} ${MARGEM} text-right mono font-semibold`}>{r0(l.total)}</td>
              </tr>
            ))}
            <tr className="border-t border-line bg-card2">
              <td className={`${TD} ${MARGEM} font-semibold`} colSpan={5}>
                Total de bônus
              </td>
              <td className={`${TD} ${MARGEM} text-right mono font-semibold`}>{r0(res.B)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ── 6. Comparativo ──────────────────────────────────────────

function Comparativo({ hoje, meta }: { hoje: string; meta: MetaMensal | null }) {
  const { dailies, custos, pedidos } = useData();
  const mesAtual = hoje.slice(0, 7);
  const anterior = useMemo(() => realizado(dailies, custos, pedidos, periodoDoMesInteiro(mesAntes(mesAtual))), [dailies, custos, pedidos, mesAtual]);
  const atual = useMemo(() => realizado(dailies, custos, pedidos, { inicio: `${mesAtual}-01`, fim: hoje }), [dailies, custos, pedidos, mesAtual, hoje]);
  const tA = taxasDe(anterior);
  const tB = taxasDe(atual);
  const ritmo = (v: number) => projetarPeloRitmo(v, hoje);
  const m = meta?.resultado;
  const mp = meta?.premissas;

  type Tipo = 'r0' | 'r2' | 'pct';
  const linhas: { nome: string; tipo: Tipo; ant: number | null; atual: number | null; proj: number | null; meta: number | null; sobeEhBom: boolean }[] = [
    { nome: 'Faturamento agendado', tipo: 'r0', ant: anterior.agendado, atual: atual.agendado, proj: ritmo(atual.agendado), meta: m?.M ?? null, sobeEhBom: true },
    { nome: 'Pagamentos aprovados', tipo: 'r0', ant: anterior.aprovado, atual: atual.aprovado, proj: ritmo(atual.aprovado), meta: m?.R ?? null, sobeEhBom: true },
    { nome: 'Taxa de recebimento', tipo: 'pct', ant: tA.taxa_recebimento, atual: tB.taxa_recebimento, proj: tB.taxa_recebimento, meta: mp?.taxa_recebimento ?? null, sobeEhBom: true },
    { nome: 'Gastos em anúncios', tipo: 'r0', ant: anterior.anuncios, atual: atual.anuncios, proj: ritmo(atual.anuncios), meta: m?.A ?? null, sobeEhBom: true },
    {
      nome: 'Anúncios ÷ recebido',
      tipo: 'pct',
      ant: tA.anuncios_sobre_recebido,
      atual: tB.anuncios_sobre_recebido,
      proj: tB.anuncios_sobre_recebido,
      meta: m && m.R ? m.A / m.R : null,
      sobeEhBom: false,
    },
    { nome: 'Taxa de frustração', tipo: 'pct', ant: tA.taxa_frustracao, atual: tB.taxa_frustracao, proj: tB.taxa_frustracao, meta: mp?.frustracao_pct ?? null, sobeEhBom: false },
    { nome: 'CPA por agendamento', tipo: 'r2', ant: tA.cpa, atual: tB.cpa, proj: tB.cpa, meta: mp?.cpa ?? null, sobeEhBom: false },
    { nome: 'Lucro real', tipo: 'r0', ant: anterior.lucro_real, atual: atual.lucro_real, proj: ritmo(atual.lucro_real), meta: m?.LF ?? null, sobeEhBom: true },
  ];
  const fmt = (t: Tipo, v: number | null) => (t === 'pct' ? pct(v) : t === 'r2' ? r2(v) : r0(v));

  return (
    <Panel
      title="Comparativo"
      hint={`${maiuscula(nomeDoMes(mesAntes(mesAtual)))} × ${nomeDoMes(mesAtual)} até ${hoje.slice(8)}/${hoje.slice(5, 7)}`}
      info={
        <>
          <p className="m-0">
            Projeção pelo ritmo = realizado até hoje ÷ dias decorridos × dias do mês (só para valores em R$; as taxas ficam
            iguais).
          </p>
          <p className="m-0">
            A variação compara a projeção com o mês anterior: verde quando melhora. Em anúncios ÷ recebido, frustração e CPA,
            melhorar é cair.
          </p>
          <p className="m-0">
            % da meta = projeção ÷ meta salva de {nomeDoMes(mesAtual)}
            {meta ? '' : ' (ainda não há meta salva para este mês)'}.
          </p>
          <p className="m-0">
            São os mesmos números da Demonstração: Faturamento agendado, Pagamentos aprovados, Gastos em anúncios e Lucro real
            (com custos variáveis).
          </p>
        </>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap">
          <thead>
            <tr>
              <th className={`${TH} ${MARGEM}`}>Métrica</th>
              <th className={`${TH} text-right px-3`}>Mês anterior</th>
              <th className={`${TH} text-right px-3`}>Mês atual (até hoje)</th>
              <th className={`${TH} text-right px-3`}>Projeção pelo ritmo</th>
              <th className={`${TH} text-right px-3`}>Meta salva</th>
              <th className={`${TH} text-right ${MARGEM}`}>% da meta</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              // Variação menor que 0,05% não diz nada: some.
              const v = ok(l.proj) && ok(l.ant) && l.ant !== 0 ? (l.proj - l.ant) / Math.abs(l.ant) : null;
              const variacao = v != null && Math.abs(v) >= 0.0005 ? v : null;
              const melhorou = variacao == null ? null : (variacao > 0) === l.sobeEhBom;
              // Sobre meta zero ou negativa (ex.: lucro), a porcentagem engana: "—".
              const daMeta = ok(l.proj) && ok(l.meta) && l.meta > 0 ? l.proj / l.meta : null;
              return (
                <tr key={l.nome} className="border-t border-line">
                  <td className={`${TD} ${MARGEM}`}>{l.nome}</td>
                  <td className={`${TD} px-3 text-right mono text-dim`}>{fmt(l.tipo, l.ant)}</td>
                  <td className={`${TD} px-3 text-right mono text-tx2`}>{fmt(l.tipo, l.atual)}</td>
                  <td className={`${TD} px-3 text-right`}>
                    <div className="mono font-semibold">{fmt(l.tipo, l.proj)}</div>
                    {variacao != null && (
                      <div className={`text-legenda mono ${melhorou == null ? 'text-dim2' : melhorou ? 'text-grn' : 'text-red'}`}>
                        {variacao > 0 ? '↑' : '↓'} {pct(Math.abs(variacao))} vs. anterior
                      </div>
                    )}
                  </td>
                  <td className={`${TD} px-3 text-right mono text-dim`}>{fmt(l.tipo, l.meta)}</td>
                  <td className={`${TD} ${MARGEM} text-right mono text-tx2`}>{pct(daMeta)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

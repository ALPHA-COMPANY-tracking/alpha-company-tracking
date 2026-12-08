// ─────────────────────────────────────────────────────────────
// Painel do Vendedor: o que o PETER / Matheus veem ao entrar com o login
// deles. Só os PRÓPRIOS pedidos — o banco (RLS, migração 0021) nem
// entrega o resto: nada de P&L, custos, anúncios ou pedidos dos outros.
// ─────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, LogOut, Pencil, Plus, RefreshCw, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { Pedido } from '@/types';
import { supabase } from '@/lib/supabase';
import { pedidoDaLinha, todasAsLinhas } from '@/data/supabaseBackend';
import { usePeriodo } from '@/store/usePeriodo';
import { PeriodSelector } from '@/components/pnl/PeriodSelector';
import { LogoMark, Wordmark } from '@/components/Logo';
import { BotaoTemaCompacto } from '@/components/RodapeConta';
import { Aviso, Button, CAMPO, ComoCalculamos, Faixa, MARGEM, PageTitle, Panel, Stat, Status, Vazio } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';
import { formatBRL, formatPercent, reaisToCents } from '@/lib/money';
import { formatDiaMes, formatPeriodo, hojeIso } from '@/lib/dates';
import { chaveVendedor } from '@/lib/pnl';
import { type Situacao, situacaoDoPedido } from '@/lib/indicadores';
import { resumoDoVendedor } from '@/lib/vendedor';
import { type AlertaCliente, pedidoEmAberto } from '@/lib/clientes';
import { alertasDoVendedor, alertasRegistradosDoVendedor } from '@/lib/clientesApi';
import type { AlertaRegistrado } from '@/lib/alertasRegistro';
import { AvisoAlertas, alertasNovos } from '@/components/alertas/AvisoAlertas';
import { SeloAlerta } from '@/components/alertas/SeloAlerta';
import { VerificarCliente } from '@/components/alertas/VerificarCliente';

const CAMPOS =
  'id,internal_id,status,data,data_aprovacao,valor,valor_agendado,produto_plano,metodo_pagamento,vendedor,cliente,removido_em,passou_correios';

/** Como o BlueSales mostra a etapa (o webhook manda sem acento). */
const ETAPAS: Record<string, string> = {
  aguard_coleta: 'Aguard. coleta',
  aguardando_devolucao: 'Aguard. devolução',
  requer_atencao: 'Atenção',
  negociacao: 'Negociação',
  inadimplencias: 'Jurídico',
  retirar_nos_correios: 'Retirar nos Correios',
  saiu_para_entrega: 'Saiu p/ entrega',
};

/** "saiu_para_entrega" → "Saiu p/ entrega". */
function rotuloEtapa(status: string | null): string {
  const bruto = (status ?? '').trim();
  if (ETAPAS[bruto.toLowerCase()]) return ETAPAS[bruto.toLowerCase()];
  const s = bruto.replace(/_/g, ' ');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—';
}

/** Cor da situação: só onde quer dizer algo (pago entrou, negociação é
 *  risco, frustração é perda). Em rota, a enviar e entregue ficam neutros. */
const TOM_SITUACAO: Record<Situacao, 'neutro' | 'bom' | 'ruim' | 'aviso'> = {
  pago: 'bom',
  rota: 'neutro',
  preparo: 'neutro',
  aguardando: 'neutro',
  negociacao: 'aviso',
  frustracao: 'ruim',
};

/** Onde estão os pedidos: rótulo de cada situação, na ordem da faixa. */
const SITUACOES: [Situacao, string][] = [
  ['pago', 'Pagos'],
  ['rota', 'Em rota'],
  ['preparo', 'A enviar'],
  ['aguardando', 'Entregues'],
  ['negociacao', 'Negociação'],
  ['frustracao', 'Frustração'],
];

export function PainelVendedor({
  donoId,
  vendedor,
  onLogout,
}: {
  donoId: string;
  vendedor: string;
  onLogout: () => void;
}) {
  const { preset, periodo, selecionarPreset, definirPersonalizado } = usePeriodo();
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [alertas, setAlertas] = useState<Map<string, AlertaCliente>>(new Map());

  const carregar = useCallback(async () => {
    if (!supabase) return;
    setCarregando(true);
    // O banco só devolve os pedidos em que este login é o vendedor — todos,
    // de 1000 em 1000 (o Supabase corta calado no milésimo).
    const buscar = (campos: string) =>
      todasAsLinhas((de, ate) =>
        supabase!.from('bluesales_pedidos').select(campos).eq('user_id', donoId).order('data', { ascending: false }).order('id').range(de, ate),
      );
    let [{ data, error }, meusAlertas] = await Promise.all([buscar(`${CAMPOS},parcelas`), alertasDoVendedor()]);
    // Migração 0029 (pagamento em partes) ainda não rodada: segue sem parcelas.
    if (error && /parcelas/.test(error.message)) ({ data, error } = await buscar(CAMPOS));
    setCarregando(false);
    if (error) return setErro(error.message);
    setErro(null);
    setPedidos(((data ?? []) as unknown as Record<string, unknown>[]).map((r) => pedidoDaLinha(r)));
    setAlertas(meusAlertas);
  }, [donoId]);

  // ── Aviso de alerta de cliente: o mesmo do dono, só dos pedidos dele ──
  // undefined = carregando; null = a função do banco ainda não existe
  // (migração 0026): fica o resumo antigo. O "visto" é deste aparelho —
  // não mexe no do dono.
  const [registrados, setRegistrados] = useState<AlertaRegistrado[] | null | undefined>(undefined);
  const chaveVistos = `afterpay-vendedor:alertas-vistos:${chaveVendedor(vendedor)}`;
  const [vistos, setVistos] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(chaveVistos) ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  /** Se o alerta piorar depois (atualizado_em muda), ele volta como novo. */
  const chaveDo = (a: AlertaRegistrado) => `${a.id}:${a.atualizado_em}`;
  function marcarVisto(ids: number[]) {
    setVistos((atual) => {
      const novo = new Set(atual);
      for (const a of registrados ?? []) if (ids.includes(a.id)) novo.add(chaveDo(a));
      try {
        localStorage.setItem(chaveVistos, JSON.stringify([...novo].slice(-500)));
      } catch {
        /* só neste aparelho */
      }
      return novo;
    });
  }
  const registroVisivel = useMemo(
    () => (registrados ?? []).map((a) => ({ ...a, visto_em: vistos.has(chaveDo(a)) ? 'visto' : null })),
    [registrados, vistos],
  );

  // Com o painel aberto, confere a cada minuto: o pedido duplicado ou de
  // cliente com roubo aparece logo depois de agendado no BlueSales.
  useEffect(() => {
    const atualizar = () => {
      carregar();
      alertasRegistradosDoVendedor().then(setRegistrados);
    };
    atualizar();
    const t = setInterval(atualizar, 60_000);
    const aoVoltar = () => document.visibilityState === 'visible' && atualizar();
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [carregar]);

  // Na aba do navegador: "(2)" na frente do nome enquanto houver alerta novo.
  const qtdNovos = alertasNovos(registroVisivel, pedidos ?? []).length;
  useEffect(() => {
    const original = document.title.replace(/^\(\d+\) (⚠️ )?/, '');
    document.title = qtdNovos > 0 ? `(${qtdNovos}) ${original}` : original;
    return () => {
      document.title = original;
    };
  }, [qtdNovos]);

  const hoje = hojeIso();
  const r = useMemo(() => (pedidos ? resumoDoVendedor(pedidos, vendedor, periodo, hoje) : null), [pedidos, vendedor, periodo, hoje]);

  // ── Meta do dia (de cada vendedor, guardada neste aparelho) ──
  const chaveMeta = `afterpay-vendedor:meta:${chaveVendedor(vendedor)}`;
  const [meta, setMeta] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(chaveMeta)) || 0;
    } catch {
      return 0;
    }
  });
  const [editandoMeta, setEditandoMeta] = useState(false);
  const [metaRascunho, setMetaRascunho] = useState(meta);
  function salvarMeta() {
    setMeta(metaRascunho);
    setEditandoMeta(false);
    try {
      localStorage.setItem(chaveMeta, String(metaRascunho));
    } catch {
      /* só neste aparelho; sem armazenamento, vale até fechar */
    }
  }

  // ── Lista de pedidos ──
  const [busca, setBusca] = useState('');
  const [limite, setLimite] = useState(40);
  const lista = useMemo(() => {
    if (!r) return [];
    const q = busca
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase()
      .replace(/^#/, '');
    if (!q) return r.pedidos;
    return r.pedidos.filter(
      (p) =>
        String(p.internal_id ?? '') === q ||
        (p.cliente ?? '')
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .toLowerCase()
          .includes(q),
    );
  }, [r, busca]);

  const nome = vendedor.charAt(0).toUpperCase() + vendedor.slice(1).toLowerCase();
  const pctMeta = meta > 0 && r ? Math.min(1, r.agendado_hoje.valor / meta) : 0;

  /** Alerta de um pedido dele que ainda dá tempo de segurar (em aberto). */
  const alertaAberto = (p: Pedido) => {
    const a = alertas.get(p.id);
    return a && a.nivel !== 'recompra' && pedidoEmAberto(p) ? a : undefined;
  };
  const emAlerta = (pedidos ?? []).filter((p) => !p.removido_em && alertaAberto(p));

  return (
    <div className="min-h-screen w-full">
      <header className="sticky top-0 z-20 bg-bg border-b border-line">
        <div className="max-w-[1100px] mx-auto px-3 lg:px-6 py-3 flex items-center gap-3">
          <LogoMark size={36} />
          <div className="hidden sm:block">
            <Wordmark />
          </div>
          <div className="flex-1" />
          {/* O ícone só gira enquanto a busca está rodando. */}
          <button
            onClick={carregar}
            title="Atualizar"
            aria-label="Atualizar"
            className="inline-grid place-items-center w-9 h-9 rounded-lg border border-line2 text-dim hover:text-tx transition-colors"
          >
            <RefreshCw size={15} className={carregando ? 'animate-spin' : ''} />
          </button>
          <BotaoTemaCompacto />
          <Button Icon={LogOut} onClick={onLogout}>
            Sair
          </Button>
        </div>
      </header>

      <main className="max-w-[1100px] mx-auto px-3 lg:px-6 py-4 lg:py-6 flex flex-col gap-4 lg:gap-5">
        <PageTitle title={`Painel de ${nome}`} sub={formatPeriodo(periodo.inicio, periodo.fim)} />
        <div className="overflow-x-auto -mx-3 px-3">
          <PeriodSelector preset={preset} periodo={periodo} onPreset={selecionarPreset} onCustom={definirPersonalizado} />
        </div>

        {erro && (
          <Aviso tom="aviso" Icon={TriangleAlert}>
            Não foi possível carregar os pedidos: {erro}
          </Aviso>
        )}

        {!r ? (
          <div className="py-16 text-center text-corpo text-dim">Carregando os pedidos…</div>
        ) : (
          <>
            {/* O mesmo aviso do dono: pedido dele que chegou do BlueSales com
                alerta de cliente (duplicado, roubo, não pagou…). */}
            {Array.isArray(registrados) && <AvisoAlertas registro={registroVisivel} pedidos={pedidos ?? []} onVisto={marcarVisto} />}

            {/* Sem a migração 0026: o resumo pelos pedidos em aberto. */}
            {registrados === null && emAlerta.length > 0 && (
              <Aviso
                tom="perigo"
                Icon={ShieldAlert}
                titulo={`${emAlerta.length} pedido${emAlerta.length === 1 ? '' : 's'} seu${emAlerta.length === 1 ? '' : 's'} em aberto com alerta`}
              >
                Cliente com roubo, frustração ou pedido duplicado: {emAlerta.map((p) => `#${p.internal_id ?? '?'}`).join(', ')}. Confirme
                com a cliente antes do envio.
              </Aviso>
            )}

            {/* Meta do dia. O agendado de hoje é o único destaque dourado da tela. */}
            <Panel
              title="Agendado hoje"
              info={<p className="m-0">A meta do dia é de cada vendedor e fica guardada neste aparelho.</p>}
              right={
                editandoMeta ? (
                  <div className="flex items-center gap-2">
                    <div className="w-36">
                      <MoneyInput cents={metaRascunho} onChange={setMetaRascunho} ariaLabel="Meta do dia" />
                    </div>
                    <Button variante="principal" Icon={Check} onClick={salvarMeta}>
                      Salvar
                    </Button>
                  </div>
                ) : (
                  <Button
                    pequeno
                    Icon={meta > 0 ? Pencil : Plus}
                    onClick={() => {
                      setMetaRascunho(meta);
                      setEditandoMeta(true);
                    }}
                  >
                    {meta > 0 ? 'Mudar meta' : 'Definir meta do dia'}
                  </Button>
                )
              }
              padded
            >
              <div className="mono text-destaque font-bold tracking-tight text-gold whitespace-nowrap">{formatBRL(r.agendado_hoje.valor)}</div>
              <div className="mt-1 text-legenda text-dim">
                {r.agendado_hoje.qtd} pedido{r.agendado_hoje.qtd === 1 ? '' : 's'}
                {meta > 0 && `, meta de ${formatBRL(meta)}`}
              </div>
              {meta > 0 && (
                <div className="mt-4">
                  <div className="h-2 bg-trilha rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pctMeta >= 1 ? 'bg-grn' : 'bg-gold'}`}
                      style={{ width: `${Math.max(2, pctMeta * 100)}%` }}
                    />
                  </div>
                  <div className={`mt-2 text-legenda ${pctMeta >= 1 ? 'text-grn font-medium' : 'text-dim'}`}>
                    {pctMeta >= 1
                      ? 'Meta batida'
                      : `${formatPercent(pctMeta, 0)} da meta, faltam ${formatBRL(meta - r.agendado_hoje.valor)}`}
                  </div>
                </div>
              )}
            </Panel>

            <Panel title="Verificar cliente antes de agendar" padded>
              <VerificarCliente />
            </Panel>

            <Faixa>
              <Stat label="Agendado" value={formatBRL(r.agendado.valor)} sub={`${r.agendado.qtd} pedidos`} />
              <Stat
                label="Pagos"
                value={formatBRL(r.pagos.valor)}
                tom={r.pagos.valor > 0 ? 'bom' : 'neutro'}
                sub={`${r.pagos.qtd} pagamentos`}
              />
              <Stat label="Sua comissão" value={formatBRL(r.comissao)} sub={`${formatPercent(r.pct, 0)} dos pagos`} />
              <Stat label="Conversão" value={formatPercent(r.conversao)} />
            </Faixa>

            {/* Onde estão os pedidos */}
            <Panel
              title="Onde estão seus pedidos"
              hint="Pedidos agendados no período"
              info={
                <p className="m-0">
                  Pagos: já pagaram. Em rota: estão na rua. A enviar: ainda não saíram. Entregues: falta pagar. Negociação: atenção e
                  jurídico. Frustração: roubo, devolução e afins.
                </p>
              }
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 -ml-px -mt-px">
                {SITUACOES.map(([id, rotulo]) => (
                  <Stat
                    key={id}
                    label={rotulo}
                    value={r.situacao[id].qtd}
                    tom={r.situacao[id].qtd > 0 ? TOM_SITUACAO[id] : 'neutro'}
                    sub={formatBRL(r.situacao[id].valor)}
                  />
                ))}
              </div>
              {r.comissao_em_rota > 0 && (
                <div className={`${MARGEM} py-3 border-t border-line text-corpo text-dim`}>
                  Se os <span className="font-medium text-tx">{r.situacao.rota.qtd}</span> pedidos em rota forem pagos, você ganha mais{' '}
                  <span className="mono font-medium text-tx whitespace-nowrap">{formatBRL(r.comissao_em_rota)}</span> de comissão.
                </div>
              )}
            </Panel>

            {/* Lista */}
            <Panel title="Seus pedidos" hint={`${r.pedidos.length} no período`}>
              <div className={`${MARGEM} py-3`}>
                <input
                  value={busca}
                  onChange={(e) => {
                    setBusca(e.target.value);
                    setLimite(40);
                  }}
                  aria-label="Buscar pedido"
                  placeholder="Buscar por nome do cliente ou #número"
                  className={`${CAMPO} w-full`}
                />
              </div>
              {lista.length === 0 ? (
                <Vazio>{busca.trim() ? 'Nenhum pedido encontrado.' : 'Nenhum pedido no período.'}</Vazio>
              ) : (
                <div className="divide-y divide-line border-t border-line">
                  {lista.slice(0, limite).map((p) => (
                    <div key={p.id} className={`flex items-center gap-3 ${MARGEM} py-3`}>
                      <div className="min-w-0 flex-1">
                        <div className="text-corpo font-medium text-tx truncate">{p.cliente || 'Cliente sem nome'}</div>
                        {alertaAberto(p) && (
                          <div className="mt-1">
                            <SeloAlerta alerta={alertaAberto(p)!} />
                          </div>
                        )}
                        <div className="text-legenda text-dim2 mono">
                          #{p.internal_id ?? '—'} · {formatDiaMes(p.data)}
                        </div>
                      </div>
                      {/* Valor em cima e etapa embaixo: no celular sobra lugar para o nome. */}
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        <span className="mono text-corpo font-medium text-tx whitespace-nowrap">
                          {formatBRL(reaisToCents(Number(p.valor_agendado ?? p.valor) || 0))}
                        </span>
                        <Status tom={TOM_SITUACAO[situacaoDoPedido(p.status)]}>{rotuloEtapa(p.status)}</Status>
                      </div>
                    </div>
                  ))}
                  {lista.length > limite && (
                    <button
                      onClick={() => setLimite((l) => l + 40)}
                      className="w-full py-3 text-corpo font-medium text-dim hover:text-tx hover:bg-hover transition-colors"
                    >
                      Ver mais {Math.min(40, lista.length - limite)}
                    </button>
                  )}
                </div>
              )}
            </Panel>

            <ComoCalculamos>
              <p className="m-0">
                A comissão é {formatPercent(r.pct, 0)} do valor pago e conta na data do pagamento. Pedido excluído da plataforma não
                entra.
              </p>
              <p className="m-0">Conversão: pedidos pagos ÷ pedidos agendados no período.</p>
            </ComoCalculamos>
          </>
        )}
      </main>
    </div>
  );
}

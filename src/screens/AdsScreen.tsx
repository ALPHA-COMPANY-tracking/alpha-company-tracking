import { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Save, Trash2, X } from 'lucide-react';
import type { AfterpayDaily, Periodo } from '@/types';
import { formatBRL, reaisToCents } from '@/lib/money';
import { useData } from '@/store/DataProvider';
import { Button, CAMPO, MARGEM, PageTitle, Panel, TD, TH, Vazio } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';
import { listarContasMeta, metaDisponivel, salvarConfigMeta, sincronizarMeta } from '@/lib/metaAds';

/** 6.15 → "6,15". */
const numBR = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Dólar usado no dia (todas as contas em dólar do dia usam a mesma taxa). */
function dolarDoDia(d: AfterpayDaily): number | null {
  const usd = d.ads_detalhe?.find((p) => p.moeda === 'USD');
  return usd ? usd.cotacao : null;
}

/** Data local (America/Sao_Paulo ~ horário do usuário) no formato YYYY-MM-DD. */
function hojeLocal(): string {
  const n = new Date();
  return new Date(n.getTime() - n.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → 'DD/MM/YYYY'. */
function formatData(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function zeroDaily(data: string): AfterpayDaily {
  return {
    data,
    receita_aprovada: 0, qtd_pagamentos: 0, taxas_plataforma: 0, custo_produtos: 0,
    frete: 0, comissoes_vendedor: 0, comissoes_cobranca: 0, investimento_ads: 0,
    taxas_investimento: 0, valor_frustrado: 0, qtd_frustrados: 0, valor_agendado: 0,
    qtd_agendados: 0, leads: 0,
  };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function AdsScreen(_props: { periodo: Periodo }) {
  const { dailies, lancarDaily, recarregar } = useData();
  const [data, setData] = useState(hojeLocal());

  // ── Dólar de cada dia, editável aqui (Jonas, 20/11/2026) ──
  // O valor exato que o cartão cobrou num dia: grava como "dólar do dia" na
  // Integração Facebook e refaz o gasto só desse dia — o investimento e o
  // total de anúncios mudam junto.
  const [dolaresDoDia, setDolaresDoDia] = useState<Record<string, number>>({});
  const [editandoDolar, setEditandoDolar] = useState<string | null>(null);
  const [rascunhoDolar, setRascunhoDolar] = useState('');
  const [gravandoDolar, setGravandoDolar] = useState<string | null>(null);
  const [avisoDolar, setAvisoDolar] = useState<string | null>(null);

  useEffect(() => {
    if (!metaDisponivel) return;
    listarContasMeta().then((r) => r.ok && setDolaresDoDia(r.config.cotacoes_dia ?? {}));
  }, []);

  async function aplicarDolar(dia: string, valor: number | null) {
    setGravandoDolar(dia);
    setAvisoDolar(null);
    const r = await salvarConfigMeta({ cotacao_dia: { dia, valor } });
    if (!r.ok) {
      setGravandoDolar(null);
      return setAvisoDolar(r.aviso);
    }
    setDolaresDoDia(r.config.cotacoes_dia ?? {});
    const s = await sincronizarMeta({ desde: dia, ate: dia });
    if (s.ok) await recarregar();
    setGravandoDolar(null);
    setEditandoDolar(null);
    setAvisoDolar(
      s.ok
        ? valor == null
          ? `${formatData(dia)} voltou para a taxa geral. Investimento do dia e total recalculados.`
          : `Dólar de ${formatData(dia)} agora é R$ ${numBR(valor)}. Investimento do dia e total recalculados.`
        : `Dólar salvo, mas a sincronização falhou (${s.aviso}). Toque em Atualizar.`,
    );
  }
  const [cents, setCents] = useState(0);
  const [leads, setLeads] = useState(0);
  const [salvo, setSalvo] = useState(false);

  /** Lançamento existente do dia — a base de qualquer gravação, para não
   *  apagar campos que não estão neste formulário. */
  const doDia = (d: string) => dailies.find((x) => x.data === d);

  // Ao escolher uma data que já tem lançamento, prefill (vira "Atualizar").
  function selecionarData(d: string) {
    setData(d);
    setSalvo(false);
    const ex = doDia(d);
    setCents(ex ? reaisToCents(ex.investimento_ads) : 0);
    setLeads(ex?.leads ?? 0);
  }

  function salvar() {
    if (!data) return;
    // Parte do que já existe: gravar do zero apagaria os outros campos do dia.
    const base = doDia(data) ?? zeroDaily(data);
    const mudouGasto = reaisToCents(base.investimento_ads) !== cents;
    // Valor digitado vira "manual" — só se a coluna existe (migração 0018).
    const origem = base.ads_origem !== undefined && mudouGasto ? { ads_origem: 'manual', ads_detalhe: null } : {};
    lancarDaily({ ...base, ...origem, investimento_ads: cents / 100, leads });
    setSalvo(true);
    setTimeout(() => setSalvo(false), 2000);
  }

  function excluir(d: string) {
    // Zera só o que esta tela controla; a taxa do dia é preservada.
    const base = doDia(d) ?? zeroDaily(d);
    lancarDaily({ ...base, investimento_ads: 0, leads: 0 });
    if (d === data) { setCents(0); setLeads(0); }
  }

  const historico = useMemo(
    () =>
      dailies
        .filter((d) => d.investimento_ads > 0 || (d.leads ?? 0) > 0)
        .sort((a, b) => b.data.localeCompare(a.data)),
    [dailies],
  );

  // Total do mês corrente — o mesmo "Gastos em anúncios" da Demonstração.
  const mesAtual = hojeLocal().slice(0, 7);
  const totalMes = dailies.filter((d) => d.data.startsWith(mesAtual)).reduce((s, d) => s + (Number(d.investimento_ads) || 0), 0);

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      {/* Sem período no subtítulo: esta tela não filtra pelo período do topo
          (o histórico mostra todos os dias e o total é o do mês corrente). */}
      <PageTitle title="Anúncios (Meta)" />

      <Panel
        title="Adicionar ou atualizar métrica"
        hint={metaDisponivel ? 'Desde 15/09 o gasto vem do Meta; use para leads e dias anteriores' : undefined}
        info={
          metaDisponivel ? (
            <>
              <p className="m-0">
                Um gasto digitado num dia a partir de 15/09 é trocado pelo do Meta na próxima sincronização. Contas e taxas
                ficam em Integração Facebook.
              </p>
              <p className="m-0">O dólar de cada dia se edita no lápis da coluna Dólar, no histórico.</p>
            </>
          ) : (
            <p className="m-0">Lance o gasto geral de anúncios e os leads de cada dia.</p>
          )
        }
        padded
      >
        {/* No celular os campos viram grade de 2 colunas; no computador, uma
            linha só. */}
        <div className="grid grid-cols-2 lg:flex lg:flex-wrap lg:items-end gap-3">
          <label className="block col-span-2 lg:col-span-1">
            <span className="block text-legenda text-dim mb-1">Data</span>
            <input
              type="date"
              value={data}
              onChange={(e) => selecionarData(e.target.value)}
              className={`${CAMPO} w-full lg:w-auto`}
            />
          </label>

          <label className="block lg:w-40">
            <span className="block text-legenda text-dim mb-1">Investimento (R$)</span>
            <MoneyInput cents={cents} onChange={(c) => { setCents(c); setSalvo(false); }} compacto />
          </label>

          <label className="block lg:w-28">
            <span className="block text-legenda text-dim mb-1">Leads</span>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={leads || ''}
              placeholder="0"
              onChange={(e) => { setLeads(Math.max(0, Math.floor(Number(e.target.value) || 0))); setSalvo(false); }}
              className={`${CAMPO} w-full mono`}
            />
          </label>

          <Button
            variante="principal"
            Icon={salvo ? Check : Save}
            onClick={salvar}
            className="col-span-2 lg:col-span-1"
          >
            {salvo ? 'Salvo' : 'Salvar'}
          </Button>
        </div>
      </Panel>

      <Panel title="Histórico de métricas" hint={`Este mês: ${formatBRL(reaisToCents(totalMes))} em anúncios`}>
        {avisoDolar && <div className={`${MARGEM} py-3 border-b border-line bg-card2 text-corpo text-dim`}>{avisoDolar}</div>}
        {historico.length === 0 ? (
          <Vazio>Nenhuma métrica lançada ainda.</Vazio>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full whitespace-nowrap">
              <thead>
                <tr>
                  <th className={`${TH} ${MARGEM}`}>Data</th>
                  <th className={`${TH} px-3`}>Origem</th>
                  <th className={`${TH} px-3 text-right`}>Dólar</th>
                  <th className={`${TH} px-3 text-right`}>Investimento</th>
                  <th className={`${TH} px-3 text-right`}>Leads</th>
                  <th className={`${TH} ${MARGEM} text-right`}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {historico.map((d) => (
                  <tr key={d.data} className="border-t border-line hover:bg-hover transition-colors">
                    <td className={`${TD} ${MARGEM} mono font-medium`}>{formatData(d.data)}</td>
                    <td className={`${TD} px-3`}>
                      {d.ads_origem === 'meta' ? (
                        <span className="inline-flex items-baseline gap-2">
                          <span className="text-tx2">Meta Ads</span>
                          {d.ads_detalhe?.some((p) => p.moeda !== 'BRL') && (
                            <span className="text-dim2 mono text-legenda">
                              {d.ads_detalhe
                                .filter((p) => p.moeda !== 'BRL')
                                .map((p) => `${p.moeda} ${p.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} × ${p.cotacao.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`)
                                .join(' + ')}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-dim">{d.ads_origem === 'manual' ? 'Manual' : 'Geral'}</span>
                      )}
                    </td>
                    <td className={`${TD} px-3 text-right`}>
                      <CelulaDolar
                        dia={d.data}
                        dolar={d.ads_origem === 'meta' ? dolarDoDia(d) : null}
                        doDia={dolaresDoDia[d.data] != null}
                        editando={editandoDolar === d.data}
                        gravando={gravandoDolar === d.data}
                        livre={gravandoDolar === null}
                        rascunho={rascunhoDolar}
                        onRascunho={setRascunhoDolar}
                        onEditar={(atual) => {
                          setEditandoDolar(d.data);
                          setRascunhoDolar(numBR(atual));
                        }}
                        onCancelar={() => setEditandoDolar(null)}
                        onSalvar={(v) => aplicarDolar(d.data, v)}
                      />
                    </td>
                    <td className={`${TD} px-3 text-right mono`}>{formatBRL(reaisToCents(d.investimento_ads))}</td>
                    <td className={`${TD} px-3 text-right mono`}>{d.leads ?? 0}</td>
                    <td className={`${TD} ${MARGEM} text-right`}>
                      <Button
                        variante="discreto"
                        pequeno
                        Icon={Trash2}
                        onClick={() => excluir(d.data)}
                        title="Excluir lançamento"
                        aria-label={`Excluir lançamento de ${formatData(d.data)}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

/** Botão de ícone dentro da célula do dólar (editar, salvar, cancelar). */
const BOTAO_ICONE = 'grid place-items-center w-7 h-7 rounded-lg hover:text-tx hover:bg-hover transition-colors disabled:opacity-40';

/**
 * Dólar do dia na tabela: o valor usado, um lápis para trocar e, quando é
 * um dólar digitado para o dia, o × que volta para a taxa geral.
 */
function CelulaDolar(p: {
  dia: string;
  dolar: number | null;
  doDia: boolean;
  editando: boolean;
  gravando: boolean;
  livre: boolean;
  rascunho: string;
  onRascunho: (v: string) => void;
  onEditar: (atual: number) => void;
  onCancelar: () => void;
  onSalvar: (valor: number | null) => void;
}) {
  if (p.dolar == null) return <span className="text-dim2">—</span>;
  const v = Number(p.rascunho.replace(/\s/g, '').replace(',', '.'));
  const valido = v > 0 && v <= 50;
  if (p.gravando) {
    return <span className="text-legenda text-dim">Recalculando o dia…</span>;
  }
  if (p.editando) {
    return (
      <span className="inline-flex items-center gap-1">
        <span className="text-dim2 text-legenda">R$</span>
        <input
          autoFocus
          value={p.rascunho}
          onChange={(e) => p.onRascunho(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && valido) p.onSalvar(v);
            if (e.key === 'Escape') p.onCancelar();
          }}
          inputMode="decimal"
          aria-label={`Dólar de ${p.dia}`}
          className={`${CAMPO} w-20 mono text-right`}
        />
        <button
          onClick={() => valido && p.onSalvar(v)}
          disabled={!valido}
          title="Salvar o dólar deste dia"
          aria-label="Salvar o dólar deste dia"
          className={`${BOTAO_ICONE} text-tx`}
        >
          <Check size={14} />
        </button>
        <button onClick={p.onCancelar} title="Cancelar" aria-label="Cancelar" className={`${BOTAO_ICONE} text-dim2`}>
          <X size={14} />
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      {p.doDia && <span className="text-legenda text-dim mr-1">do dia</span>}
      <span className="mono text-tx">R$ {numBR(p.dolar)}</span>
      <button
        onClick={() => p.onEditar(p.dolar!)}
        disabled={!p.livre}
        title="Trocar o dólar deste dia (o valor exato do cartão)"
        aria-label="Trocar o dólar deste dia"
        className={`${BOTAO_ICONE} text-dim2`}
      >
        <Pencil size={13} />
      </button>
      {p.doDia && (
        <button
          onClick={() => p.onSalvar(null)}
          disabled={!p.livre}
          title="Voltar para a taxa geral"
          aria-label="Voltar para a taxa geral"
          className={`${BOTAO_ICONE} text-dim2`}
        >
          <X size={13} />
        </button>
      )}
    </span>
  );
}

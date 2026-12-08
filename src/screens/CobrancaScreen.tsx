// ─────────────────────────────────────────────────────────────
// Fila de Cobrança: quem recebeu e ainda não pagou, do mais antigo para o
// mais novo, com o total a receber por faixa de dias desde a entrega.
// Situação de agora: o seletor de período não muda esta tela.
// ─────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useData } from '@/store/DataProvider';
import { Faixa, Filtros, MARGEM, PageTitle, Panel, Stat, Status, TD, TH, Vazio } from '@/components/ui';
import { formatBRL, formatPercent, reaisToCents } from '@/lib/money';
import { formatDiaMes, hojeIso } from '@/lib/dates';
import { rotuloMetodo } from '@/lib/pedidos';
import { FRUSTRACAO_PREVISTA } from '@/lib/previsao';
import { FAIXAS, type Faixa as FaixaDias, type ItemCobranca, filaDeCobranca } from '@/lib/cobranca';

const brl = (n: number) => formatBRL(reaisToCents(n));

/** Cor de cada faixa: quanto mais velho, mais perto da perda (âmbar é risco, vermelho quase perda). */
const TOM_FAIXA: Record<FaixaDias, 'neutro' | 'aviso' | 'ruim'> = {
  '0-3': 'neutro',
  '4-7': 'aviso',
  '8-15': 'aviso',
  '16+': 'ruim',
};
const COR_TOM = { neutro: 'text-tx', aviso: 'text-yel', ruim: 'text-red' } as const;

/** "cobrados" → "Cobrado"; "entregue" → "Entregue". */
function etapa(status: string | null): string {
  const s = (status ?? '').replace(/_/g, ' ').trim().toLowerCase();
  if (/cobrad/.test(s)) return 'Cobrado';
  if (/entregue/.test(s)) return 'Entregue';
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—';
}

const vendedorDe = (v: string | null | undefined) => v?.trim() || 'Sem vendedor';
const nPedidos = (n: number) => `${n} ${n === 1 ? 'pedido' : 'pedidos'}`;

export function CobrancaScreen() {
  const { pedidos } = useData();
  const hoje = hojeIso();
  const fila = useMemo(() => filaDeCobranca(pedidos, hoje), [pedidos, hoje]);
  const [faixa, setFaixa] = useState<FaixaDias | null>(null);
  const [vendedor, setVendedor] = useState<string | null>(null);

  const vendedores = useMemo(() => {
    const m = new Map<string, { qtd: number; valor: number }>();
    for (const i of fila.itens) {
      const v = vendedorDe(i.pedido.vendedor);
      const a = m.get(v) ?? { qtd: 0, valor: 0 };
      a.qtd += 1;
      a.valor += i.valor;
      m.set(v, a);
    }
    return [...m.entries()].sort((a, b) => b[1].valor - a[1].valor);
  }, [fila]);
  const vendedorAtivo = vendedor && vendedores.some(([v]) => v === vendedor) ? vendedor : null;
  const lista = fila.itens.filter(
    (i) => (!faixa || i.faixa === faixa) && (!vendedorAtivo || vendedorDe(i.pedido.vendedor) === vendedorAtivo),
  );

  // "Todos" é o id vazio: vendedorDe nunca devolve texto vazio.
  const opcoesVendedor = [
    { id: '', label: 'Todos' },
    ...vendedores.map(([v, a]) => ({
      id: v,
      label: (
        <>
          {v}
          <span className="mono text-dim2 font-normal">
            {a.qtd} · {brl(a.valor)}
          </span>
        </>
      ),
    })),
  ];

  return (
    <div className="flex flex-col gap-4 lg:gap-5 w-full">
      <PageTitle title="Fila de cobrança" sub="Pedidos entregues que ainda não pagaram, do mais antigo para o mais novo" />

      {/* Total a receber (o destaque dourado da tela) e as faixas de dias
          desde a entrega. Tocar numa faixa filtra a lista. */}
      <Faixa cols="grid-cols-2 lg:grid-cols-4">
        <div className="col-span-2">
          <Stat
            grande
            tom="marca"
            label="Total a receber"
            value={brl(fila.total.valor)}
            sub={`${fila.total.qtd} ${fila.total.qtd === 1 ? 'pedido entregue' : 'pedidos entregues'} sem pagar`}
          />
        </div>
        <div className="col-span-2">
          <Stat
            label="Devem entrar"
            value={brl(fila.total.valor * (1 - FRUSTRACAO_PREVISTA))}
            sub={`Com ${formatPercent(FRUSTRACAO_PREVISTA, 0)} de frustração`}
          />
        </div>
        {FAIXAS.map((f) => {
          const t = fila.porFaixa[f.id];
          const ativo = faixa === f.id;
          return (
            <button
              key={f.id}
              onClick={() => setFaixa(ativo ? null : f.id)}
              aria-pressed={ativo}
              className={`text-left border-l border-t border-line ${MARGEM} py-3 lg:py-4 min-w-0 transition-colors ${
                ativo ? 'bg-gold/10' : 'hover:bg-hover'
              }`}
            >
              <div className={`text-legenda ${ativo ? 'text-gold2 font-semibold' : 'text-dim'}`}>{f.rotulo} da entrega</div>
              <div className={`mono mt-1 text-numero font-semibold tracking-tight whitespace-nowrap ${t.qtd ? COR_TOM[TOM_FAIXA[f.id]] : 'text-dim2'}`}>
                {brl(t.valor)}
              </div>
              <div className="mt-1 text-legenda text-dim2">
                {nPedidos(t.qtd)}
                {ativo && ', filtrando'}
              </div>
            </button>
          );
        })}
      </Faixa>

      <Panel
        title="Quem cobrar primeiro"
        hint={faixa || vendedorAtivo ? `${lista.length} de ${nPedidos(fila.itens.length)}, filtrado` : nPedidos(lista.length)}
        info={
          <>
            <p className="m-0">Cada dia sem cobrar aumenta a chance de o pedido virar perda. Os dias contam da entrega.</p>
            <p className="m-0">
              Para cobrar, procure o #número no BlueSales: o telefone da cliente não fica guardado aqui. O pedido sai da fila sozinho quando
              o pagamento chega ou quando vira frustração.
            </p>
          </>
        }
        right={
          vendedores.length > 1 ? (
            <Filtros
              opcoes={opcoesVendedor}
              valor={vendedorAtivo ?? ''}
              onChange={(v) => setVendedor(v === '' || v === vendedorAtivo ? null : v)}
            />
          ) : undefined
        }
      >
        <Tabela itens={lista} vazio={fila.itens.length ? 'Nenhum pedido neste filtro.' : 'Nenhum pedido entregue esperando pagamento.'} />
        {fila.semDiaDaEntrega > 0 && (
          <div className={`${MARGEM} py-3 border-t border-line text-legenda text-dim2`}>
            * {fila.semDiaDaEntrega} {fila.semDiaDaEntrega === 1 ? 'pedido ainda não tem' : 'pedidos ainda não têm'} o dia da entrega
            registrado: os dias contam do agendamento.
          </div>
        )}
      </Panel>

      {fila.negociacao.length > 0 && (
        <Panel title="Em negociação ou jurídico" hint={`${nPedidos(fila.totalNegociacao.qtd)}, ${brl(fila.totalNegociacao.valor)}`}>
          <Tabela itens={fila.negociacao} vazio="" />
        </Panel>
      )}
    </div>
  );
}

/** Tabela larga: no celular ela rola para o lado em vez de esconder colunas. */
function Tabela({ itens, vazio }: { itens: ItemCobranca[]; vazio: string }) {
  if (itens.length === 0) return <Vazio>{vazio}</Vazio>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-line">
            <th className={`${TH} ${MARGEM}`}>Cliente</th>
            <th className={`${TH} px-3`}>Vendedor</th>
            <th className={`${TH} px-3`}>Etapa</th>
            <th className={`${TH} px-3`}>Há</th>
            <th className={`${TH} ${MARGEM} text-right`}>Valor</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {itens.map((i) => {
            const p = i.pedido;
            return (
              <tr key={p.id} className="hover:bg-hover transition-colors">
                <td className={`${TD} ${MARGEM}`}>
                  <div className={`whitespace-nowrap ${p.cliente ? 'font-medium text-tx' : 'text-dim2'}`}>{p.cliente || 'Cliente sem nome'}</div>
                  <div className="mt-1 text-legenda mono text-dim2 whitespace-nowrap">
                    {p.internal_id != null && <span className="text-dim font-medium">#{p.internal_id} · </span>}
                    agendado {formatDiaMes(p.data)} · {rotuloMetodo(p.metodo_pagamento)}
                  </div>
                </td>
                <td className="py-3 px-3 text-corpo text-dim whitespace-nowrap">{vendedorDe(p.vendedor)}</td>
                <td className="py-3 px-3 text-corpo text-dim whitespace-nowrap">{etapa(p.status)}</td>
                <td className="py-3 px-3">
                  <Status tom={TOM_FAIXA[i.faixa]}>
                    <span className="mono">
                      {i.dias} {i.dias === 1 ? 'dia' : 'dias'}
                      {i.desde === 'agendamento' && '*'}
                    </span>
                  </Status>
                </td>
                <td className={`${TD} ${MARGEM} text-right mono font-medium whitespace-nowrap`}>{brl(i.valor)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

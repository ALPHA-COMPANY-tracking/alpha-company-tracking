// ─────────────────────────────────────────────────────────────
// Vendas Aprovadas: tudo que foi pago no período, dia a dia — valor pago,
// dia do pagamento, forma de pagamento e atendente. Mesma regra da
// Receita Aprovada da Demonstração de Resultados: os totais batem.
// ─────────────────────────────────────────────────────────────

import { Fragment, useMemo, useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import type { Periodo } from '@/types';
import { useData } from '@/store/DataProvider';
import { Button, Faixa, Filtros, PageTitle, Panel, Stat, TD, TH, Vazio } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';
import { formatPeriodo } from '@/lib/dates';
import { formatBRL, reaisToCents } from '@/lib/money';
import { rotuloMetodo, vendasAprovadasPorDia } from '@/lib/pedidos';

const brl = (n: number) => formatBRL(reaisToCents(n));
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const atendenteDe = (v: string | null | undefined) => v?.trim() || 'Sem atendente';

// Margem das colunas: a primeira e a última alinham com o título do bloco.
const PRIMEIRA = 'pl-4 lg:pl-5 pr-3';
const MEIO = 'px-3';
const ULTIMA = 'pl-3 pr-4 lg:pr-5';
const COLUNAS = 4;

/** Opção "todos" dos filtros: nome vazio não existe (vira "Sem atendente" / "Não informado"). */
const TODOS = '';

/** '2026-10-03' → 'Sexta-feira, 03/10'. */
function diaDaSemana(iso: string): string {
  const s = new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long' });
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}, ${diaMes(iso)}`;
}

/** Totais por chave (atendente ou forma), do maior para o menor. */
function somarPor<T>(itens: T[], chave: (i: T) => string, valor: (i: T) => number) {
  const m = new Map<string, { nome: string; qtd: number; total: number }>();
  for (const i of itens) {
    const k = chave(i);
    const a = m.get(k) ?? { nome: k, qtd: 0, total: 0 };
    a.qtd += 1;
    a.total += valor(i);
    m.set(k, a);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

export function VendasAprovadasScreen({ periodo }: { periodo: Periodo }) {
  const { pedidos, desfazerPagamento, definirValorPago } = useData();
  // Lápis: qual pagamento está sendo corrigido e o valor digitado (centavos).
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState(0);
  // Lixeira com confirmação: qual pagamento está esperando o "sim".
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [atendente, setAtendente] = useState<string | null>(null);
  const [forma, setForma] = useState<string | null>(null);

  const dias = useMemo(() => vendasAprovadasPorDia(pedidos, periodo), [pedidos, periodo]);
  // Um item por pagamento: o pedido pago em partes aparece no dia de cada parcela.
  const todos = useMemo(() => dias.flatMap((d) => d.pagamentos), [dias]);
  const porAtendente = useMemo(() => somarPor(todos, (pg) => atendenteDe(pg.pedido.vendedor), (pg) => pg.valor), [todos]);
  const porForma = useMemo(() => somarPor(todos, (pg) => rotuloMetodo(pg.pedido.metodo_pagamento), (pg) => pg.valor), [todos]);

  // Filtro que sumiu do período (ex.: atendente sem venda hoje) não prende a lista vazia.
  const atendenteAtivo = atendente && porAtendente.some((a) => a.nome === atendente) ? atendente : null;
  const formaAtiva = forma && porForma.some((f) => f.nome === forma) ? forma : null;
  const filtrados = useMemo(
    () =>
      dias
        .map((d) => {
          const lista = d.pagamentos.filter(
            (pg) =>
              (!atendenteAtivo || atendenteDe(pg.pedido.vendedor) === atendenteAtivo) &&
              (!formaAtiva || rotuloMetodo(pg.pedido.metodo_pagamento) === formaAtiva),
          );
          return { ...d, pagamentos: lista, total: lista.reduce((s, pg) => s + pg.valor, 0) };
        })
        .filter((d) => d.pagamentos.length > 0),
    [dias, atendenteAtivo, formaAtiva],
  );
  const total = filtrados.reduce((s, d) => s + d.total, 0);
  const qtd = filtrados.reduce((s, d) => s + d.pagamentos.length, 0);
  // Com filtro ligado, o total é só de parte das vendas: o "sub" diz de quais.
  const filtro = [atendenteAtivo, formaAtiva].filter(Boolean).join(' · ');

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Vendas aprovadas" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      {/* Dinheiro que entrou: verde, como os pagamentos aprovados do P&L. */}
      <Faixa cols="grid-cols-2 lg:grid-cols-3">
        <div className="col-span-2 lg:col-span-1 grid">
          <Stat label="Total recebido" value={brl(total)} sub={filtro ? `Só ${filtro}` : undefined} tom={total > 0 ? 'bom' : 'neutro'} />
        </div>
        <Stat label="Vendas pagas" value={String(qtd)} sub={`Em ${filtrados.length} ${filtrados.length === 1 ? 'dia' : 'dias'}`} />
        <Stat label="Ticket médio" value={qtd ? brl(total / qtd) : '—'} />
      </Faixa>

      {todos.length > 0 && (
        <div className="flex flex-col gap-2">
          <Filtro titulo="Atendente" itens={porAtendente} ativo={atendenteAtivo} onEscolher={setAtendente} todos="Todos" />
          <Filtro titulo="Forma" itens={porForma} ativo={formaAtiva} onEscolher={setForma} todos="Todas" />
        </div>
      )}

      <Panel
        title="Pagamentos por dia"
        info={
          <>
            <p className="m-0">
              Conta pela data do pagamento, a mesma regra da Receita aprovada da Demonstração de resultados: os totais batem. O
              valor pago já vem com as correções da planilha de pagamentos. Venda excluída da plataforma não entra.
            </p>
            <p className="m-0">
              Entrou valor diferente (boleto com juros, cartão parcelado)? O lápis corrige o valor pago, e o aviso do BlueSales
              não desfaz. Baixa dada sem querer: a lixeira tira o pagamento e o pedido volta para a etapa de antes.
            </p>
            <p className="m-0">Pedido pago em partes aparece no dia de cada parcela e é acertado pela planilha.</p>
          </>
        }
      >
        {filtrados.length === 0 ? (
          <Vazio>Nenhuma venda paga neste período.</Vazio>
        ) : (
          <div className="overflow-x-auto">
            {/* Uma tabela só; cada dia abre com uma linha de subtítulo (data e
                total). O valor vem logo depois do cliente, com o lápis e a
                lixeira ao lado: no celular ele aparece sem rolar a tabela. */}
            <table className="w-full">
              <thead>
                <tr>
                  <th className={`${TH} ${PRIMEIRA}`}>Cliente</th>
                  <th className={`${TH} ${MEIO} text-right`}>Valor pago</th>
                  <th className={`${TH} ${MEIO}`}>Atendente</th>
                  <th className={`${TH} ${ULTIMA}`}>Forma</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((d) => (
                  <Fragment key={d.data}>
                    <tr className="border-t border-line bg-card2">
                      <td className={`${PRIMEIRA} py-2 text-corpo font-medium whitespace-nowrap`}>{diaDaSemana(d.data)}</td>
                      <td className={`${MEIO} py-2 text-right mono text-corpo font-medium whitespace-nowrap`}>{brl(d.total)}</td>
                      <td colSpan={2} className={`${ULTIMA} py-2 text-legenda text-dim whitespace-nowrap`}>
                        {d.pagamentos.length} {d.pagamentos.length === 1 ? 'venda' : 'vendas'}
                      </td>
                    </tr>
                    {d.pagamentos.map((pg) => {
                      const p = pg.pedido;
                      const valor = pg.valor;
                      const agendado = Number(p.valor_agendado ?? p.valor) || 0;
                      const chave = `${p.id}:${pg.data}:${pg.parcela?.n ?? 1}`;
                      return (
                        <Fragment key={chave}>
                          <tr className="border-t border-line hover:bg-hover">
                            <td className={`${TD} ${PRIMEIRA}`}>
                              <div
                                className={`truncate max-w-32 sm:max-w-56 lg:max-w-80 ${p.cliente ? 'font-medium' : 'text-dim2 italic'}`}
                              >
                                {p.cliente || 'Cliente sem nome'}
                              </div>
                              {p.internal_id != null && <div className="text-legenda mono text-dim">#{p.internal_id}</div>}
                            </td>
                            <td className={`${TD} ${MEIO} text-right whitespace-nowrap`}>
                              <div className="flex items-center justify-end gap-1">
                                {/* Pago em partes: acerto pela planilha, não pelo lápis nem pela lixeira. */}
                                {!pg.parcela && editando === chave && (
                                  <>
                                    <button
                                      onClick={() => {
                                        if (rascunho > 0) definirValorPago(p.id, rascunho / 100);
                                        setEditando(null);
                                      }}
                                      title="Salvar o valor pago"
                                      aria-label="Salvar o valor pago"
                                      className="grid place-items-center w-8 h-8 rounded-lg hover:bg-hover transition-colors"
                                    >
                                      <Check size={15} />
                                    </button>
                                    <button
                                      onClick={() => setEditando(null)}
                                      title="Cancelar"
                                      aria-label="Cancelar"
                                      className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors"
                                    >
                                      <X size={15} />
                                    </button>
                                  </>
                                )}
                                {!pg.parcela && editando !== chave && (
                                  <>
                                    <button
                                      onClick={() => {
                                        setEditando(chave);
                                        setRascunho(reaisToCents(valor));
                                        setConfirmando(null);
                                      }}
                                      title="Corrigir o valor pago (ex.: boleto com juros)"
                                      aria-label="Corrigir o valor pago"
                                      className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors"
                                    >
                                      <Pencil size={14} />
                                    </button>
                                    <button
                                      onClick={() => {
                                        setConfirmando(confirmando === chave ? null : chave);
                                        setEditando(null);
                                      }}
                                      title="Tirar este pagamento (baixa dada sem querer)"
                                      aria-label="Tirar este pagamento"
                                      className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </>
                                )}
                                {editando === chave ? (
                                  <div className="w-32">
                                    <MoneyInput cents={rascunho} onChange={setRascunho} autoFocus compacto ariaLabel="Valor pago" />
                                  </div>
                                ) : (
                                  <span className="mono font-medium">{brl(valor)}</span>
                                )}
                              </div>
                              {pg.parcela ? (
                                // Pagamento em partes: qual parcela e o total do pedido.
                                <div className="text-legenda text-dim2 mono">
                                  Parcela {pg.parcela.n} de {pg.parcela.de} · total {brl(Number(p.valor) || 0)}
                                </div>
                              ) : (
                                /* Pagou diferente do agendado (desconto, juros, acerto da planilha). */
                                Math.abs(agendado - valor) >= 0.01 && (
                                  <div className="text-legenda text-dim2 mono">
                                    Agendado {brl(agendado)}
                                    {p.valor_manual && ' · corrigido'}
                                  </div>
                                )
                              )}
                            </td>
                            <td className={`${TD} ${MEIO} text-tx2 whitespace-nowrap`}>{atendenteDe(p.vendedor)}</td>
                            <td className={`${TD} ${ULTIMA} text-tx2 whitespace-nowrap`}>{rotuloMetodo(p.metodo_pagamento)}</td>
                          </tr>
                          {confirmando === chave && (
                            <tr className="bg-red/10">
                              {/* Só embaixo do cliente e do valor: no celular a pergunta e os
                                  botões ficam na parte da tabela que aparece sem rolar. */}
                              <td colSpan={2} className={`${PRIMEIRA} py-3`}>
                                <div className="flex flex-col items-start gap-2">
                                  <span className="text-corpo whitespace-normal">
                                    Tirar o pagamento de{' '}
                                    <span className="font-semibold">{p.internal_id != null ? `#${p.internal_id}` : 'esta venda'}</span> ({brl(valor)})?
                                    Ele sai dos pagamentos e o pedido volta para a etapa de antes. A venda continua agendada.
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <Button
                                      variante="perigo"
                                      pequeno
                                      onClick={() => {
                                        desfazerPagamento(p.id);
                                        setConfirmando(null);
                                      }}
                                    >
                                      Tirar pagamento
                                    </Button>
                                    <Button variante="discreto" pequeno onClick={() => setConfirmando(null)}>
                                      Não
                                    </Button>
                                  </div>
                                </div>
                              </td>
                              <td colSpan={COLUNAS - 2} />
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

/** Linha de opções que filtra a lista e mostra o total de cada uma. */
function Filtro({
  titulo,
  itens,
  ativo,
  onEscolher,
  todos,
}: {
  titulo: string;
  itens: { nome: string; qtd: number; total: number }[];
  ativo: string | null;
  onEscolher: (v: string | null) => void;
  todos: string;
}) {
  const opcoes = [
    { id: TODOS, label: todos },
    ...itens.map((i) => ({
      id: i.nome,
      label: (
        <>
          {i.nome}
          <span className="mono text-dim2 font-normal">
            {i.qtd} · {brl(i.total)}
          </span>
        </>
      ),
    })),
  ];
  return (
    <div className="flex items-center gap-3 min-w-0">
      <span className="w-16 shrink-0 text-legenda text-dim">{titulo}</span>
      {/* Tocar de novo no escolhido desliga o filtro. */}
      <Filtros
        opcoes={opcoes}
        valor={ativo ?? TODOS}
        onChange={(v) => onEscolher(v === TODOS || v === ativo ? null : v)}
        className="min-w-0"
      />
    </div>
  );
}

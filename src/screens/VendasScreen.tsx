import { useMemo, useState } from 'react';
import { Pencil, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { Pedido, Periodo } from '@/types';
import { formatBRL, reaisToCents } from '@/lib/money';
import { formatPeriodo, isDentro } from '@/lib/dates';
import { agendadoPorDia, casaComBusca, foraDoAgendado, possiveisDuplicados, statusBucket } from '@/lib/pedidos';
import { alertasDosPedidos } from '@/lib/clientes';
import type { RegistroAlertas } from '@/store/useRegistroAlertas';
import { SeloAlerta } from '@/components/alertas/SeloAlerta';
import { useData } from '@/store/DataProvider';
import { Button, CAMPO, Faixa, MARGEM, PageTitle, Panel, Stat, Status, TD, TH, Vazio } from '@/components/ui';
import { ConferenciaExport } from '@/components/vendas/ConferenciaExport';

// Margem das colunas: a primeira e a última alinham com o título do bloco.
const PRIMEIRA = 'pl-4 lg:pl-5 pr-3';
const MEIO = 'px-3';
const ULTIMA = 'pl-3 pr-4 lg:pr-5';

/** 'YYYY-MM-DD' → 'DD/MM'. */
function diaMes(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** Resumo do plano: "6 potes" / "3 potes". */
function planoCurto(plano?: string | null): string {
  // Lê a quantidade do próprio texto: plano novo no BlueSales já aparece
  // certo aqui, sem precisar de mais uma linha de código.
  const m = /(\d+)\s*pote/i.exec(plano ?? '');
  if (!m) return (plano ?? '').trim() || '—';
  return `${m[1]} pote${m[1] === '1' ? '' : 's'}`;
}

/** Só a primeira letra em maiúscula ("aguardando pagamento" → "Aguardando pagamento"). */
const inicial = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Como o status aparece na tela, com a cor do que ele significa. */
function selo(p: Pedido): { texto: string; tom: 'bom' | 'ruim' | 'neutro' } {
  const bucket = statusBucket(p.status);
  const cru = (p.status ?? '').replace(/_/g, ' ');
  if (bucket === 'aprovado') return { texto: 'Pago', tom: 'bom' };
  // Frustração mostra a etapa de verdade: roubo, cancelados, devolvido…
  if (bucket === 'frustrado') return { texto: inicial(cru || 'frustrado'), tom: 'ruim' };
  return { texto: inicial(cru || 'agendado'), tom: 'neutro' };
}

export function VendasScreen({ periodo, registro }: { periodo: Periodo; registro?: RegistroAlertas }) {
  const { pedidos, removerPedido, definirClientePedido, definirAgendadoPedido } = useData();
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState('');
  // Correção do valor AGENDADO (o que o "Vendas" do BlueSales conta), pedido a pedido.
  const [editandoValor, setEditandoValor] = useState<string | null>(null);
  const [rascunhoValor, setRascunhoValor] = useState('');

  function salvarNome(id: string) {
    const nome = rascunho.trim();
    definirClientePedido(id, nome || null);
    setEditando(null);
  }

  function salvarValor(p: Pedido) {
    // Aceita "735", "735,00", "1.234,56", "1.470" e "R$ 735,00" (copiado do BlueSales).
    const texto = rascunhoValor.replace(/[R$\s]/gi, '');
    const normal = texto.includes(',')
      ? texto.replace(/\./g, '').replace(',', '.')
      : /^\d{1,3}(\.\d{3})+$/.test(texto)
        ? texto.replace(/\./g, '')
        : texto;
    const valor = Number(normal);
    setEditandoValor(null);
    if (!Number.isFinite(valor) || valor <= 0) return;
    if (valor === (Number(p.valor_agendado ?? p.valor) || 0)) return;
    definirAgendadoPedido(p.id, Math.round(valor * 100) / 100);
  }

  // Pela data de CRIAÇÃO: é a lista do que foi agendado no período,
  // independente de já ter sido pago.
  const doPeriodo = useMemo(
    () =>
      pedidos
        .filter((p) => isDentro(p.data, periodo.inicio, periodo.fim))
        // Dentro do dia, pela numeração do BlueSales (#528, #529...):
        // é a ordem cronológica e a mesma que aparece lá.
        .sort(
          (a, b) =>
            b.data.localeCompare(a.data) ||
            (b.internal_id ?? 0) - (a.internal_id ?? 0) ||
            a.id.localeCompare(b.id),
        ),
    [pedidos, periodo],
  );

  const ativos = doPeriodo.filter((p) => !p.removido_em);
  const removidos = doPeriodo.filter((p) => p.removido_em);

  // Busca: procura em TODAS as datas (a venda que se procura muitas vezes
  // é de outro mês), inclusive nas excluídas — para dar para devolver.
  const [busca, setBusca] = useState('');
  const buscando = busca.trim().length > 0;
  const achados = useMemo(
    () =>
      buscando
        ? pedidos
            .filter((p) => casaComBusca(p, busca))
            .sort((a, b) => b.data.localeCompare(a.data) || (b.internal_id ?? 0) - (a.internal_id ?? 0))
        : [],
    [pedidos, busca, buscando],
  );
  const listaAtivos = buscando ? achados.filter((p) => !p.removido_em) : ativos;
  const listaRemovidos = buscando ? achados.filter((p) => p.removido_em) : removidos;

  // Recusado, aguardando pagamento e antecipado já pago continuam na lista,
  // mas não são venda: fora do saldo agendado (como no BlueSales).
  const validos = ativos.filter((p) => !foraDoAgendado(p));
  const foraDoSaldo = ativos.length - validos.length;
  const totalAtivo = validos.reduce((s, p) => s + (Number(p.valor_agendado ?? p.valor) || 0), 0);
  const pagos = ativos.filter((p) => statusBucket(p.status) === 'aprovado').length;

  // Conferência: onde está a venda que o BlueSales não conta mais.
  const duplicados = useMemo(() => possiveisDuplicados(pedidos, periodo), [pedidos, periodo]);
  const alertas = useMemo(() => alertasDosPedidos(pedidos), [pedidos]);
  const porDia = useMemo(() => agendadoPorDia(pedidos, periodo), [pedidos, periodo]);

  /** Lixeira com confirmação, a mesma da tabela. */
  function lixeira(p: Pedido) {
    if (confirmando === p.id) {
      return (
        <div className="inline-flex items-center gap-2">
          <Button
            variante="perigo"
            pequeno
            onClick={() => {
              removerPedido(p.id, true);
              setConfirmando(null);
            }}
          >
            Excluir
          </Button>
          <Button variante="discreto" pequeno onClick={() => setConfirmando(null)}>
            Não
          </Button>
        </div>
      );
    }
    return (
      <button
        onClick={() => setConfirmando(p.id)}
        title="Tirar esta venda da plataforma"
        aria-label="Tirar esta venda da plataforma"
        className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors"
      >
        <Trash2 size={15} />
      </button>
    );
  }

  function linha(p: Pedido, removido: boolean) {
    const s = selo(p);
    const valor = Number(p.valor_agendado ?? p.valor) || 0;
    return (
      <tr key={p.id} className={`border-t border-line hover:bg-hover ${removido ? 'opacity-55' : ''}`}>
        <td className={`${TD} ${PRIMEIRA} mono whitespace-nowrap`}>{diaMes(p.data)}</td>
        <td className={`${TD} ${MEIO}`}>
          {/* O nome chega sozinho nas vendas novas. Nas antigas não há de
              onde tirar — o log descarta o bloco do cliente —, então dá
              para escrever aqui, clicando no nome. */}
          {editando === p.id ? (
            <input
              autoFocus
              value={rascunho}
              onChange={(e) => setRascunho(e.target.value)}
              onBlur={() => salvarNome(p.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') salvarNome(p.id);
                if (e.key === 'Escape') setEditando(null);
              }}
              placeholder="Nome do cliente"
              className={`${CAMPO} w-40 sm:w-56 lg:w-80`}
            />
          ) : (
            <button
              onClick={() => {
                setRascunho(p.cliente ?? '');
                setEditando(p.id);
              }}
              title="Clique para escrever o nome"
              className={`block text-left truncate max-w-28 sm:max-w-56 lg:max-w-80 hover:underline underline-offset-2 ${
                p.cliente ? '' : 'text-dim2 italic'
              }`}
            >
              {p.cliente ?? 'escrever nome'}
            </button>
          )}
          {/* O número do BlueSales (#528) é o que aparece na lista de lá —
              é por ele que se casa uma venda daqui com uma de lá. */}
          <div className="text-legenda mono whitespace-nowrap">
            {p.internal_id != null && <span className="text-dim font-medium">#{p.internal_id}</span>}
            {/* O código BLV é longo e só repete o #número: no celular fica de fora. */}
            <span className="hidden sm:inline text-dim2">
              {p.internal_id != null ? ' · ' : ''}
              {p.id}
            </span>
          </div>
          {/* Cliente com roubo, frustração ou outro pedido em aberto. */}
          {!removido && alertas.get(p.id) && alertas.get(p.id)!.nivel !== 'recompra' && !registro?.descartado(p.id, alertas.get(p.id)) && (
            <div className="mt-1">
              <SeloAlerta alerta={alertas.get(p.id)!} />
            </div>
          )}
        </td>
        {/* Valor e status logo depois do cliente: no celular aparecem sem rolar a tabela. */}
        <td className={`${TD} ${MEIO} text-right whitespace-nowrap`}>
          {editandoValor === p.id ? (
            <input
              autoFocus
              inputMode="decimal"
              aria-label="Valor agendado"
              value={rascunhoValor}
              onChange={(e) => setRascunhoValor(e.target.value)}
              onBlur={() => salvarValor(p)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') salvarValor(p);
                if (e.key === 'Escape') setEditandoValor(null);
              }}
              className={`${CAMPO} w-28 text-right mono`}
            />
          ) : (
            <span className="inline-flex items-center gap-2 justify-end">
              {/* Lápis: corrige o valor agendado quando o BlueSales conta outro
                  (ex.: desconto que baixou aqui e lá não). */}
              {!removido && (
                <button
                  onClick={() => {
                    setRascunhoValor(String(valor).replace('.', ','));
                    setEditandoValor(p.id);
                  }}
                  title="Corrigir o valor agendado"
                  aria-label={`Corrigir o valor agendado do pedido ${p.internal_id != null ? '#' + p.internal_id : p.id}`}
                  className="grid place-items-center w-6 h-6 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors"
                >
                  <Pencil size={12} />
                </button>
              )}
              <span className={`mono font-medium ${removido || foraDoAgendado(p) ? 'text-dim2 line-through' : 'text-tx'}`}>
                {formatBRL(reaisToCents(valor))}
              </span>
            </span>
          )}
        </td>
        <td className={`${TD} ${MEIO}`}>
          <Status tom={s.tom}>{s.texto}</Status>
        </td>
        <td className={`${TD} ${MEIO} text-tx2 whitespace-nowrap`}>{p.vendedor?.trim() || '—'}</td>
        <td className={`${TD} ${MEIO} text-tx2 whitespace-nowrap`}>{planoCurto(p.produto_plano)}</td>
        <td className={`${TD} ${ULTIMA} text-right whitespace-nowrap`}>
          {removido ? (
            <button
              onClick={() => removerPedido(p.id, false)}
              title="Devolver esta venda para a plataforma"
              aria-label="Devolver esta venda para a plataforma"
              className="grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors ml-auto"
            >
              <RotateCcw size={14} />
            </button>
          ) : (
            // Tirar uma venda mexe no faturamento: pede confirmação.
            <div className="flex justify-end">{lixeira(p)}</div>
          )}
        </td>
      </tr>
    );
  }

  const cabecalho = (
    <thead>
      <tr>
        <th className={`${TH} ${PRIMEIRA}`}>Data</th>
        <th className={`${TH} ${MEIO}`}>Cliente</th>
        <th className={`${TH} ${MEIO} text-right`}>Valor</th>
        <th className={`${TH} ${MEIO}`}>Status</th>
        <th className={`${TH} ${MEIO}`}>Vendedor</th>
        <th className={`${TH} ${MEIO}`}>Plano</th>
        <th className={`${TH} ${ULTIMA} text-right`}>Ações</th>
      </tr>
    </thead>
  );

  // Busca em todas as datas: no topo, ao lado do título, que é onde se procura.
  const campoBusca = (
    <label className="flex items-center gap-2 w-full sm:w-80 lg:w-96 h-9 px-3 rounded-lg bg-card border border-line2 focus-within:border-gold/40 transition-colors">
      <Search size={15} className="text-dim2 shrink-0" />
      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        aria-label="Buscar venda"
        placeholder="Buscar por nome, #número ou código BLV"
        className="flex-1 min-w-0 bg-transparent text-corpo text-tx placeholder:text-dim2 outline-none"
      />
      {buscando && (
        <button onClick={() => setBusca('')} title="Limpar busca" aria-label="Limpar busca" className="text-dim2 hover:text-tx shrink-0">
          <X size={15} />
        </button>
      )}
    </label>
  );

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Vendas agendadas" sub={formatPeriodo(periodo.inicio, periodo.fim)} right={campoBusca} />

      {/* Resumo. O valor agendado é o destaque da tela. */}
      <Faixa cols="grid-cols-2 lg:grid-cols-3">
        <div className="col-span-2 lg:col-span-1 grid">
          <Stat
            label="Valor agendado"
            value={formatBRL(reaisToCents(totalAtivo))}
            sub={`${pagos} já paga${pagos === 1 ? '' : 's'}`}
            tom="marca"
          />
        </div>
        <Stat label="Agendadas" value={String(validos.length)} sub={foraDoSaldo > 0 ? `+ ${foraDoSaldo} fora do saldo` : undefined} />
        <Stat label="Excluídas" value={String(removidos.length)} sub="Fora dos cálculos" />
      </Faixa>

      {/* Conferir com o BlueSales: primeiro o que dá para apontar sozinho. */}
      {!buscando && (
        <Panel
          title="Conferir com o BlueSales"
          hint={
            duplicados.length > 0
              ? `${duplicados.length} cliente${duplicados.length === 1 ? '' : 's'} com mais de um pedido`
              : 'Nenhum cliente com mais de um pedido'
          }
          info={
            <>
              <p className="m-0">
                Exporte os pedidos do período em &quot;todas as etapas&quot; e solte o arquivo aqui. A dashboard mostra o que está
                diferente (pedido apagado lá sem aviso, valor, etapa) e acerta com um clique. O arquivo é lido só neste
                navegador: nenhum dado de cliente é gravado.
              </p>
              <p className="m-0">
                Possíveis duplicados: o mesmo cliente com mais de um pedido costuma ser venda refeita. O vendedor criou de novo e
                excluiu a antiga no BlueSales, que continua aqui. Procure o #número no BlueSales e só tire o que não existir
                mais lá. Pedido cancelado não aparece nesta lista: ele continua no BlueSales e conta nas vendas de lá.
              </p>
              <p className="m-0">
                Se o total não bate, compare o agendado de cada dia com o gráfico do BlueSales (passe o mouse em cima do dia):
                o dia que não bate é onde está a venda a mais.
              </p>
            </>
          }
        >
          <div className="divide-y divide-line">
            {/* O jeito certo: o export mostra o que foi apagado lá sem aviso. */}
            <ConferenciaExport />

            {duplicados.length > 0 && (
              <div className={`${MARGEM} py-4`}>
                <div className="text-corpo font-medium text-tx">Possíveis duplicados</div>
                <p className="m-0 mt-1 text-legenda text-dim">Só tire o pedido que não existir mais no BlueSales.</p>
                <div className="mt-3 flex flex-col gap-4">
                  {duplicados.map((g) => (
                    <div key={g[0].id}>
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-corpo font-medium text-tx truncate">{g[0].cliente}</span>
                        <span className="text-legenda text-dim2 shrink-0">{g.length} pedidos</span>
                      </div>
                      {g.some((p) => statusBucket(p.status) === 'frustrado') && (
                        <p className="m-0 mt-1 text-legenda text-yel">
                          Tem um frustrado: pode ser recompra (a entrega falhou e a cliente comprou de novo), e aí as duas vendas
                          são reais.
                        </p>
                      )}
                      <div className="mt-2 border-t border-line divide-y divide-line">
                        {g.map((p) => {
                          const s = selo(p);
                          return (
                            <div key={p.id} className="py-2 flex items-center justify-between gap-3">
                              <div className="min-w-0 flex items-center gap-x-3 gap-y-1 flex-wrap text-legenda">
                                <span className="mono font-medium text-tx">#{p.internal_id ?? '—'}</span>
                                <span className="mono text-tx2">{diaMes(p.data)}</span>
                                <span className="text-dim">{planoCurto(p.produto_plano)}</span>
                                <span className="text-dim">{p.vendedor?.trim() || '—'}</span>
                                <Status tom={s.tom}>{s.texto}</Status>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="mono text-corpo font-medium text-tx whitespace-nowrap">
                                  {formatBRL(reaisToCents(Number(p.valor_agendado ?? p.valor) || 0))}
                                </span>
                                {lixeira(p)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {porDia.length > 0 && (
              <div className={`${MARGEM} py-4`}>
                <div className="text-corpo font-medium text-tx">Agendado por dia</div>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-x-6">
                  {porDia.map((d) => (
                    <div key={d.data} className="py-2 border-b border-line min-w-0">
                      <div className="flex items-baseline justify-between gap-2 text-legenda">
                        <span className="mono text-tx2">{diaMes(d.data)}</span>
                        <span className="text-dim2 whitespace-nowrap">
                          {d.qtd} venda{d.qtd === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="mono text-corpo font-medium text-tx whitespace-nowrap">{formatBRL(reaisToCents(d.valor))}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Panel>
      )}

      <Panel
        title={buscando ? 'Resultado da busca' : 'Vendas do período'}
        hint={buscando ? `${achados.length} encontrada${achados.length === 1 ? '' : 's'} em todas as datas` : undefined}
        info={
          <>
            <p className="m-0">
              Pela data de criação: tudo que foi agendado no período, pago ou não. A busca procura em todas as datas, inclusive
              nas excluídas.
            </p>
            <p className="m-0">
              Valor riscado: recusada, aguardando pagamento ou antecipada já paga. Continua na lista, mas fica fora do saldo
              agendado. O lápis corrige o valor agendado quando o BlueSales conta outro (um desconto dado lá, por exemplo).
            </p>
            <p className="m-0">
              A lixeira tira a venda de todos os cálculos. Use quando a venda foi cancelada e excluída no BlueSales: ele não
              manda aviso, e o pedido ficaria aqui inflando o faturamento agendado. Para achar todas de uma vez, use o export em
              Conferir com o BlueSales. Nada é apagado do banco: a venda vai para Excluídas e pode voltar.
            </p>
            <p className="m-0">
              Nas vendas novas o nome do cliente entra sozinho. Nas anteriores a 03/09/2026 não há de onde tirar: clique em
              &quot;escrever nome&quot; para preencher. O #número é o mesmo do BlueSales.
            </p>
          </>
        }
      >
        {listaAtivos.length === 0 ? (
          <Vazio>
            {buscando
              ? listaRemovidos.length > 0
                ? 'Só aparece entre as excluídas, logo abaixo.'
                : 'Nenhuma venda encontrada com esse nome ou número.'
              : 'Nenhuma venda agendada neste período.'}
          </Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              {cabecalho}
              <tbody>{listaAtivos.map((p) => linha(p, false))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      {listaRemovidos.length > 0 && (
        <Panel title="Excluídas da plataforma" hint="Fora de todos os cálculos. A seta devolve a venda.">
          <div className="overflow-x-auto">
            <table className="w-full">
              {cabecalho}
              <tbody>{listaRemovidos.map((p) => linha(p, true))}</tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}

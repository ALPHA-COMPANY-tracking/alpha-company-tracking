// ─────────────────────────────────────────────────────────────
// Alerta de Clientes: pedido duplicado e cliente que já roubou ou
// frustrou. Consulta antes de agendar + os pedidos em aberto em alerta.
// ─────────────────────────────────────────────────────────────

import { useMemo, useRef, useState } from 'react';
import { FileUp, TriangleAlert, X } from 'lucide-react';
import { useData } from '@/store/DataProvider';
import { Button, Filtros, MARGEM, PageTitle, Panel, Vazio } from '@/components/ui';
import { formatBRL, reaisToCents } from '@/lib/money';
import { formatDiaMes } from '@/lib/dates';
import { GRAVIDADE, type NivelAlerta, ROTULO_ALERTA, alertasDosPedidos, textoLimpoDoAlerta } from '@/lib/clientes';
import type { RegistroAlertas } from '@/store/useRegistroAlertas';
import { lerClientesDoCsv } from '@/lib/csvBluesales';
import { enviarHistoricoClientes } from '@/lib/clientesApi';
import { pedidosAtivos } from '@/lib/pedidos';
import { EtiquetaAlerta, SeloAlerta } from '@/components/alertas/SeloAlerta';
import { VerificarCliente } from '@/components/alertas/VerificarCliente';

/** Filtros da lista de pedidos em aberto. */
const FILTROS = ['todos', 'roubo', 'frustracao', 'duplicado', 'whatsapp'] as const;

/** "saiu_para_entrega" → "Saiu para entrega". */
function etapa(status: string | null): string {
  const s = (status ?? '').replace(/_/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—';
}

export function AlertasScreen({ registro }: { registro: RegistroAlertas }) {
  const { pedidos, recarregar } = useData();
  const alertas = useMemo(() => alertasDosPedidos(pedidos), [pedidos]);
  const [filtro, setFiltro] = useState<NivelAlerta | 'todos'>('todos');

  const lista = useMemo(
    () =>
      pedidosAtivos(pedidos)
        .filter((p) => {
          const a = alertas.get(p.id);
          return (
            a && a.nivel !== 'recompra' && !registro.descartado(p.id, a) && (filtro === 'todos' || a.nivel === filtro)
          );
        })
        .sort(
          (a, b) =>
            GRAVIDADE[alertas.get(a.id)!.nivel] - GRAVIDADE[alertas.get(b.id)!.nivel] || b.data.localeCompare(a.data),
        ),
    [pedidos, alertas, filtro, registro],
  );
  const contagem = useMemo(() => {
    const c: Record<NivelAlerta, number> = { roubo: 0, frustracao: 0, duplicado: 0, whatsapp: 0, recompra: 0 };
    for (const [id, a] of alertas) if (!registro.descartado(id, a)) c[a.nivel] += 1;
    return c;
  }, [alertas]);

  const ativos = pedidosAtivos(pedidos);
  const semCodigo = ativos.filter((p) => !p.cpf_hash && !p.tel_hash).length;

  // ── Histórico (uma vez, pelo CSV) ──
  const arquivo = useRef<HTMLInputElement>(null);
  const [carregando, setCarregando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  async function carregarHistorico(f: File) {
    setAviso(null);
    setCarregando(true);
    try {
      const { itens, linhas } = lerClientesDoCsv(await f.text());
      if (itens.length === 0) throw new Error('Nenhum pedido com CPF ou WhatsApp no arquivo.');
      const r = await enviarHistoricoClientes(itens);
      if (!r.ok) throw new Error(r.aviso);
      await recarregar();
      setAviso({ ok: true, texto: `${r.gravados} pedidos ganharam o código da cliente (de ${linhas} no arquivo). CPF e WhatsApp não foram guardados.` });
    } catch (e) {
      setAviso({ ok: false, texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setCarregando(false);
      if (arquivo.current) arquivo.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Alerta de clientes" />

      <Panel title="Verificar cliente antes de agendar" padded>
        <VerificarCliente />
      </Panel>

      <Panel
        title="Pedidos em aberto com alerta"
        info={
          <>
            <p className="m-0">
              Só pedidos ainda em aberto (nem pagos, nem frustrados): dá tempo de confirmar ou cancelar antes de enviar.
              Pedido excluído da plataforma não conta.
            </p>
            <p className="m-0">
              A mesma cliente é reconhecida pelo código do CPF ou do WhatsApp. "Só pelo nome" é para pedido antigo sem
              código: confira.
            </p>
            <p className="m-0">Descartar tira o pedido desta lista (erro de cadastro, por exemplo); o alerta fica no registro.</p>
          </>
        }
        right={
          <Filtros
            opcoes={FILTROS.map((f) => ({
              id: f,
              label:
                f === 'todos' ? (
                  'Todos'
                ) : (
                  <>
                    {ROTULO_ALERTA[f]}
                    <span className="mono text-dim2">{contagem[f]}</span>
                  </>
                ),
            }))}
            valor={filtro}
            onChange={setFiltro}
          />
        }
      >
        {lista.length === 0 ? (
          <Vazio>Nenhum pedido em aberto com alerta{filtro === 'todos' ? '' : ` de "${ROTULO_ALERTA[filtro]}"`}.</Vazio>
        ) : (
          <div className="divide-y divide-line">
            {lista.map((p) => (
              <div key={p.id} className={`${MARGEM} py-3 flex flex-wrap items-center gap-x-4 gap-y-2`}>
                <div className="min-w-0 flex-1 basis-56">
                  <div className="text-corpo font-medium text-tx truncate">{p.cliente || 'Cliente sem nome'}</div>
                  <div className="text-legenda text-dim2">
                    <span className="mono">
                      #{p.internal_id ?? '—'} · {formatDiaMes(p.data)}
                    </span>{' '}
                    · {p.vendedor || 'sem vendedor'} · {etapa(p.status)}
                  </div>
                </div>
                <div className="min-w-0 flex-1 basis-64">
                  <SeloAlerta alerta={alertas.get(p.id)!} detalhe />
                </div>
                <span className="mono text-corpo text-tx whitespace-nowrap">
                  {formatBRL(reaisToCents(Number(p.valor_agendado ?? p.valor) || 0))}
                </span>
                <BotaoDescartar onDescartar={() => registro.descartar(p, alertas.get(p.id)!, 'Erro de cadastro — descartado na tela')} />
              </div>
            ))}
          </div>
        )}
      </Panel>

      <RegistroDeAlertas registro={registro} />

      <Panel
        title="Histórico de clientes"
        hint={semCodigo ? `${semCodigo} pedidos ainda sem código` : 'Todos os pedidos têm código'}
        info={
          <>
            <p className="m-0">
              Para os pedidos que chegaram antes do alerta existir: exporte do BlueSales o CSV de todas as etapas (desde o
              começo) e carregue aqui uma vez. Os pedidos novos já chegam com código.
            </p>
            <p className="m-0">
              Do arquivo vão ao servidor só o número do pedido, o CPF e o WhatsApp. Lá eles viram código e são descartados.
            </p>
          </>
        }
        padded
      >
        <div className="flex flex-col gap-3">
          <input
            ref={arquivo}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && carregarHistorico(e.target.files[0])}
          />
          <div>
            <Button Icon={FileUp} carregando={carregando} onClick={() => arquivo.current?.click()}>
              Carregar CSV do BlueSales
            </Button>
          </div>
          {aviso &&
            (aviso.ok ? (
              <p className="m-0 text-corpo text-tx2">{aviso.texto}</p>
            ) : (
              <div className="flex items-start gap-2 text-corpo text-tx2">
                <TriangleAlert size={15} className="text-yel shrink-0 mt-0.5" />
                {aviso.texto}
              </div>
            ))}
          <p className="m-0 text-legenda text-dim2">
            Depois de carregar, apague o CSV do computador: ele tem CPF, telefone e endereço das clientes.
          </p>
        </div>
      </Panel>
    </div>
  );
}

/** Todos os alertas gravados no banco: o registro que fica. */
function RegistroDeAlertas({ registro }: { registro: RegistroAlertas }) {
  const { pedidos } = useData();
  const [limite, setLimite] = useState(30);
  const porId = useMemo(() => new Map(pedidos.map((p) => [p.id, p])), [pedidos]);
  const lista = registro.registro ?? [];
  const quando = (iso: string) =>
    new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  return (
    <Panel
      title="Registro de alertas"
      info={
        <p className="m-0">
          Gravado sozinho a cada pedido que chega com alerta. Um alerta descartado sai da lista de cima, mas continua
          aqui.
        </p>
      }
    >
      {!registro.disponivel ? (
        // Sem caixa: o aviso fica como uma linha do próprio bloco.
        <div className={`${MARGEM} py-4 flex items-start gap-2 text-corpo text-tx2`}>
          <TriangleAlert size={15} className="text-yel shrink-0 mt-0.5" />
          Falta rodar a migração 0024 no Supabase para gravar o registro de alertas.
        </div>
      ) : lista.length === 0 ? (
        <Vazio>Nenhum alerta registrado ainda.</Vazio>
      ) : (
        <div className="divide-y divide-line">
          {lista.slice(0, limite).map((a) => {
            const p = porId.get(a.pedido_id);
            const novo = !a.descartado_em && !a.visto_em;
            return (
              <div key={a.id} className={`${MARGEM} py-3 flex flex-wrap items-center gap-x-4 gap-y-1`}>
                <span className="mono text-legenda text-dim2 w-24 shrink-0">{quando(a.criado_em)}</span>
                <EtiquetaAlerta nivel={a.nivel} />
                <div className="min-w-0 flex-1 basis-56">
                  <div className="text-corpo font-medium text-tx truncate">{p?.cliente || `Pedido #${a.pedido_numero ?? '—'}`}</div>
                  <div className="text-legenda text-dim2 truncate">
                    #{a.pedido_numero ?? '—'}
                    {p && ` · ${p.vendedor || 'sem vendedor'} · ${etapa(p.status)}`}
                    {a.texto && ` · ${textoLimpoDoAlerta(a.texto)}`}
                  </div>
                </div>
                <span
                  title={a.motivo_descarte ?? undefined}
                  className={`text-legenda shrink-0 whitespace-nowrap ${novo ? 'text-tx font-medium' : 'text-dim2'}`}
                >
                  {a.descartado_em ? `Descartado ${quando(a.descartado_em)}` : a.visto_em ? `Visto ${quando(a.visto_em)}` : 'Novo'}
                </span>
              </div>
            );
          })}
          {lista.length > limite && (
            <button
              type="button"
              onClick={() => setLimite((l) => l + 30)}
              className="w-full py-3 text-corpo font-medium text-dim hover:text-tx hover:bg-hover transition-colors"
            >
              Ver mais {Math.min(30, lista.length - limite)}
            </button>
          )}
        </div>
      )}
    </Panel>
  );
}

/** Descartar com confirmação na própria linha (o alerta fica no registro). */
function BotaoDescartar({ onDescartar }: { onDescartar: () => Promise<string | null> }) {
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (ocupado) {
    return (
      <Button pequeno carregando>
        Descartar
      </Button>
    );
  }
  if (confirmando) {
    return (
      <span className="inline-flex items-center gap-2">
        <span className="text-legenda text-dim">Erro de cadastro?</span>
        <Button
          pequeno
          onClick={async () => {
            setOcupado(true);
            const e = await onDescartar();
            setOcupado(false);
            setConfirmando(false);
            setErro(e);
          }}
        >
          Descartar
        </Button>
        <Button pequeno variante="discreto" onClick={() => setConfirmando(false)}>
          Cancelar
        </Button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      {erro && <span className="text-legenda text-yel">{erro}</span>}
      <Button
        pequeno
        Icon={X}
        onClick={() => setConfirmando(true)}
        title="Foi erro (ex.: WhatsApp cadastrado errado): tira da lista, fica no registro"
      >
        Descartar
      </Button>
    </span>
  );
}

// ─────────────────────────────────────────────────────────────
// "Conferir com o export do BlueSales": o Jonas solta o export "todas as
// etapas" aqui e a dashboard acerta sozinha o que o BlueSales não avisa
// (pedido apagado, valor, etapa). Regras em src/lib/conferenciaExport.ts.
// O arquivo é lido NESTE navegador e descartado: nenhum dado de cliente
// vai para o banco.
//
// Fica dentro do bloco "Conferir com o BlueSales" da tela Vendas
// agendadas: sem caixa própria, separado por linhas finas.
// ─────────────────────────────────────────────────────────────

import { useRef, useState } from 'react';
import { FileUp, RotateCcw } from 'lucide-react';
import type { Pedido } from '@/types';
import { formatBRL, reaisToCents } from '@/lib/money';
import { useData } from '@/store/DataProvider';
import { Button, MARGEM, Stat } from '@/components/ui';
import {
  type Aviso,
  type Conferencia,
  type Mudanca,
  type PedidoDoExport,
  conferirComExport,
  lerExportBlueSales,
  periodoDoExport,
} from '@/lib/conferenciaExport';

const brl = (v: number) => formatBRL(reaisToCents(v));
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const numero = (p: { internal_id?: number | null; id: string }) => (p.internal_id != null ? `#${p.internal_id}` : p.id);
const etapaAqui = (s: string | null | undefined) => (s ?? '—').replace(/_/g, ' ');
const vendas = (qtd: number) => `${qtd} venda${qtd === 1 ? '' : 's'}`;

type Estado =
  | { fase: 'vazio' }
  | { fase: 'lendo' }
  | { fase: 'pronto'; conf: Conferencia; arquivo: string; exportadoEm: Date }
  | { fase: 'aplicando'; conf: Conferencia; arquivo: string; exportadoEm: Date }
  | { fase: 'feito'; conf: Conferencia; arquivo: string }
  | { fase: 'erro'; texto: string };

export function ConferenciaExport() {
  const { pedidos, chegadaDosPedidos, aplicarConferencia } = useData();
  const [estado, setEstado] = useState<Estado>({ fase: 'vazio' });
  const [arrastando, setArrastando] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function ler(arquivo: File) {
    setEstado({ fase: 'lendo' });
    try {
      const linhas: PedidoDoExport[] = lerExportBlueSales(await arquivo.text());
      const periodo = periodoDoExport(arquivo.name, linhas);
      if (!periodo) throw new Error('O arquivo não tem nenhum pedido.');
      const exportadoEm = new Date(arquivo.lastModified || Date.now());
      // Primeiro sem as chegadas, só para saber quem iria para a lixeira.
      const previa = conferirComExport(linhas, pedidos, periodo, exportadoEm);
      const candidatos = previa.mudancas.filter((m) => m.tipo === 'lixeira').map((m) => m.pedido.id);
      const chegadas = candidatos.length ? await chegadaDosPedidos(candidatos) : {};
      const conf = conferirComExport(linhas, pedidos, periodo, exportadoEm, chegadas);
      setEstado({ fase: 'pronto', conf, arquivo: arquivo.name, exportadoEm });
    } catch (e) {
      setEstado({ fase: 'erro', texto: String((e as Error)?.message ?? e) });
    }
  }

  async function aplicar() {
    if (estado.fase !== 'pronto') return;
    setEstado({ ...estado, fase: 'aplicando' });
    try {
      await aplicarConferencia(estado.conf.mudancas);
      setEstado({ fase: 'feito', conf: estado.conf, arquivo: estado.arquivo });
    } catch (e) {
      setEstado({ fase: 'erro', texto: `Não gravou tudo (${String((e as Error)?.message ?? e)}). A tela voltou ao que está no banco. Tente de novo.` });
    }
  }

  const escolher = (
    <input
      ref={input}
      type="file"
      accept=".csv,text/csv"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) ler(f);
      }}
    />
  );

  if (estado.fase === 'vazio' || estado.fase === 'lendo' || estado.fase === 'erro') {
    const lendo = estado.fase === 'lendo';
    return (
      // A faixa inteira recebe o arquivo arrastado; o botão abre o seletor.
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          const f = e.dataTransfer.files?.[0];
          if (f && !lendo) ler(f);
        }}
        className={`${MARGEM} py-4 transition-colors ${arrastando ? 'bg-hover' : ''}`}
      >
        {escolher}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-corpo font-medium text-tx">{lendo ? 'Conferindo pedido por pedido…' : 'Export do BlueSales'}</div>
            <div className="text-legenda text-dim mt-1">
              Pedidos → exportar &quot;todas as etapas&quot; do período. Arraste o arquivo aqui ou escolha.
            </div>
          </div>
          <Button Icon={FileUp} carregando={lendo} onClick={() => input.current?.click()}>
            Escolher arquivo
          </Button>
        </div>
        {estado.fase === 'erro' && <p className="m-0 mt-2 text-legenda text-red">{estado.texto}</p>}
      </div>
    );
  }

  const { conf } = estado;
  const n = conf.mudancas.length;
  const bate = conf.depois.qtd === conf.blueSales.qtd && reaisToCents(conf.depois.valor) === reaisToCents(conf.blueSales.valor);

  return (
    <div>
      {escolher}
      <div className={`${MARGEM} py-4 flex flex-wrap items-center justify-between gap-3`}>
        <div className="min-w-0">
          <div className="text-corpo font-medium text-tx">
            Export de {diaMes(conf.periodo.inicio)} a {diaMes(conf.periodo.fim)}
          </div>
          <div className="text-legenda text-dim2 truncate">{estado.arquivo}</div>
        </div>
        <Button variante="discreto" pequeno Icon={RotateCcw} onClick={() => setEstado({ fase: 'vazio' })}>
          Outro arquivo
        </Button>
      </div>

      {/* Antes × depois × BlueSales. O "depois" fica verde se vai bater
          com o export e âmbar se ainda sobra diferença. */}
      <div className="border-t border-line overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-3 -ml-px -mt-px">
          <Stat label="Dashboard agora" value={brl(conf.antes.valor)} sub={vendas(conf.antes.qtd)} />
          <Stat
            label={estado.fase === 'feito' ? 'Dashboard corrigida' : 'Depois de corrigir'}
            value={brl(conf.depois.valor)}
            sub={vendas(conf.depois.qtd)}
            tom={bate ? 'bom' : 'aviso'}
          />
          <Stat label="BlueSales (export)" value={brl(conf.blueSales.valor)} sub={vendas(conf.blueSales.qtd)} />
        </div>
      </div>

      <div className={`${MARGEM} py-4 border-t border-line flex flex-col gap-4`}>
        {estado.fase === 'feito' ? (
          <p className="m-0 text-corpo text-tx">
            Pronto: {n} correç{n === 1 ? 'ão gravada' : 'ões gravadas'}.{' '}
            {bate ? 'O agendado do período bate com o export.' : 'O que sobra está na lista abaixo: não dá para acertar sozinho.'}
          </p>
        ) : n === 0 ? (
          <p className="m-0 text-corpo text-tx">Nada para corrigir: os pedidos do período estão iguais ao export.</p>
        ) : (
          <>
            <ListaMudancas mudancas={conf.mudancas} />
            <Button variante="principal" carregando={estado.fase === 'aplicando'} onClick={aplicar} className="self-start">
              Corrigir {n} pedido{n === 1 ? '' : 's'}
            </Button>
          </>
        )}

        {conf.avisos.length > 0 && <ListaAvisos avisos={conf.avisos} />}
      </div>
    </div>
  );
}

/** Um grupo de pedidos: título com a contagem, uma linha de explicação e a lista (sem caixa). */
function Grupo({ titulo, nota, itens }: { titulo: string; nota: string; itens: { chave: string; esquerda: string; direita: string }[] }) {
  if (!itens.length) return null;
  return (
    <div>
      <div className="text-corpo font-medium text-tx">
        {titulo} <span className="text-dim2 font-normal">· {itens.length}</span>
      </div>
      <div className="text-legenda text-dim mt-1">{nota}</div>
      <div className="mt-2 border-t border-line divide-y divide-line">
        {itens.map((i) => (
          <div key={i.chave} className="flex items-baseline justify-between gap-3 py-2 text-legenda">
            <span className="mono text-tx whitespace-nowrap">{i.esquerda}</span>
            <span className="mono text-tx2 text-right min-w-0">{i.direita}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ListaMudancas({ mudancas }: { mudancas: Mudanca[] }) {
  const de = <T extends Mudanca['tipo']>(tipo: T) => mudancas.filter((m): m is Extract<Mudanca, { tipo: T }> => m.tipo === tipo);
  const linha = (p: Pedido, direita: string) => ({ chave: p.id, esquerda: `${numero(p)} · ${diaMes(p.data)}`, direita });
  return (
    <div className="flex flex-col gap-4">
      <Grupo
        titulo="Vão para a lixeira"
        nota="Apagados no BlueSales, sem aviso. Vão para Excluídas e podem voltar."
        itens={de('lixeira').map((m) => linha(m.pedido, `${etapaAqui(m.pedido.status)} · ${brl(Number(m.pedido.valor_agendado ?? m.pedido.valor) || 0)}`))}
      />
      <Grupo
        titulo="Voltam da lixeira"
        nota="Estão no BlueSales, mas tinham saído daqui."
        itens={de('voltar').map((m) => linha(m.pedido, `${m.etapa} · ${brl(Number(m.pedido.valor_agendado ?? m.pedido.valor) || 0)}`))}
      />
      <Grupo
        titulo="Valor corrigido"
        nota="O valor de lá, já sem o desconto: plano trocado ou desconto dado depois."
        itens={de('valor').map((m) => linha(m.pedido, `${brl(m.de)} → ${brl(m.para)}`))}
      />
      <Grupo
        titulo="Etapa corrigida"
        nota="Recusado, aguardando pagamento e cancelado não contam como venda. O cancelado aparece em Cancelados, na Demonstração de resultados."
        itens={de('etapa').map((m) => linha(m.pedido, `${etapaAqui(m.de)} → ${m.etapa}`))}
      />
    </div>
  );
}

function ListaAvisos({ avisos }: { avisos: Aviso[] }) {
  const de = <T extends Aviso['tipo']>(tipo: T) => avisos.filter((a): a is Extract<Aviso, { tipo: T }> => a.tipo === tipo);
  const doExport = (l: PedidoDoExport, direita: string) => ({ chave: l.codigo, esquerda: `#${l.numero} · ${diaMes(l.data)}`, direita });
  const daqui = (p: Pedido, direita: string) => ({ chave: p.id, esquerda: `${numero(p)} · ${diaMes(p.data)}`, direita });
  return (
    <div className="flex flex-col gap-4 pt-4 border-t border-line">
      <div>
        <div className="text-corpo font-semibold text-tx">Para conferir à mão</div>
        <div className="text-legenda text-dim mt-1">A dashboard não corrige estes sozinha.</div>
      </div>
      <Grupo
        titulo="Pagos aqui, mas fora do export"
        nota="Pago não vai para a lixeira sozinho. Se foi apagado no BlueSales, use a lixeira da lista."
        itens={de('pago_fora').map((a) => daqui(a.pedido, brl(a.pedido.valor)))}
      />
      <Grupo
        titulo="Chegaram depois do export"
        nota="Pedidos novos que o arquivo ainda não tinha. Estão certos."
        itens={de('chegou_depois').map((a) => daqui(a.pedido, brl(Number(a.pedido.valor_agendado ?? a.pedido.valor) || 0)))}
      />
      <Grupo
        titulo="No BlueSales, sem aviso aqui"
        nota="O aviso de pedido criado ainda não chegou (o BlueSales só manda depois de confirmada). Chega sozinho."
        itens={de('falta_aqui').map((a) => doExport(a.linha, `${a.linha.etapa} · ${brl(a.linha.valor)}`))}
      />
      <Grupo
        titulo="Etapa que a dashboard não conhece"
        nota="Etapa nova do BlueSales: precisa entrar na regra."
        itens={de('etapa_desconhecida').map((a) => daqui(a.pedido, `${etapaAqui(a.pedido.status)} · lá: ${a.etapa}`))}
      />
      <Grupo
        titulo="Pago no BlueSales, não aqui"
        nota="Os pagamentos seguem a planilha: confira lá antes de lançar."
        itens={de('pago_la').map((a) => doExport(a.linha, `pago ${a.linha.pago_em ? diaMes(a.linha.pago_em) : ''} · ${brl(a.linha.valor)}`))}
      />
      <Grupo
        titulo="Pago aqui, não no BlueSales"
        nota="Se a baixa foi dada sem querer, desfaça em Vendas aprovadas (lixeira do pagamento)."
        itens={de('pago_aqui').map((a) => daqui(a.pedido, `lá: ${a.linha.etapa} · ${brl(a.pedido.valor)}`))}
      />
    </div>
  );
}

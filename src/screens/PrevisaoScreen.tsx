// ─────────────────────────────────────────────────────────────
// Previsão do Mês — com a base de hoje: o lucro do mês até agora mais o
// que os pedidos que já existem devem render (lib/previsao). Sem vendas
// futuras nem anúncios futuros: "com o que eu tenho, estou no positivo ou
// no vermelho?". É sempre o mês atual: o seletor de período não muda esta
// tela.
// ─────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { useData } from '@/store/DataProvider';
import { Button, ComoCalculamos, Faixa, MARGEM, PageTitle, Panel, Stat } from '@/components/ui';
import { AreaPrevisao } from '@/components/viz/AreaPrevisao';
import { type Cents, formatBRL, formatPercent } from '@/lib/money';
import { hojeIso } from '@/lib/dates';
import { type Etapa, FRUSTRACAO_PREVISTA, type PlanoMeta, planoDaMeta, preverMes } from '@/lib/previsao';
import { MoneyInput } from '@/components/MoneyInput';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// A meta do mês fica salva neste aparelho, como a meta diária da Demonstração.
const chaveMeta = (hoje: string) => `afterpay-pnl:meta-lucro:${hoje.slice(0, 7)}`;
function lerMeta(hoje: string): number {
  try {
    return Number(localStorage.getItem(chaveMeta(hoje))) || 0;
  } catch {
    return 0;
  }
}
function salvarMeta(hoje: string, cents: number) {
  try {
    localStorage.setItem(chaveMeta(hoje), String(cents));
  } catch {
    /* ignora */
  }
}

/** "4,5 por dia" · "cerca de 6 por semana" (menos de 1 por dia). */
function ritmo(porDia: number): string {
  if (porDia >= 1) return `${porDia.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por dia`;
  return `cerca de ${Math.ceil(porDia * 7)} por semana`;
}

const ETAPA: Record<Etapa, string> = {
  aguardando: 'Entregues, esperando pagamento',
  rota: 'Na rua (em rota)',
  preparo: 'A enviar',
};

export function PrevisaoScreen() {
  const { pedidos, dailies, custos } = useData();
  const hoje = hojeIso();
  const pr = useMemo(() => preverMes(pedidos, dailies, custos, hoje), [pedidos, dailies, custos, hoje]);
  const [meta, setMeta] = useState(() => lerMeta(hoje));
  const plano = useMemo(() => (meta > 0 ? planoDaMeta(meta, pr, pedidos, dailies, hoje) : null), [meta, pr, pedidos, dailies, hoje]);
  const ano = hoje.slice(0, 4);
  const mes = Number(hoje.slice(5, 7));
  const l = pr.lucro;
  const positivo = l.previsto >= 0;
  const depois = pr.deve_entrar - pr.ate_fim_do_mes;

  return (
    <div className="flex flex-col gap-4 lg:gap-5 w-full">
      <PageTitle title="Previsão do mês" sub={`${MESES[mes - 1]} de ${ano}, com os pedidos que já existem`} />

      {/* A resposta primeiro: positivo ou vermelho. É o número principal da tela. */}
      <Faixa cols="grid-cols-2 lg:grid-cols-3">
        <div className="col-span-2">
          <Stat
            grande
            label={positivo ? 'Lucro previsto do mês' : 'Prejuízo previsto do mês'}
            value={formatBRL(l.previsto)}
            tom={positivo ? 'bom' : 'ruim'}
            sub={`Margem ${formatPercent(l.margem)}, com ${formatPercent(FRUSTRACAO_PREVISTA, 0)} de frustração`}
          />
        </div>
        <Stat label="Já entrou no mês" value={formatBRL(pr.ja_entrou)} sub={`${pr.qtd_pagamentos} pagamentos`} />
        <Stat label="Pedidos em aberto na base" value={formatBRL(pr.base.valor)} sub={`${pr.base.qtd} pedidos, valor agendado`} />
        <Stat
          label="Deve entrar desses pedidos"
          value={formatBRL(pr.deve_entrar)}
          sub={depois > 0 ? `${formatBRL(pr.ate_fim_do_mes)} até ${dm(pr.fim)}` : `Tudo até ${dm(pr.fim)}`}
        />
        <Stat label="Próximos 7 dias" value={formatBRL(pr.proximos_7_dias)} sub="Dos pedidos da base" />
      </Faixa>

      <MetaDoMes
        meta={meta}
        plano={plano}
        nomeMes={MESES[mes - 1]}
        fim={dm(pr.fim)}
        onSalvar={(v) => {
          salvarMeta(hoje, v);
          setMeta(v);
        }}
      />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 lg:gap-5">
        <Panel
          title="O que a base deve render"
          hint={`Com ${formatPercent(FRUSTRACAO_PREVISTA, 0)} de frustração`}
          info={
            pr.fora.negociacao.qtd > 0 || pr.fora.parados.qtd > 0 ? (
              <p className="m-0">
                Fora da conta:
                {pr.fora.negociacao.qtd > 0 && ` ${pr.fora.negociacao.qtd} em negociação ou jurídico (${formatBRL(pr.fora.negociacao.valor)})`}
                {pr.fora.negociacao.qtd > 0 && pr.fora.parados.qtd > 0 && ' e'}
                {pr.fora.parados.qtd > 0 &&
                  ` ${pr.fora.parados.qtd} parados há mais tempo do que qualquer pagamento já recebido (${formatBRL(pr.fora.parados.valor)})`}
                . Se pagarem, é dinheiro a mais; se não, a perda é de até {formatBRL(pr.fora.perda_se_nao_pagarem)} em produto e frete.
              </p>
            ) : undefined
          }
        >
          <div className="divide-y divide-line">
            {pr.linhas.map((ln) => (
              <div key={ln.etapa} className={`${MARGEM} py-3 flex items-center justify-between gap-3`}>
                <div className="min-w-0">
                  <div className="text-corpo text-tx">{ETAPA[ln.etapa]}</div>
                  <div className="text-legenda text-dim2">
                    {ln.qtd} {ln.qtd === 1 ? 'pedido' : 'pedidos'} · {formatBRL(ln.valor)} · {formatPercent(ln.taxa, 0)} devem pagar
                  </div>
                </div>
                <div className="mono text-corpo font-semibold text-tx shrink-0 whitespace-nowrap">{formatBRL(ln.previsto)}</div>
              </div>
            ))}
            <div className={`${MARGEM} py-3 flex items-center justify-between gap-3 bg-card2`}>
              <div>
                <div className="text-corpo font-semibold text-tx">Deve entrar</div>
                {depois > 0 && (
                  <div className="text-legenda text-dim2">
                    {formatBRL(pr.ate_fim_do_mes)} até {dm(pr.fim)}, {formatBRL(depois)} depois
                  </div>
                )}
              </div>
              <div className="mono text-titulo font-semibold text-tx whitespace-nowrap">{formatBRL(pr.deve_entrar)}</div>
            </div>
          </div>
        </Panel>

        <Panel title={positivo ? 'Lucro previsto' : 'Prejuízo previsto'}>
          <div className="divide-y divide-line">
            <Linha rotulo="Lucro real até agora" nota='O mesmo da Demonstração de resultados em "Este mês"' cents={l.ate_agora} sinal="=" />
            <Linha rotulo="Receita que deve entrar" nota="Dos pedidos da base" cents={l.receita_prevista} sinal="+" />
            <Linha rotulo="Custos dessa receita" nota="Produto, frete, comissões e taxa de boleto" cents={-l.custos_da_receita} sinal="−" />
            <Linha
              rotulo="Frustração prevista"
              nota={`${formatPercent(FRUSTRACAO_PREVISTA, 0)} dos pedidos da base: cancelamento, roubo, devolução e o resto`}
              cents={-l.frustracao_prevista}
              sinal="−"
            />
          </div>
          {/* Total: verde se sobra, vermelho se falta. */}
          <div className={`${MARGEM} py-4 border-t border-line flex items-center justify-between gap-4`}>
            <div className="text-corpo font-semibold text-tx">Total previsto</div>
            <div className={`mono text-numero font-semibold tracking-tight whitespace-nowrap ${positivo ? 'text-grn' : 'text-red'}`}>
              {formatBRL(l.previsto)}
            </div>
          </div>
        </Panel>
      </div>

      <Panel
        title="Faturamento do mês"
        hint={`Em R$, até ${dm(pr.fim)}`}
        info={
          <p className="m-0">
            A linha tracejada é só o que os pedidos da base devem pagar até {dm(pr.fim)}: chega a {formatBRL(pr.faturamento_mes)} no mês.
          </p>
        }
      >
        <div className="px-3 lg:px-4 pt-3 pb-2">
          <AreaPrevisao serie={pr.serie} hoje={pr.hoje} />
        </div>
      </Panel>

      <ComoCalculamos titulo="Como a previsão é feita">
        <p className="m-0">
          Só entram os pedidos que já existem, e sempre com {formatPercent(FRUSTRACAO_PREVISTA, 0)} de frustração: o máximo que a operação
          chega, já com cancelamento, roubo, devolução e todo o resto. Assim, {formatPercent(1 - FRUSTRACAO_PREVISTA, 0)} de cada etapa
          pagam.
        </p>
        <p className="m-0">
          Quanto se perde em cada frustração vem dos {pr.historico.resolvidos} pedidos que já se resolveram nos últimos 120 dias, pelas
          regras de custo: entregue que não paga perde produto e frete; cancelado antes de sair não perde nada.
          {pr.historico.atraso_mediano != null &&
            ` Metade dos pagamentos chega em até ${pr.historico.atraso_mediano} dias depois do agendamento.`}
        </p>
        <p className="m-0">
          Cada real agendado vira {formatBRL(Math.round(pr.historico.fator_recebido * 100))} recebido (descontos e pagamentos parciais).
          Os anúncios e as vendas dos próximos dias não entram. A conta é refeita sozinha a cada pedido novo. É uma estimativa, não uma
          garantia.
        </p>
      </ComoCalculamos>
    </div>
  );
}

function Linha({ rotulo, nota, cents, sinal }: { rotulo: string; nota: string; cents: Cents; sinal: '+' | '−' | '=' }) {
  // Custo e receita esperados ficam neutros (o sinal ao lado já diz a
  // direção); vermelho só se o lucro até agora estiver negativo.
  const cor = sinal === '=' && cents < 0 ? 'text-red' : cents === 0 ? 'text-dim2' : 'text-tx';
  return (
    <div className={`${MARGEM} py-3 flex items-center justify-between gap-3`}>
      <div className="min-w-0 flex items-start gap-3">
        <span className="mono text-corpo text-dim2 w-3 shrink-0 text-center">{sinal}</span>
        <div className="min-w-0">
          <div className="text-corpo text-tx">{rotulo}</div>
          <div className="text-legenda text-dim2">{nota}</div>
        </div>
      </div>
      <div className={`mono text-corpo font-semibold shrink-0 whitespace-nowrap ${cor}`}>{formatBRL(cents)}</div>
    </div>
  );
}

/** Meta de lucro do mês: chega com a base de hoje? Se não, quantas vendas novas faltam. */
function MetaDoMes({
  meta,
  plano,
  nomeMes,
  fim,
  onSalvar,
}: {
  meta: Cents;
  plano: PlanoMeta | null;
  nomeMes: string;
  fim: string;
  onSalvar: (cents: Cents) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState(meta);
  const titulo = `Meta de lucro de ${nomeMes}`;

  if (editando) {
    return (
      <Panel title={titulo} padded>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-40 max-w-64">
            <MoneyInput cents={rascunho} onChange={setRascunho} autoFocus ariaLabel={titulo} />
          </div>
          <Button
            variante="principal"
            Icon={Check}
            onClick={() => {
              onSalvar(rascunho);
              setEditando(false);
            }}
          >
            Salvar
          </Button>
          <Button variante="discreto" onClick={() => setEditando(false)}>
            Cancelar
          </Button>
        </div>
      </Panel>
    );
  }

  if (!plano) {
    return (
      <div>
        <Button
          Icon={Plus}
          onClick={() => {
            setRascunho(0);
            setEditando(true);
          }}
        >
          Definir meta de lucro de {nomeMes}
        </Button>
      </div>
    );
  }

  const pct = plano.meta > 0 ? Math.max(0, Math.min(1, plano.previsto / plano.meta)) : 0;
  const v = plano.venda;
  return (
    <Panel
      title={titulo}
      hint={`Meta ${formatBRL(plano.meta)}, previsão com a base de hoje ${formatBRL(plano.previsto)}`}
      info={
        v ? (
          <p className="m-0">
            Cada venda nova, pelas médias dos últimos 30 dias: ticket de {formatBRL(v.ticket)},{' '}
            {formatPercent(1 - FRUSTRACAO_PREVISTA, 0)} pagam e sobram {formatBRL(v.lucro_antes_do_anuncio)} depois de produto, frete,
            comissões e frustração. Menos {formatBRL(v.anuncio)} de anúncio por venda, cada venda nova dá{' '}
            <span className={`mono font-semibold ${v.lucro > 0 ? 'text-grn' : 'text-red'}`}>{formatBRL(v.lucro)}</span>.
          </p>
        ) : undefined
      }
      right={
        <Button
          pequeno
          Icon={Pencil}
          onClick={() => {
            setRascunho(plano.meta);
            setEditando(true);
          }}
        >
          Mudar
        </Button>
      }
      padded
    >
      <div className="flex items-center gap-3">
        <span className="flex-1 h-2 rounded-full bg-trilha overflow-hidden">
          <span className={`block h-full rounded-full ${plano.atingida ? 'bg-grn' : 'bg-gold'}`} style={{ width: `${pct * 100}%` }} />
        </span>
        <span className="mono text-corpo font-semibold text-tx shrink-0">{Math.round(pct * 100)}%</span>
      </div>

      <div className="mt-3 text-corpo leading-relaxed">
        {plano.atingida ? (
          <span className="text-grn font-medium">
            Com a base de hoje a meta já é atingida, {formatBRL(plano.sobra)} acima. Venda nova é lucro a mais.
          </span>
        ) : plano.vendas != null ? (
          <span className="text-tx">
            Faltam <span className="font-semibold">{formatBRL(plano.falta)}</span>. São{' '}
            <span className="font-semibold">{plano.vendas} vendas agendadas a mais</span> (cerca de {plano.pagas} pagas),{' '}
            <span className="font-semibold">{ritmo(plano.por_dia!)}</span> até {fim}.
          </span>
        ) : v ? (
          <span className="text-tx">
            Faltam {formatBRL(plano.falta)}, mas hoje <span className="text-red font-medium">cada venda nova dá prejuízo</span>: rende{' '}
            {formatBRL(v.lucro_antes_do_anuncio)} e o anúncio custa {formatBRL(v.anuncio)} por venda. Vender mais não fecha a meta: é
            preciso baixar o custo por venda ou subir o ticket.
          </span>
        ) : (
          <span className="text-dim">Faltam {formatBRL(plano.falta)}. Sem vendas nos últimos 30 dias para calcular quantas faltam.</span>
        )}
      </div>
    </Panel>
  );
}

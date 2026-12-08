import { useMemo } from 'react';
import type { Periodo } from '@/types';
import { type Cents, formatBRL, formatMultiplier, formatPercent } from '@/lib/money';
import { formatPeriodo, hojeIso } from '@/lib/dates';
import { calcularIndicadores } from '@/lib/indicadores';
import { useData } from '@/store/DataProvider';
import { ComoCalculamos, Faixa, MARGEM, PageTitle, Panel, Stat, TD, TH } from '@/components/ui';
import { PainelGargalo, PainelMetas, PainelTratamentos } from '@/components/viz/MetasOperacao';
import { diagnosticar, fotografar, mesAnterior } from '@/lib/metasOperacao';
import { useMetas } from '@/store/useMetas';

/** Tom de um número: cor só quando quer dizer algo (entrou, risco, perda). */
type TomNumero = 'neutro' | 'bom' | 'ruim' | 'aviso';

/** Uma etapa de onde estão os pedidos agendados no período. */
interface Etapa {
  id: string;
  nome: string;
  qtd: number;
  valor: Cents;
  /** Só quando muda a leitura (ex.: pagos de pedidos de antes). */
  extra?: string;
  tom: TomNumero;
}

/**
 * Indicadores da operação: só o que decide o dia a dia — custo por venda,
 * retorno do anúncio, quanto paga, quanto frustra e onde o lucro vai fechar.
 */
export function VizScreen({ periodo }: { periodo: Periodo }) {
  const { dailies, custos, pedidos } = useData();
  const ind = useMemo(() => calcularIndicadores(dailies, custos, pedidos, periodo), [dailies, custos, pedidos, periodo]);
  const pr = ind.projecao;
  const sit = ind.situacao;
  const deAntes = ind.qtd_pagamentos - ind.pagos_da_safra;

  // Mês contra mês: metas, empate, gargalo e tratamentos.
  const anterior = useMemo(() => mesAnterior(periodo), [periodo]);
  const fotoAtual = useMemo(() => fotografar(dailies, custos, pedidos, periodo), [dailies, custos, pedidos, periodo]);
  const fotoAnterior = useMemo(() => fotografar(dailies, custos, pedidos, anterior), [dailies, custos, pedidos, anterior]);
  const [metas, salvarMetas, restaurarMetas] = useMetas();
  const diagnosticos = useMemo(() => diagnosticar(fotoAtual, fotoAnterior, metas), [fotoAtual, fotoAnterior, metas]);

  // Pagos = pagamentos do período (mesmo número do card de Pagamentos
  // aprovados). O resto é onde estão hoje os pedidos agendados no período.
  // Cor só onde quer dizer algo: pago entrou, negociação é risco,
  // frustração é perda.
  const etapas: Etapa[] = [
    {
      id: 'pago',
      nome: 'Pagos',
      qtd: ind.qtd_pagamentos,
      valor: ind.receita_aprovada,
      extra: deAntes > 0 ? `${deAntes} de pedidos de antes` : undefined,
      tom: ind.qtd_pagamentos > 0 ? 'bom' : 'neutro',
    },
    { id: 'rota', nome: 'Em rota', qtd: sit.rota.qtd, valor: sit.rota.valor, tom: 'neutro' },
    { id: 'preparo', nome: 'A enviar', qtd: sit.preparo.qtd, valor: sit.preparo.valor, tom: 'neutro' },
    { id: 'aguardando', nome: 'Entregues sem pagar', qtd: sit.aguardando.qtd, valor: sit.aguardando.valor, tom: 'neutro' },
    {
      id: 'negociacao',
      nome: 'Negociação ou jurídico',
      qtd: sit.negociacao.qtd,
      valor: sit.negociacao.valor,
      tom: sit.negociacao.qtd > 0 ? 'aviso' : 'neutro',
    },
    {
      id: 'frustracao',
      nome: 'Frustração',
      qtd: sit.frustracao.qtd,
      valor: sit.frustracao.valor,
      tom: sit.frustracao.qtd > 0 ? 'ruim' : 'neutro',
    },
  ];

  const plural = (n: number, palavra: string) => `${n} ${palavra}${n === 1 ? '' : 's'}`;

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Visualização" sub={formatPeriodo(periodo.inicio, periodo.fim)} />

      {/* Agendamentos do período + onde está cada pedido hoje.
          Faturamento agendado é o destaque dourado da tela. */}
      <Panel
        title="Agendamentos do período"
        info={
          <>
            <p className="m-0">
              Pagos são os pagamentos recebidos no período (o mesmo número de Pagamentos aprovados), inclusive de pedidos
              agendados antes dele.
            </p>
            <p className="m-0">
              As outras etapas mostram onde está hoje cada pedido agendado no período: em rota está na rua, a receber; a enviar
              ainda não saiu; entregues sem pagar já chegaram e não pagaram; frustração inclui frustrado, devolvido e roubo.
            </p>
          </>
        }
      >
        <div className="grid grid-cols-1 -ml-px -mt-px">
          <Stat
            grande
            tom="marca"
            label="Faturamento agendado"
            value={formatBRL(ind.valor_agendado)}
            sub={`${plural(ind.qtd_agendados, 'agendamento')} · ticket médio ${formatBRL(ind.ticket_agendado)}`}
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 -ml-px">
          {etapas.map((e) => (
            <Stat
              key={e.id}
              label={e.nome}
              value={e.qtd}
              tom={e.tom}
              sub={e.extra ? `${formatBRL(e.valor)} · ${e.extra}` : formatBRL(e.valor)}
            />
          ))}
        </div>
      </Panel>

      {/* Indicadores numa faixa só. Cor só na frustração (perda). */}
      <Faixa>
        <Stat
          label="Ticket médio recebido"
          value={formatBRL(ind.ticket_medio_real)}
          sub={plural(ind.qtd_pagamentos, 'pagamento')}
        />
        <Stat
          label="CPA por agendamento"
          value={formatBRL(ind.cpa_agendamento)}
          sub={plural(ind.qtd_agendados, 'agendamento')}
        />
        <Stat label="CPA por pago" value={formatBRL(ind.cpa_pago)} sub={plural(ind.qtd_pagamentos, 'pagamento')} />
        <Stat label="Investimento em anúncios" value={formatBRL(ind.investimento_ads)} />
        <Stat label="ROAS agendado" value={formatMultiplier(ind.roas_agendado)} />
        <Stat label="ROAS aprovado" value={formatMultiplier(ind.roas_aprovado)} />
        <Stat
          label="Pedidos pagos"
          value={formatPercent(ind.pct_pagos)}
          sub={`${ind.qtd_pagamentos} de ${plural(ind.qtd_agendados, 'agendado')}`}
        />
        <Stat
          label="Frustração geral"
          value={formatPercent(ind.pct_frustracao)}
          tom={sit.frustracao.qtd > 0 ? 'ruim' : 'neutro'}
          sub={`${sit.frustracao.qtd} de ${ind.qtd_agendados} · ${formatPercent(ind.pct_frustracao_valor)} do valor`}
        />
      </Faixa>

      <PainelMetas atual={fotoAtual} anterior={fotoAnterior} metas={metas} onSalvar={salvarMetas} onRestaurar={restaurarMetas} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
        <PainelGargalo diagnosticos={diagnosticos} foto={fotoAtual} metas={metas} />
        <PainelTratamentos pedidos={pedidos} hoje={hojeIso()} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
        {/* Lucro projetado */}
        <Panel
          title="Lucro projetado"
          hint="Só pedidos em rota"
          info={
            <>
              <p className="m-0">
                Lucro real até agora é o mesmo da Demonstração de resultados, já com o custo de frustração descontado.
              </p>
              <p className="m-0">
                Taxa de recebimento: dos {pr.base_taxa} pedidos que já se resolveram, {formatPercent(pr.taxa_recebimento)}{' '}
                pagaram.
              </p>
              <p className="m-0">
                Fora da projeção: {sit.preparo.qtd} a enviar, {sit.negociacao.qtd} em negociação ou jurídico,{' '}
                {sit.aguardando.qtd} entregues sem pagar e {sit.frustracao.qtd} em frustração.
              </p>
            </>
          }
        >
          <div className="divide-y divide-line">
            <Linha
              rotulo="Lucro real até agora"
              nota={`Já com ${formatBRL(pr.frustracao_no_lucro)} de frustração descontados`}
              cents={pr.lucro_real}
              sinal="="
            />
            <Linha
              rotulo="A receber dos pedidos em rota"
              nota={`${plural(pr.rota.qtd, 'pedido')} · ${formatBRL(pr.rota.valor)} × ${formatPercent(pr.taxa_recebimento)} de recebimento`}
              cents={pr.a_receber}
              sinal="+"
            />
            <Linha rotulo="Comissões sobre o que entrar" nota="Vendedor e cobrança" cents={-pr.comissoes} sinal="−" />
            <Linha
              rotulo="Produto e frete dos pedidos em rota"
              nota={plural(pr.rota.qtd, 'pedido')}
              cents={-pr.envio_rota}
              sinal="−"
            />
          </div>
          {/* O resultado: fundo leve, sem borda; verde é lucro, vermelho é prejuízo. */}
          <div className={`${MARGEM} py-4 lg:py-5 border-t border-line bg-card2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1`}>
            <div className="text-corpo font-medium text-dim">{pr.lucro_projetado >= 0 ? 'Lucro projetado' : 'Prejuízo projetado'}</div>
            <div
              className={`mono text-numero font-semibold tracking-tight whitespace-nowrap ${
                pr.lucro_projetado >= 0 ? 'text-grn' : 'text-red'
              }`}
            >
              {formatBRL(pr.lucro_projetado)}
            </div>
          </div>
        </Panel>

        {/* Frustração geral */}
        <Panel
          title="Frustração geral"
          info={
            <>
              <p className="m-0">Inclui devolução, roubo e extravio. Conta os pedidos agendados no período.</p>
              <p className="m-0">
                Em meses recentes ainda há pedidos a caminho: o percentual final aparece quando eles se resolvem.
              </p>
            </>
          }
        >
          {/* Três leituras da mesma frustração: quantos pedidos, quanto
              valiam (preço do produto) e quanto saiu de fato do caixa. Com o
              bloco em meia largura, a perda real ocupa a linha de baixo. */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 2xl:grid-cols-3 -ml-px -mt-px">
            <Stat
              label="Por pedidos"
              value={formatPercent(ind.pct_frustracao)}
              tom={sit.frustracao.qtd > 0 ? 'ruim' : 'neutro'}
              sub={`${sit.frustracao.qtd} de ${plural(ind.qtd_agendados, 'pedido')}`}
            />
            <Stat
              label="Por valor do produto"
              value={formatPercent(ind.pct_frustracao_valor)}
              tom={sit.frustracao.valor > 0 ? 'ruim' : 'neutro'}
              sub={`${formatBRL(sit.frustracao.valor)} de ${formatBRL(ind.valor_agendado)}`}
            />
            <div className="col-span-2 sm:col-span-1 lg:col-span-2 2xl:col-span-1 grid">
              <Stat
                label="Perda real"
                value={formatBRL(pr.perda_frustracao)}
                tom={pr.perda_frustracao > 0 ? 'ruim' : 'neutro'}
                sub="Frete e produto que não voltou"
              />
            </div>
          </div>

          {/* Todos os motivos, sempre: zerado também é informação. */}
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full whitespace-nowrap">
              <thead>
                <tr>
                  <th className={`${TH} ${MARGEM}`}>Motivo</th>
                  <th className={`${TH} text-right px-3`}>Pedidos</th>
                  <th className={`${TH} text-right ${MARGEM}`}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {ind.frustracao_por_motivo.map((f) => {
                  const zerado = f.qtd === 0;
                  return (
                    <tr key={f.motivo} className={`border-t border-line ${zerado ? 'opacity-50' : ''}`}>
                      {/* Só esta coluna quebra linha: os percentuais ficam à vista no celular. */}
                      <td className={`${TD} ${MARGEM} whitespace-normal min-w-48`}>
                        <div className="flex items-baseline gap-2">
                          <span>{f.rotulo}</span>
                          <span className="mono text-legenda text-dim">{f.qtd}</span>
                        </div>
                        <div className="text-legenda text-dim2">
                          {zerado ? (
                            f.nota
                          ) : (
                            <>
                              {f.nota} · {formatBRL(f.valor)} ·{' '}
                              <span className={f.perda > 0 ? 'text-red' : ''}>perda {formatBRL(f.perda)}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className={`${TD} px-3 text-right mono font-semibold`}>
                        {formatPercent(ind.qtd_agendados ? f.qtd / ind.qtd_agendados : 0)}
                      </td>
                      <td className={`${TD} ${MARGEM} text-right mono font-semibold`}>
                        {formatPercent(ind.valor_agendado ? f.valor / ind.valor_agendado : 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* Recorte, não motivo: já está somado nas linhas acima. */}
          <div className={`${MARGEM} py-3 border-t border-line bg-card2 flex items-center justify-between gap-3`}>
            <div className="min-w-0">
              <div className="text-corpo text-tx">Desses, vieram da retirada nos Correios</div>
              <div className="text-legenda text-dim2">A cliente não buscou o pacote; já contados acima</div>
            </div>
            <div className="text-right shrink-0">
              <div className="mono text-corpo font-semibold text-tx">{ind.vieram_dos_correios.qtd}</div>
              <div className="mono text-legenda text-dim2 whitespace-nowrap">{formatBRL(ind.vieram_dos_correios.valor)}</div>
            </div>
          </div>
        </Panel>
      </div>

      <ComoCalculamos titulo="Como calculamos os indicadores">
        <p className="m-0">Ticket médio recebido: recebido ÷ pagamentos. CPA por agendamento: anúncio ÷ agendamentos. CPA por pago: anúncio ÷ pagamentos.</p>
        <p className="m-0">ROAS agendado: agendado ÷ anúncio. ROAS aprovado: aprovado ÷ anúncio. Pedidos pagos: pagamentos ÷ agendamentos.</p>
      </ComoCalculamos>
    </div>
  );
}

/**
 * Linha da projeção: rótulo, explicação e valor com sinal. Comissões e
 * envio são custo esperado e ficam neutros; vermelho só no prejuízo.
 */
function Linha({ rotulo, nota, cents, sinal }: { rotulo: string; nota: string; cents: Cents; sinal: '+' | '−' | '=' }) {
  const cor = cents === 0 ? 'text-dim2' : sinal === '=' && cents < 0 ? 'text-red' : 'text-tx';
  return (
    <div className={`${MARGEM} py-3 flex items-center justify-between gap-3`}>
      <div className="min-w-0 flex items-start gap-3">
        <span className="mono text-corpo text-dim2 w-3 shrink-0 text-center">{sinal}</span>
        <div className="min-w-0">
          <div className="text-corpo text-tx">{rotulo}</div>
          <div className="text-legenda text-dim2">{nota}</div>
        </div>
      </div>
      {/* O sinal já está na coluna da esquerda: nas parcelas, só o valor. */}
      <div className={`mono text-corpo font-semibold whitespace-nowrap shrink-0 ${cor}`}>
        {formatBRL(sinal === '=' ? cents : Math.abs(cents))}
      </div>
    </div>
  );
}

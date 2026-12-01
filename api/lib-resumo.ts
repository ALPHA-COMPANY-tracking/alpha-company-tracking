// ─────────────────────────────────────────────────────────────
// Resumo do dia para a notificação: agendado, aprovado, lucro e ROAS.
// Mesmas regras do P&L da tela (ver src/lib/pnl.ts).
// ─────────────────────────────────────────────────────────────

import { CANCELADO_NO_AGENDADO, COMISSAO_COBRANCA, PARCELAS_EXTRAS_NA_RECEITA, TAXA_BOLETO, freteDoPedido, comissaoDoVendedor, custoProdutoDoPlano, ehBoleto, ehPago, vendedorDoPedido } from './lib-custos.js';

export interface ResumoDia {
  data: string;
  valor_agendado: number;
  qtd_agendados: number;
  receita: number;
  qtd_pagamentos: number;
  ads: number;
  lucro: number;
  roas: number;
}

interface LinhaPedido {
  /** Código do pedido (BLV-…): a planilha pode dar a venda a outro vendedor. */
  id?: string;
  status: string | null;
  data: string;
  data_aprovacao: string | null;
  valor: number | null;
  valor_agendado: number | null;
  produto_plano: string | null;
  vendedor: string | null;
  metodo_pagamento?: string | null;
  enviado_em?: string | null;
  /** Pagamento em partes (migração 0029): cada parcela no dia dela. */
  parcelas?: { data?: string; valor?: number | string }[] | null;
  /** "afterpay" ou "antecipado" (migração 0032). */
  tipo_venda?: string | null;
}

/** Data de hoje no fuso de São Paulo, no formato YYYY-MM-DD. */
export function hojeSP(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Data e hora em São Paulo, decompostas. */
function agoraSP(quando: Date): { dia: string; hora: number } {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(quando);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  return { dia: `${p('year')}-${p('month')}-${p('day')}`, hora: Number(p('hour')) };
}

/**
 * De qual dia é o resumo.
 *
 * O disparo vem do agendamento do GitHub, que atrasa — às vezes mais de
 * uma hora. Um fechamento das 23h que só rodasse à 00h30 pegaria o dia
 * seguinte, recém-começado, e mandaria um relatório zerado no lugar do
 * fechamento. Por isso o dia não é simplesmente "hoje": entre meia-noite
 * e as 6h da manhã o que interessa é o dia que acabou de terminar.
 */
export function diaDoResumo(quando: Date = new Date()): string {
  const { dia, hora } = agoraSP(quando);
  if (hora >= 6) return dia;
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Monta o resumo de um dia.
 * - agendado: pedidos criados no dia (valor do agendamento)
 * - receita: pedidos pagos no dia (por data de pagamento)
 * - lucro: receita − (taxas + produto + frete + comissões + ads)
 */
export function montarResumo(
  dia: string,
  pedidos: LinhaPedido[],
  ads: number,
  /** Taxa lançada à mão na tela Taxas; null = calcular (R$ 2,50 por boleto). */
  taxaLancada: number | null,
): ResumoDia {
  let valor_agendado = 0;
  let qtd_agendados = 0;
  let receita = 0;
  let qtd_pagamentos = 0;
  let custoProdutos = 0;
  let frete = 0;
  const receitaPorVendedor = new Map<string, number>();
  const boletosPorVendedor = new Map<string, number>();

  for (const p of pedidos) {
    // O mesmo agendado da dashboard: recusado, antecipado aguardando pagamento
    // e antecipado já pago nunca contam; cancelado, se a chave mandar.
    if (
      p.data === dia &&
      !/recus|aguard.*pag/i.test(p.status ?? '') &&
      !(/antecip/i.test(p.tipo_venda ?? '') && ehPago(p.status)) &&
      (CANCELADO_NO_AGENDADO || !/cancel/i.test(p.status ?? ''))
    ) {
      valor_agendado += Number(p.valor_agendado ?? p.valor ?? 0);
      qtd_agendados++;
    }
    if (!ehPago(p.status)) continue;
    const nome = (vendedorDoPedido(p.id ?? '', p.vendedor) ?? '').trim() || 'Sem atendente';
    // Receita: cada parcela no dia dela; sem parcelas, o valor na data do pagamento.
    const todas = (p.parcelas ?? [])
      .filter((x) => x && x.data && Number(x.valor) > 0)
      .sort((a, b) => String(a.data).localeCompare(String(b.data)));
    // Como o BlueSales: só o primeiro pagamento, a menos que a chave mande contar todas.
    const parcelas = PARCELAS_EXTRAS_NA_RECEITA ? todas : todas.slice(0, 1);
    const pagamentos = parcelas.length
      ? parcelas.map((x) => ({ dia: String(x.data).slice(0, 10), valor: Number(x.valor) }))
      : [{ dia: p.data_aprovacao ?? p.data, valor: Number(p.valor ?? 0) }];
    // Para o vendedor, nunca mais que o valor da venda: juro do cartão é da
    // empresa (igual a pagamentosDoVendedor no app).
    const cheio = Number(p.valor_agendado) || 0;
    let resta = cheio > 0 ? cheio : Infinity;
    for (const pg of pagamentos) {
      const doVendedor = Math.max(0, Math.min(pg.valor, resta));
      resta -= doVendedor;
      if (pg.dia !== dia) continue;
      receita += pg.valor;
      qtd_pagamentos++;
      receitaPorVendedor.set(nome, (receitaPorVendedor.get(nome) ?? 0) + doVendedor);
    }
    // Produto, frete e taxa: uma vez só, no primeiro pagamento.
    if ((p.data_aprovacao ?? p.data) === dia) {
      custoProdutos += custoProdutoDoPlano(p.produto_plano);
      frete += freteDoPedido(p);
      if (ehBoleto(p.metodo_pagamento)) boletosPorVendedor.set(nome, (boletosPorVendedor.get(nome) ?? 0) + 1);
    }
  }

  // Taxa do dia: a lançada à mão, ou R$ 2,50 por boleto pago.
  const automatica = taxaLancada == null;
  const boletos = [...boletosPorVendedor.values()].reduce((s, n) => s + n, 0);
  const taxaPlataforma = automatica ? boletos * TAXA_BOLETO : taxaLancada;

  // Comissão por vendedor, sobre a receita dele menos a taxa DOS BOLETOS
  // DELE (automática) ou a parte proporcional da lançada — igual à tela.
  let comissaoVendedor = 0;
  for (const [nome, rec] of receitaPorVendedor) {
    const taxaDele = automatica
      ? (boletosPorVendedor.get(nome) ?? 0) * TAXA_BOLETO
      : receita > 0
        ? (taxaPlataforma * rec) / receita
        : 0;
    comissaoVendedor += (rec - taxaDele) * comissaoDoVendedor(nome);
  }
  const comissaoCobranca = receita * COMISSAO_COBRANCA;

  const custos = taxaPlataforma + custoProdutos + frete + comissaoVendedor + comissaoCobranca + ads;
  const lucro = receita - custos;

  return {
    data: dia,
    valor_agendado: arredondar(valor_agendado),
    qtd_agendados,
    receita: arredondar(receita),
    qtd_pagamentos,
    ads: arredondar(ads),
    lucro: arredondar(lucro),
    // Sobre o AGENDADO, igual à tela (ver src/lib/pnl.ts): se as duas
    // divergirem, a notificação da noite contradiz o dashboard.
    roas: ads > 0 ? valor_agendado / ads : 0,
  };
}

function arredondar(v: number): number {
  return Math.round(v * 100) / 100;
}

function brl(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Texto da notificação de resumo. `final` muda o tom da mensagem. */
export function avisoDoResumo(r: ResumoDia, final: boolean): { titulo: string; corpo: string; tag: string } {
  const sinal = r.lucro >= 0 ? '📈' : '📉';
  // Dizer o dia tira a dúvida quando a notificação chega perto da
  // virada: "Fechamento de 03/09" não deixa confundir com o dia novo.
  const [, mes, dia] = r.data.split('-');
  const roas = r.roas > 0 ? `${r.roas.toFixed(2).replace('.', ',')}x` : '—';

  const partes = [
    `Agendado ${brl(r.valor_agendado)} (${r.qtd_agendados})`,
    `Aprovado ${brl(r.receita)} (${r.qtd_pagamentos})`,
    `ROAS ${roas}`,
  ];

  return {
    titulo: final
      ? `${sinal} Fechamento de ${dia}/${mes} · ${brl(r.lucro)}`
      : `${sinal} Parcial de hoje · ${brl(r.lucro)}`,
    corpo: partes.join(' · '),
    // tags diferentes: o parcial se substitui, o fechamento fica separado
    tag: final ? 'resumo-final' : 'resumo-parcial',
  };
}

// Este arquivo existe em /api só porque a Vercel empacota apenas o que
// está aqui dentro. Não é uma rota de verdade: responde 404.
export default function handler(_req: unknown, res: { status: (n: number) => { end: () => void } }) {
  res.status(404).end();
}

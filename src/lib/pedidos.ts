// ─────────────────────────────────────────────────────────────
// Agregação dos pedidos do BlueSales para o lado da RECEITA do P&L.
// Mapeamento de status → bucket. Guardamos o status cru; aqui só
// classificamos. Ajustável conforme os status reais do BlueSales.
// ─────────────────────────────────────────────────────────────

import type { Pedido, Periodo } from '@/types';
import { diaSP, isDentro } from '@/lib/dates';
import { perdaRealDePedido, perdaSemCusto } from '@/lib/custosConfig';

/** Normaliza status: minúsculo, sem acento, sem espaços nas bordas. */
function norm(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

// Status que contam como APROVADO (dinheiro confirmado) — aba "Pagos".
// O singular entra por segurança: o backfill veio "Pagos" e o webhook manda
// "pagos", mas não custa aceitar as duas formas.
const APROVADO = new Set(['pagos', 'pago']);
// Status de pedido PERDIDO (não vai ser pago). O cancelado está aqui por
// isso, mas NÃO conta como frustração nos números — ver ehFrustracao
// (22/10/2026). Só "frustrados" deixava roubo e devolução de fora.
// Por padrão de texto: etapa nova com uma dessas palavras já entra.
// (Negociação, Atenção, Cobrados, Enviados etc. seguem como pipeline.)
// "Voltando" entrou em 21/09/2026: o BlueSales passou a usar essa etapa
// para o pacote que está retornando (8 pedidos, a maioria dos Correios).
// Perdido, apreendido e perda de cobrança: regras do BlueSales de 30/09/2026.
const FRUSTRADO = /frustr|devol|voltand|retorn|roub|furt|extravi|sinistr|recus|cancel|perd|apreend/;

export function statusBucket(status: string | null | undefined): 'aprovado' | 'frustrado' | 'pipeline' {
  const s = norm(status);
  if (APROVADO.has(s)) return 'aprovado';
  if (FRUSTRADO.test(s)) return 'frustrado';
  return 'pipeline';
}

/**
 * Pedido cancelado não é mais venda: sai do saldo AGENDADO (Faturamento
 * Agendado, vendas do período, agendado por dia, painel do vendedor,
 * resumo do dia). O custo dele — o frete, se chegou a ser postado — continua
 * na frustração, porque esse dinheiro saiu. Decisão do Jonas em 07/10/2026.
 */
export function ehCancelado(p: Pick<Pedido, 'status'>): boolean {
  return /cancel/.test(norm(p.status));
}

/**
 * Cancelado conta no saldo agendado? NÃO — igual ao BlueSales. Decisão do
 * Jonas em 22/10/2026: o Faturamento Agendado bate sempre com o BlueSales.
 * Até 23/11/2026 o BlueSales somava os cancelados (export de 22/10: 217
 * pedidos, 6 cancelados, todos no número) e aqui era true. Em 26/11/2026 o
 * BlueSales passou a TIRAR os cancelados, em todos os meses, do card
 * "Vendas", do Resultado Diário e do Ranking: novembro 01–26 lá 430 ·
 * R$ 242.705 = aqui 444 · R$ 249.195 menos os 14 cancelados (R$ 6.490), dia a
 * dia; outubro lá 379 · R$ 220.670 = 390 · R$ 227.055 menos 11 (R$ 6.385).
 * O card "Cancelados" continua mostrando quanto foi cancelado (agora fora do
 * agendado). true volta a somá-los.
 */
export const CANCELADO_NO_AGENDADO = false;

/**
 * Entra na FRUSTRAÇÃO (cards Frustrados e Taxa, Perdas do P&L, tela
 * Frustrados, Visualização, Mapa)? Devolvido, voltando, aguardando
 * devolução, roubo/perdido, perda de cobrança e frustrado antigo — com as
 * regras de custo do BlueSales. CANCELADO NÃO: tem card próprio (Jonas,
 * 22/10/2026). O que não gerou custo (recusado, frustrado antigo que não
 * saiu, marcado "s/ custo") também fica fora.
 */
export function ehFrustracao(
  p: Pick<Pedido, 'status' | 'perda_real' | 'enviado_em' | 'entregue_em' | 'passou_correios'>,
): boolean {
  return statusBucket(p.status) === 'frustrado' && !ehCancelado(p) && !perdaSemCusto(p);
}

/** Recusado (não passou na análise): nunca foi venda. */
export function ehRecusado(p: Pick<Pedido, 'status'>): boolean {
  return /recus/.test(norm(p.status));
}

/**
 * Venda ANTECIPADA ainda não paga (etapa "Aguard. Pagamento"). O "Vendas"
 * do BlueSales não conta: em 04/11/2026 o export tinha 26 pedidos e o card
 * 25 · R$ 12.925 — o de fora era um antecipado de R$ 685 nessa etapa.
 * Quando é pago vira "pagos" e passa a contar.
 */
export function aguardaPagamento(p: Pick<Pedido, 'status'>): boolean {
  return /aguard.*pag/.test(norm(p.status));
}

/**
 * Venda ANTECIPADA já paga. O BlueSales não conta no agendado — está no
 * próprio card: "A venda Antecipado não entra: ela já nasce paga e conta só
 * no Aprovado" (15/11/2026: 07/11 lá 20 · R$ 10.765, o export 21 · R$ 11.200;
 * o de fora era o #4190, antecipado pago). O tipo é o de quando o pedido
 * NASCEU (primeiro aviso): quem vira antecipado por pagar antes da entrega
 * continua contando (#4481, 11/11, bate com o card).
 */
export function antecipadoPago(p: Pick<Pedido, 'status'> & { tipo_venda?: string | null }): boolean {
  return /antecip/.test(norm(p.tipo_venda)) && statusBucket(p.status) === 'aprovado';
}

/**
 * O pedido fica fora do saldo agendado? O RECUSADO, o antecipado que ainda
 * aguarda pagamento e o antecipado já pago sempre — o "Vendas" do BlueSales
 * não conta nenhum deles (02/11/2026: 31 pedidos, 1 recusado, card com 30 e
 * R$ 17.850). O cancelado só se a chave mandar.
 */
export function foraDoAgendado(
  p: Pick<Pedido, 'status'> & { tipo_venda?: string | null },
  canceladoConta = CANCELADO_NO_AGENDADO,
): boolean {
  return ehRecusado(p) || aguardaPagamento(p) || antecipadoPago(p) || (!canceladoConta && ehCancelado(p));
}

/**
 * A 2ª parcela em diante de um pedido pago em partes (planilha) entra na
 * receita? SIM, cada uma no dia dela: a planilha de pagamentos é a verdade
 * dos recebimentos (Jonas, 23/10/2026 — outubro fecha R$ 72.092,95 com as
 * três 2ªs parcelas). De 17 a 23/10 ficou false, igual ao BlueSales, que só
 * registra o primeiro pagamento.
 */
export const PARCELAS_EXTRAS_NA_RECEITA = true;

/**
 * Tira as vendas removidas à mão (canceladas e excluídas no BlueSales).
 * TODO cálculo passa por aqui — se ficasse só na tela, o Faturamento
 * Agendado continuaria contando uma venda que não existe mais.
 */
export function pedidosAtivos(pedidos: Pedido[]): Pedido[] {
  return pedidos.filter((p) => !p.removido_em);
}

export interface AtendenteAgg {
  nome: string;
  valor_agendado: number; // total de pedidos (pipeline inteiro)
  pedidos: number;
  receita: number; // só aprovados
  aprovados: number;
}

export interface RevenuePedidos {
  receita_aprovada: number;
  qtd_pagamentos: number;
  valor_agendado: number;
  qtd_agendados: number;
  valor_frustrado: number;
  qtd_frustrados: number;
  /** Dinheiro que de fato saiu do caixa nos frustrados (produto + frete). */
  perda_real_frustrados: number;
  /** Safra: dos agendados do PERÍODO (data de criação, os que estão no
   *  agendado), o valor dos que já frustraram — sai da margem do agendado. */
  valor_frustrado_safra: number;
  /** Cancelados agendados no período (data de criação) — o card "Cancelados". */
  qtd_cancelados: number;
  valor_cancelados: number;
  porAtendente: AtendenteAgg[];
  porMetodo: { nome: string; pedidos: number }[];
  total: number; // quantos pedidos no período (fonte real disponível?)
}

/** Dia da BAIXA da frustração (quando o pedido virou roubo, devolvido…).
 *  Só informação: a perda conta no mês em que o pedido foi FEITO (Jonas,
 *  22/10/2026). Sem a marca (corrigido à mão), o dia do pedido. */
export function dataFrustracao(p: Pick<Pedido, 'data' | 'frustrado_em'>): string {
  return p.frustrado_em ? diaSP(p.frustrado_em) : p.data;
}

/** Data de pagamento do pedido (o BlueSales conta o "aprovado" por aqui).
 *  Se ainda não foi carimbada (histórico), cai na data de criação. */
export function dataAprovacaoPedido(p: Pedido): string {
  return p.data_aprovacao || p.data;
}

export interface Pagamento {
  data: string;
  valor: number;
  /** Pagamento em partes: qual parcela (1 de 2…). */
  parcela?: { n: number; de: number };
}

/**
 * Os pagamentos de um pedido pago. Com parcelas (pagamento em partes, da
 * planilha), cada uma no dia dela; senão, um só: o valor na data do
 * pagamento. Pedido não pago não tem pagamento.
 */
export function pagamentosDoPedido(p: Pedido, comParcelasExtras = PARCELAS_EXTRAS_NA_RECEITA): Pagamento[] {
  if (statusBucket(p.status) !== 'aprovado') return [];
  const parcelas = (p.parcelas ?? []).filter((x) => x && x.data && Number(x.valor) > 0);
  if (parcelas.length > 0) {
    const ordem = [...parcelas].sort((a, b) => a.data.localeCompare(b.data));
    // Como o BlueSales: só o primeiro pagamento.
    if (!comParcelasExtras) return [{ data: ordem[0].data, valor: Number(ordem[0].valor) }];
    return ordem.map((x, i) => ({ data: x.data, valor: Number(x.valor), parcela: { n: i + 1, de: ordem.length } }));
  }
  return [{ data: dataAprovacaoPedido(p), valor: Number(p.valor) || 0 }];
}

/**
 * Os pagamentos de um pedido como contam para o VENDEDOR (ranking, comissão,
 * Painel do Vendedor): nunca mais que o valor da venda (o agendado). O que
 * passa disso é juro do cartão — é da empresa, o vendedor não recebe (Jonas,
 * 01/12/2026: "se ele agendou 735, quando pagar tem que aparecer 735. Nada
 * além disso, pois o além disso é nossos juros"). Pago com desconto conta o
 * que entrou (665 de 735 = 665). Pagamento em partes: as parcelas, na ordem,
 * até completar o valor da venda. Sem valor de venda gravado, conta o pago.
 */
export function pagamentosDoVendedor(p: Pedido): Pagamento[] {
  const pagamentos = pagamentosDoPedido(p);
  const cheio = Number(p.valor_agendado ?? p.valor_bruto) || 0;
  const total = pagamentos.reduce((s, pg) => s + pg.valor, 0);
  if (!(cheio > 0) || total <= cheio) return pagamentos;
  let resta = cheio;
  return pagamentos.map((pg) => {
    const valor = Math.max(0, Math.min(pg.valor, resta));
    resta = Math.round((resta - valor) * 100) / 100;
    return { ...pg, valor };
  });
}

/** Agrega os pedidos de um período (lado da receita).
 *  - Agendado e frustrado contam pela data de CRIAÇÃO (p.data).
 *  - Aprovado/receita conta pela data de PAGAMENTO (p.data_aprovacao ?? p.data),
 *    para bater com o "Faturamento Aprovado" do BlueSales. */
export function agregarPedidos(todos: Pedido[], periodo: Periodo): RevenuePedidos {
  const pedidos = pedidosAtivos(todos);
  const criacaoNoPeriodo = (p: Pedido) => isDentro(p.data, periodo.inicio, periodo.fim);

  let receita_aprovada = 0, qtd_pagamentos = 0;
  let valor_agendado = 0, qtd_agendados = 0;
  let valor_frustrado = 0, qtd_frustrados = 0, perda_real_frustrados = 0, valor_frustrado_safra = 0;
  let qtd_cancelados = 0, valor_cancelados = 0;
  let total = 0;

  const atendentes = new Map<string, AtendenteAgg>();
  const metodos = new Map<string, number>();
  const atendente = (nome: string) =>
    atendentes.get(nome) ?? { nome, valor_agendado: 0, pedidos: 0, receita: 0, aprovados: 0 };

  for (const p of pedidos) {
    const bucket = statusBucket(p.status);
    // Receita: o que o pedido cobra hoje (payment.amount).
    const valor = Number(p.valor) || 0;
    // Agendado: o valor de quando foi agendado. O BlueSales congela esse
    // número — desconto negociado depois muda a receita, não o agendado.
    const agendado = Number(p.valor_agendado ?? p.valor) || 0;
    const nome = p.vendedor?.trim() || 'Sem atendente';

    // Cancelados do período (card próprio): o valor do agendamento que foi anulado.
    if (criacaoNoPeriodo(p) && ehCancelado(p)) {
      qtd_cancelados += 1;
      valor_cancelados += agendado;
    }

    // Lado do AGENDADO / funil — por data de criação. Cancelado não conta.
    if (criacaoNoPeriodo(p) && !foraDoAgendado(p)) {
      valor_agendado += agendado;
      qtd_agendados += 1;
      total += 1;

      const a = atendente(nome);
      a.valor_agendado += agendado;
      a.pedidos += 1;
      atendentes.set(nome, a);

      const met = p.metodo_pagamento?.trim() || 'Outro';
      metodos.set(met, (metodos.get(met) ?? 0) + 1);
    }

    // Frustração — no mês em que o pedido foi FEITO, mesmo que a baixa venha
    // depois (pedido de outubro com baixa em novembro é perda de outubro —
    // Jonas, 22/10/2026). Cancelado não é frustração (card próprio);
    // recusado e frustrado não postado não geraram custo.
    if (bucket === 'frustrado') {
      if (ehFrustracao(p) && criacaoNoPeriodo(p)) {
        valor_frustrado += valor;
        qtd_frustrados += 1;
        perda_real_frustrados += perdaRealDePedido(p);
      }
      // Safra: não vai ser pago, tenha custo ou não (o cancelado que nem
      // saiu também está no agendado) — sai da margem do agendado.
      if (criacaoNoPeriodo(p) && !foraDoAgendado(p)) valor_frustrado_safra += agendado;
    }

    // Lado da RECEITA APROVADA — por data de pagamento (cada parcela no
    // dia dela, quando o pedido foi pago em partes). A receita da empresa é
    // o que entrou; a do vendedor (base da comissão) não passa do valor da
    // venda — juro do cartão não é dele (pagamentosDoVendedor).
    const doVendedor = pagamentosDoVendedor(p);
    pagamentosDoPedido(p).forEach((pg, i) => {
      if (!isDentro(pg.data, periodo.inicio, periodo.fim)) return;
      receita_aprovada += pg.valor;
      qtd_pagamentos += 1;

      const a = atendente(nome);
      a.receita += doVendedor[i]?.valor ?? pg.valor;
      a.aprovados += 1;
      atendentes.set(nome, a);
    });
  }

  return {
    receita_aprovada,
    qtd_pagamentos,
    valor_agendado,
    qtd_agendados,
    valor_frustrado,
    qtd_frustrados,
    perda_real_frustrados,
    valor_frustrado_safra,
    qtd_cancelados,
    valor_cancelados,
    porAtendente: [...atendentes.values()].sort((a, b) => b.valor_agendado - a.valor_agendado),
    porMetodo: [...metodos.entries()].map(([nome, pedidos]) => ({ nome, pedidos })).sort((a, b) => b.pedidos - a.pedidos),
    total,
  };
}

// ─────────────────────────────────────────────────────────────
// Conferência com o BlueSales. Quando uma venda é excluída lá, nenhum
// evento chega — ela fica presa aqui e infla o Faturamento Agendado.
// Procurar à mão entre centenas de pedidos não dá; estas duas funções
// apontam onde olhar.
// ─────────────────────────────────────────────────────────────

/** Nome do cliente comparável: sem acento, minúsculo, espaços únicos. */
export function nomeComparavel(nome: string | null | undefined): string {
  return norm(nome).replace(/\s+/g, ' ');
}

/**
 * A venda casa com o que foi digitado na busca? Aceita parte do nome
 * (sem ligar para acento/maiúscula), o #número do BlueSales ou o código BLV.
 */
export function casaComBusca(p: Pedido, busca: string): boolean {
  const termo = nomeComparavel(busca);
  if (!termo) return true;
  const numero = termo.replace(/^#/, '');
  return (
    nomeComparavel(p.cliente).includes(termo) ||
    (/^\d+$/.test(numero) && String(p.internal_id ?? '') === numero) ||
    nomeComparavel(p.id).includes(termo)
  );
}

/**
 * Clientes com mais de um pedido ativo CRIADO NO PERÍODO. É o caso típico
 * de venda refeita: o vendedor cria de novo (outro plano, outro valor) e
 * exclui a antiga no BlueSales — que continua aqui.
 *
 * Só pedidos do período: o que sobra no agendado está nele. Com pedidos de
 * fora, uma recompra legítima (frustrado em agosto, nova venda paga em
 * setembro) aparecia como duplicado — foi o caso da Adelia em 18/09/2026,
 * apagado por engano. Recompra dentro do período ainda aparece; a tela
 * avisa quando o grupo tem frustrado.
 *
 * CANCELADO não entra: pedido repetido que o time CANCELOU (em vez de apagar)
 * continua no BlueSales e no "Vendas" dele — tirar daqui desencontra. Foi o
 * #3871 (cancelado, mesma cliente do #3863): apontado aqui, foi para a
 * lixeira e 02/11 ficou R$ 435 abaixo do BlueSales (15/11/2026).
 */
export function possiveisDuplicados(todos: Pedido[], periodo: Periodo): Pedido[][] {
  const grupos = new Map<string, Pedido[]>();
  for (const p of pedidosAtivos(todos)) {
    if (!isDentro(p.data, periodo.inicio, periodo.fim) || foraDoAgendado(p) || ehCancelado(p)) continue;
    const chave = nomeComparavel(p.cliente);
    if (chave.length < 4) continue; // sem nome não dá para casar
    const g = grupos.get(chave);
    if (g) g.push(p);
    else grupos.set(chave, [p]);
  }
  return [...grupos.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => a.data.localeCompare(b.data) || (a.internal_id ?? 0) - (b.internal_id ?? 0)))
    .sort((a, b) => b[b.length - 1].data.localeCompare(a[a.length - 1].data));
}

export interface AgendadoDoDia {
  data: string;
  qtd: number;
  valor: number;
}

/**
 * Agendado de cada dia do período (mesma regra do Faturamento Agendado:
 * data de criação, valor do agendamento). Comparando com o gráfico do
 * BlueSales, o dia que não bate diz onde está a venda a mais.
 */
export function agendadoPorDia(todos: Pedido[], periodo: Periodo): AgendadoDoDia[] {
  const dias = new Map<string, AgendadoDoDia>();
  for (const p of pedidosAtivos(todos)) {
    if (!isDentro(p.data, periodo.inicio, periodo.fim) || foraDoAgendado(p)) continue;
    const d = dias.get(p.data) ?? { data: p.data, qtd: 0, valor: 0 };
    d.qtd += 1;
    d.valor += Number(p.valor_agendado ?? p.valor) || 0;
    dias.set(p.data, d);
  }
  return [...dias.values()].sort((a, b) => b.data.localeCompare(a.data));
}

export interface PagoNoDia extends Pagamento {
  pedido: Pedido;
}

export interface PagosDoDia {
  /** Dia do pagamento. */
  data: string;
  total: number;
  /** Um por pagamento (o pedido pago em partes aparece no dia de cada parcela). */
  pagamentos: PagoNoDia[];
}

/**
 * Vendas Aprovadas: o que foi pago no período, por dia de PAGAMENTO (mais
 * recente primeiro). A mesma regra da Receita Aprovada — os totais batem
 * com a Demonstração de Resultados.
 */
export function vendasAprovadasPorDia(todos: Pedido[], periodo: Periodo): PagosDoDia[] {
  const dias = new Map<string, PagosDoDia>();
  for (const p of pedidosAtivos(todos)) {
    for (const pg of pagamentosDoPedido(p)) {
      if (!isDentro(pg.data, periodo.inicio, periodo.fim)) continue;
      const d = dias.get(pg.data) ?? { data: pg.data, total: 0, pagamentos: [] };
      d.total += pg.valor;
      d.pagamentos.push({ ...pg, pedido: p });
      dias.set(pg.data, d);
    }
  }
  for (const d of dias.values()) {
    d.pagamentos.sort((a, b) => (b.pedido.internal_id ?? 0) - (a.pedido.internal_id ?? 0) || a.pedido.id.localeCompare(b.pedido.id));
  }
  return [...dias.values()].sort((a, b) => b.data.localeCompare(a.data));
}

/** "pix" → "PIX", "boleto" → "Boleto", "credit_card" → "Cartão". */
export function rotuloMetodo(metodo: string | null | undefined): string {
  const m = norm(metodo);
  if (!m) return 'Não informado';
  if (/pix/.test(m)) return 'PIX';
  if (/boleto/.test(m)) return 'Boleto';
  if (/cart|card|credit|credito|debit/.test(m)) return 'Cartão';
  return m.charAt(0).toUpperCase() + m.slice(1).replace(/_/g, ' ');
}

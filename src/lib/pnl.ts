// ─────────────────────────────────────────────────────────────
// MOTOR DE CÁLCULO DO P&L (puro, sem UI, sem banco).
// Entrada em reais → saída em CENTAVOS inteiros (money) e razões
// (0..1) para percentuais. Regras vindas da spec, sem improviso.
// ─────────────────────────────────────────────────────────────

import type { AfterpayDaily, CustoVariavel, Pedido, Periodo } from '@/types';
import { type Cents, reaisToCents, safeDiv } from '@/lib/money';
import { agregarPedidos } from '@/lib/pedidos';
import {
  COMISSAO_COBRANCA,
  COMISSAO_POR_VENDEDOR,
  comissaoDoVendedor,
  custosDeAgendados,
  custosDePedidos,
} from '@/lib/custosConfig';
import { taxaPorPagamento, taxasDoPeriodo } from '@/lib/taxas';
import { diasNoMes, isDentro, mesKey, mesesNoPeriodo, parseYmd } from '@/lib/dates';

/**
 * Dias em que o custo é COBRADO dentro do período.
 * - 'unico': o dia do lançamento.
 * - 'mensal': programado — todo mês, no dia do mês em que foi cadastrado
 *   (cadastrado dia 9 → todo dia 9), do lançamento até o mês do fim da
 *   recorrência. Mês sem esse dia (31 em novembro) cobra no último dia.
 *   Pedido do Jonas, 03/11/2026: o custo mensal entra CHEIO no dia dele, não
 *   rateado pelos dias do mês (antes "Hoje" mostrava R$ 116,83 ÷ 30 = 3,89).
 *   `ratear_por_dias` não é mais usado.
 */
export function cobrancasNoPeriodo(custo: CustoVariavel, periodo: Periodo): string[] {
  if (custo.recorrencia === 'unico') return isDentro(custo.data, periodo.inicio, periodo.fim) ? [custo.data] : [];
  const dia = parseYmd(custo.data).d;
  const fimMes = custo.recorrencia_fim ? mesKey(custo.recorrencia_fim) : null;
  const datas: string[] = [];
  for (const { y, m } of mesesNoPeriodo(periodo.inicio, periodo.fim)) {
    const cobranca = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(dia, diasNoMes(y, m))).padStart(2, '0')}`;
    if (cobranca < custo.data) continue; // ainda não começou
    if (fimMes && mesKey(cobranca) > fimMes) continue; // já terminou
    if (isDentro(cobranca, periodo.inicio, periodo.fim)) datas.push(cobranca);
  }
  return datas;
}

/** Contribuição de UM custo variável ao período, em centavos: o valor
 *  cheio em cada dia de cobrança que cai no período. */
export function custoNoPeriodo(custo: CustoVariavel, periodo: Periodo): Cents {
  return cobrancasNoPeriodo(custo, periodo).length * reaisToCents(custo.valor);
}

export interface CategoriaAgregada {
  categoria_id: string | null;
  total: Cents;
  qtd: number;
}

/** O que os pedidos frustrados descontam do Lucro Real. */
export type DescontoFrustrados = 'nenhum' | 'real';

/** Quanto cada vendedor gerou de comissão no período. */
export interface ComissaoVendedor {
  nome: string;
  /** Percentual dele (0,05 = 5%). */
  pct: number;
  /** Receita aprovada atribuída a ele — base da comissão. */
  receita: Cents;
  /** O que ele agendou no período (mesmo que ainda não tenha sido pago). */
  agendado: Cents;
  /** Quantos pedidos ele agendou no período. */
  qtd_agendados: number;
  /**
   * O que ele recebe: percentual sobre o aprovado CHEIO — é o número da
   * comissão de cada vendedor no BlueSales (PETER 5% × 22.436,00 = 1.121,80).
   */
  comissao: Cents;
  /**
   * Parte da taxa de plataforma que a linha "Comissões Vendedor" do P&L
   * desconta dele (percentual × taxa proporcional à receita). Não sai do
   * bolso do vendedor: só explica por que o P&L soma menos que as comissões.
   */
  taxa_descontada: Cents;
}

export interface PnlOptions {
  /**
   * O que descontar do lucro pelos pedidos frustrados:
   *   'real' (padrão)  → o custo real de frustração (frete e produto, regras
   *                      do BlueSales) — desde 30/09/2026 o BlueSales também
   *                      desconta do lucro
   *   'nenhum'         → nada (como o BlueSales fazia até setembro)
   */
  descontarFrustrados?: DescontoFrustrados;
}

/** Resultado do P&L de um período. Dinheiro em CENTAVOS; razões em 0..1. */
export interface PnlResult {
  // Receita
  receita_aprovada: Cents;
  qtd_pagamentos: number;

  // Linhas do Afterpay
  taxas_plataforma: Cents;
  custo_produtos: Cents;
  frete: Cents;
  comissoes_vendedor: Cents;
  /** Quebra da comissão por vendedor (vazio sem pedidos do BlueSales). */
  comissoes_por_vendedor: ComissaoVendedor[];
  comissoes_cobranca: Cents;
  investimento_ads: Cents;
  taxas_investimento: Cents;

  custos_afterpay: Cents;
  lucro_afterpay: Cents;
  margem_afterpay: number;

  // Custos variáveis (meus)
  custos_variaveis_total: Cents;
  custos_variaveis_por_categoria: CategoriaAgregada[];
  qtd_lancamentos: number;

  // Perdas
  valor_frustrado: Cents;
  qtd_frustrados: number;
  /** Perda de caixa nos frustrados: produto + frete (ou ajuste manual). */
  perda_real_frustrados: Cents;
  /** Modo escolhido para os frustrados. */
  modo_frustrados: DescontoFrustrados;
  /** Quanto os frustrados tiraram do lucro neste modo (0 em 'nenhum'). */
  desconto_frustrados: Cents;

  // Resultado real
  custos_totais_reais: Cents;
  lucro_real: Cents;
  margem_real: number;
  /** Sempre disponível: lucro se os frustrados fossem perda (comparação). */
  lucro_real_com_frustrados: Cents;
  /** lucro_real − lucro_afterpay (o "buraco" que o Afterpay não mostra). */
  diferenca_afterpay: Cents;
  /** O "Lucro total" do BlueSales (card do topo): o lucro real SEM os custos
   *  variáveis (imposto, ferramentas…), que o BlueSales não tem, e SEM o
   *  custo real de frustração — o card dele não desconta (29/11/2026: card
   *  26.794,84 = Lucro líquido do P&L 25.862,85 + frustração 932,00). A
   *  frustração continua descontada no Lucro Real da Demonstração. */
  lucro_sem_variaveis: Cents;
  margem_sem_variaveis: number;

  // Funil
  valor_agendado: Cents;
  qtd_agendados: number;
  valor_pendente: Cents;
  conversao_agendado: number;
  /** Resultado PROJETADO do que foi agendado no período (se tudo for pago). */
  lucro_agendado: Cents;
  /** lucro_agendado ÷ valor_agendado. Mede a safra do dia, não o caixa. */
  margem_agendado: number;

  // Indicadores derivados
  ticket_medio: Cents;
  /** Custo por agendamento: Ads ÷ pedidos AGENDADOS (não pagamentos). */
  cpa: Cents;
  /** Retorno sobre o anúncio: agendado ÷ Ads (não o aprovado). */
  roas: number;
  roi_real: number;
  custo_por_real: number;
}

/**
 * Chave de um vendedor: ignora maiúsculas e acentos. O BlueSales manda
 * "Matheus" e a configuração usa "MATHEUS" — sem isso a mesma pessoa vira
 * duas linhas.
 */
export function chaveVendedor(nome: string): string {
  return (nome.trim() || 'Sem atendente')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();
}

/** Calcula o P&L completo de um período. */
/**
 * Comissão dos vendedores, cada um com o seu percentual. Duas visões, as
 * mesmas do BlueSales (conferido em 16/09/2026):
 *   - `comissao`: o que o vendedor recebe = pct × receita dele, cheia
 *     (PETER 5% × 22.436,00 = 1.121,80 · Matheus 6% × 9.135,00 = 548,10);
 *   - linha do P&L: pct × (receita dele − parcela proporcional das taxas),
 *     ou seja `comissao − taxa_descontada`.
 *
 * Com todos no mesmo percentual o resultado é idêntico à conta antiga
 * (`pct × (receita − taxas)`), então trocar para cá não mexe em nada de
 * quem já estava no padrão:
 *   Σ pct·(receita_v − taxas·receita_v/receita) = pct·(receita − taxas)
 */
export function comissaoVendedores(
  porAtendente: { nome: string; receita: number; valor_agendado: number; pedidos: number }[],
  receitaTotal: Cents,
  taxas: Cents,
  /** Taxa dos pagamentos de cada vendedor (chave de chaveVendedor). Sem ela,
   *  a taxa é rateada pela receita. */
  taxaPorVendedor?: Map<string, Cents>,
): ComissaoVendedor[] {
  const chave = chaveVendedor;

  type Acc = { nome: string; receita: Cents; agendado: Cents; qtd_agendados: number };
  const porPessoa = new Map<string, Acc>();
  for (const a of porAtendente) {
    const nome = a.nome.trim() || 'Sem atendente';
    const k = chave(nome);
    const atual = porPessoa.get(k);
    porPessoa.set(k, {
      nome: atual?.nome ?? nome, // mantém o nome como veio do BlueSales
      receita: (atual?.receita ?? 0) + reaisToCents(a.receita),
      agendado: (atual?.agendado ?? 0) + reaisToCents(a.valor_agendado),
      qtd_agendados: (atual?.qtd_agendados ?? 0) + a.pedidos,
    });
  }
  // Quem tem percentual configurado aparece mesmo sem venda no período,
  // para a taxa combinada ficar sempre visível. Quem tem 0% (sem comissão)
  // só aparece quando vende.
  for (const [nome, pctCombinado] of Object.entries(COMISSAO_POR_VENDEDOR)) {
    if (pctCombinado <= 0) continue;
    const k = chave(nome);
    if (!porPessoa.has(k)) porPessoa.set(k, { nome, receita: 0, agendado: 0, qtd_agendados: 0 });
  }

  return [...porPessoa.values()]
    .map(({ nome, receita, agendado, qtd_agendados }) => {
      const pct = comissaoDoVendedor(nome);
      const taxasV = taxaPorVendedor
        ? (taxaPorVendedor.get(chave(nome)) ?? 0)
        : receitaTotal > 0
          ? Math.round(taxas * (receita / receitaTotal))
          : 0;
      const comissao = receita > 0 ? Math.round(receita * pct) : 0;
      const liquida = receita > 0 ? Math.round((receita - taxasV) * pct) : 0;
      return { nome, pct, receita, agendado, qtd_agendados, comissao, taxa_descontada: comissao - liquida };
    })
    // Quem mais recebe primeiro; empate, quem mais agendou.
    .sort((a, b) => b.comissao - a.comissao || b.agendado - a.agendado || a.nome.localeCompare(b.nome));
}

export function calcularPnl(
  dailies: AfterpayDaily[],
  custos: CustoVariavel[],
  periodo: Periodo,
  opts: PnlOptions = {},
  pedidos: Pedido[] = [],
): PnlResult {
  const rows = dailies.filter((r) => isDentro(r.data, periodo.inicio, periodo.fim));

  const somaC = (sel: (r: AfterpayDaily) => number): Cents =>
    rows.reduce((acc, r) => acc + reaisToCents(sel(r)), 0);
  const somaI = (sel: (r: AfterpayDaily) => number): number =>
    rows.reduce((acc, r) => acc + sel(r), 0);

  // Receita/funil: por padrão vem do afterpay_daily (lançamento manual);
  // se houver pedidos do BlueSales no período, eles são a fonte da verdade.
  let receita_aprovada = somaC((r) => r.receita_aprovada);
  let qtd_pagamentos = somaI((r) => r.qtd_pagamentos);
  let valor_frustrado = somaC((r) => r.valor_frustrado);
  let qtd_frustrados = somaI((r) => r.qtd_frustrados);
  // Sem pedidos do BlueSales não dá para calcular a perda real (depende do
  // plano de cada pedido): cai no valor cheio do frustrado.
  let perda_real_frustrados = valor_frustrado;
  // Dos agendados do período, o que já frustrou (sai da margem do agendado).
  // Sem pedidos, o frustrado lançado à mão.
  let frustrado_da_safra = valor_frustrado;
  let valor_agendado = somaC((r) => r.valor_agendado);
  let qtd_agendados = somaI((r) => r.qtd_agendados);

  const agg = pedidos.length ? agregarPedidos(pedidos, periodo) : null;
  // Um dia pode ter pagamento sem nenhum agendamento novo (venda de outro
  // dia que foi paga hoje). Checar só os agendados fazia o P&L ignorar
  // esse pagamento e mostrar o período como vazio.
  const temMovimento = !!agg && (agg.qtd_agendados > 0 || agg.qtd_pagamentos > 0 || agg.qtd_frustrados > 0);
  if (agg && temMovimento) {
    receita_aprovada = reaisToCents(agg.receita_aprovada);
    qtd_pagamentos = agg.qtd_pagamentos;
    valor_frustrado = reaisToCents(agg.valor_frustrado);
    qtd_frustrados = agg.qtd_frustrados;
    perda_real_frustrados = reaisToCents(agg.perda_real_frustrados);
    frustrado_da_safra = reaisToCents(agg.valor_frustrado_safra);
    valor_agendado = reaisToCents(agg.valor_agendado);
    qtd_agendados = agg.qtd_agendados;
  }

  // Custos base do afterpay_daily (lançamento manual / Ads).
  let taxas_plataforma = somaC((r) => r.taxas_plataforma);
  let custo_produtos = somaC((r) => r.custo_produtos);
  let frete = somaC((r) => r.frete);
  let comissoes_vendedor = somaC((r) => r.comissoes_vendedor);
  let comissoes_por_vendedor: ComissaoVendedor[] = [];
  let comissoes_cobranca = somaC((r) => r.comissoes_cobranca);
  const investimento_ads = somaC((r) => r.investimento_ads);
  const taxas_investimento = somaC((r) => r.taxas_investimento);

  // Com pedidos do BlueSales: custo de produto/frete/taxas/comissões vêm da
  // config (mesmas regras do P&L do BlueSales). Ads segue manual (Meta).
  if (agg && temMovimento) {
    const cc = custosDePedidos(pedidos, periodo);
    custo_produtos = cc.custo_produtos;
    frete = cc.frete;
    // Taxa: R$ 2,50 por boleto pago, ou o valor lançado na tela Taxas.
    // Ver lib/taxas.ts.
    taxas_plataforma = taxasDoPeriodo(pedidos, dailies, periodo);
    // Cada vendedor desconta a taxa dos PRÓPRIOS boletos — é assim que a
    // linha "Comissões Vendedor" do BlueSales fecha no centavo
    // (01–16/09: PETER 18 boletos, Matheus 3 → R$ 1.667,20).
    const taxaDoPagamento = taxaPorPagamento(pedidos, dailies, periodo);
    const taxaPorVendedor = new Map<string, Cents>();
    for (const p of pedidos) {
      const t = taxaDoPagamento.get(p.id); // só tem os pagamentos do período
      if (!t) continue;
      const k = chaveVendedor(p.vendedor ?? '');
      taxaPorVendedor.set(k, (taxaPorVendedor.get(k) ?? 0) + t);
    }
    comissoes_por_vendedor = comissaoVendedores(agg.porAtendente, receita_aprovada, taxas_plataforma, taxaPorVendedor);
    // A linha do P&L é a comissão MENOS a parte da taxa (como a linha do
    // BlueSales); cada vendedor, na quebra, recebe o valor cheio.
    comissoes_vendedor = comissoes_por_vendedor.reduce((s, c) => s + c.comissao - c.taxa_descontada, 0);
    comissoes_cobranca = Math.round(receita_aprovada * COMISSAO_COBRANCA);
  }

  const custos_afterpay =
    taxas_plataforma +
    custo_produtos +
    frete +
    comissoes_vendedor +
    comissoes_cobranca +
    investimento_ads +
    taxas_investimento;

  const lucro_afterpay = receita_aprovada - custos_afterpay;
  const margem_afterpay = safeDiv(lucro_afterpay, receita_aprovada);

  // Custos variáveis, agregados por categoria
  const porCat = new Map<string | null, { total: Cents; qtd: number }>();
  let custos_variaveis_total = 0;
  let qtd_lancamentos = 0;
  for (const c of custos) {
    const contrib = custoNoPeriodo(c, periodo);
    if (contrib <= 0) continue;
    custos_variaveis_total += contrib;
    qtd_lancamentos += 1;
    const cur = porCat.get(c.categoria_id) ?? { total: 0, qtd: 0 };
    cur.total += contrib;
    cur.qtd += 1;
    porCat.set(c.categoria_id, cur);
  }
  const custos_variaveis_por_categoria: CategoriaAgregada[] = [...porCat.entries()]
    .map(([categoria_id, v]) => ({ categoria_id, total: v.total, qtd: v.qtd }))
    .sort((a, b) => b.total - a.total);

  // Padrão 'real': espelha o BlueSales, que desde 30/09/2026 desconta do
  // lucro o "Custo real de frustração" (a receita frustrada é só informativa).
  const modo_frustrados = opts.descontarFrustrados ?? 'real';
  const custosBase = custos_afterpay + custos_variaveis_total;
  const desconto_frustrados = modo_frustrados === 'real' ? perda_real_frustrados : 0;
  const custos_totais_reais = custosBase + desconto_frustrados;
  const lucro_real = receita_aprovada - custos_totais_reais;
  const margem_real = safeDiv(lucro_real, receita_aprovada);
  const lucro_real_com_frustrados = receita_aprovada - (custosBase + valor_frustrado);
  const diferenca_afterpay = lucro_real - lucro_afterpay;
  const lucro_sem_variaveis = receita_aprovada - custos_afterpay;
  const margem_sem_variaveis = safeDiv(lucro_sem_variaveis, receita_aprovada);

  const valor_pendente = valor_agendado - receita_aprovada;
  const conversao_agendado = safeDiv(qtd_pagamentos, qtd_agendados);

  const ticket_medio = qtd_pagamentos ? Math.round(receita_aprovada / qtd_pagamentos) : 0;
  // CPA por AGENDAMENTO: o anúncio entrega a venda agendada; o pagamento
  // vem depois e às vezes em outro dia. Dividir pelos pagamentos misturava
  // o gasto de hoje com venda fechada semanas atrás e inflava o custo.
  const cpa = qtd_agendados ? Math.round(investimento_ads / qtd_agendados) : 0;
  // ROAS sobre o AGENDADO, pela mesma razão do CPA: o anúncio entrega a
  // venda agendada. Medir pelo aprovado atrasa o retorno do dia — o que
  // foi vendido hoje só aparece quando o cliente pagar, dias depois.
  const roas = safeDiv(valor_agendado, investimento_ads);
  const roi_real = safeDiv(lucro_real, investimento_ads);
  const custo_por_real = safeDiv(custos_totais_reais, receita_aprovada);

  // ── Resultado projetado do que foi AGENDADO ──────────────────────
  // Margem sobre o aprovado castiga o dia de muita venda: o Ads inteiro
  // é descontado, mas só a parte já paga entra como receita. Aqui a
  // conta fecha sobre a mesma safra: o que o vendedor fechou no período,
  // com os custos que esses pedidos vão gerar.
  //
  // É PROJEÇÃO, não caixa: assume que o agendado será pago. A taxa de
  // plataforma fica de fora da comissão porque só existe no pagamento,
  // e nesses pedidos ele ainda não aconteceu.
  // O frustrado sai dos DOIS lados: ele não vai ser pago, então não é
  // receita a projetar, e o custo dele também não entra aqui — a perda
  // dos frustrados tem linha própria, com o modo que você escolhe.
  // Sai TODO pedido da safra que não vai ser pago — inclusive o cancelado e
  // o frustrado sem custo, que não estão na linha de perdas.
  const agendado_de_pe = valor_agendado - frustrado_da_safra;
  let lucro_agendado = 0;
  let margem_agendado = 0;
  if (agendado_de_pe > 0) {
    const ca = custosDeAgendados(pedidos, periodo);
    const custosDoAgendado =
      ca.custo_produtos +
      ca.frete +
      ca.comissao_vendedor +
      Math.round(agendado_de_pe * COMISSAO_COBRANCA) +
      taxas_plataforma +
      investimento_ads +
      taxas_investimento +
      custos_variaveis_total;
    lucro_agendado = agendado_de_pe - custosDoAgendado;
    margem_agendado = safeDiv(lucro_agendado, agendado_de_pe);
  }

  return {
    receita_aprovada,
    qtd_pagamentos,
    taxas_plataforma,
    custo_produtos,
    frete,
    comissoes_vendedor,
    comissoes_por_vendedor,
    comissoes_cobranca,
    investimento_ads,
    taxas_investimento,
    custos_afterpay,
    lucro_afterpay,
    margem_afterpay,
    custos_variaveis_total,
    custos_variaveis_por_categoria,
    qtd_lancamentos,
    valor_frustrado,
    qtd_frustrados,
    perda_real_frustrados,
    modo_frustrados,
    desconto_frustrados,
    custos_totais_reais,
    lucro_real,
    margem_real,
    lucro_real_com_frustrados,
    diferenca_afterpay,
    lucro_sem_variaveis,
    margem_sem_variaveis,
    valor_agendado,
    qtd_agendados,
    valor_pendente,
    conversao_agendado,
    lucro_agendado,
    margem_agendado,
    ticket_medio,
    cpa,
    roas,
    roi_real,
    custo_por_real,
  };
}

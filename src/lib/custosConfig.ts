// ─────────────────────────────────────────────────────────────
// Configuração de custos que o BlueSales NÃO manda.
// Calculados sobre os pedidos APROVADOS (a receita realizada).
// (Editável aqui por enquanto; depois pode virar uma tela de ajustes.)
// ─────────────────────────────────────────────────────────────

import type { IsoDate, Pedido, Periodo } from '@/types';
import { type Cents, reaisToCents } from '@/lib/money';
import { diaSP, isDentro } from '@/lib/dates';
import { dataAprovacaoPedido, foraDoAgendado, pedidosAtivos, statusBucket } from '@/lib/pedidos';

/** Custo do produto (COGS) por plano — detectado pelo texto do plano.
 *  Valores = coluna "Custo produto" da tela Planos do BlueSales
 *  (app.bluvesales.com.br/plans). Em 29/11/2026 ela estava com a cápsula a
 *  R$ 8,00 (antes 8,50) e o BlueSales recalculou TODO o histórico com ela —
 *  "Custo dos produtos" do P&L dele, ao centavo com esta tabela: ago
 *  3.017,00 · set 8.266,00 · out 10.492,50 · nov (01–29) 11.597,50. Por isso
 *  a tabela não tem data: vale para todos os meses, como lá.
 *
 *  Plano que não casar com nenhuma regra entra com custo ZERO e infla o
 *  lucro em silêncio. Por isso `planosSemCusto` existe: a tela avisa em
 *  vez de deixar passar. Ao cadastrar plano novo no BlueSales (ou mudar o
 *  custo de um), mude a linha aqui e em api/lib-custos.ts. */
export const CUSTO_PRODUTO: { match: RegExp; custo: number }[] = [
  // 6 cápsulas × 8,00 + gotas 7,00 + sérum e creme 25,00.
  { match: /6\s*pote/i, custo: 80.0 },
  { match: /4\s*pote/i, custo: 39.0 }, // 4 × 8,00 + 7,00
  { match: /3\s*pote/i, custo: 31.0 }, // 3 × 8,00 + 7,00
  // "(PROMO) - 3 MESES": o BlueSales manteve R$ 32,50 (a conta antiga).
  { match: /(^|\D)3\s*mes/i, custo: 32.5 },
  // "(PROMO) - 4 MESES (Sem Creme e Sérum)": 4 × 8,00 + 7,00.
  { match: /(^|\D)4\s*mes/i, custo: 39.0 },
  // "(PROMO) - 6 MESES (Sem Creme e Sérum)": só cápsula e gotas — 6 × 8,00
  // + 7,00 (o 6 potes completo, com sérum e creme, é R$ 80,00).
  { match: /(^|\D)6\s*mes/i, custo: 55.0 },
  // "DERMAX PREMIUM - 1 POTE + 1 GOTA": cápsula 8,00 + gotas 7,00.
  { match: /(^|\D)1\s*pote/i, custo: 15.0 },
  // Tratamento de 2 meses ("2 POTE + 1 GOTA" e a promo "2 MESES"): 2 × 8,00 + 7,00.
  { match: /(^|\D)2\s*pote/i, custo: 23.0 },
  { match: /(^|\D)2\s*mes/i, custo: 23.0 },
  // "2 CREMES E 2 SERUNS": creme R$ 12,50 e sérum R$ 12,50, dois de cada.
  { match: /(^|\D)2\s*crem.*\D2\s*s[eé]r/i, custo: 50.0 },
];

/**
 * Frete por pacote, com a data em que passou a valer (mais recente
 * primeiro). Vale o dia em que o pacote SAIU (enviado_em); sem ele, o do
 * agendamento. Foi R$ 33,00 até 13/10/2026 e R$ 31,00 desde 14/10, mas em
 * 29/11/2026 o BlueSales já recalculava o passado inteiro com R$ 31,00 (P&L:
 * ago 42 × 31 = 1.302 · set 124 × 31 = 3.844 · out 185 × 31 = 5.735 · nov
 * 251 × 31 = 7.781) — então vale R$ 31,00 em qualquer data, como lá.
 * Frete novo = linha nova AQUI e em api/lib-custos.ts (há teste comparando).
 */
export const FRETES: { desde: IsoDate; valor: number }[] = [{ desde: '0000-01-01', valor: 31.0 }];

/** Frete de agora: vendas que ainda vão acontecer (meta, projeções). */
export const FRETE_ATUAL = FRETES[0].valor;

/** Frete de um pedido, pela data em que saiu (ou foi agendado). */
export function freteDoPedido(p: Pick<Pedido, 'data' | 'enviado_em'>): number {
  const dia = p.enviado_em ? diaSP(p.enviado_em) : (p.data ?? '');
  return (FRETES.find((f) => dia >= f.desde) ?? FRETES[FRETES.length - 1]).valor;
}

/**
 * Taxa de plataforma do BlueSales: R$ 2,50 por pagamento em BOLETO.
 * Pix e cartão não pagam. Descoberto em 22/09/2026 conferindo setembro
 * dia a dia — bate em todos: 01–08/09 = 12 boletos = R$ 30,00; 11/09 =
 * 4 boletos = R$ 10,00; 14/09 = nenhum = R$ 0,00; 01–16/09 = 21 boletos =
 * R$ 52,50. Explica também 14/08 (R$ 5,00) × 15/08 (R$ 0,00) com os mesmos
 * 2× R$ 735: um dia foi boleto, o outro não.
 * O BlueSales não manda a taxa no webhook; a dashboard calcula por aqui e o
 * valor lançado à mão na tela Taxas continua tendo prioridade.
 */
export const TAXA_BOLETO = 2.5;

/** O pagamento é boleto? (o BlueSales manda "boleto" em payment.method) */
export function ehBoleto(p: Pick<Pedido, 'metodo_pagamento'>): boolean {
  return /boleto/i.test(p.metodo_pagamento ?? '');
}

/** Comissões: vendedor % da receita (no P&L, menos a taxa); cobrança 1% da receita. */
export const COMISSAO_VENDEDOR = 0.05; // padrão de quem não está na lista
export const COMISSAO_COBRANCA = 0.01;

/** Quem recebe a comissão de cobrança. */
export const RESPONSAVEL_COBRANCA = 'WESLAINE';

/**
 * Percentual por vendedor, quando difere do padrão. A chave é o nome como
 * o BlueSales manda, normalizado (maiúsculas, sem acento).
 */
export const COMISSAO_POR_VENDEDOR: Record<string, number> = {
  MATHEUS: 0.06, // entrou em 31/08/2026 com 1 ponto a mais
  // Sem comissão no BlueSales (relatório Comissões, nov/2026: 0,0% e R$ 0,00).
  // Com 5% a linha do P&L passava R$ 36,75 do BlueSales (7.408,10 × 7.371,35).
  'JONAS NETO': 0,
  'ALYENDERSON LIMA': 0,
};

/**
 * Venda que a PLANILHA de pagamentos aprovados (a verdade do que foi
 * recebido e de quem ganha a comissão) dá a outro vendedor que não o do
 * BlueSales. Chave: o código do pedido (BLV-…). Novembro/2026: a planilha
 * paga ao Matheus (6%) duas vendas lançadas no BlueSales em nome de Jonas
 * Neto (#3594, R$ 335, paga 03/11) e de Alyenderson Lima (#4612, R$ 400,
 * paga 18/11). IGUAL em api/lib-custos.ts (há teste comparando).
 */
export const VENDEDOR_PELA_PLANILHA: Record<string, string> = {
  'BLV-IGB9G4ZS6S': 'Matheus',
  'BLV-Z1ERTV9UB5': 'Matheus',
};

/** O vendedor de um pedido: o da planilha, quando ela diz outro; senão, o do BlueSales. */
export function vendedorDoPedido(id: string, vendedor: string | null): string | null {
  return VENDEDOR_PELA_PLANILHA[id] ?? vendedor;
}

/** Percentual de comissão do vendedor (cai no padrão se não estiver na lista). */
export function comissaoDoVendedor(nome?: string | null): number {
  const chave = (nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase();
  return COMISSAO_POR_VENDEDOR[chave] ?? COMISSAO_VENDEDOR;
}

/** Retorna o custo do produto (reais) a partir do texto do plano. */
export function custoProdutoDoPlano(plano?: string | null): number {
  const p = plano ?? '';
  for (const regra of CUSTO_PRODUTO) if (regra.match.test(p)) return regra.custo;
  return 0;
}

/** O plano tem custo configurado? */
export function planoTemCusto(plano?: string | null): boolean {
  const p = plano ?? '';
  return CUSTO_PRODUTO.some((regra) => regra.match.test(p));
}

/**
 * Planos vendidos no período que não têm custo configurado.
 *
 * Existe porque o custo desconhecido vale ZERO na conta — o lucro sobe e
 * nada na tela denuncia. Quando o BlueSales ganha um plano novo (como o
 * de 4 potes em 04/09/2026), é isto que faz o aviso aparecer em vez de o
 * número sair errado calado.
 */
export function planosSemCusto(pedidos: Pedido[], periodo: Periodo): string[] {
  const achados = new Set<string>();
  for (const p of pedidosAtivos(pedidos)) {
    if (statusBucket(p.status) === 'frustrado') continue;
    const noPeriodo =
      isDentro(p.data, periodo.inicio, periodo.fim) ||
      isDentro(dataAprovacaoPedido(p), periodo.inicio, periodo.fim);
    if (!noPeriodo) continue;
    const plano = (p.produto_plano ?? '').trim();
    if (plano && !planoTemCusto(plano)) achados.add(plano);
  }
  return [...achados].sort();
}

// ── Regras de custo da frustração — as do BlueSales (tela nova, 30/09/2026) ──
//   Perdido / Roubo / Apreendido ........ frete + produto (a mercadoria não volta)
//   Perda de cobrança ................... frete + produto (entregue e não pago)
//   Devolvido automático / cliente ...... frete de ida (a volta não gera custo)
//   Devolvido reverso ................... frete de ida + de volta
//   Voltando / Aguardando devolução ..... frete
//   Cancelado com custo (já postado) .... frete
//   Frustrados (legado, já postado) ..... frete
//   NÃO entram: cancelado sem custo ou não postado, recusado, frustrado
//   legado não postado — não geraram custo.

const normStatus = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Só o frete: o produto volta, ou é frustrado antigo (legado). */
const SO_FRETE = /devol|voltand|retorn|cancel|frustr/;
/** Devolvido reverso: a empresa paga a ida e a volta. */
const FRETE_DOBRADO = /revers/;

/** O pacote chegou a sair para entrega (o frete foi gasto)? O código de
 *  rastreio NÃO prova isso: o BlueSales gera a etiqueta ainda em "Aguard.
 *  Coleta" (12/10/2026: #2801 e #2802 cancelados com etiqueta, sem sair). */
export function saiuParaEntrega(p: Pick<Pedido, 'enviado_em' | 'entregue_em' | 'passou_correios'>): boolean {
  return Boolean(p.enviado_em || p.entregue_em || p.passou_correios);
}

/**
 * Pedido perdido que NÃO entra no P&L (não gerou custo): recusado,
 * cancelado sem custo ou que não chegou a sair para entrega.
 */
export function perdaSemCusto(
  p: Pick<Pedido, 'status' | 'perda_real' | 'enviado_em' | 'entregue_em' | 'passou_correios'>,
): boolean {
  // O que foi marcado à mão na tela Frustrados vale: "s/ custo" (0) fica
  // fora, "c/ custo" (o frete) entra.
  if (p.perda_real != null) return Number(p.perda_real) === 0;
  const s = normStatus(p.status);
  if (/recus/.test(s)) return true;
  // Cancelado e frustrado antigo (legado) só têm custo se o pacote saiu —
  // regras de custo do BlueSales, conferidas pelo Jonas em 22/10/2026.
  if (/cancel|frustr/.test(s)) return !saiuParaEntrega(p);
  return false;
}

/**
 * Perda REAL de um pedido frustrado, em reais — o "Custo real de
 * frustração" do BlueSales. O valor do pedido é a receita que não entrou;
 * isto é o dinheiro que saiu (regras acima). Um ajuste manual
 * (`perda_real`) tem prioridade sobre tudo.
 */
export function perdaRealDePedido(p: Pedido): number {
  if (p.perda_real != null) return Number(p.perda_real) || 0;
  if (perdaSemCusto(p)) return 0;
  const status = normStatus(p.status);
  if (FRETE_DOBRADO.test(status)) return 2 * freteDoPedido(p);
  if (SO_FRETE.test(status)) return freteDoPedido(p);
  return custoProdutoDoPlano(p.produto_plano) + freteDoPedido(p);
}

/**
 * Custo de produto + frete do que foi AGENDADO no período (em centavos).
 *
 * Conta pela data de criação e ignora os frustrados — eles têm perda
 * própria, com regra separada. Serve para projetar o resultado do que o
 * vendedor fechou no dia, antes de o cliente pagar.
 */
export function custosDeAgendados(
  pedidos: Pedido[],
  periodo: Periodo,
): { custo_produtos: Cents; frete: Cents; qtd: number; comissao_vendedor: Cents } {
  const agendados = pedidosAtivos(pedidos).filter(
    (p) => statusBucket(p.status) !== 'frustrado' && !foraDoAgendado(p) && isDentro(p.data, periodo.inicio, periodo.fim),
  );
  let custo_produtos = 0;
  let comissao_vendedor = 0;
  let frete = 0;
  for (const p of agendados) {
    custo_produtos += reaisToCents(custoProdutoDoPlano(p.produto_plano));
    frete += reaisToCents(freteDoPedido(p));
    // A comissão sai do mesmo laço, sobre os mesmos pedidos: separar em
    // duas fontes é como se entra numa safra e sai noutra.
    const valor = reaisToCents(Number(p.valor_agendado ?? p.valor) || 0);
    comissao_vendedor += Math.round(valor * comissaoDoVendedor(p.vendedor));
  }
  return {
    custo_produtos,
    frete,
    qtd: agendados.length,
    comissao_vendedor,
  };
}

/** Custo de produto + frete dos pedidos APROVADOS do período (em centavos). */
export function custosDePedidos(
  pedidos: Pedido[],
  periodo: Periodo,
): { custo_produtos: Cents; frete: Cents } {
  // Custos dos aprovados acompanham a receita: contam pela data de pagamento.
  const aprovados = pedidosAtivos(pedidos).filter(
    (p) => statusBucket(p.status) === 'aprovado' && isDentro(dataAprovacaoPedido(p), periodo.inicio, periodo.fim),
  );
  let custo_produtos = 0;
  let frete = 0;
  for (const p of aprovados) {
    custo_produtos += reaisToCents(custoProdutoDoPlano(p.produto_plano));
    frete += reaisToCents(freteDoPedido(p));
  }
  return { custo_produtos, frete };
}

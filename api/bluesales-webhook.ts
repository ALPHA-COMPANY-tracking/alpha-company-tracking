// ─────────────────────────────────────────────────────────────
// Receptor do webhook do BlueSales (Vercel Serverless Function).
// Recebe cada evento de pedido e espelha em bluesales_pedidos,
// atualizando pela chave (user_id, id) — sem contar 2x quando o
// pedido muda de status. NÃO guarda dados pessoais do cliente.
//
// Env vars (definir na Vercel):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (server-side, secreta)
//   DASHBOARD_USER_ID    (uuid do usuário dono dos pedidos)
//   BLUESALES_WEBHOOK_TOKEN  (token que o BlueSales manda no header Authorization)
// ─────────────────────────────────────────────────────────────

import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@supabase/supabase-js';

// Criado sob demanda: importar este módulo (nos testes) não deve exigir
// as variáveis de ambiente do servidor.
let _db: SupabaseClient | null = null;
function supabase(): SupabaseClient {
  if (!_db) {
    _db = createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
      auth: { persistSession: false },
    });
  }
  return _db;
}

/** 'Thu Aug 27 2026 18:03:56 GMT+0000 (...)' → 'YYYY-MM-DD' no fuso de SP. */
function dataSP(raw: unknown): string {
  const limpo = String(raw ?? '').replace(/\s*\(.*\)\s*$/, '');
  const d = new Date(limpo);
  const base = Number.isNaN(d.getTime()) ? new Date() : d;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(base);
}

/** Aceita número (735) ou texto ('R$ 1.234,56' / '1234.56') → número. */
function num(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  // tira moeda/espaços; se tiver vírgula decimal (pt-BR), remove pontos de milhar
  const limpo = v.replace(/[^\d,.-]/g, '');
  const norm = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
}

/** Primeiro valor não-vazio entre as chaves informadas. */
function pick(obj: Record<string, unknown>, ...chaves: string[]): unknown {
  for (const k of chaves) {
    const v = obj[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

/** Texto limpo, ou undefined se vazio. */
function txt(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  return s ? s : undefined;
}

// ── Região da entrega: SÓ estado (UF) e cidade ──

const UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);
const UF_POR_NOME: Record<string, string> = {
  ACRE: 'AC', ALAGOAS: 'AL', AMAPA: 'AP', AMAZONAS: 'AM', BAHIA: 'BA', CEARA: 'CE',
  'DISTRITO FEDERAL': 'DF', 'ESPIRITO SANTO': 'ES', GOIAS: 'GO', MARANHAO: 'MA',
  'MATO GROSSO': 'MT', 'MATO GROSSO DO SUL': 'MS', 'MINAS GERAIS': 'MG', PARA: 'PA',
  PARAIBA: 'PB', PARANA: 'PR', PERNAMBUCO: 'PE', PIAUI: 'PI', 'RIO DE JANEIRO': 'RJ',
  'RIO GRANDE DO NORTE': 'RN', 'RIO GRANDE DO SUL': 'RS', RONDONIA: 'RO', RORAIMA: 'RR',
  'SANTA CATARINA': 'SC', 'SAO PAULO': 'SP', SERGIPE: 'SE', TOCANTINS: 'TO',
};

/** "sp", "São Paulo" → "SP". Qualquer outra coisa → undefined. */
export function normalizarUf(v: unknown): string | undefined {
  const s = String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase();
  if (UFS.has(s)) return s;
  return UF_POR_NOME[s];
}

/** "SÃO JOSÉ DOS CAMPOS" → "São José Dos Campos". */
function nomeDeCidade(v: unknown): string | undefined {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!s || /\d/.test(s)) return undefined;
  return s
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, l: string) => sep + l.toUpperCase())
    .replace(/ (Da|De|Do|Das|Dos|E)(?= )/g, (m) => m.toLowerCase()); // "Rio de Janeiro"
}

const CHAVES_UF = ['state', 'uf', 'estado', 'state_code', 'province'];
const CHAVES_CIDADE = ['city', 'cidade', 'municipio', 'município', 'city_name'];

/**
 * Estado e cidade da entrega, onde quer que o BlueSales ponha o endereço
 * (cliente, envio…): o primeiro bloco que tiver um estado VÁLIDO. Nada
 * mais do endereço é lido — e o log continua sem o bloco inteiro.
 */
export function regiaoDoPayload(body: unknown): { uf?: string; cidade?: string } {
  const fila: { o: unknown; nivel: number }[] = [{ o: body, nivel: 0 }];
  while (fila.length) {
    const { o, nivel } = fila.shift()!;
    if (!o || typeof o !== 'object' || Array.isArray(o) || nivel > 4) continue;
    const obj = o as Record<string, unknown>;
    const chaves = new Map(Object.keys(obj).map((k) => [k.toLowerCase(), k]));
    const achar = (lista: string[]) => lista.map((k) => chaves.get(k)).find((k) => k && obj[k] != null && obj[k] !== '');
    const kUf = achar(CHAVES_UF);
    const uf = kUf ? normalizarUf(obj[kUf]) : undefined;
    if (uf) {
      const kCidade = achar(CHAVES_CIDADE);
      return { uf, cidade: kCidade ? nomeDeCidade(obj[kCidade]) : undefined };
    }
    for (const v of Object.values(obj)) if (v && typeof v === 'object') fila.push({ o: v, nivel: nivel + 1 });
  }
  return {};
}

// Blocos que são do cliente, não do pedido: saem inteiros do log.
const BLOCOS_PESSOAIS = new Set([
  'customer', 'cliente',
  'buyer', 'comprador',
  'recipient', 'destinatario', 'destinatário',
  'address', 'endereco', 'endereço',
  'billing', 'cobranca', 'cobrança',
]);

// Do bloco de envio o log só precisa do rastreio e do transporte. Tudo
// que não estiver aqui é descartado — allowlist, e não lista de proibidos,
// porque se o BlueSales passar a mandar endereço amanhã a lista de
// proibidos deixaria passar em silêncio.
const ENVIO_PERMITIDO = new Set([
  'tracking_code', 'codigo_de_rastreamento', 'código_de_rastreamento', 'tracking',
  'carrier', 'transportadora', 'service', 'servico', 'serviço',
  'status', 'shipped_at', 'delivered_at', 'estimated_delivery',
]);

/**
 * Remove os dados pessoais do cliente antes de guardar o log (LGPD).
 *
 * O nome vai para `bluesales_pedidos.cliente`, que é onde ele serve para
 * alguma coisa; CPF, e-mail, telefone e endereço não são guardados em
 * lugar nenhum.
 *
 * Quando algo é descartado do envio, ficam registrados os NOMES das
 * chaves (nunca o conteúdo) em `_descartado`: assim dá para perceber que
 * o BlueSales começou a mandar campo novo, sem guardar o valor dele.
 */
/** "address.city", "name"… — só os NOMES dos campos, nunca o conteúdo. */
function caminhosDeChaves(o: unknown, prefixo = '', nivel = 0): string[] {
  if (!o || typeof o !== 'object' || Array.isArray(o) || nivel > 3) return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    const caminho = prefixo ? `${prefixo}.${k}` : k;
    const filhos = caminhosDeChaves(v, caminho, nivel + 1);
    if (filhos.length) out.push(...filhos);
    else out.push(caminho);
  }
  return out.slice(0, 60);
}

export function semDadosPessoais(body: Record<string, unknown>): Record<string, unknown> {
  const limpo: Record<string, unknown> = {};
  // Dos blocos do cliente ficam só os NOMES dos campos: é assim que se
  // descobre se o BlueSales manda o endereço (estado/cidade do Mapa de
  // Frustração) sem guardar dado pessoal nenhum.
  const removidos: Record<string, string[]> = {};
  for (const [chave, valor] of Object.entries(body)) {
    if (BLOCOS_PESSOAIS.has(chave.toLowerCase())) {
      removidos[chave] = caminhosDeChaves(valor);
      continue;
    }
    limpo[chave] = valor;
  }
  if (Object.keys(removidos).length) limpo._removidos = removidos;
  // Se veio estado, fica a UF (sem cidade) — confirma que o mapa se alimenta sozinho.
  limpo._regiao = regiaoDoPayload(body).uf ?? 'ausente';

  const envio = limpo.shipping ?? limpo.envio;
  if (envio && typeof envio === 'object' && !Array.isArray(envio)) {
    const mantido: Record<string, unknown> = {};
    const descartado: string[] = [];
    for (const [chave, valor] of Object.entries(envio as Record<string, unknown>)) {
      if (ENVIO_PERMITIDO.has(chave.toLowerCase())) mantido[chave] = valor;
      else descartado.push(chave);
    }
    if (descartado.length) mantido._descartado = descartado;
    if ('shipping' in limpo) limpo.shipping = mantido;
    else limpo.envio = mantido;
  }

  return limpo;
}

/**
 * Traduz o payload do BlueSales para a linha de `bluesales_pedidos`.
 * O BlueSales manda as chaves em INGLÊS (order/payment/product/seller/
 * shipping); aceitamos também os nomes em português por segurança.
 * Retorna null quando o evento não traz o id do pedido.
 *
 * Só inclui os campos que vierem preenchidos: eventos de mudança de status
 * às vezes chegam sem pagamento/produto, e sobrescrever apagaria o que já
 * está salvo.
 */
/** Etapas de antes do pagamento (logística e cobrança). */
const ANTES_DO_PAGAMENTO = /cadastr|confirm|coleta|enviad|saiu|transit|rota|retir|correio|entregue|cobrad/;

/**
 * Um aviso com esta etapa faria um pedido PAGO voltar atrás? Avisos de
 * entrega chegam atrasados (20/10/2026: "entregues" 25 min depois do
 * ORDER_PAID do #2913) e não podem tirar o pago. Frustração (devolução,
 * cancelamento…) depois do pago continua passando.
 */
export function voltariaDoPago(statusAtual: unknown, statusNovo: unknown): boolean {
  const atual = String(statusAtual ?? '').trim().toLowerCase();
  const novo = String(statusNovo ?? '').trim().toLowerCase();
  return /^pagos?$/.test(atual) && !/^pagos?$/.test(novo) && ANTES_DO_PAGAMENTO.test(novo);
}

const ehCriacao = (body: Record<string, unknown>) => String(body.event ?? '').toUpperCase() === 'ORDER_CREATE';

/** Etapas em que o pedido AINDA NÃO SAIU: troca de plano e desconto do
 *  vendedor ainda mudam a venda. */
const AINDA_NAO_SAIU = /cadastr|confirm|coleta|analise|agendad|aguard.*pag|futur/;

/**
 * O aviso pode mudar o valor AGENDADO de um pedido que já está gravado? Só
 * enquanto o pedido ainda não saiu (cadastrado, confirmado, aguardando
 * coleta…). Depois de enviado, entregue, em cobrança ou pago, desconto não
 * muda a venda — o card "Vendas" do BlueSales segue com o valor de antes:
 * 23/11/2026, #4180 (07/11) com R$ 35 de desconto na cobrança e #3858 (02/11)
 * pago com R$ 135 de desconto contam R$ 735 lá, e aqui tinham baixado para
 * 700 e 600 com avisos que chegaram depois. O ORDER_PAID já não mexia
 * (15/11, #3992); os avisos depois dele mexiam. Troca de plano antes de sair
 * continua valendo (02/11: 735 → 435).
 */
export function mantemAgendado(
  atual: { status?: unknown; valor_agendado?: unknown; enviado_em?: unknown; entregue_em?: unknown } | null,
): boolean {
  if (!atual || atual.valor_agendado == null) return false;
  if (atual.enviado_em || atual.entregue_em) return true;
  const etapa = String(atual.status ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
  return etapa !== '' && !AINDA_NAO_SAIU.test(etapa);
}

/** Preço cheio do plano que o aviso traz (payment.gross_amount), ou null se
 *  o aviso não traz — o `amount` sozinho não serve: pode ter desconto. */
export function brutoDoAviso(body: Record<string, unknown>): number | null {
  const pagamento = (body.payment ?? body.pagamento ?? {}) as Record<string, unknown>;
  const b = num(pick(pagamento, 'gross_amount', 'valor_bruto'));
  return b > 0 ? b : null;
}

/**
 * Que valor AGENDADO gravar com este aviso; undefined = não mexer no gravado.
 * - Pedido sem agendado gravado: o valor do aviso (menos o pagamento, que
 *   nunca grava agendado — 15/11, #3992).
 * - Pedido que ainda não saiu: segue o valor do aviso (troca de plano,
 *   desconto do vendedor).
 * - Já saiu, ou é o pagamento: desconto não muda a venda (mantemAgendado).
 *   Mas TROCA PARA PLANO MAIS BARATO muda: a venda não vale mais que o preço
 *   cheio do plano. Sem aviso próprio de troca de plano, ela pode chegar só
 *   no pagamento (cliente paga antes de sair) ou depois de um aviso de envio
 *   sem valor; o gross_amount separa os casos — desconto não mexe nele
 *   (#4180, #3858 e #3992 seguiram com o cheio), troca de plano sim.
 */
export function agendadoParaGravar(
  evento: string,
  valorDoAviso: number,
  brutoAviso: number | null,
  atual: Parameters<typeof mantemAgendado>[0],
): number | undefined {
  const pagamento = evento.toUpperCase() === 'ORDER_PAID';
  const guardado = atual?.valor_agendado != null ? num(atual.valor_agendado) : null;
  if (guardado == null) return pagamento || !(valorDoAviso > 0) ? undefined : valorDoAviso;
  if (!pagamento && !mantemAgendado(atual) && valorDoAviso > 0) return valorDoAviso;
  if (brutoAviso != null && brutoAviso < guardado) return brutoAviso;
  return undefined;
}

/**
 * Dia em que a venda conta. É o do cadastro (order.created_at), MENOS quando
 * o BlueSales só confirma o pedido depois: o "pedido criado" (ORDER_CREATE)
 * chega com occurred_at horas ou dias depois do created_at, e o "Vendas" dele
 * conta a venda no dia da CONFIRMAÇÃO (14/11/2026: #4605 cadastrado 12/11
 * 14:56, confirmado 14/11 12:08, contado em 14/11 — o único de 849 em 60
 * dias). A folga de 1 h evita mudar o dia de um aviso que sai segundos depois
 * da meia-noite.
 */
export function dataDaVenda(body: Record<string, unknown>): string | undefined {
  const order = (body.order ?? body.pedido ?? {}) as Record<string, unknown>;
  if (!order.created_at) return undefined;
  const cadastro = dataSP(order.created_at);
  if (!ehCriacao(body) || !body.occurred_at) return cadastro;
  const tCadastro = new Date(String(order.created_at).replace(/\s*\(.*\)\s*$/, '')).getTime();
  const tConfirmacao = new Date(String(body.occurred_at)).getTime();
  if (!Number.isFinite(tCadastro) || !Number.isFinite(tConfirmacao)) return cadastro;
  return tConfirmacao - tCadastro > 3_600_000 ? dataSP(body.occurred_at) : cadastro;
}

/** O aviso pode mudar o dia da venda de um pedido que já tem dia? Só o
 *  "pedido criado": os outros trazem o created_at do cadastro e desfariam a
 *  confirmação. */
export function mudaDataDaVenda(body: Record<string, unknown>, dataAtual: unknown): boolean {
  return !dataAtual || ehCriacao(body);
}

export function mapearPedido(
  body: Record<string, unknown>,
  userId: string,
): Record<string, unknown> | null {
  const order = (body.order ?? body.pedido ?? {}) as Record<string, unknown>;
  const produto = (body.product ?? body.produto ?? {}) as Record<string, unknown>;
  const pagamento = (body.payment ?? body.pagamento ?? {}) as Record<string, unknown>;
  const envio = (body.shipping ?? body.envio ?? {}) as Record<string, unknown>;
  const vendedor = (body.seller ?? body.vendedor ?? {}) as Record<string, unknown>;

  if (!order.id) return null;

  const pedido: Record<string, unknown> = {
    id: String(order.id),
    user_id: userId,
    status: order.status ?? null,
    atualizado_em: new Date().toISOString(),
  };
  // ORDER_PAID é pagamento, qualquer que seja a etapa que venha junto: quando
  // a cliente paga na entrega, o BlueSales manda o aviso ainda com a etapa
  // "saiu_para_entrega" e nunca manda "pagos" depois (20/10/2026, #2913).
  if (String(body.event ?? '').toUpperCase() === 'ORDER_PAID') pedido.status = 'pagos';
  if (order.internal_id != null) pedido.internal_id = order.internal_id;
  const dia = dataDaVenda(body);
  if (dia) pedido.data = dia;

  // valor = líquido (cobrado); valor_bruto = cheio (antes do desconto)
  const v = num(pick(pagamento, 'amount', 'valor', 'value') ?? pick(produto, 'price', 'preço', 'preco'));
  if (v > 0) pedido.valor = v;
  // Agendado = o valor ATUAL do pedido (valor − desconto), como o "Vendas" do
  // BlueSales desde meados de out/2026: trocou o plano (6 → 3 meses) ou deu
  // desconto, o agendado acompanha. Antes ficava congelado no 1º aviso
  // (0008) e em 02/11/2026 sobrou R$ 300 aqui (735 → 435). MENOS no
  // pagamento: desconto dado na hora de pagar baixa o recebido, não a venda
  // (15/11/2026: #3992 pago com R$ 35 de desconto, o card de 04/11 segue com
  // R$ 435).
  if (v > 0 && String(body.event ?? '').toUpperCase() !== 'ORDER_PAID') pedido.valor_agendado = v;
  // "afterpay" ou "antecipado": antecipado pago não entra no agendado.
  const tipoVenda = txt(pick(order, 'type_sales', 'tipo_venda'));
  if (tipoVenda) pedido.tipo_venda = tipoVenda;
  const vb = num(
    pick(pagamento, 'gross_amount', 'valor_bruto', 'amount', 'valor') ?? pick(produto, 'price', 'preço', 'preco'),
  );
  if (vb > 0) pedido.valor_bruto = vb;

  const nome = txt(pick(produto, 'name', 'nome'));
  if (nome) pedido.produto_nome = nome;
  const plano = txt(pick(produto, 'plan', 'plano'));
  if (plano) pedido.produto_plano = plano;
  const codPlano = txt(pick(produto, 'plan_code', 'código_do_plano', 'codigo_do_plano'));
  if (codPlano) pedido.codigo_plano = codPlano;
  const metodo = txt(pick(pagamento, 'method', 'método', 'metodo', 'label'));
  if (metodo) pedido.metodo_pagamento = metodo;

  // Taxa de plataforma deste pagamento, se o BlueSales mandar. Só chaves
  // que significam taxa sem ambiguidade — 'tax'/'imposto' ficam de fora
  // de propósito, para não injetar um valor errado no P&L. Sem isso o dia
  // cai no total lançado na tela Taxas.
  const taxaBruta = pick(
    pagamento,
    'platform_fee',
    'gateway_fee',
    'fee',
    'fees',
    'taxa_plataforma',
    'taxa_da_plataforma',
    'taxa',
  );
  if (taxaBruta !== undefined) {
    const t = num(taxaBruta);
    if (t >= 0) pedido.taxa_plataforma = t;
  }
  const vend = txt(pick(vendedor, 'name', 'nome'));
  if (vend) pedido.vendedor = vend;

  // SÓ o nome do cliente — é o que permite conferir a venda contra o
  // BlueSales e saber qual excluir. CPF, e-mail, telefone e endereço
  // continuam fora do banco (e o log inteiro segue sem o bloco).
  //
  // Procura em três lugares porque não está confirmado onde o BlueSales
  // põe o nome: o log guardado já vem sem o bloco `customer`, então não
  // dá para conferir olhando o histórico. O primeiro que vier, vale.
  const comprador = (body.customer ?? body.cliente ?? {}) as Record<string, unknown>;
  const nomeCliente =
    txt(pick(comprador, 'name', 'nome', 'full_name', 'nome_completo')) ??
    txt(pick(order, 'customer_name', 'client_name', 'nome_do_cliente')) ??
    txt(pick(envio, 'recipient', 'recipient_name', 'name', 'nome', 'destinatario'));
  if (nomeCliente) pedido.cliente = nomeCliente;
  const rastreio = txt(pick(envio, 'tracking_code', 'código_de_rastreamento', 'codigo_de_rastreamento'));
  if (rastreio) pedido.rastreamento = rastreio;

  // Do endereço, só estado e cidade (Mapa de Frustração, migração 0021).
  const regiao = regiaoDoPayload(body);
  if (regiao.uf) pedido.uf = regiao.uf;
  if (regiao.cidade) pedido.cidade = regiao.cidade;

  return pedido;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  // Validação do token (se configurado)
  const token = process.env.BLUESALES_WEBHOOK_TOKEN;
  if (token) {
    const auth = String(req.headers['authorization'] ?? '');
    const enviado = auth.replace(/^Bearer\s+/i, '').trim();
    if (enviado !== token) {
      return res.status(401).json({ error: 'Não autorizado' });
    }
  }

  const userId = process.env.DASHBOARD_USER_ID;
  if (!userId) {
    return res.status(500).json({ error: 'DASHBOARD_USER_ID não configurado' });
  }

  const body = (typeof req.body === 'string' ? safeParse(req.body) : req.body) ?? {};

  // Log bruto SEM dados pessoais do cliente (LGPD): nome, e-mail, telefone,
  // CPF e endereço nunca são guardados. Guardamos o id para anotar depois
  // o que aconteceu com a notificação deste evento.
  let logId: string | null = null;
  try {
    const { data } = await supabase()
      .from('webhook_logs')
      .insert({
        user_id: userId,
        evento: body.event ?? null,
        payload: semDadosPessoais(body as Record<string, unknown>),
        processado: false,
      })
      .select('id')
      .single();
    logId = (data?.id as string) ?? null;
  } catch {
    logId = null; // o log é diagnóstico; nunca pode derrubar o pedido
  }

  const anotar = async (patch: Record<string, unknown>) => {
    if (!logId) return;
    await supabase()
      .from('webhook_logs')
      .update(patch)
      .eq('id', logId)
      .then(() => undefined, () => undefined);
  };

  const pedido = mapearPedido(body as Record<string, unknown>, userId);
  // A planilha de pagamentos diz de quem é a venda quando ela discorda do
  // BlueSales (VENDEDOR_PELA_PLANILHA): o aviso não desfaz a correção.
  if (pedido && typeof pedido.vendedor === 'string') {
    try {
      const { vendedorDoPedido } = await import('./lib-custos.js');
      pedido.vendedor = vendedorDoPedido(String(pedido.id), pedido.vendedor as string) ?? pedido.vendedor;
    } catch {
      // sem a lista, grava o do BlueSales
    }
  }
  if (!pedido) {
    await anotar({ push: 'ignorado: evento sem order.id' });
    return res.status(200).json({ ok: true, ignorado: 'sem order.id' });
  }

  // CPF e WhatsApp viram código (nunca o dado em si): é o que reconhece a
  // mesma cliente em outro pedido — duplicado, roubo, frustração.
  const chaveCliente = process.env.CLIENTE_HASH_KEY;
  let libCliente: typeof import('./lib-cliente.js') | null = null;
  if (chaveCliente) {
    try {
      libCliente = await import('./lib-cliente.js');
      Object.assign(pedido, libCliente.codigosDoPayload(chaveCliente, body as Record<string, unknown>));
    } catch {
      libCliente = null; // sem o código o pedido grava igual — só fica sem alerta
    }
  }

  // Pago não volta atrás: aviso de entrega atrasado mantém o resto (rastreio,
  // valor…), mas não a etapa. E o dia da venda só muda no "pedido criado"
  // (ver dataDaVenda).
  let { data: atual, error: erroAtual } = await supabase()
    .from('bluesales_pedidos')
    .select('status,data,tipo_venda,valor_agendado,enviado_em,entregue_em')
    .eq('user_id', userId)
    .eq('id', pedido.id as string)
    .maybeSingle();
  if (erroAtual && /tipo_venda/.test(erroAtual.message)) {
    // Migração 0032 ainda não rodada.
    ({ data: atual } = await supabase()
      .from('bluesales_pedidos')
      .select('status,data,valor_agendado,enviado_em,entregue_em')
      .eq('user_id', userId)
      .eq('id', pedido.id as string)
      .maybeSingle());
  }
  if (atual && pedido.status != null && voltariaDoPago(atual.status, pedido.status)) delete pedido.status;
  // Mantém o dia que já está gravado — REPETIDO no upsert, nunca omitido: o
  // Postgres confere o NOT NULL da linha proposta antes de cair no update, e
  // sem `data` todo aviso de pedido existente falhava (14/11 16:42 a 15/11:
  // 41 avisos perdidos, 5 deles pagamentos).
  if (atual && !mudaDataDaVenda(body as Record<string, unknown>, atual.data)) pedido.data = atual.data;
  // O tipo de venda é o de quando o pedido NASCEU: o BlueSales vira para
  // "antecipado" quem paga antes da entrega (#4481), mas o card só tira o que
  // já nasce antecipado (#4190) — 15/11/2026.
  if (atual && (atual as { tipo_venda?: unknown }).tipo_venda) delete pedido.tipo_venda;
  // Pedido que já saiu: desconto da cobrança/pagamento não muda a venda; troca
  // para plano mais barato muda (agendadoParaGravar).
  const agendado = agendadoParaGravar(
    String((body as Record<string, unknown>).event ?? ''),
    num(pedido.valor),
    brutoDoAviso(body as Record<string, unknown>),
    atual,
  );
  if (agendado === undefined) delete pedido.valor_agendado;
  else pedido.valor_agendado = agendado;

  let { error } = await supabase()
    .from('bluesales_pedidos')
    .upsert(pedido, { onConflict: 'user_id,id' });
  if (error && /\b(uf|cidade|cpf_hash|tel_hash|tipo_venda)\b/.test(error.message)) {
    // Migração 0021/0022/0032 ainda não rodada: grava o pedido sem esses campos.
    const { uf: _uf, cidade: _cidade, cpf_hash: _cpf, tel_hash: _tel, tipo_venda: _tipo, ...basico } = pedido;
    ({ error } = await supabase().from('bluesales_pedidos').upsert(basico, { onConflict: 'user_id,id' }));
  }

  // Conferência AUTOMÁTICA: a cliente deste pedido (ainda em aberto) já
  // passou por aqui? Os outros pedidos com o mesmo código dizem se é roubo,
  // frustração, duplicado ou mesmo WhatsApp. O alerta é GRAVADO em
  // alertas_clientes (aparece na Demonstração de Resultados); no pedido
  // novo, vai também no aviso do celular.
  let alerta: { nivel: string; texto: string } | null = null;
  if (libCliente && libCliente.statusEmAberto(pedido.status)) {
    try {
      let cpf = pedido.cpf_hash as string | undefined;
      let tel = pedido.tel_hash as string | undefined;
      if (!cpf && !tel) {
        // Evento sem o bloco do cliente: vale o código já gravado.
        const { data: salvo } = await supabase()
          .from('bluesales_pedidos')
          .select('cpf_hash,tel_hash')
          .eq('user_id', userId)
          .eq('id', pedido.id as string)
          .maybeSingle();
        cpf = salvo?.cpf_hash ?? undefined;
        tel = salvo?.tel_hash ?? undefined;
      }
      if (cpf || tel) {
        const filtros = [cpf && `cpf_hash.eq.${cpf}`, tel && `tel_hash.eq.${tel}`].filter(Boolean).join(',');
        const { data: outros } = await supabase()
          .from('bluesales_pedidos')
          .select('internal_id,status,data,cpf_hash')
          .eq('user_id', userId)
          .neq('id', pedido.id as string)
          .is('removido_em', null)
          .or(filtros)
          .order('data', { ascending: false })
          .limit(20);
        // Mesmo WhatsApp com CPF diferente: pode ser outra pessoa no mesmo celular.
        const ligados = (outros ?? []).map((o) => ({ ...o, outroCpf: Boolean(cpf && o.cpf_hash && o.cpf_hash !== cpf) }));
        const nivel = libCliente.nivelDoAlerta(ligados);
        if (nivel && nivel !== 'recompra') {
          await supabase().rpc('registrar_alerta_cliente', {
            conta: userId,
            pedido: pedido.id,
            numero: pedido.internal_id ?? null,
            nivel_novo: nivel,
            por_onde: ligados.some((o) => cpf && o.cpf_hash === cpf) ? 'cpf' : 'telefone',
            outros_pedidos: ligados.map((o) => ({ numero: o.internal_id, status: o.status, data: o.data, outro_cpf: o.outroCpf })),
            texto_alerta: libCliente.textoDoAlerta(nivel, ligados),
          });
        }
        if (nivel && body.event === 'ORDER_CREATE') alerta = { nivel, texto: libCliente.textoDoAlerta(nivel, ligados) };
      }
    } catch {
      alerta = null; // a conferência nunca derruba o pedido nem o aviso
    }
  }

  // A notificação NÃO depende da gravação ter dado certo: são coisas
  // independentes, e você precisa saber da venda mesmo que o banco falhe.
  // Antes um erro de banco retornava aqui e o celular nunca tocava.
  const push = await notificar(body as Record<string, unknown>, pedido, userId, alerta);
  await anotar({ processado: !error, push: alerta ? `${push} · alerta ${alerta.nivel}` : push });

  if (error) {
    return res.status(500).json({ error: error.message, push });
  }
  return res.status(200).json({ ok: true, id: pedido.id, status: pedido.status, push });
}

/**
 * Manda o aviso e devolve um resumo curto do que aconteceu — é ele que
 * vai para `webhook_logs.push`.
 *
 * O envio é feito AQUI, e não via lib-push: os dois endpoints que
 * comprovadamente entregam (push-test e resumo-dia) mandam inline, e este
 * era o único que delegava — e o único que nunca entregou. Esta
 * hospedagem já derrubou funções por causa de módulo local duas vezes.
 * Só o texto do aviso vem de lá, com cópia local caso o import falhe.
 */
async function notificar(
  body: Record<string, unknown>,
  pedido: Record<string, unknown>,
  userId: string,
  alerta: { nivel: string; texto: string } | null = null,
): Promise<string> {
  try {
    const publica = process.env.VAPID_PUBLIC_KEY;
    const privada = process.env.VAPID_PRIVATE_KEY;
    if (!publica || !privada) return 'chaves VAPID não configuradas';

    const evento = String(body.event ?? '');
    const status = String(pedido.status ?? '');
    const vendedor = (pedido.vendedor as string) ?? null;
    const valor = Number(pedido.valor ?? pedido.valor_agendado ?? 0);
    const nomeCliente = (pedido.cliente as string) ?? null;

    const base = await montarAviso(evento, status, vendedor, valor, nomeCliente);
    if (!base) return `sem aviso para ${evento || 'evento sem nome'} (${status})`;
    // Cliente com roubo, frustração ou pedido em aberto: o alerta vem primeiro.
    const grave = alerta && alerta.nivel !== 'recompra';
    const aviso = alerta
      ? { ...base, titulo: grave ? `⚠️ ${base.titulo}` : base.titulo, corpo: `${alerta.texto}\n${base.corpo}` }
      : base;

    const db = supabase();
    const { data, error } = await db
      .from('push_subscriptions')
      .select('endpoint,p256dh,auth')
      .eq('user_id', userId);
    if (error) return 'banco: ' + error.message;
    if (!data?.length) return 'nenhum aparelho inscrito';

    const mod = await import('web-push');
    const webpush = ((mod as unknown as { default?: unknown }).default ?? mod) as {
      setVapidDetails: (s: string, pub: string, priv: string) => void;
      sendNotification: (sub: unknown, payload: string) => Promise<unknown>;
    };
    webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:contato@ajalpha.com', publica, privada);

    const carga = JSON.stringify({ ...aviso, url: '/' });
    let enviados = 0;
    const falhas: string[] = [];
    for (const s of data) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
          carga,
        );
        enviados++;
      } catch (e) {
        const err = e as { statusCode?: number; body?: string };
        falhas.push(`${err.statusCode ?? '?'}: ${String(err.body ?? e).slice(0, 100)}`);
        // 404/410 = o aparelho desinstalou o app ou revogou a permissão.
        if (err.statusCode === 404 || err.statusCode === 410) {
          await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint as string);
        }
      }
    }
    const resumo = `enviados ${enviados}/${data.length}`;
    return falhas.length ? `${resumo} | ${falhas.join(' | ')}` : resumo;
  } catch (e) {
    return 'erro: ' + (e instanceof Error ? `${e.message}` : String(e));
  }
}

/** Texto do aviso. Vem de lib-push; se o import falhar, usa a cópia local
 *  em vez de deixar a venda passar sem avisar. */
async function montarAviso(
  evento: string,
  status: string,
  vendedor: string | null,
  valor: number,
  cliente: string | null,
): Promise<{ titulo: string; corpo: string; tag?: string } | null> {
  try {
    const { avisoDoEvento } = await import('./lib-push.js');
    return avisoDoEvento(evento, status, vendedor, valor, cliente);
  } catch {
    const brl = valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const nome = (vendedor ?? '').trim() || 'Sem atendente';
    const st = (status ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (st === 'pagos' || st === 'pago') {
      return { titulo: `💰 Pagamento aprovado · ${brl}`, corpo: (cliente ?? '').trim() || `${nome} recebeu o pagamento.`, tag: 'pago' };
    }
    if (evento === 'ORDER_CREATE') {
      return { titulo: `🗓️ Novo agendamento · ${brl}`, corpo: `${nome} acabou de agendar um pedido.`, tag: 'agendado' };
    }
    return null;
  }
}

function safeParse(s: string): Record<string, unknown> | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

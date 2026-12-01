// ─────────────────────────────────────────────────────────────
// Backend Supabase. RLS garante que cada query só vê os dados do
// usuário logado. Atendentes e plataformas saem dos pedidos reais.
// ─────────────────────────────────────────────────────────────

import type { SupabaseClient } from '@supabase/supabase-js';
import type { AfterpayDaily, CategoriaCusto, CustoVariavel, Pedido } from '@/types';
import type { Dataset } from '@/data/db';
import { SEED_CATEGORIAS } from '@/data/seed';
import { type Backend, ETAPA_SEM_PAGAMENTO, type RegiaoPedido } from '@/data/backend';
import type { MetaMensal } from '@/lib/metasLucro';
import { vendedorDoPedido } from '@/lib/custosConfig';

const N = (v: unknown) => Number(v ?? 0);

/** O Supabase devolve no máximo 1000 linhas por chamada e corta o resto
 *  CALADO — os pedidos mais antigos sumiam da conta (15/11/2026). */
const PAGINA = 1000;

/** Todas as linhas de uma consulta, de página em página. A consulta precisa
 *  de ordem estável (com desempate) para nenhuma linha pular de página. */
export async function todasAsLinhas<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const tudo: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await pagina(de, de + PAGINA - 1);
    if (error) return { data: tudo, error };
    tudo.push(...(data ?? []));
    if (!data || data.length < PAGINA) return { data: tudo, error: null };
  }
}

/** Linha de bluesales_pedidos → Pedido. Usada também pelo Painel do Vendedor. */
export function pedidoDaLinha(r: Record<string, unknown>): Pedido {
  const S = (v: unknown) => (v == null ? null : String(v));
  return {
    id: String(r.id),
    internal_id: r.internal_id != null ? N(r.internal_id) : null,
    status: S(r.status),
    data: String(r.data),
    data_aprovacao: S(r.data_aprovacao),
    valor: N(r.valor),
    valor_bruto: r.valor_bruto != null ? N(r.valor_bruto) : null,
    valor_agendado: r.valor_agendado != null ? N(r.valor_agendado) : null,
    perda_real: r.perda_real != null ? N(r.perda_real) : null,
    taxa_plataforma: r.taxa_plataforma != null ? N(r.taxa_plataforma) : null,
    cliente: S(r.cliente),
    removido_em: S(r.removido_em),
    produto_nome: S(r.produto_nome),
    produto_plano: S(r.produto_plano),
    codigo_plano: S(r.codigo_plano),
    metodo_pagamento: S(r.metodo_pagamento),
    // O vendedor da planilha manda quando ela diz outro (ver VENDEDOR_PELA_PLANILHA).
    vendedor: vendedorDoPedido(String(r.id), S(r.vendedor)),
    rastreamento: S(r.rastreamento),
    passou_correios: r.passou_correios === true,
    entregue_em: S(r.entregue_em),
    enviado_em: S(r.enviado_em),
    frustrado_em: S(r.frustrado_em),
    valor_manual: r.valor_manual === true,
    parcelas: Array.isArray(r.parcelas)
      ? (r.parcelas as { data?: unknown; valor?: unknown }[])
          .filter((x) => x && x.data && N(x.valor) > 0)
          .map((x) => ({ data: String(x.data).slice(0, 10), valor: N(x.valor) }))
      : null,
    tipo_venda: S(r.tipo_venda),
    uf: S(r.uf),
    cidade: S(r.cidade),
    cpf_hash: S(r.cpf_hash),
    tel_hash: S(r.tel_hash),
  };
}

function mapDaily(r: Record<string, unknown>): AfterpayDaily {
  return {
    data: String(r.data),
    receita_aprovada: N(r.receita_aprovada),
    qtd_pagamentos: N(r.qtd_pagamentos),
    taxas_plataforma: N(r.taxas_plataforma),
    taxa_conferida: Boolean(r.taxa_conferida),
    custo_produtos: N(r.custo_produtos),
    frete: N(r.frete),
    comissoes_vendedor: N(r.comissoes_vendedor),
    comissoes_cobranca: N(r.comissoes_cobranca),
    investimento_ads: N(r.investimento_ads),
    taxas_investimento: N(r.taxas_investimento),
    leads: N(r.leads),
    valor_frustrado: N(r.valor_frustrado),
    qtd_frustrados: N(r.qtd_frustrados),
    valor_agendado: N(r.valor_agendado),
    qtd_agendados: N(r.qtd_agendados),
    // Só com a migração 0018: sem a coluna, a chave fica de fora e nada
    // tenta gravá-la de volta.
    ...('ads_origem' in r
      ? {
          ads_origem: (r.ads_origem as string | null) ?? null,
          ads_detalhe: (r.ads_detalhe as AfterpayDaily['ads_detalhe']) ?? null,
          ads_sincronizado_em: (r.ads_sincronizado_em as string | null) ?? null,
        }
      : {}),
  };
}

export class SupabaseBackend implements Backend {
  private db: SupabaseClient;
  private userId: string;

  constructor(db: SupabaseClient, userId: string) {
    this.db = db;
    this.userId = userId;
  }

  async load(): Promise<Dataset> {
    const [cats, custos, dailies, pedidos] = await Promise.all([
      // Sempre filtrado pela conta: um sócio também enxerga as linhas do
      // próprio login (ex.: categorias-padrão), que não são desta dashboard.
      this.db.from('categorias_custo').select('*').eq('user_id', this.userId).order('ordem'),
      todasAsLinhas((de, ate) =>
        this.db.from('custos_variaveis').select('*').eq('user_id', this.userId).order('data', { ascending: false }).order('id').range(de, ate),
      ),
      todasAsLinhas((de, ate) =>
        this.db.from('afterpay_daily').select('*').eq('user_id', this.userId).order('data').range(de, ate),
      ),
      todasAsLinhas((de, ate) =>
        this.db.from('bluesales_pedidos').select('*').eq('user_id', this.userId).order('data', { ascending: false }).order('id').range(de, ate),
      ),
    ]);
    if (cats.error) throw cats.error;
    if (custos.error) throw custos.error;
    if (dailies.error) throw dailies.error;
    // Tolerante: se a tabela de pedidos ainda não foi criada (migration
    // 0002 não rodada), segue com pedidos vazios em vez de quebrar o app.
    if (pedidos.error) console.warn('bluesales_pedidos indisponível:', pedidos.error.message);
    // A planilha diz de quem é a venda (VENDEDOR_PELA_PLANILHA): grava no banco
    // também, para o login do próprio vendedor (Painel do Vendedor, que o banco
    // filtra pelo vendedor gravado) receber a venda. Sem pressa e sem travar a
    // tela: se não puder gravar (login de sócio sem permissão), segue igual.
    for (const r of pedidos.data ?? []) {
      const certo = vendedorDoPedido(String(r.id), r.vendedor == null ? null : String(r.vendedor));
      if (certo && certo !== r.vendedor) {
        void this.db
          .from('bluesales_pedidos')
          .update({ vendedor: certo })
          .eq('id', String(r.id))
          .eq('user_id', this.userId)
          .then(({ error }) => error && console.warn('vendedor da planilha não gravado:', error.message));
      }
    }

    let categorias: CategoriaCusto[] = (cats.data ?? []).map((r) => ({
      id: String(r.id),
      nome: String(r.nome),
      icone: r.icone ?? null,
      cor: r.cor ?? null,
      ativo: Boolean(r.ativo),
      ordem: N(r.ordem),
    }));

    // Primeiro acesso sem categorias (ex.: conta antiga num projeto já
    // existente, onde o gatilho do banco não rodou): semeia as 14.
    if (categorias.length === 0) {
      const novas: CategoriaCusto[] = SEED_CATEGORIAS.map((c) => ({ ...c, id: crypto.randomUUID() }));
      const { error } = await this.db
        .from('categorias_custo')
        .insert(novas.map((c) => ({ ...c, user_id: this.userId })));
      if (!error) categorias = novas;
    }
    const custosMap: CustoVariavel[] = (custos.data ?? []).map((r) => ({
      id: String(r.id),
      data: String(r.data),
      categoria_id: r.categoria_id ?? null,
      descricao: String(r.descricao),
      valor: N(r.valor),
      recorrencia: r.recorrencia === 'mensal' ? 'mensal' : 'unico',
      recorrencia_fim: r.recorrencia_fim ?? null,
      ratear_por_dias: Boolean(r.ratear_por_dias),
      observacao: r.observacao ?? null,
    }));
    const dailiesMap = (dailies.data ?? []).map(mapDaily);
    const ultimoSync =
      dailies.data && dailies.data.length
        ? (dailies.data[dailies.data.length - 1].sincronizado_em ?? null)
        : null;

    const pedidosMap = (pedidos.data ?? []).map(pedidoDaLinha);

    return {
      categorias,
      dailies: dailiesMap,
      custos: custosMap,
      atendentes: [],
      plataformas: [],
      pedidos: pedidosMap,
      ultimoSync,
    };
  }

  async addCusto(c: CustoVariavel) {
    const { error } = await this.db.from('custos_variaveis').insert({ ...c, user_id: this.userId });
    if (error) throw error;
  }
  async updateCusto(id: string, patch: Partial<CustoVariavel>) {
    const { error } = await this.db
      .from('custos_variaveis')
      .update({ ...patch, atualizado_em: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  }
  async deleteCusto(id: string) {
    const { error } = await this.db.from('custos_variaveis').delete().eq('id', id);
    if (error) throw error;
  }
  async importarCustos(cs: CustoVariavel[]) {
    const { error } = await this.db
      .from('custos_variaveis')
      .insert(cs.map((c) => ({ ...c, user_id: this.userId })));
    if (error) throw error;
  }
  async addCategoria(c: CategoriaCusto) {
    const { error } = await this.db.from('categorias_custo').insert({ ...c, user_id: this.userId });
    if (error) throw error;
  }
  async updateCategoria(id: string, patch: Partial<CategoriaCusto>) {
    const { error } = await this.db.from('categorias_custo').update(patch).eq('id', id);
    if (error) throw error;
  }
  async deleteCategoria(id: string) {
    // A FK é `on delete set null`: os custos lançados continuam existindo,
    // apenas ficam sem categoria.
    const { error } = await this.db.from('categorias_custo').delete().eq('id', id);
    if (error) throw error;
  }
  async definirPerdaPedido(id: string, perda: number | null) {
    const { error } = await this.db
      .from('bluesales_pedidos')
      .update({ perda_real: perda })
      .eq('id', id)
      .eq('user_id', this.userId);
    if (error) throw error;
  }
  async definirTaxaPedido(id: string, taxa: number | null) {
    const { error } = await this.db
      .from('bluesales_pedidos')
      .update({ taxa_plataforma: taxa })
      .eq('id', id)
      .eq('user_id', this.userId);
    if (error) throw error;
  }
  async removerPedido(id: string, removido: boolean) {
    // Marca em vez de apagar: preserva o histórico e deixa desfazer.
    const { error } = await this.db
      .from('bluesales_pedidos')
      .update({ removido_em: removido ? new Date().toISOString() : null })
      .eq('id', id)
      .eq('user_id', this.userId);
    if (error) throw error;
  }
  async corrigirPedido(id: string, patch: { status?: string; valor_agendado?: number }) {
    const { error } = await this.db.from('bluesales_pedidos').update(patch).eq('id', id).eq('user_id', this.userId);
    if (error) throw error;
  }
  async chegadaDosPedidos(ids: string[]) {
    const chegou: Record<string, string> = {};
    for (let i = 0; i < ids.length; i += 50) {
      const lote = ids.slice(i, i + 50);
      const { data, error } = await todasAsLinhas((de, ate) =>
        this.db
          .from('webhook_logs')
          .select('recebido_em, pedido:payload->order->>id')
          .eq('user_id', this.userId)
          .in('payload->order->>id', lote)
          .order('recebido_em')
          .order('id')
          .range(de, ate),
      );
      if (error) throw new Error(error.message);
      for (const r of data as { recebido_em: string; pedido: string | null }[]) {
        if (r.pedido && !chegou[r.pedido]) chegou[r.pedido] = r.recebido_em;
      }
    }
    return chegou;
  }
  async carregarMetaMensal(mes: string) {
    const { data, error } = await this.db
      .from('metas_mensais')
      .select('mes, premissas, faixas, resultado, updated_at')
      .eq('user_id', this.userId)
      .eq('mes', mes)
      .maybeSingle();
    if (error) throw error;
    return data
      ? {
          mes: String(data.mes),
          premissas: data.premissas as MetaMensal['premissas'],
          faixas: data.faixas as MetaMensal['faixas'],
          resultado: data.resultado as MetaMensal['resultado'],
          atualizado_em: String(data.updated_at),
        }
      : null;
  }
  async salvarMetaMensal(meta: MetaMensal) {
    const { error } = await this.db.from('metas_mensais').upsert(
      {
        user_id: this.userId,
        mes: meta.mes,
        premissas: meta.premissas,
        faixas: meta.faixas,
        resultado: meta.resultado,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,mes' },
    );
    if (error) throw error;
  }
  async definirValorPago(id: string, valor: number) {
    // Travado (valor_manual): o próximo aviso do BlueSales não volta o valor.
    const { error } = await this.db
      .from('bluesales_pedidos')
      .update({ valor, valor_manual: true })
      .eq('id', id)
      .eq('user_id', this.userId);
    if (error) throw error;
  }
  async desfazerPagamento(id: string) {
    // A etapa de antes: o último aviso do BlueSales que não era de pagamento.
    // (Se o BlueSales já desfez a baixa, o aviso dele chegou — o webhook não
    // tira pedido de "pago" sozinho — e é ele que vale.)
    const { data: avisos } = await this.db
      .from('webhook_logs')
      .select('payload')
      .eq('user_id', this.userId)
      .eq('payload->order->>id', id)
      .order('recebido_em', { ascending: false })
      .limit(50);
    let etapa = ETAPA_SEM_PAGAMENTO;
    for (const a of avisos ?? []) {
      const payload = (a.payload ?? {}) as { event?: unknown; order?: { status?: unknown } };
      const status = String(payload.order?.status ?? '').trim();
      if (status && !/^pagos?$/i.test(status) && String(payload.event ?? '').toUpperCase() !== 'ORDER_PAID') {
        etapa = status;
        break;
      }
    }
    const { error } = await this.db
      .from('bluesales_pedidos')
      .update({ status: etapa, data_aprovacao: null, parcelas: null })
      .eq('id', id)
      .eq('user_id', this.userId);
    if (error) throw error;
    return etapa;
  }
  async definirClientePedido(id: string, nome: string | null) {
    const { error } = await this.db
      .from('bluesales_pedidos')
      .update({ cliente: nome })
      .eq('id', id)
      .eq('user_id', this.userId);
    if (error) throw error;
  }
  async definirRegioes(itens: RegiaoPedido[]) {
    // De 500 em 500: um CSV de meses inteiros não estoura o tamanho da chamada.
    let achados = 0;
    for (let i = 0; i < itens.length; i += 500) {
      const { data, error } = await this.db.rpc('definir_regioes', { conta: this.userId, itens: itens.slice(i, i + 500) });
      if (error) {
        throw new Error(/definir_regioes|function/i.test(error.message) ? 'Rode a migração 0021 no Supabase primeiro.' : error.message);
      }
      achados += Number(data) || 0;
    }
    return achados;
  }
  async lancarDaily(d: AfterpayDaily) {
    const { error } = await this.db
      .from('afterpay_daily')
      .upsert({ ...d, user_id: this.userId, sincronizado_em: new Date().toISOString() }, { onConflict: 'user_id,data' });
    if (error) throw error;
  }
  async lancarDailies(arr: AfterpayDaily[]) {
    if (arr.length === 0) return;
    const agora = new Date().toISOString();
    const { error } = await this.db
      .from('afterpay_daily')
      .upsert(
        arr.map((d) => ({ ...d, user_id: this.userId, sincronizado_em: agora })),
        { onConflict: 'user_id,data' },
      );
    if (error) throw error;
  }
  async marcarSync() {
    // Sem tabela dedicada: o timestamp de sync fica no estado do cliente.
  }
}

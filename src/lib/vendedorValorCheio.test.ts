// O vendedor recebe o VALOR CHEIO da venda, nunca o juro do cartão, e a
// planilha de pagamentos aprovados diz de quem é a venda (Jonas, 01/12/2026).
import { describe, expect, it } from 'vitest';
import type { Pedido, Periodo } from '@/types';
import * as servidor from '../../api/lib-custos';
import { montarResumo } from '../../api/lib-resumo';
import { VENDEDOR_PELA_PLANILHA, vendedorDoPedido } from '@/lib/custosConfig';
import { agregarPedidos, pagamentosDoPedido, pagamentosDoVendedor } from '@/lib/pedidos';
import { calcularPnl } from '@/lib/pnl';
import { rankingVendedores } from '@/lib/ranking';
import { resumoDoVendedor } from '@/lib/vendedor';
import { pedidoDaLinha } from '@/data/supabaseBackend';

const NOV: Periodo = { inicio: '2026-11-01', fim: '2026-11-30' };

const ped = (over: Partial<Pedido> & { id: string }): Pedido => ({
  status: 'pagos',
  data: '2026-11-20',
  data_aprovacao: '2026-11-26',
  valor: 735,
  valor_agendado: 735,
  produto_plano: 'DERMAX PREMIUM - 6 POTE',
  vendedor: 'Lucas Magalhães',
  metodo_pagamento: 'cartao',
  ...over,
});

describe('o vendedor recebe o valor cheio, nunca o juro do cartão', () => {
  it('#5492: cartão de 735 cobrado R$ 773,66 com juros conta R$ 735 para o vendedor', () => {
    const p = ped({ id: 'BLV-5492', valor: 773.66 });
    expect(pagamentosDoPedido(p)[0].valor).toBe(773.66); // o que entrou (empresa)
    expect(pagamentosDoVendedor(p)[0].valor).toBe(735); // o do vendedor
  });

  it('pago com desconto conta o que entrou (#3877: 665 de 735); sem valor de venda, o pago', () => {
    expect(pagamentosDoVendedor(ped({ id: 'a', valor: 665 }))[0].valor).toBe(665);
    expect(pagamentosDoVendedor(ped({ id: 'b', valor: 780, valor_agendado: null, valor_bruto: null }))[0].valor).toBe(780);
    // Sem o agendado, o valor cheio do pedido (bruto) segura o juro.
    expect(pagamentosDoVendedor(ped({ id: 'c', valor: 780, valor_agendado: null, valor_bruto: 735 }))[0].valor).toBe(735);
  });

  it('pago em partes: as parcelas, na ordem, até completar o valor da venda', () => {
    const p = ped({
      id: 'partes',
      valor: 0,
      parcelas: [
        { data: '2026-11-10', valor: 400 },
        { data: '2026-11-20', valor: 380 }, // a 2ª veio com R$ 45 de juros
      ],
    });
    expect(pagamentosDoVendedor(p).map((x) => x.valor)).toEqual([400, 335]);
  });

  it('ranking, comissão do P&L e Painel do Vendedor usam o valor cheio; a receita da empresa, o que entrou', () => {
    const pedidos = [ped({ id: 'BLV-5492', valor: 773.66 })];
    const lucas = rankingVendedores(pedidos, [], NOV).find((l) => l.nome === 'Lucas Magalhães')!;
    expect(lucas.aprovado).toBe(73_500);
    expect(lucas.comissao).toBe(3_675); // 5% de 735, não de 773,66
    const pnl = calcularPnl([], [], NOV, {}, pedidos);
    expect(pnl.receita_aprovada).toBe(77_366); // o juro é da empresa
    expect(pnl.comissoes_por_vendedor.find((c) => c.nome === 'Lucas Magalhães')!.comissao).toBe(3_675);
    expect(agregarPedidos(pedidos, NOV).porAtendente[0].receita).toBe(735);
    // O lucro do vendedor também é pelo valor cheio: a soma dos lucros fica
    // abaixo da Demonstração exatamente pelo juro (menos a cobrança de 1% dele).
    expect(pnl.lucro_sem_variaveis - lucas.lucro).toBe(Math.round(3_866 * 0.99));
    const painel = resumoDoVendedor(pedidos, 'Lucas Magalhães', NOV, '2026-11-30');
    expect(painel.pagos.valor).toBe(73_500);
    expect(painel.comissao).toBe(3_675);
  });

  it('o resumo do celular faz a mesma conta (comissão sobre o valor cheio)', () => {
    const linha = (valor: number) => ({
      id: 'BLV-5492',
      status: 'pagos',
      data: '2026-11-20',
      data_aprovacao: '2026-11-26',
      valor,
      valor_agendado: 735,
      produto_plano: 'DERMAX PREMIUM - 6 POTE',
      vendedor: 'Lucas Magalhães',
      metodo_pagamento: 'cartao',
      parcelas: null,
    });
    const com = montarResumo('2026-11-26', [linha(773.66)], 0, 0);
    const sem = montarResumo('2026-11-26', [linha(735)], 0, 0);
    expect(com.receita).toBe(773.66);
    // A diferença no lucro é só o juro menos a cobrança (1%) sobre ele: a comissão não mudou.
    expect(Math.round((com.lucro - sem.lucro) * 100) / 100).toBe(Math.round(38.66 * 0.99 * 100) / 100);
  });
});

describe('a planilha diz de quem é a venda', () => {
  it('#3594 (Jonas Neto no BlueSales) e #4612 (Alyenderson Lima) são do Matheus, como na planilha', () => {
    expect(vendedorDoPedido('BLV-IGB9G4ZS6S', 'Jonas Neto')).toBe('Matheus');
    expect(vendedorDoPedido('BLV-Z1ERTV9UB5', 'Alyenderson Lima')).toBe('Matheus');
    expect(vendedorDoPedido('BLV-OUTRO', 'PETER')).toBe('PETER');
    // Ao carregar do banco, o pedido já vem com o vendedor da planilha.
    expect(pedidoDaLinha({ id: 'BLV-Z1ERTV9UB5', data: '2026-11-12', valor: 400, vendedor: 'Alyenderson Lima' }).vendedor).toBe('Matheus');
  });

  it('o servidor (resumo do celular) usa a mesma lista', () => {
    expect(servidor.VENDEDOR_PELA_PLANILHA).toEqual(VENDEDOR_PELA_PLANILHA);
    expect(servidor.vendedorDoPedido('BLV-IGB9G4ZS6S', 'Jonas Neto')).toBe('Matheus');
  });

  it('no ranking e na comissão a venda vai para o Matheus (6%), não para fora do ranking (0%)', () => {
    const pedidos = [
      pedidoDaLinha({ id: 'BLV-Z1ERTV9UB5', status: 'pagos', data: '2026-11-12', data_aprovacao: '2026-11-18', valor: 400, valor_agendado: 400, vendedor: 'Alyenderson Lima' }),
    ];
    const matheus = rankingVendedores(pedidos, [], NOV).find((l) => l.nome === 'Matheus')!;
    expect(matheus.aprovado).toBe(40_000);
    expect(matheus.comissao).toBe(2_400); // R$ 24,00 = a comissão da planilha
  });
});

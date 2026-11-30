// Planos do BlueSales e o custo de cada um.
//
// Plano novo cadastrado lá e esquecido aqui entra na conta valendo ZERO
// e infla o lucro em silêncio. Foi o risco quando o tratamento de 4
// meses entrou (04/09/2026). Estes testes existem para isso doer.
import { describe, expect, it } from 'vitest';
import type { Pedido, Periodo } from '@/types';
import * as app from '@/lib/custosConfig';
import * as servidor from '../../api/lib-custos';
import { calcularPnl } from '@/lib/pnl';

const periodo: Periodo = { inicio: '2026-09-01', fim: '2026-09-30' };

function pago(id: string, valor: number, plano: string): Pedido {
  return {
    id,
    status: 'pagos',
    data: '2026-09-04',
    data_aprovacao: '2026-09-04',
    valor,
    valor_bruto: valor,
    valor_agendado: valor,
    produto_plano: plano,
    vendedor: 'PETER',
  };
}

describe('custo por plano', () => {
  it('conhece os três tratamentos — custos da tela Planos do BlueSales (29/11/2026)', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 6 POTE + 1 GOTA + 1 SÉRUM + 1 CREME')).toBe(80);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 4 POTE + 1 GOTA')).toBe(39);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 3 POTE + 1 GOTA')).toBe(31);
  });

  it('a tabela do servidor é idêntica à do app', () => {
    // A notificação das 23h usa a cópia do servidor. Se as duas
    // divergirem, o fechamento da noite conta diferente da tela.
    expect(servidor.CUSTO_PRODUTO.map((r) => [r.match.source, r.custo])).toEqual(
      app.CUSTO_PRODUTO.map((r) => [r.match.source, r.custo]),
    );
    expect(servidor.FRETES).toEqual(app.FRETES);
  });

  it('plano desconhecido vale zero — e é por isso que existe o aviso', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 12 POTE')).toBe(0);
    expect(app.planoTemCusto('DERMAX PREMIUM - 12 POTE')).toBe(false);
    expect(app.planoTemCusto('DERMAX PREMIUM - 4 POTE + 1 GOTA')).toBe(true);
  });
});

describe('planosSemCusto', () => {
  it('acusa o plano que não está cadastrado', () => {
    const pedidos = [
      pago('a', 535, 'DERMAX PREMIUM - 4 POTE + 1 GOTA'),
      pago('b', 999, 'DERMAX PREMIUM - 12 POTE'),
    ];
    expect(app.planosSemCusto(pedidos, periodo)).toEqual(['DERMAX PREMIUM - 12 POTE']);
  });

  it('fica calado quando está tudo cadastrado', () => {
    const pedidos = [pago('a', 535, 'DERMAX PREMIUM - 4 POTE + 1 GOTA')];
    expect(app.planosSemCusto(pedidos, periodo)).toEqual([]);
  });

  it('não repete o mesmo plano várias vezes', () => {
    const pedidos = [pago('a', 999, 'PLANO NOVO'), pago('b', 999, 'PLANO NOVO')];
    expect(app.planosSemCusto(pedidos, periodo)).toEqual(['PLANO NOVO']);
  });
});

describe('o plano de 4 potes entra certo no P&L', () => {
  it('desconta produto R$ 39,00 e frete R$ 31,00', () => {
    const r = calcularPnl([], [], periodo, {}, [pago('a', 535, 'DERMAX PREMIUM - 4 POTE + 1 GOTA')]);
    expect(r.receita_aprovada).toBe(53_500);
    expect(r.custo_produtos).toBe(3_900);
    expect(r.frete).toBe(3_100);
    // 5% de 535 = 26,75 · cobrança 1% = 5,35
    expect(r.comissoes_vendedor).toBe(2_675);
    expect(r.comissoes_cobranca).toBe(535);
    // 535 − (39 + 31 + 26,75 + 5,35) = R$ 432,90
    expect(r.lucro_real).toBe(43_290);
  });

  it('a perda de um 4 potes frustrado é produto + frete', () => {
    const frustrado: Pedido = {
      id: 'f',
      status: 'roubo',
      data: '2026-09-04',
      valor: 535,
      valor_agendado: 535,
      produto_plano: 'DERMAX PREMIUM - 4 POTE + 1 GOTA',
      vendedor: 'PETER',
    };
    expect(app.perdaRealDePedido(frustrado)).toBe(39 + 31);
  });
});

describe('plano promocional de 3 meses (16/10/2026)', () => {
  it('custa R$ 32,50 — o BlueSales manteve a conta antiga (3 × 8,50 + 7,00) só nesta promo', () => {
    expect(app.custoProdutoDoPlano('(PROMO) - 3 MESES')).toBe(32.5);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM (PROMO) - 3 meses')).toBe(32.5);
    expect(app.planoTemCusto('(PROMO) - 3 MESES')).toBe(true);
    expect(servidor.custoProdutoDoPlano('(PROMO) - 3 MESES')).toBe(32.5);
  });

  it('não confunde com outros planos', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 6 POTE + 1 GOTA')).toBe(80);
    expect(app.custoProdutoDoPlano('PLANO 13 MESES')).toBe(0); // 13 não é 3
    expect(app.custoProdutoDoPlano('PLANO 14 MESES')).toBe(0); // 14 não é 4
  });

  it('promo de 4 meses (17/10/2026): R$ 39,00, igual ao 4 potes — 4 cápsulas × R$ 8,00 + gotas R$ 7,00', () => {
    expect(app.custoProdutoDoPlano('(PROMO) - 4 MESES')).toBe(39);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 4 POTE + 1 GOTA')).toBe(39);
    expect(app.planoTemCusto('(PROMO) - 4 MESES')).toBe(true);
    expect(servidor.custoProdutoDoPlano('(PROMO) - 4 MESES')).toBe(39);
  });
});

describe('plano de 1 pote (19/10/2026)', () => {
  it('custa R$ 15,00: 1 frasco de cápsula R$ 8,00 + 1 de gotas R$ 7,00', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 1 POTE + 1 GOTA')).toBe(15);
    expect(app.planoTemCusto('DERMAX PREMIUM - 1 POTE + 1 GOTA')).toBe(true);
    expect(servidor.custoProdutoDoPlano('DERMAX PREMIUM - 1 POTE + 1 GOTA')).toBe(15);
  });

  it('os outros planos não mudam (o "1 GOTA" deles não é "1 pote")', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 6 POTE + 1 GOTA + 1 SÉRUM + 1 CREME')).toBe(80);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 4 POTE + 1 GOTA')).toBe(39);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 3 POTE + 1 GOTA')).toBe(31);
    expect(app.custoProdutoDoPlano('PLANO 11 POTE')).toBe(0); // 11 não é 1
  });
});

describe('tratamento de 2 meses (21/10/2026)', () => {
  it('custa R$ 23,00: 2 cápsulas × R$ 8,00 + gotas R$ 7,00', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 2 POTE + 1 GOTA')).toBe(23);
    expect(app.custoProdutoDoPlano('(PROMO) - 2 MESES')).toBe(23);
    expect(app.planoTemCusto('DERMAX PREMIUM - 2 POTE + 1 GOTA')).toBe(true);
    expect(servidor.custoProdutoDoPlano('DERMAX PREMIUM - 2 POTE + 1 GOTA')).toBe(23);
  });

  it('não confunde com 12 potes nem mexe nos outros', () => {
    expect(app.custoProdutoDoPlano('PLANO 12 POTE')).toBe(0);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 1 POTE + 1 GOTA')).toBe(15);
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 6 POTE + 1 GOTA + 1 SÉRUM + 1 CREME')).toBe(80);
  });
});

describe('2 cremes e 2 séruns (11/2026)', () => {
  it('custa R$ 50,00: 2 cremes × R$ 12,50 + 2 séruns × R$ 12,50', () => {
    expect(app.custoProdutoDoPlano('2 CREMES E 2 SERUNS')).toBe(50);
    expect(app.custoProdutoDoPlano('DERMAX - 2 Cremes e 2 Séruns')).toBe(50);
    expect(app.planoTemCusto('2 CREMES E 2 SERUNS')).toBe(true);
    expect(servidor.custoProdutoDoPlano('2 CREMES E 2 SERUNS')).toBe(50);
  });

  it('o 6 potes completo (que também tem creme e sérum) é R$ 80,00', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 6 POTE + 1 GOTA + 1 SÉRUM + 1 CREME')).toBe(80);
    expect(app.custoProdutoDoPlano('12 CREMES E 12 SERUNS')).toBe(0);
  });
});

describe('promo de 6 meses sem creme e sérum (11/2026)', () => {
  it('custa R$ 55,00: 6 cápsulas × R$ 8,00 + gotas R$ 7,00', () => {
    expect(app.custoProdutoDoPlano('(PROMO) - 6 MESES (Sem Creme e Sérum)')).toBe(55);
    expect(app.planoTemCusto('(PROMO) - 6 MESES (Sem Creme e Sérum)')).toBe(true);
    expect(servidor.custoProdutoDoPlano('(PROMO) - 6 MESES (Sem Creme e Sérum)')).toBe(55);
  });

  it('o 6 potes completo é R$ 80,00 e 16 meses não casa', () => {
    expect(app.custoProdutoDoPlano('DERMAX PREMIUM - 6 POTE + 1 GOTA + 1 SÉRUM + 1 CREME')).toBe(80);
    expect(app.custoProdutoDoPlano('PLANO 16 MESES')).toBe(0);
  });
});

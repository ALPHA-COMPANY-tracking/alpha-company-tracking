// Taxa de plataforma do BlueSales.
//
// Ela NÃO é derivável dos pedidos: no "Resultado Diário" de agosto/2026,
// 14/08 e 15/08 tiveram exatamente 2 pagamentos de R$ 735 e cobraram
// R$ 5,00 e R$ 0,00 respectivamente. Por isso o valor real é lançado por
// dia em `afterpay_daily.taxas_plataforma` e o P&L apenas o soma.
//
// Aqui travamos: (a) a taxa vem do lançamento diário, (b) a comissão do
// vendedor usa 5% × (receita − taxas), que foi o que gerou o erro de
// R$ 1,00 quando a taxa estava errada.
import { describe, expect, it } from 'vitest';
import type { AfterpayDaily, Pedido, Periodo } from '@/types';
import { calcularPnl } from '@/lib/pnl';

function daily(data: string, taxas: number, ads = 0): AfterpayDaily {
  return {
    data,
    receita_aprovada: 0, qtd_pagamentos: 0, taxas_plataforma: taxas, custo_produtos: 0,
    frete: 0, comissoes_vendedor: 0, comissoes_cobranca: 0, investimento_ads: ads,
    taxas_investimento: 0, valor_frustrado: 0, qtd_frustrados: 0, valor_agendado: 0,
    qtd_agendados: 0,
  };
}

function pago(id: string, valor: number, dataPgto: string, plano: string): Pedido {
  return {
    id,
    status: 'pagos',
    data: dataPgto,
    data_aprovacao: dataPgto,
    valor,
    valor_bruto: valor,
    produto_plano: `DERMAX PREMIUM - ${plano}`,
    vendedor: 'PETER',
    metodo_pagamento: 'pix',
  };
}

describe('taxa de plataforma (lançada por dia)', () => {
  it('um pagamento de 3 potes com taxa lançada: a conta linha a linha', () => {
    const periodo: Periodo = { inicio: '2026-08-28', fim: '2026-08-28' };
    const pedidos: Pedido[] = [
      pago('pago-1', 435, '2026-08-28', '3 POTE'),
      // 5 agendados do dia que ainda não pagaram
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `pend-${i}`,
        status: 'cadastrados',
        data: '2026-08-28',
        valor: 735,
        valor_bruto: 735,
        produto_plano: 'DERMAX PREMIUM - 6 POTE',
        vendedor: 'PETER',
      })),
    ];
    const pnl = calcularPnl([daily('2026-08-28', 2.5)], [], periodo, {}, pedidos);

    expect(pnl.receita_aprovada).toBe(43_500); // R$ 435,00
    expect(pnl.taxas_plataforma).toBe(250); // R$ 2,50 (valor real do dia)
    expect(pnl.custo_produtos).toBe(3_100); // R$ 31,00
    expect(pnl.frete).toBe(3_100); // R$ 31,00
    expect(pnl.comissoes_vendedor).toBe(2_163); // 5% × (435 − 2,50) = R$ 21,63
    expect(pnl.comissoes_cobranca).toBe(435); // 1% = R$ 4,35
    expect(pnl.custos_afterpay).toBe(9_048); // R$ 90,48
    expect(pnl.lucro_real).toBe(34_452); // 435 − 90,48 = R$ 344,52
    expect(pnl.valor_agendado).toBe(411_000); // R$ 4.110,00 · 6 pedidos
    expect(pnl.qtd_agendados).toBe(6);
  });

  it('dia sem taxa lançada: comissão usa a receita cheia (caso 15/08)', () => {
    const periodo: Periodo = { inicio: '2026-08-15', fim: '2026-08-15' };
    const pedidos = [
      pago('a', 735, '2026-08-15', '6 POTE'),
      pago('b', 735, '2026-08-15', '6 POTE'),
    ];
    // Ads de R$ 251,00 lançados nesse dia (Resultado Diário)
    const pnl = calcularPnl([daily('2026-08-15', 0, 251)], [], periodo, {}, pedidos);

    expect(pnl.taxas_plataforma).toBe(0);
    expect(pnl.comissoes_vendedor).toBe(7_350); // 5% × 1470 = R$ 73,50
    expect(pnl.lucro_real).toBe(90_880); // BlueSales (P&L de 15/08 em 29/11/2026): R$ 908,80 ✓
  });

  it('reproduz o P&L do BlueSales de 28/08 (2 pagamentos, Ads R$ 803)', () => {
    const periodo: Periodo = { inicio: '2026-08-28', fim: '2026-08-28' };
    const pedidos = [
      pago('a', 435, '2026-08-28', '3 POTE'),
      pago('b', 735, '2026-08-28', '6 POTE'),
    ];
    const pnl = calcularPnl([daily('2026-08-28', 2.5, 803)], [], periodo, {}, pedidos);

    expect(pnl.receita_aprovada).toBe(117_000); // R$ 1.170,00
    expect(pnl.taxas_plataforma).toBe(250); // R$ 2,50
    expect(pnl.comissoes_vendedor).toBe(5_838); // 5% × (1170 − 2,50) = R$ 58,38
    // BlueSales (P&L de 28/08 em 29/11/2026): produto 111,00 · frete 62,00 · lucro
    // R$ 121,42 antes dos R$ 142,00 de frustração dos pedidos do dia (não estão aqui).
    expect(pnl.lucro_real).toBe(12_142);
  });

  it('conta o pagamento mesmo sem nenhum agendamento no dia (caso 30/08)', () => {
    // BLV-NDZ5YZX4Z8: agendado em 24/08 e pago em 30/08. No dia 30 não
    // houve venda nova — o P&L ignorava o pagamento e mostrava tudo zerado.
    const periodo: Periodo = { inicio: '2026-08-30', fim: '2026-08-30' };
    const pedidos: Pedido[] = [
      {
        id: 'BLV-NDZ5YZX4Z8',
        status: 'pagos',
        data: '2026-08-24', // agendado noutro dia
        data_aprovacao: '2026-08-30', // pago hoje
        valor: 735,
        valor_bruto: 735,
        valor_agendado: 735,
        produto_plano: 'DERMAX PREMIUM - 6 POTE',
        vendedor: 'PETER',
        metodo_pagamento: 'pix',
      },
    ];
    const pnl = calcularPnl([], [], periodo, {}, pedidos);

    expect(pnl.receita_aprovada).toBe(73_500); // R$ 735,00
    expect(pnl.qtd_pagamentos).toBe(1);
    expect(pnl.valor_agendado).toBe(0); // nada foi agendado no dia
    expect(pnl.custo_produtos).toBe(8_000); // R$ 80,00
    expect(pnl.frete).toBe(3_100); // R$ 31,00
    expect(pnl.comissoes_vendedor).toBe(3_675); // 5% de 735
    expect(pnl.comissoes_cobranca).toBe(735); // 1% de 735
    expect(pnl.lucro_real).toBe(57_990); // BlueSales (P&L de 30/08 em 29/11/2026): R$ 579,90 ✓
  });

  it('soma as taxas de vários dias do período', () => {
    const periodo: Periodo = { inicio: '2026-08-14', fim: '2026-08-15' };
    const pedidos = [
      pago('a', 735, '2026-08-14', '6 POTE'),
      pago('b', 735, '2026-08-15', '6 POTE'),
    ];
    const dailies = [daily('2026-08-14', 5), daily('2026-08-15', 0)];
    const pnl = calcularPnl(dailies, [], periodo, {}, pedidos);
    expect(pnl.taxas_plataforma).toBe(500); // R$ 5,00 + R$ 0,00
  });
});

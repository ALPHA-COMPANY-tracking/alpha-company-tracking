import { describe, expect, it } from 'vitest';
import type { Pedido, Periodo } from '@/types';
import { custoProdutoDoPlano, custosDePedidos } from '@/lib/custosConfig';

const periodo: Periodo = { inicio: '2026-08-01', fim: '2026-08-31' };

function ped(id: string, status: string, plano: string, data = '2026-08-15'): Pedido {
  return { id, status, valor: 735, data, data_aprovacao: data, produto_plano: plano };
}

const SEIS = 'DERMAX PREMIUM - 6 POTE + 1 GOTA + 1 SÉRUM + 1 CREME';
const QUATRO = 'DERMAX PREMIUM - 4 POTE + 1 GOTA';
const TRES = 'DERMAX PREMIUM - 3 POTE + 1 GOTA';
const DOIS = 'DERMAX PREMIUM - 2 POTE + 1 GOTA';
const UM = 'DERMAX PREMIUM - 1 POTE + 1 GOTA';

describe('custoProdutoDoPlano', () => {
  it('detecta 6 potes e 3 potes pelo texto do plano', () => {
    expect(custoProdutoDoPlano(SEIS)).toBe(80);
    expect(custoProdutoDoPlano(TRES)).toBe(31);
    expect(custoProdutoDoPlano('desconhecido')).toBe(0);
  });
});

describe('custosDePedidos', () => {
  it('soma COGS + frete só dos aprovados (em centavos)', () => {
    const pedidos = [
      ped('1', 'pagos', SEIS),
      ped('2', 'pagos', TRES),
      ped('3', 'enviados', SEIS), // pipeline: ignora
    ];
    const r = custosDePedidos(pedidos, periodo);
    expect(r.custo_produtos).toBe(8000 + 3100); // 80,00 + 31,00
    expect(r.frete).toBe(3100 * 2); // R$ 31 × 2 aprovados
  });
});

// Conferência de 29/11/2026: a tela Planos do BlueSales passou a cápsula para
// R$ 8,00 e o P&L dele recalculou TODOS os meses com a tabela nova (e com
// frete de R$ 31 em todos). Quantidade de pagamentos por plano = relatório
// "Vendas agendadas × aprovadas" agrupado por plano; custo e frete = P&L.
describe('P&L do BlueSales mês a mês (29/11/2026): custo dos produtos e frete ao centavo', () => {
  const meses: { mes: string; planos: [string, number][]; produto: number; frete: number }[] = [
    { mes: '2026-08', planos: [[SEIS, 35], [TRES, 7]], produto: 3_017_00, frete: 1_302_00 },
    { mes: '2026-09', planos: [[SEIS, 86], [QUATRO, 26], [TRES, 12]], produto: 8_266_00, frete: 3_844_00 },
    {
      mes: '2026-10',
      planos: [[SEIS, 89], [QUATRO, 56], [TRES, 33], ['(PROMO) - 3 MESES', 3], [UM, 3], [DOIS, 1]],
      produto: 10_492_50,
      frete: 5_735_00,
    },
    {
      mes: '2026-11',
      planos: [
        [SEIS, 81],
        [TRES, 112],
        [QUATRO, 25],
        [UM, 21],
        [DOIS, 8],
        ['2 CREMES E 2 SERUNS', 2],
        ['(PROMO) - 4 MESES (Sem Creme e Sérum)', 1],
        ['(PROMO) - 3 MESES', 1],
      ],
      produto: 11_597_50,
      frete: 7_781_00,
    },
  ];
  for (const m of meses) {
    it(`${m.mes}: R$ ${(m.produto / 100).toFixed(2)} de produto e R$ ${(m.frete / 100).toFixed(2)} de frete`, () => {
      // Pagos no dia 05 do mês; saíram para entrega em setembro de 2026 (antes
      // de 14/10, quando o frete ainda era R$ 33 — o BlueSales conta R$ 31).
      const pedidos: Pedido[] = [];
      for (const [plano, qtd] of m.planos) {
        for (let i = 0; i < qtd; i++) {
          pedidos.push({
            ...ped(`${m.mes}-${plano}-${i}`, 'pagos', plano, `${m.mes}-05`),
            enviado_em: '2026-09-02T15:00:00Z',
          });
        }
      }
      const r = custosDePedidos(pedidos, { inicio: `${m.mes}-01`, fim: `${m.mes}-28` });
      expect(r.custo_produtos).toBe(m.produto);
      expect(r.frete).toBe(m.frete);
    });
  }
});

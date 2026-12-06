import { describe, expect, it } from 'vitest';
import { periodoAtualDoPreset } from '@/lib/periodo';

// Caso real (conferência de 06/12/2026, 00:30): "Hoje" tinha sido clicado em
// 04/12 e a dashboard reaberta mostrava "Hoje" = 04/12 (20 agendamentos,
// R$ 11.300,00) em vez de 06/12 (0 agendamentos, como o BlueSales).
describe('periodoAtualDoPreset — preset salvo refeito com o dia de hoje', () => {
  const salvo04 = { inicio: '2026-12-04', fim: '2026-12-04' };

  it('"Hoje" salvo em 04/12, aberto em 06/12 → 06/12', () => {
    expect(periodoAtualDoPreset('hoje', salvo04, '2026-12-06')).toEqual({ inicio: '2026-12-06', fim: '2026-12-06' });
  });

  it('"Ontem" aberto em 06/12 → 05/12', () => {
    expect(periodoAtualDoPreset('ontem', salvo04, '2026-12-06')).toEqual({ inicio: '2026-12-05', fim: '2026-12-05' });
  });

  it('"Este mês" salvo em novembro, aberto em 06/12 → 01/12 a 06/12', () => {
    expect(periodoAtualDoPreset('mes_atual', { inicio: '2026-11-01', fim: '2026-11-30' }, '2026-12-06')).toEqual({
      inicio: '2026-12-01',
      fim: '2026-12-06',
    });
  });

  it('"Mês passado" na virada do mês → o mês que acabou de fechar', () => {
    expect(periodoAtualDoPreset('mes_passado', { inicio: '2026-10-01', fim: '2026-10-31' }, '2026-12-01')).toEqual({
      inicio: '2026-11-01',
      fim: '2026-11-30',
    });
  });

  it('"7D" anda junto com o dia', () => {
    expect(periodoAtualDoPreset('7d', { inicio: '2026-11-28', fim: '2026-12-04' }, '2026-12-06')).toEqual({
      inicio: '2026-11-30',
      fim: '2026-12-06',
    });
  });

  it('Custom guarda as datas escolhidas', () => {
    const custom = { inicio: '2026-11-01', fim: '2026-11-15' };
    expect(periodoAtualDoPreset('personalizado', custom, '2026-12-06')).toEqual(custom);
  });

  it('preset desconhecido ou Custom sem datas → null (volta ao padrão)', () => {
    expect(periodoAtualDoPreset('semana', salvo04, '2026-12-06')).toBeNull();
    expect(periodoAtualDoPreset('personalizado', undefined, '2026-12-06')).toBeNull();
    expect(periodoAtualDoPreset('personalizado', { inicio: '2026-12-01' }, '2026-12-06')).toBeNull();
  });
});

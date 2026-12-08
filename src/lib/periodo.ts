// ─────────────────────────────────────────────────────────────
// Presets do seletor de período. Todos retornam Periodo inclusivo.
// ─────────────────────────────────────────────────────────────

import type { IsoDate, Periodo } from '@/types';
import { addDias, hojeIso, parseYmd, primeiroDiaMes, ultimoDiaMes } from '@/lib/dates';

export type PresetPeriodo =
  | 'hoje'
  | 'ontem'
  | '7d'
  | '30d'
  | 'mes_atual'
  | 'mes_passado'
  | 'personalizado';

export const PRESETS: { id: PresetPeriodo; label: string }[] = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'ontem', label: 'Ontem' },
  { id: '7d', label: '7 dias' },
  { id: '30d', label: '30 dias' },
  { id: 'mes_atual', label: 'Este mês' },
  { id: 'mes_passado', label: 'Mês passado' },
  { id: 'personalizado', label: 'Datas' },
];

export function periodoDoPreset(preset: PresetPeriodo, hoje: IsoDate = hojeIso()): Periodo {
  const { y, m } = parseYmd(hoje);
  switch (preset) {
    case 'hoje':
      return { inicio: hoje, fim: hoje };
    case 'ontem': {
      const o = addDias(hoje, -1);
      return { inicio: o, fim: o };
    }
    case '7d':
      return { inicio: addDias(hoje, -6), fim: hoje };
    case '30d':
      return { inicio: addDias(hoje, -29), fim: hoje };
    case 'mes_atual':
      return { inicio: primeiroDiaMes(y, m), fim: hoje };
    case 'mes_passado': {
      const pm = m === 1 ? 12 : m - 1;
      const py = m === 1 ? y - 1 : y;
      return { inicio: primeiroDiaMes(py, pm), fim: ultimoDiaMes(py, pm) };
    }
    case 'personalizado':
      return { inicio: addDias(hoje, -29), fim: hoje };
  }
}

/** Período a mostrar para um preset salvo no navegador. Hoje, Ontem, 7D, 30D,
 *  Este mês e Mês passado são refeitos com o dia de HOJE; só o Custom guarda
 *  as datas. Antes as datas de qualquer preset ficavam salvas: aberta em
 *  06/12, a dashboard mostrava "Hoje" com os números de 04/12 (o dia em que
 *  "Hoje" foi clicado) e não virava o dia à meia-noite.
 *  Preset desconhecido ou Custom sem datas → null (volta ao padrão). */
export function periodoAtualDoPreset(
  preset: string,
  salvo: Partial<Periodo> | undefined,
  hoje: IsoDate = hojeIso(),
): Periodo | null {
  if (preset === 'personalizado') {
    return salvo?.inicio && salvo?.fim ? { inicio: salvo.inicio, fim: salvo.fim } : null;
  }
  if (!PRESETS.some((p) => p.id === preset)) return null;
  return periodoDoPreset(preset as PresetPeriodo, hoje);
}

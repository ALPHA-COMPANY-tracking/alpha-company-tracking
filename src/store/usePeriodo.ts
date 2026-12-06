// Estado do seletor de período, persistido em localStorage.
// Guarda o preset; só o Custom guarda as datas — "Hoje" é sempre o dia de hoje.
import { useCallback, useEffect, useState } from 'react';
import type { Periodo } from '@/types';
import { hojeIso } from '@/lib/dates';
import { type PresetPeriodo, periodoAtualDoPreset, periodoDoPreset } from '@/lib/periodo';

const KEY = 'afterpay-pnl:periodo';

interface Estado {
  preset: PresetPeriodo;
  periodo: Periodo;
}

function inicial(): Estado {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Estado>;
      const periodo = p.preset ? periodoAtualDoPreset(p.preset, p.periodo) : null;
      if (p.preset && periodo) return { preset: p.preset, periodo };
    }
  } catch {
    /* ignora */
  }
  return { preset: '30d', periodo: periodoDoPreset('30d') };
}

export function usePeriodo() {
  const [estado, setEstado] = useState<Estado>(inicial);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(estado));
    } catch {
      /* ignora */
    }
  }, [estado]);

  // Virada do dia com a dashboard aberta (ou ao voltar para a aba): "Hoje",
  // "Ontem", "Este mês"… passam a contar do dia novo. O Custom não muda.
  useEffect(() => {
    const conferir = () => {
      setEstado((e) => {
        const atual = periodoAtualDoPreset(e.preset, e.periodo);
        if (!atual || (atual.inicio === e.periodo.inicio && atual.fim === e.periodo.fim)) return e;
        return { preset: e.preset, periodo: atual };
      });
    };
    const id = window.setInterval(conferir, 60_000);
    document.addEventListener('visibilitychange', conferir);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', conferir);
    };
  }, []);

  const selecionarPreset = useCallback((preset: PresetPeriodo) => {
    if (preset === 'personalizado') {
      setEstado((e) => ({ preset, periodo: e.periodo }));
      return;
    }
    setEstado({ preset, periodo: periodoDoPreset(preset, hojeIso()) });
  }, []);

  const definirPersonalizado = useCallback((periodo: Periodo) => {
    setEstado({ preset: 'personalizado', periodo });
  }, []);

  return {
    preset: estado.preset,
    periodo: estado.periodo,
    selecionarPreset,
    definirPersonalizado,
  };
}

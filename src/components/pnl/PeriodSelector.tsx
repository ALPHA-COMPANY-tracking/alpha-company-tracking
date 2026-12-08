import { CalendarDays } from 'lucide-react';
import type { Periodo } from '@/types';
import { PRESETS, type PresetPeriodo } from '@/lib/periodo';
import { Filtros } from '@/components/ui';

export function PeriodSelector({
  preset,
  periodo,
  onPreset,
  onCustom,
}: {
  preset: PresetPeriodo;
  periodo: Periodo;
  onPreset: (p: PresetPeriodo) => void;
  onCustom: (p: Periodo) => void;
}) {
  const opcoes = PRESETS.map((p) => ({
    id: p.id,
    label:
      p.id === 'personalizado' ? (
        <>
          <CalendarDays size={14} />
          {p.label}
        </>
      ) : (
        p.label
      ),
  }));
  return (
    <div className="flex items-center gap-2 lg:flex-wrap min-w-0">
      <Filtros opcoes={opcoes} valor={preset} onChange={onPreset} className="min-w-0" />

      {preset === 'personalizado' && (
        <div className="inline-flex items-center gap-2 h-9 bg-card border border-line2 rounded-lg px-3 focus-within:border-gold transition-colors">
          <input
            type="date"
            aria-label="Início"
            value={periodo.inicio}
            max={periodo.fim}
            onChange={(e) => onCustom({ ...periodo, inicio: e.target.value })}
            className="bg-transparent text-corpo text-tx outline-none"
          />
          <span className="text-dim2 text-corpo">até</span>
          <input
            type="date"
            aria-label="Fim"
            value={periodo.fim}
            min={periodo.inicio}
            onChange={(e) => onCustom({ ...periodo, fim: e.target.value })}
            className="bg-transparent text-corpo text-tx outline-none"
          />
        </div>
      )}
    </div>
  );
}

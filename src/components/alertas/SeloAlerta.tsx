import { ShieldAlert, TriangleAlert } from 'lucide-react';
import { type AlertaCliente, type NivelAlerta, ROTULO_ALERTA, motivoDoAlerta } from '@/lib/clientes';

export const COR_ALERTA: Record<NivelAlerta, string> = {
  roubo: 'text-red border-red/40 bg-red/10',
  frustracao: 'text-yel border-yel/40 bg-yel/10',
  duplicado: 'text-yel border-yel/40 bg-yel/10',
  whatsapp: 'text-yel border-yel/40 bg-yel/10',
  recompra: 'text-grn border-grn/40 bg-grn/10',
};

/** Cor do texto da etiqueta (sem pílula). */
const TEXTO_ALERTA: Record<NivelAlerta, string> = {
  roubo: 'text-red',
  frustracao: 'text-yel',
  duplicado: 'text-yel',
  whatsapp: 'text-yel',
  recompra: 'text-grn',
};

/** Ícone de risco do alerta (recompra não é risco: vai sem ícone). */
export function IconeAlerta({ nivel, size = 14 }: { nivel: NivelAlerta; size?: number }) {
  if (nivel === 'recompra') return null;
  const Icon = nivel === 'roubo' ? ShieldAlert : TriangleAlert;
  return <Icon size={size} className="shrink-0" />;
}

/** Só a etiqueta: ícone de risco + "Já teve roubo". */
export function EtiquetaAlerta({ nivel }: { nivel: NivelAlerta }) {
  return (
    <span className={`shrink-0 inline-flex items-center gap-1 text-legenda font-semibold whitespace-nowrap ${TEXTO_ALERTA[nivel]}`}>
      <IconeAlerta nivel={nivel} size={13} />
      {ROTULO_ALERTA[nivel]}
    </span>
  );
}

/** Etiqueta do alerta num pedido (com o motivo, se `detalhe`). */
export function SeloAlerta({ alerta, detalhe = false }: { alerta: AlertaCliente; detalhe?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 min-w-0" title={`${ROTULO_ALERTA[alerta.nivel]}: ${motivoDoAlerta(alerta)}`}>
      <EtiquetaAlerta nivel={alerta.nivel} />
      {detalhe && <span className="text-legenda text-dim2 truncate">{motivoDoAlerta(alerta)}</span>}
    </span>
  );
}

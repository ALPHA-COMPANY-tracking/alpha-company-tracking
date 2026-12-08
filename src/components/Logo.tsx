// Marca da AJ Alpha Company. Arquivos em /public.
// A logo é um dos poucos lugares do dourado (liso, sem degradê nem brilho).

/** Logo completa (monograma + texto). */
export function Logo({ width = 260, className = '' }: { width?: number; className?: string }) {
  return (
    <img
      src="/logo.png"
      alt="AJ Alpha Company · After Pay"
      width={width}
      className={`select-none ${className}`}
      draggable={false}
    />
  );
}

/**
 * Monograma AJ (só a marca), para cabeçalhos. A imagem já tem o fundo
 * escuro e cobre o quadrado inteiro: nenhuma cor fixa por trás.
 */
export function LogoMark({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      className={`inline-grid place-items-center overflow-hidden rounded-lg border border-gold/40 shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src="/logo-mark.png"
        alt="AJ Alpha Company"
        className="w-full h-full object-cover scale-[1.08]"
        draggable={false}
      />
    </span>
  );
}

/** Assinatura em texto, no dourado liso da marca. */
export function Wordmark({ className = '', sub = true }: { className?: string; sub?: boolean }) {
  return (
    <span className={`leading-none ${className}`}>
      <span className="block text-gold font-semibold text-titulo">AJ Alpha Company</span>
      {sub && <span className="block text-dim text-legenda font-medium mt-1">After Pay</span>}
    </span>
  );
}

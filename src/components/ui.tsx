// Peças visuais do app inteiro. Tela nova usa estas peças; não copie
// classes à mão. Regras (Unslop, 12/2026):
//   • espaço de 4 em 4 px; dentro do bloco p-4 / lg:p-5, entre blocos gap-4 / lg:gap-5
//   • letra: text-legenda 12 · text-corpo 13 · text-titulo 15 · text-numero 20 · text-destaque 28
//   • pesos 400/500/600; 700 só no número principal da tela
//   • dourado liso só em logo, botão principal, item selecionado, barras e 1 destaque por tela
//   • verde/vermelho/âmbar só quando a cor quer dizer algo (entrou, saiu, risco)
//   • cantos: rounded-lg (botão, campo) e rounded-xl (bloco, janela)
//   • nada de caixa com borda dentro de bloco: separe com linha fina e espaço
import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CircleHelp, Loader2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Margem lateral de tudo que fica dentro de um bloco (título, conteúdo, tabela). */
export const MARGEM = 'px-4 lg:px-5';

/** Cabeçalho de tabela: a única caixa alta do app. */
export const TH = 'py-2 text-legenda font-medium uppercase tracking-wide text-dim2 text-left whitespace-nowrap';
/**
 * Célula de tabela. Sem cor de propósito: herda o text-tx da página, e
 * uma cor somada (text-dim, text-grn…) funciona. Com text-tx aqui, a
 * ordem do CSS do Tailwind faria o text-tx vencer.
 */
export const TD = 'py-3 text-corpo';

/** Campo de texto, número e data. */
export const CAMPO =
  'h-9 px-3 rounded-lg bg-card2 border border-line2 text-corpo text-tx placeholder:text-dim2 outline-none focus:border-gold';

/** Caixa do tooltip dos gráficos. */
export const TOOLTIP = 'rounded-lg border border-line2 bg-card px-3 py-2 text-legenda text-tx shadow-lg';

/** Título da tela, com no máximo uma linha curta embaixo (o período, por exemplo). */
export function PageTitle({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="m-0 text-numero font-semibold text-tx tracking-tight">{title}</h1>
        {sub && <p className="m-0 mt-1 text-corpo text-dim">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/**
 * Bloco com borda. Título 15 px; `hint` é uma linha curta embaixo do título,
 * só quando muda a leitura (outra unidade, outro período, uma contagem).
 * Regra ou fórmula vai em `info`: abre ao tocar no "?" ao lado do título.
 * `padded` põe o respiro padrão no conteúdo; tabelas ficam sem e usam MARGEM.
 */
export function Panel({
  title,
  hint,
  info,
  right,
  children,
  className = '',
  padded = false,
}: {
  title?: ReactNode;
  hint?: ReactNode;
  info?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return (
    <section className={`bg-card border border-line rounded-xl overflow-hidden ${className}`}>
      {(title || right) && (
        <header className={`${MARGEM} py-3 lg:py-4 border-b border-line`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="m-0 text-titulo font-semibold text-tx">{title}</h2>
                {info && <BotaoAjuda aberto={aberto} onClick={() => setAberto(!aberto)} controla={id} />}
              </div>
              {hint && <p className="m-0 mt-1 text-legenda text-dim">{hint}</p>}
            </div>
            {right}
          </div>
          {info && aberto && (
            <div id={id} className="mt-3 text-corpo text-dim leading-relaxed space-y-2 max-w-[72ch]">
              {info}
            </div>
          )}
        </header>
      )}
      <div className={padded ? `${MARGEM} py-4 lg:py-5` : ''}>{children}</div>
    </section>
  );
}

/** O "?" ao lado de um título: abre e fecha a explicação. */
export function BotaoAjuda({ aberto, onClick, controla }: { aberto: boolean; onClick: () => void; controla?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={aberto}
      aria-controls={controla}
      aria-label={aberto ? 'Fechar a explicação' : 'Como é calculado'}
      title="Como é calculado"
      className={`grid place-items-center w-6 h-6 rounded-full transition-colors ${
        aberto ? 'text-gold' : 'text-dim2 hover:text-tx'
      }`}
    >
      <CircleHelp size={15} />
    </button>
  );
}

/** "?" solto, para títulos fora de um Panel: o texto abre embaixo. */
export function Ajuda({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return (
    <>
      <BotaoAjuda aberto={aberto} onClick={() => setAberto(!aberto)} controla={id} />
      {aberto && (
        <div id={id} className="basis-full text-corpo text-dim leading-relaxed space-y-2 max-w-[72ch]">
          {children}
        </div>
      )}
    </>
  );
}

/** Explicação longa, fechada, no fim da tela. */
export function ComoCalculamos({ children, titulo = 'Como calculamos' }: { children: ReactNode; titulo?: string }) {
  return (
    <details className="group bg-card border border-line rounded-xl">
      <summary className={`${MARGEM} py-3 lg:py-4 cursor-pointer list-none flex items-center gap-2 text-corpo font-medium text-dim hover:text-tx`}>
        <CircleHelp size={15} className="text-dim2" />
        {titulo}
      </summary>
      <div className={`${MARGEM} pb-4 lg:pb-5 text-corpo text-dim leading-relaxed space-y-2 max-w-[80ch]`}>{children}</div>
    </details>
  );
}

type Tom = 'neutro' | 'bom' | 'ruim' | 'aviso' | 'marca';
const COR_DO_TOM: Record<Tom, string> = {
  neutro: 'text-tx',
  bom: 'text-grn',
  ruim: 'text-red',
  aviso: 'text-yel',
  marca: 'text-gold',
};

/**
 * Um número com rótulo. Sem ícone. `tom` só quando a cor quer dizer algo
 * (bom = entrou/melhorou, ruim = saiu/piorou, aviso = risco); 'marca' é o
 * único destaque dourado da tela. `sub` só se mudar a leitura do número.
 * Fica dentro de uma <Faixa>.
 */
export function Stat({
  label,
  value,
  sub,
  tom = 'neutro',
  grande = false,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tom?: Tom;
  grande?: boolean;
}) {
  return (
    <div className={`border-l border-t border-line ${MARGEM} py-3 lg:py-4 min-w-0`}>
      <div className="text-legenda text-dim">{label}</div>
      <div
        className={`mono mt-1 ${grande ? 'text-destaque font-bold' : 'text-numero font-semibold'} tracking-tight ${COR_DO_TOM[tom]}`}
      >
        {value}
      </div>
      {sub && <div className="mt-1 text-legenda text-dim2">{sub}</div>}
    </div>
  );
}

/**
 * Faixa única de números, dividida por linhas finas (no lugar de várias
 * caixinhas). `cols` é a grade em classes do Tailwind.
 */
export function Faixa({ children, cols = 'grid-cols-2 lg:grid-cols-4', className = '' }: { children: ReactNode; cols?: string; className?: string }) {
  return (
    <div className={`bg-card border border-line rounded-xl overflow-hidden ${className}`}>
      {/* -ml/-mt escondem a linha da primeira coluna e da primeira fileira */}
      <div className={`grid ${cols} -ml-px -mt-px`}>{children}</div>
    </div>
  );
}

/**
 * Compatibilidade: telas antigas ainda chamam KpiCard com ícone e cor.
 * Agora é um Stat solto (sem ícone); o dourado decorativo vira texto normal.
 * Em tela nova, use <Faixa><Stat/></Faixa>.
 */
export function KpiCard({
  color,
  valueColor,
  label,
  value,
  sub,
}: {
  Icon?: LucideIcon;
  color: string;
  valueColor?: string;
  label: string;
  value: string;
  sub?: ReactNode;
}) {
  const cor = valueColor ?? color;
  const decorativa = /gold|d4af37|e9c96e|a8792e|--tx/i.test(cor);
  return (
    <div className="bg-card border border-line rounded-xl px-4 py-3 lg:py-4 min-w-0">
      <div className="text-legenda text-dim">{label}</div>
      <div className="mono mt-1 text-numero font-semibold tracking-tight text-tx" style={decorativa ? undefined : { color: cor }}>
        {value}
      </div>
      {sub && <div className="mt-1 text-legenda text-dim2">{sub}</div>}
    </div>
  );
}

type Variante = 'principal' | 'secundario' | 'discreto' | 'perigo';
const VARIANTE: Record<Variante, string> = {
  principal: 'bg-gold text-ongold hover:brightness-110 border border-gold',
  secundario: 'bg-card border border-line2 text-tx hover:bg-hover',
  discreto: 'border border-transparent text-dim hover:text-tx hover:bg-hover',
  perigo: 'bg-red text-ongold hover:brightness-110 border border-red',
};

/**
 * Botão do app. 'principal' (dourado) só na ação principal da tela.
 * Ícone só em ação: adicionar, atualizar, exportar, editar, excluir.
 */
export function Button({
  variante = 'secundario',
  pequeno = false,
  Icon,
  carregando = false,
  children,
  className = '',
  ...resto
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: Variante;
  pequeno?: boolean;
  Icon?: LucideIcon;
  carregando?: boolean;
}) {
  return (
    <button
      type="button"
      {...resto}
      disabled={resto.disabled || carregando}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        pequeno ? 'h-8 px-3 text-legenda' : 'h-9 px-4 text-corpo'
      } ${VARIANTE[variante]} ${className}`}
    >
      {carregando ? <Loader2 size={pequeno ? 14 : 15} className="animate-spin" /> : Icon && <Icon size={pequeno ? 14 : 15} />}
      {children}
    </button>
  );
}

/**
 * Filtro de opções lado a lado (período, status, visão). O selecionado
 * fica dourado.
 */
export function Filtros<T extends string>({
  opcoes,
  valor,
  onChange,
  className = '',
}: {
  opcoes: readonly { id: T; label: ReactNode }[];
  valor: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div
      className={`inline-flex items-center gap-1 bg-card border border-line2 rounded-lg p-1 max-w-full overflow-x-auto no-scrollbar ${className}`}
    >
      {opcoes.map((o) => {
        const ativo = o.id === valor;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            aria-pressed={ativo}
            className={`inline-flex items-center gap-2 h-7 px-3 rounded-lg text-corpo whitespace-nowrap shrink-0 transition-colors ${
              ativo ? 'bg-gold/10 text-gold2 font-semibold' : 'text-dim hover:text-tx font-medium'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Situação de um pedido ou item, como texto com pontinho (sem pílula com
 * borda). A cor só aparece quando quer dizer algo.
 */
export function Status({ tom = 'neutro', children }: { tom?: Tom; children: ReactNode }) {
  const ponto: Record<Tom, string> = { neutro: 'bg-dim2', bom: 'bg-grn', ruim: 'bg-red', aviso: 'bg-yel', marca: 'bg-gold' };
  const texto = tom === 'neutro' ? 'text-dim' : COR_DO_TOM[tom];
  return (
    <span className={`inline-flex items-center gap-2 text-legenda font-medium whitespace-nowrap ${texto}`}>
      <span className={`w-2 h-2 rounded-full shrink-0 ${ponto[tom]}`} />
      {children}
    </span>
  );
}

/**
 * Aviso dentro de uma tela. 'risco' (âmbar ou vermelho) leva ícone; 'info'
 * não leva. Use pouco: regra fixa vai no "?" do bloco.
 */
export function Aviso({
  tom = 'info',
  Icon,
  titulo,
  children,
  acao,
  className = '',
}: {
  tom?: 'info' | 'aviso' | 'perigo';
  Icon?: LucideIcon;
  titulo?: ReactNode;
  children?: ReactNode;
  acao?: ReactNode;
  className?: string;
}) {
  const estilo = {
    info: 'bg-card2 border-line2 text-dim',
    aviso: 'bg-yel/10 border-yel/40 text-tx',
    perigo: 'bg-red/10 border-red/40 text-tx',
  }[tom];
  const corIcone = { info: 'text-dim', aviso: 'text-yel', perigo: 'text-red' }[tom];
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${estilo} ${className}`}>
      {Icon && <Icon size={16} className={`shrink-0 mt-0.5 ${corIcone}`} />}
      <div className="min-w-0 flex-1 text-corpo leading-relaxed">
        {titulo && <div className="font-semibold text-tx">{titulo}</div>}
        {children && <div className={titulo ? 'mt-1 text-dim' : ''}>{children}</div>}
      </div>
      {acao && <div className="shrink-0">{acao}</div>}
    </div>
  );
}

/** Lista ou tabela vazia: uma frase, sem emoji nem exclamação. */
export function Vazio({ children }: { children: ReactNode }) {
  return <div className={`${MARGEM} py-8 text-center text-corpo text-dim`}>{children}</div>;
}

/** Chave liga/desliga (a mesma em todo o app). */
export function Chave({
  ligada,
  onChange,
  label,
  disabled = false,
}: {
  ligada: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={`inline-flex items-center gap-3 select-none ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <button
        type="button"
        role="switch"
        aria-checked={ligada}
        disabled={disabled}
        onClick={() => onChange(!ligada)}
        className={`relative w-8 h-5 rounded-full transition-colors shrink-0 ${ligada ? 'bg-gold' : 'bg-line2'}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform ${ligada ? 'bg-card translate-x-3' : 'bg-dim'}`}
        />
      </button>
      <span className="text-corpo text-tx">{label}</span>
    </label>
  );
}

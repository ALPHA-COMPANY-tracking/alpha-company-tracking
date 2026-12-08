import { useMemo, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { formatBRL, reaisToCents } from '@/lib/money';
import { type LinhaImport, parseCsvCustos } from '@/lib/csv';
import { useData } from '@/store/DataProvider';
import { Button } from '@/components/ui';

// Usa ';' como separador (padrão do Excel BR) para não conflitar com
// a vírgula decimal de valores como 60,00.
const EXEMPLO = `data;categoria;descricao;valor
2026-08-20;Chips / Números WhatsApp;Chip novo;60,00
20/08/2026;Ferramentas e SaaS;Assinatura design;199,00`;

export function ImportCsvModal({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const { categorias, importarCustos } = useData();
  const [texto, setTexto] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const linhas: LinhaImport[] = useMemo(
    () => (texto.trim() ? parseCsvCustos(texto, categorias) : []),
    [texto, categorias],
  );
  const validas = linhas.filter((l) => l.ok);
  const invalidas = linhas.filter((l) => !l.ok);

  if (!aberto) return null;

  function lerArquivo(f: File) {
    const reader = new FileReader();
    reader.onload = () => setTexto(String(reader.result ?? ''));
    reader.readAsText(f);
  }

  function importar() {
    const custos = validas.map((l) => l.custo!).filter(Boolean);
    if (custos.length === 0) return;
    importarCustos(custos);
    setTexto('');
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Importar custos (CSV)"
        className="w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card border border-line2 rounded-xl shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h3 className="m-0 text-titulo font-semibold text-tx">Importar custos (CSV)</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-dim2 hover:text-tx transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-3">
          <p className="m-0 text-legenda text-dim leading-relaxed">
            Colunas: <span className="mono text-tx">data; categoria; descrição; valor</span>, separadas por
            <span className="mono text-tx"> ;</span> (padrão do Excel BR). Datas em <span className="mono">AAAA-MM-DD</span> ou
            <span className="mono"> DD/MM/AAAA</span>; valores como <span className="mono">1.234,56</span>.
          </p>

          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && lerArquivo(e.target.files[0])}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button Icon={Upload} onClick={() => fileRef.current?.click()}>
              Escolher arquivo
            </Button>
            <Button variante="discreto" onClick={() => setTexto(EXEMPLO)}>
              Usar exemplo
            </Button>
          </div>

          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={EXEMPLO}
            rows={6}
            aria-label="Conteúdo do CSV"
            className="w-full px-3 py-2 rounded-lg bg-card2 border border-line2 text-legenda text-tx mono outline-none focus:border-gold placeholder:text-dim2 resize-y"
          />

          {/* Prévia: separada por linha fina, sem caixa dentro da janela. */}
          {linhas.length > 0 && (
            <div className="border-t border-line pt-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-legenda">
                <span className="text-tx">
                  {validas.length} válida{validas.length === 1 ? '' : 's'}
                </span>
                {invalidas.length > 0 && <span className="text-red">{invalidas.length} com erro</span>}
                <span className="text-dim ml-auto">
                  Total <span className="mono text-tx">{formatBRL(validas.reduce((a, l) => a + reaisToCents(l.custo!.valor), 0))}</span>
                </span>
              </div>
              <div className="mt-2 max-h-48 overflow-y-auto divide-y divide-line">
                {linhas.map((l, i) => (
                  <div key={i} className={`py-2 text-legenda flex items-center justify-between gap-3 ${l.ok ? 'text-dim' : 'text-red'}`}>
                    <span className="truncate mono">{l.ok ? `${l.custo!.data} · ${l.custo!.descricao}` : l.original}</span>
                    <span className="shrink-0 mono whitespace-nowrap">{l.ok ? formatBRL(reaisToCents(l.custo!.valor)) : l.erro}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-line">
          <Button onClick={onClose}>Cancelar</Button>
          <Button variante="principal" onClick={importar} disabled={validas.length === 0}>
            Importar {validas.length > 0 ? validas.length : ''}
          </Button>
        </div>
      </div>
    </div>
  );
}

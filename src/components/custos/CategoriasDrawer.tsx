import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useData } from '@/store/DataProvider';
import { PALETA_CATEGORIAS, corDaCategoria } from '@/lib/cores';
import { Button, CAMPO, Chave } from '@/components/ui';
import { ConfirmDialog } from '@/components/ConfirmDialog';

// Só tons da marca: escala do dourado e neutros quentes.
const CORES = PALETA_CATEGORIAS;

export function CategoriasDrawer({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const { categorias, custos, addCategoria, updateCategoria, deleteCategoria } = useData();
  const [novoNome, setNovoNome] = useState('');
  const [novaCor, setNovaCor] = useState<string>(CORES[0]);
  const [confirmar, setConfirmar] = useState<string | null>(null);

  /** Quantos lançamentos usam esta categoria (ficarão "Sem categoria"). */
  const usos = (id: string) => custos.filter((c) => c.categoria_id === id).length;

  function excluir(id: string) {
    deleteCategoria(id);
    setConfirmar(null);
  }

  function criar() {
    if (!novoNome.trim()) return;
    addCategoria({
      nome: novoNome.trim(),
      cor: novaCor,
      icone: 'ellipsis',
      ativo: true,
      ordem: categorias.length,
    });
    setNovoNome('');
  }

  const aExcluir = confirmar ? categorias.find((c) => c.id === confirmar) : undefined;
  const usosAExcluir = confirmar ? usos(confirmar) : 0;

  return (
    <div className={`fixed inset-0 z-[60] ${aberto ? '' : 'invisible pointer-events-none'}`} onClick={onClose}>
      <div className="absolute inset-0 bg-black/50" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Gerenciar categorias"
        className={`absolute top-0 right-0 h-full w-full max-w-sm bg-card border-l border-line2 flex flex-col shadow-lg ${
          aberto ? '' : 'translate-x-full'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line shrink-0">
          <h3 className="m-0 text-titulo font-semibold text-tx">Gerenciar categorias</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-dim2 hover:text-tx transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 border-b border-line shrink-0">
          <label htmlFor="nova-categoria" className="block text-legenda font-medium text-dim mb-2">
            Nova categoria
          </label>
          <div className="flex gap-2 mb-3">
            <input
              id="nova-categoria"
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && criar()}
              placeholder="Nome da categoria"
              className={`${CAMPO} flex-1 min-w-0`}
            />
            <Button variante="principal" Icon={Plus} onClick={criar}>
              Adicionar
            </Button>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Cor da nova categoria">
            {CORES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNovaCor(c)}
                aria-pressed={novaCor === c}
                aria-label={`Cor ${c}`}
                className={`w-5 h-5 rounded-full ${novaCor === c ? 'ring-2 ring-tx ring-offset-2 ring-offset-card' : ''}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {categorias.map((cat) => (
            <div key={cat.id} className="flex items-center gap-3 px-5 py-2 hover:bg-hover transition-colors">
              <span className="w-3 h-3 rounded-full shrink-0" style={{ background: corDaCategoria(cat.cor, categorias.indexOf(cat)) }} />
              <input
                value={cat.nome}
                onChange={(e) => updateCategoria(cat.id, { nome: e.target.value })}
                aria-label="Nome da categoria"
                className={`flex-1 min-w-0 bg-transparent text-corpo outline-none border-b border-transparent focus:border-line2 ${
                  cat.ativo ? 'text-tx' : 'text-dim2 line-through'
                }`}
              />
              <span title={cat.ativo ? 'Ativa' : 'Desativada'} className="shrink-0 inline-flex">
                <Chave
                  ligada={cat.ativo}
                  onChange={(v) => updateCategoria(cat.id, { ativo: v })}
                  label={<span className="sr-only">{cat.ativo ? 'Ativa' : 'Desativada'}</span>}
                />
              </span>
              <button
                type="button"
                onClick={() => setConfirmar(cat.id)}
                title="Excluir categoria"
                aria-label="Excluir categoria"
                className="shrink-0 grid place-items-center w-7 h-7 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        {/* Dentro do painel: o clique no fundo do diálogo não fecha a gaveta. */}
        <ConfirmDialog
          aberto={!!aExcluir}
          titulo={`Excluir "${aExcluir?.nome ?? ''}"?`}
          mensagem={
            usosAExcluir > 0
              ? `${usosAExcluir} lançamento${usosAExcluir > 1 ? 's' : ''} ficará${usosAExcluir > 1 ? 'ão' : ''} sem categoria (o valor continua no P&L).`
              : 'Nenhum lançamento usa esta categoria.'
          }
          onConfirmar={() => confirmar && excluir(confirmar)}
          onCancelar={() => setConfirmar(null)}
        />
      </div>
    </div>
  );
}

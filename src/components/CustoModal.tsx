import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CustoVariavel } from '@/types';
import { hojeIso } from '@/lib/dates';
import { reaisToCents } from '@/lib/money';
import { useData } from '@/store/DataProvider';
import { MoneyInput } from '@/components/MoneyInput';
import { Button, Chave } from '@/components/ui';

type Rascunho = Omit<CustoVariavel, 'id'>;

/**
 * Campo do formulário. Mesma altura do MoneyInput compacto (py-2), que fica
 * lado a lado com a data; por isso não usa o CAMPO (h-9) de ui.tsx.
 */
const CAMPO_FORM =
  'w-full px-3 py-2 rounded-lg bg-card2 border border-line2 text-corpo text-tx placeholder:text-dim2 outline-none focus:border-gold';

function vazio(): { data: string; categoria_id: string; descricao: string; cents: number; mensal: boolean; observacao: string } {
  return { data: hojeIso(), categoria_id: '', descricao: '', cents: 0, mensal: false, observacao: '' };
}

export function CustoModal({
  aberto,
  onClose,
  editar,
}: {
  aberto: boolean;
  onClose: () => void;
  editar?: CustoVariavel | null;
}) {
  const { categorias, addCusto, updateCusto } = useData();
  const [form, setForm] = useState(vazio());
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    if (editar) {
      setForm({
        data: editar.data,
        categoria_id: editar.categoria_id ?? '',
        descricao: editar.descricao,
        cents: reaisToCents(editar.valor),
        mensal: editar.recorrencia === 'mensal',
        observacao: editar.observacao ?? '',
      });
    } else {
      setForm((f) => ({ ...vazio(), categoria_id: f.categoria_id || categorias[0]?.id || '' }));
    }
    setErro('');
  }, [aberto, editar, categorias]);

  if (!aberto) return null;

  function montar(): Rascunho | null {
    if (!form.descricao.trim()) {
      setErro('Descreva o custo.');
      return null;
    }
    if (form.cents <= 0) {
      setErro('Informe um valor maior que zero.');
      return null;
    }
    return {
      data: form.data,
      categoria_id: form.categoria_id || null,
      descricao: form.descricao.trim(),
      valor: form.cents / 100,
      recorrencia: form.mensal ? 'mensal' : 'unico',
      recorrencia_fim: null,
      ratear_por_dias: true,
      observacao: form.observacao.trim() || null,
    };
  }

  function salvar(fechar: boolean) {
    const r = montar();
    if (!r) return;
    if (editar) updateCusto(editar.id, r);
    else addCusto(r);
    if (fechar) onClose();
    else setForm((f) => ({ ...vazio(), categoria_id: f.categoria_id, data: f.data })); // salvar e adicionar outro
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editar ? 'Editar custo' : 'Adicionar custo'}
        className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card border border-line2 rounded-xl shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h3 className="m-0 text-titulo font-semibold text-tx">{editar ? 'Editar custo' : 'Adicionar custo'}</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-dim2 hover:text-tx transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Data">
              <input
                type="date"
                value={form.data}
                onChange={(e) => setForm({ ...form, data: e.target.value })}
                className={CAMPO_FORM}
              />
            </Campo>
            <Campo label="Valor">
              <MoneyInput cents={form.cents} onChange={(c) => setForm({ ...form, cents: c })} autoFocus compacto />
            </Campo>
          </div>

          <Campo label="Categoria">
            <select
              value={form.categoria_id}
              onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}
              className={CAMPO_FORM}
            >
              {categorias
                .filter((c) => c.ativo)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </select>
          </Campo>

          <Campo label="Descrição">
            <input
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              placeholder="Ex.: chip novo, UGC criador A"
              className={CAMPO_FORM}
            />
          </Campo>

          <Chave
            ligada={form.mensal}
            onChange={(v) => setForm({ ...form, mensal: v })}
            label={`Repete todo mês, cobrado cheio no dia ${Number(form.data.slice(8, 10)) || 1}`}
          />

          <Campo label="Observação (opcional)">
            <input
              value={form.observacao}
              onChange={(e) => setForm({ ...form, observacao: e.target.value })}
              className={CAMPO_FORM}
            />
          </Campo>

          {erro && <div className="text-corpo text-red">{erro}</div>}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-4 border-t border-line">
          {!editar && <Button onClick={() => salvar(false)}>Salvar e adicionar outro</Button>}
          <Button variante="principal" onClick={() => salvar(true)}>
            Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-legenda font-medium text-dim mb-2">{label}</span>
      {children}
    </label>
  );
}

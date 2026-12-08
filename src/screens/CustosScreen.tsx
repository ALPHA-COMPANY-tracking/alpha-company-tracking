import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { CustoVariavel, Periodo } from '@/types';
import { formatPeriodo, mesKey, parseYmd } from '@/lib/dates';
import { type Cents, formatBRL } from '@/lib/money';
import { cobrancasNoPeriodo } from '@/lib/pnl';
import { corDaCategoria } from '@/lib/cores';
import { useData } from '@/store/DataProvider';
import { CustoModal } from '@/components/CustoModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ImportCsvModal } from '@/components/custos/ImportCsvModal';
import { CategoriasDrawer } from '@/components/custos/CategoriasDrawer';
import { Button, CAMPO, Faixa, MARGEM, PageTitle, Panel, Stat, TD, TH, Vazio } from '@/components/ui';

/** Célula de tabela: a primeira e a última coluna ficam na margem do bloco. */
const CEL = 'px-3 first:pl-4 lg:first:pl-5 last:pr-4 lg:last:pr-5';

/** Botão só com ícone, dentro da linha da tabela. */
const BOTAO_ICONE = 'grid place-items-center w-8 h-8 rounded-lg text-dim2 hover:text-tx hover:bg-hover transition-colors';

export function CustosScreen({ periodo }: { periodo: Periodo }) {
  const { custos, categorias, deleteCusto } = useData();
  const catMap = new Map(categorias.map((c) => [c.id, c]));

  const [editar, setEditar] = useState<CustoVariavel | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [importAberto, setImportAberto] = useState(false);
  const [drawerAberto, setDrawerAberto] = useState(false);
  const [excluir, setExcluir] = useState<CustoVariavel | null>(null);
  const [filtroCat, setFiltroCat] = useState('');
  const [busca, setBusca] = useState('');

  // Custos COBRADOS no período: o mensal entra cheio no dia dele, todo mês
  // (programado — 03/11/2026). `dia` é a última cobrança dentro do período.
  const doPeriodo = useMemo(
    () =>
      custos
        .map((c) => {
          const cobrancas = cobrancasNoPeriodo(c, periodo);
          return { c, cobrancas, dia: cobrancas[cobrancas.length - 1] ?? c.data, valor: (cobrancas.length * Math.round(c.valor * 100)) as Cents };
        })
        .filter((x) => x.valor > 0)
        .sort((a, b) => b.dia.localeCompare(a.dia)),
    [custos, periodo],
  );

  const total = doPeriodo.reduce((a, x) => a + x.valor, 0);
  // Programado por mês: os custos mensais ativos no fim do período.
  const mensaisAtivos = custos.filter(
    (c) => c.recorrencia === 'mensal' && c.data <= periodo.fim && (!c.recorrencia_fim || mesKey(c.recorrencia_fim) >= mesKey(periodo.fim)),
  );
  const programado = mensaisAtivos.reduce((s, c) => s + Math.round(c.valor * 100), 0);

  const porCategoria = new Map<string | null, Cents>();
  for (const { c, valor } of doPeriodo) porCategoria.set(c.categoria_id, (porCategoria.get(c.categoria_id) ?? 0) + valor);
  const maior = [...porCategoria.entries()].sort((a, b) => b[1] - a[1])[0];
  const maiorNome = maior ? catMap.get(maior[0] ?? '')?.nome ?? 'Sem categoria' : '—';

  const filtrados = doPeriodo.filter(({ c }) => {
    if (filtroCat && c.categoria_id !== filtroCat) return false;
    if (busca && !c.descricao.toLowerCase().includes(busca.toLowerCase())) return false;
    return true;
  });

  /** Pontinho da categoria (a mesma cor da Demonstração de resultados). */
  const ponto = (id: string | null) => {
    const cat = catMap.get(id ?? '');
    if (!cat) return <span className="w-2 h-2 rounded-full shrink-0 bg-dim2" />;
    return <span className="w-2 h-2 rounded-full shrink-0" style={{ background: corDaCategoria(cat.cor, categorias.indexOf(cat)) }} />;
  };

  function abrirAdd() {
    setEditar(null);
    setModalAberto(true);
  }
  function abrirEdit(c: CustoVariavel) {
    setEditar(c);
    setModalAberto(true);
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle
        title="Custos variáveis"
        sub={formatPeriodo(periodo.inicio, periodo.fim)}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setDrawerAberto(true)}>Categorias</Button>
            <Button Icon={Upload} onClick={() => setImportAberto(true)}>
              Importar CSV
            </Button>
            <Button variante="principal" Icon={Plus} onClick={abrirAdd}>
              Adicionar custo
            </Button>
          </div>
        }
      />

      {/* Custo programado é dinheiro saindo como esperado: fica neutro. */}
      <Faixa cols="grid-cols-1 sm:grid-cols-3">
        <Stat label="Total do período" value={formatBRL(total)} tom="marca" sub={`${doPeriodo.length} lançamentos`} />
        <Stat label="Maior categoria" value={maiorNome} sub={maior ? formatBRL(maior[1]) : undefined} />
        <Stat
          label="Programado por mês"
          value={formatBRL(programado)}
          sub={`${mensaisAtivos.length} custo${mensaisAtivos.length === 1 ? '' : 's'} mensa${mensaisAtivos.length === 1 ? 'l' : 'is'}, cada um no seu dia`}
        />
      </Faixa>

      <Panel
        title="Lançamentos"
        right={
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar descrição"
              aria-label="Buscar descrição"
              className={`${CAMPO} w-44`}
            />
            <select value={filtroCat} onChange={(e) => setFiltroCat(e.target.value)} aria-label="Categoria" className={CAMPO}>
              <option value="">Todas as categorias</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
        }
      >
        {filtrados.length === 0 ? (
          <Vazio>Nenhum custo neste período. Adicione um custo, importe um CSV ou troque o período no topo.</Vazio>
        ) : (
          <>
            {/* Computador: tabela */}
            <table className="w-full hidden md:table">
              <thead>
                <tr className="border-b border-line">
                  <th className={`${TH} ${CEL}`}>Data</th>
                  <th className={`${TH} ${CEL}`}>Categoria</th>
                  <th className={`${TH} ${CEL} w-full`}>Descrição</th>
                  <th className={`${TH} ${CEL} text-right`}>Valor</th>
                  <th className={`${TH} ${CEL}`}>Recorrência</th>
                  <th className={`${TH} ${CEL}`}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtrados.map(({ c, valor, dia, cobrancas }) => {
                  const cat = catMap.get(c.categoria_id ?? '');
                  return (
                    <tr key={c.id} className="align-top hover:bg-hover transition-colors">
                      <td className={`${TD} ${CEL} mono text-tx2 whitespace-nowrap`}>{fmtData(dia)}</td>
                      <td className={`${TD} ${CEL} whitespace-nowrap`}>
                        <span className="inline-flex items-center gap-2 text-tx2">
                          {ponto(c.categoria_id)}
                          {cat?.nome ?? 'Sem categoria'}
                        </span>
                      </td>
                      <td className={`${TD} ${CEL}`}>{c.descricao}</td>
                      <td className={`${TD} ${CEL} mono font-medium text-right whitespace-nowrap`}>
                        {formatBRL(valor)}
                        {cobrancas.length > 1 && (
                          <div className="text-legenda text-dim2 font-normal">
                            {cobrancas.length}× {formatBRL(Math.round(c.valor * 100))}
                          </div>
                        )}
                      </td>
                      <td className={`${TD} ${CEL} whitespace-nowrap ${c.recorrencia === 'mensal' ? 'text-tx2' : 'text-dim'}`}>
                        {c.recorrencia === 'mensal' ? `Mensal, dia ${parseYmd(c.data).d}` : 'Único'}
                      </td>
                      <td className={`${TD} ${CEL} whitespace-nowrap`}>
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => abrirEdit(c)} className={BOTAO_ICONE} title="Editar" aria-label="Editar">
                            <Pencil size={15} />
                          </button>
                          <button type="button" onClick={() => setExcluir(c)} className={BOTAO_ICONE} title="Excluir" aria-label="Excluir">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Celular: um lançamento por linha, com tudo o que a tabela mostra */}
            <div className="md:hidden divide-y divide-line">
              {filtrados.map(({ c, valor, dia, cobrancas }) => {
                const cat = catMap.get(c.categoria_id ?? '');
                return (
                  <div key={c.id} className={`${MARGEM} py-3`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-corpo text-tx font-medium">{c.descricao}</div>
                        <div className="flex items-center gap-2 mt-1 text-legenda text-dim2">
                          {ponto(c.categoria_id)}
                          {cat?.nome ?? 'Sem categoria'} · <span className="mono">{fmtData(dia)}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="mono text-corpo font-medium text-tx whitespace-nowrap">{formatBRL(valor)}</div>
                        {cobrancas.length > 1 && (
                          <div className="mono text-legenda text-dim2 whitespace-nowrap">
                            {cobrancas.length}× {formatBRL(Math.round(c.valor * 100))}
                          </div>
                        )}
                        <div className="text-legenda text-dim2">
                          {c.recorrencia === 'mensal' ? `Mensal, dia ${parseYmd(c.data).d}` : 'Único'}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2 mt-3">
                      <Button pequeno Icon={Pencil} onClick={() => abrirEdit(c)} className="flex-1">
                        Editar
                      </Button>
                      <Button pequeno Icon={Trash2} onClick={() => setExcluir(c)} className="flex-1">
                        Excluir
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Panel>

      <CustoModal aberto={modalAberto} onClose={() => setModalAberto(false)} editar={editar} />
      <ImportCsvModal aberto={importAberto} onClose={() => setImportAberto(false)} />
      <CategoriasDrawer aberto={drawerAberto} onClose={() => setDrawerAberto(false)} />
      <ConfirmDialog
        aberto={!!excluir}
        titulo="Excluir custo?"
        mensagem={excluir ? `"${excluir.descricao}" será removido permanentemente.` : ''}
        onConfirmar={() => {
          if (excluir) deleteCusto(excluir.id);
          setExcluir(null);
        }}
        onCancelar={() => setExcluir(null)}
      />
    </div>
  );
}

function fmtData(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

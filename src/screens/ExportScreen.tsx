import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { Periodo } from '@/types';
import { formatBRL } from '@/lib/money';
import { formatPeriodo } from '@/lib/dates';
import { calcularPnl } from '@/lib/pnl';
import { exportarCsvCustos, exportarXlsx } from '@/lib/export';
import { useData } from '@/store/DataProvider';
import { Button, Faixa, MARGEM, PageTitle, Panel, Stat } from '@/components/ui';

export function ExportScreen({ periodo }: { periodo: Periodo }) {
  const { dailies, custos, categorias, pedidos } = useData();
  const [gerando, setGerando] = useState(false);
  const pnl = useMemo(() => calcularPnl(dailies, custos, periodo, {}, pedidos), [dailies, custos, periodo, pedidos]);

  async function baixarExcel() {
    setGerando(true);
    try {
      await exportarXlsx(dailies, custos, categorias, periodo, pedidos);
    } finally {
      setGerando(false);
    }
  }

  const rangeLabel = formatPeriodo(periodo.inicio, periodo.fim);

  return (
    <div className="flex flex-col gap-4 lg:gap-5 max-w-3xl w-full">
      <PageTitle title="Exportador" sub={rangeLabel} />

      {/* O que vai no arquivo. Cor só onde quer dizer algo: receita entrou,
          lucro conforme o sinal; custo é esperado e fica neutro. */}
      <Faixa>
        <Stat label="Receita" value={formatBRL(pnl.receita_aprovada)} tom={pnl.receita_aprovada > 0 ? 'bom' : 'neutro'} />
        <Stat label="Custos totais" value={formatBRL(pnl.custos_totais_reais)} />
        <Stat label="Lucro real" value={formatBRL(pnl.lucro_real)} tom={pnl.lucro_real < 0 ? 'ruim' : pnl.lucro_real > 0 ? 'bom' : 'neutro'} />
        <Stat label="Lançamentos" value={String(pnl.qtd_lancamentos)} />
      </Faixa>

      <Panel
        title="Arquivos"
        info={
          <p className="m-0">
            Os valores saem como número real com formato de moeda: dá para somar e filtrar direto no Excel ou no Google Sheets. O arquivo
            cobre exatamente o período selecionado no topo (<span className="mono">{rangeLabel}</span>).
          </p>
        }
      >
        <div className="divide-y divide-line">
          <div className={`${MARGEM} py-4 flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <div className="text-corpo font-semibold text-tx">Excel (.xlsx)</div>
              <div className="mt-1 text-legenda text-dim">3 abas: Resumo P&L, Custos variáveis e Diário</div>
            </div>
            <Button variante="principal" Icon={Download} carregando={gerando} onClick={baixarExcel}>
              {gerando ? 'Gerando…' : 'Baixar Excel'}
            </Button>
          </div>
          <div className={`${MARGEM} py-4 flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <div className="text-corpo font-semibold text-tx">CSV</div>
              <div className="mt-1 text-legenda text-dim">Custos variáveis do período. Dá para importar de volta em Custos variáveis.</div>
            </div>
            <Button Icon={Download} onClick={() => exportarCsvCustos(custos, categorias, periodo)}>
              Baixar CSV
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}

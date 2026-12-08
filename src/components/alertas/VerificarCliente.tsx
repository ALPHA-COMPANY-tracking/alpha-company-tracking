// Antes de agendar: CPF ou WhatsApp → a cliente já tem pedido aqui?
import { useState } from 'react';
import { Search, TriangleAlert } from 'lucide-react';
import { formatBRL, reaisToCents } from '@/lib/money';
import { formatDiaMes } from '@/lib/dates';
import { type NivelAlerta, nivelDoAlerta } from '@/lib/clientes';
import { type PedidoVerificado, verificarCliente } from '@/lib/clientesApi';
import { situacaoDoPedido } from '@/lib/indicadores';
import { EtiquetaAlerta } from '@/components/alertas/SeloAlerta';
import { Button, CAMPO, Status, TD, TH } from '@/components/ui';

const FRASE: Record<NivelAlerta, string> = {
  roubo: 'Esta cliente já teve pedido roubado. Não agende sem confirmar.',
  frustracao: 'Esta cliente já frustrou um pedido (devolveu, cancelou ou não pagou). Confirme antes de agendar.',
  duplicado: 'Esta cliente já tem um pedido em aberto. Pode ser pedido duplicado.',
  whatsapp: 'Este WhatsApp já foi usado por outra pessoa (outro CPF). Confirme quem é antes de agendar.',
  recompra: 'Cliente que já comprou e pagou. Pode agendar.',
};

/** Célula da tabela de resultado (o bloco em volta já dá a margem). */
const CEL = 'pr-4 last:pr-0';

/** "saiu_para_entrega" → "Saiu para entrega". */
function etapa(status: string | null): string {
  const s = (status ?? '').replace(/_/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—';
}

export function VerificarCliente() {
  const [cpf, setCpf] = useState('');
  const [tel, setTel] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [res, setRes] = useState<PedidoVerificado[] | null>(null);

  async function verificar() {
    setErro(null);
    setRes(null);
    setOcupado(true);
    const r = await verificarCliente(cpf, tel);
    setOcupado(false);
    if (!r.ok) return setErro(r.aviso);
    setRes(r.pedidos);
  }

  const nivel = res ? nivelDoAlerta(res) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <label className="block">
          <span className="block text-legenda font-medium text-dim mb-2">CPF</span>
          <input
            value={cpf}
            onChange={(e) => setCpf(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            className={`${CAMPO} w-full mono`}
          />
        </label>
        <label className="block">
          <span className="block text-legenda font-medium text-dim mb-2">WhatsApp</span>
          <input
            value={tel}
            onChange={(e) => setTel(e.target.value)}
            inputMode="tel"
            autoComplete="off"
            placeholder="(11) 99999-9999"
            className={`${CAMPO} w-full mono`}
          />
        </label>
        <Button
          variante="principal"
          Icon={Search}
          carregando={ocupado}
          onClick={verificar}
          disabled={!cpf.trim() && !tel.trim()}
        >
          Verificar
        </Button>
      </div>
      <p className="m-0 text-legenda text-dim2">
        Preencha um dos dois, ou os dois. O CPF e o WhatsApp não ficam guardados: são comparados por um código.
      </p>

      {erro && (
        <div className="flex items-start gap-2 text-corpo text-tx2">
          <TriangleAlert size={15} className="text-yel shrink-0 mt-0.5" />
          {erro}
        </div>
      )}

      {/* Resultado: separado por linha fina (o bloco em volta já tem borda). */}
      {res && (
        <div className="border-t border-line pt-4 flex flex-col gap-3">
          {nivel ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <EtiquetaAlerta nivel={nivel} />
              <span className="text-corpo text-tx">{FRASE[nivel]}</span>
            </div>
          ) : (
            <div className="text-corpo font-medium text-grn">Nenhum pedido anterior com esse CPF ou WhatsApp. Pode agendar.</div>
          )}
          {res.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap">
                <thead>
                  <tr className="border-b border-line">
                    <th className={`${TH} ${CEL}`}>Pedido</th>
                    <th className={`${TH} ${CEL}`}>Data</th>
                    <th className={`${TH} ${CEL}`}>Etapa</th>
                    <th className={`${TH} ${CEL}`}>Achado por</th>
                    <th className={`${TH} ${CEL} text-right`}>Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {res.map((p, i) => {
                    const s = situacaoDoPedido(p.status);
                    return (
                      <tr key={i}>
                        <td className={`${TD} ${CEL} mono`}>#{p.numero ?? '—'}</td>
                        <td className={`${TD} ${CEL} mono text-tx2`}>{formatDiaMes(p.data)}</td>
                        <td className={`${TD} ${CEL}`}>
                          {/* Vermelho = frustrou, verde = pagou: a cor diz o que houve. */}
                          <Status tom={s === 'frustracao' ? 'ruim' : s === 'pago' ? 'bom' : 'neutro'}>{etapa(p.status)}</Status>
                          {p.vendedor && <span className="ml-2 text-legenda text-dim2">{p.vendedor}</span>}
                        </td>
                        <td className={`${TD} ${CEL} text-tx2`}>{p.por === 'cpf' ? 'CPF' : 'WhatsApp'}</td>
                        <td className={`${TD} ${CEL} mono text-right`}>{formatBRL(reaisToCents(p.valor))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

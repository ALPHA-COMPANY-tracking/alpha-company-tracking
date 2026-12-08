// ─────────────────────────────────────────────────────────────
// Integração Facebook: as contas de anúncio que entram no P&L, o cadastro
// delas (Importar BM / Manual), o câmbio do dólar (PTAX + spread + IOF), o
// imposto das contas em real e o gasto sincronizado — o mesmo que o
// BlueSales mostra.
//
// Visual (Unslop, 12/2026): uma camada de bloco só (nada de caixa dentro de
// caixa), explicações no "?" de cada bloco e o câmbio efetivo de hoje como
// o único número dourado da tela.
// ─────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, ChevronRight, Pencil, Plus, RefreshCw, Save, Trash2, TriangleAlert } from 'lucide-react';
import { formatBRL, reaisToCents } from '@/lib/money';
import { addDias, hojeIso } from '@/lib/dates';
import { haQuanto } from '@/lib/saudacao';
import { useData } from '@/store/DataProvider';
import { Aviso, Button, CAMPO, Filtros, MARGEM, PageTitle, Panel, Stat, TD, TH, Vazio } from '@/components/ui';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  type CambioAoVivo,
  type ContaCadastro,
  type ContaMeta,
  type RegraDolar,
  type ResultadoBusca,
  type RespostaMeta,
  sincronizarPeriodoMeta,
  buscarNomesMeta,
  cadastrarContasMeta,
  cadastrarManualMeta,
  ehPtax,
  listarContasMeta,
  metaDisponivel,
  ordemDasRegras,
  regraDoDia,
  redetectarContasMeta,
  removerContaMeta,
  salvarConfigMeta,
  sincronizarMeta,
} from '@/lib/metaAds';

/** 'YYYY-MM-DD' → 'DD/MM/YYYY'. */
function formatData(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/** 5.4 → "5,40"; aceita de volta "5,4" ou "5.40". */
const numBR = (n: number, casas = 2) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: 4 });
const lerNum = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));

/** "desde" da taxa que já valia antes de qualquer troca. */
const SEMPRE = '0001-01-01';
/** Primeiro dia puxado do Meta (antes disso o gasto foi lançado à mão). */
const INICIO_INTEGRACAO = '2026-09-15';

/** Primeira coluna e última coluna de tabela alinhadas com o título do bloco. */
const COL1 = 'pl-4 lg:pl-5 pr-3';
const COLN = 'pl-3 pr-4 lg:pr-5';
/** Célula com outra cor de texto. Troca a cor do TD em vez de somar: no CSS
 *  gerado o text-tx vem depois de text-dim/text-dim2 e venceria. */
const tdCor = (cor: string) => TD.replace('text-tx', cor);

/** Rótulo em cima de um campo. */
const ROTULO = 'block mb-1 text-legenda font-medium text-dim';
/** Campo de várias linhas: o mesmo CAMPO, com altura livre. */
const AREA = CAMPO.replace('h-9', 'h-auto py-2');

/**
 * Recado dentro de um bloco: uma linha inteira com fio em cima, sem caixa.
 * `risco` leva o ícone e o fundo âmbar; o resto fica em texto neutro.
 */
function Recado({ risco = false, fio = true, children }: { risco?: boolean; fio?: boolean; children: ReactNode }) {
  return (
    <div
      className={`${MARGEM} py-3 flex items-start gap-2 text-corpo leading-relaxed ${fio ? 'border-t border-line' : ''} ${
        risco ? 'bg-yel/10 text-tx' : 'text-dim'
      }`}
    >
      {risco && <TriangleAlert size={15} className="text-yel shrink-0 mt-0.5" />}
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/** Marcador de item escolhido numa lista (dourado quando marcado). */
function Marca({ marcada }: { marcada: boolean }) {
  return (
    <span
      className={`grid place-items-center shrink-0 w-4 h-4 rounded-full border ${
        marcada ? 'bg-gold border-gold text-ongold' : 'border-line2'
      }`}
    >
      {marcada && <Check size={11} strokeWidth={3} />}
    </span>
  );
}

export function FacebookScreen() {
  const { dailies, recarregar } = useData();

  // ── Contas e configuração ──
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [contas, setContas] = useState<ContaMeta[]>([]);
  const [cadastro, setCadastro] = useState<ContaCadastro[] | null>(null);
  const [salvas, setSalvas] = useState<string[]>([]);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [imposto, setImposto] = useState('');
  const [cfg, setCfg] = useState<{ cotacao: number | null; imposto: number } | null>(null);
  const [historico, setHistorico] = useState<{ aPartir: RegraDolar[]; dias: Record<string, number> }>({ aPartir: [], dias: {} });
  const [cambio, setCambio] = useState<CambioAoVivo | null>(null);
  const [temCotacoes, setTemCotacoes] = useState(true);
  const [migracao, setMigracao] = useState(true);
  const [salvando, setSalvando] = useState<'contas' | 'cotacao' | 'imposto' | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!metaDisponivel) return;
    listarContasMeta().then((r) => {
      setCarregando(false);
      if (!r.ok) return setErro(r.aviso);
      setContas(r.contas);
      setCadastro(r.cadastro);
      setSalvas(r.config.contas);
      setMarcadas(new Set(r.config.contas));
      setCfg({ cotacao: r.config.cotacao_usd, imposto: r.config.imposto_brl_pct });
      setHistorico({ aPartir: r.config.cotacoes_usd ?? [], dias: r.config.cotacoes_dia ?? {} });
      setTemCotacoes(Boolean(r.cotacoes));
      setCambio(r.cambio ?? null);
      setImposto(numBR(r.config.imposto_brl_pct, 1));
      setMigracao(r.migracao);
    });
  }, []);

  const selecaoMudou = marcadas.size !== salvas.length || salvas.some((id) => !marcadas.has(id));

  // Contas para marcar: as do cadastro (antes da migração 0020, as que o
  // token da Vercel enxerga). Uma marcada que saiu do cadastro continua
  // aparecendo, para dar para desmarcar.
  const lista = useMemo((): (ContaMeta & { token?: ContaCadastro['token'] })[] => {
    if (!cadastro) return contas;
    const fora = salvas
      .filter((id) => !cadastro.some((c) => c.id === id))
      .map((id) => ({ id, nome: `Conta ${id}`, moeda: '—', ativa: false, status: 'Fora do cadastro', business: null }));
    return [...cadastro, ...fora];
  }, [cadastro, contas, salvas]);

  /** O cadastro mudou (importou, removeu, re-detectou). */
  function cadastroMudou(novo: ContaCadastro[], contasSalvas: string[], removida?: string) {
    setCadastro(novo);
    setSalvas(contasSalvas);
    if (removida) {
      setMarcadas((atual) => {
        const nova = new Set(atual);
        nova.delete(removida);
        return nova;
      });
    }
  }

  /**
   * Taxa do dólar: grava (a partir de um dia, ou o dólar de um dia só) e
   * refaz o gasto SÓ dos dias que ela muda — os de antes ficam como estão.
   */
  async function salvarTaxa(
    patch: Parameters<typeof salvarConfigMeta>[0],
    periodo: { desde: string; ate: string },
    feito: string,
  ) {
    setAviso(null);
    setSalvando('cotacao');
    const r = await salvarConfigMeta(patch);
    if (!r.ok) {
      setSalvando(null);
      return setAviso(r.aviso);
    }
    setCfg({ cotacao: r.config.cotacao_usd, imposto: r.config.imposto_brl_pct });
    setHistorico({ aPartir: r.config.cotacoes_usd ?? [], dias: r.config.cotacoes_dia ?? {} });
    const desde = periodo.desde < INICIO_INTEGRACAO ? INICIO_INTEGRACAO : periodo.desde;
    const sync = desde <= periodo.ate ? await sincronizarPeriodoMeta(desde, periodo.ate) : null;
    if (sync?.ok) await recarregar();
    // O câmbio de hoje muda com o spread/IOF novo: busca de novo.
    const atual = await listarContasMeta();
    if (atual.ok) setCambio(atual.cambio ?? null);
    setSalvando(null);
    const dias = desde === periodo.ate ? formatData(desde) : `${formatData(desde)} a ${formatData(periodo.ate)}`;
    setAviso(
      !sync
        ? `${feito} Nenhum dia sincronizado mudou.`
        : sync.ok
          ? `${feito} Gasto de ${dias} refeito; os outros dias não mudaram.`
          : `${feito} A sincronização falhou (${sync.aviso}). Toque em Sincronizar agora.`,
    );
  }

  async function salvar(qual: 'contas' | 'imposto') {
    setAviso(null);
    const patch = qual === 'contas' ? { contas: [...marcadas] } : { imposto_brl_pct: lerNum(imposto) };
    setSalvando(qual);
    const r = await salvarConfigMeta(patch);
    setSalvando(null);
    if (!r.ok) return setAviso(r.aviso);
    setSalvas(r.config.contas);
    setCfg({ cotacao: r.config.cotacao_usd, imposto: r.config.imposto_brl_pct });
    setAviso(
      qual === 'contas'
        ? 'Seleção salva. Toque em Sincronizar agora para refazer o gasto com as contas novas.'
        : 'Salvo. Vale a partir da próxima sincronização.',
    );
  }

  // ── Sincronização ──
  const [ocupado, setOcupado] = useState<'sincronizar' | 'comparar' | null>(null);
  const [resposta, setResposta] = useState<RespostaMeta | null>(null);
  const ultimaSync = useMemo(() => {
    const vezes = dailies.map((d) => d.ads_sincronizado_em).filter((v): v is string => !!v);
    return vezes.length ? Math.max(...vezes.map((v) => Date.parse(v))) : null;
  }, [dailies]);

  async function sincronizar() {
    setOcupado('sincronizar');
    // Refaz tudo o que vem do Meta (o servidor começa em 15/09, quando a
    // integração começou): pega os ajustes que o Meta faz nos dias seguintes.
    const r = await sincronizarMeta({ desde: addDias(hojeIso(), -29) });
    setResposta(r);
    if (r.ok) await recarregar();
    setOcupado(null);
  }

  async function comparar() {
    // Os 7 dias antes de ontem: já fechados, com o valor do BlueSales na
    // dashboard. Não grava nada — só mostra lado a lado.
    setOcupado('comparar');
    const hoje = hojeIso();
    setResposta(await sincronizarMeta({ desde: addDias(hoje, -8), ate: addDias(hoje, -2), simular: true }));
    setOcupado(null);
  }

  // ── Gasto sincronizado: últimos 30 dias, por conta ──
  const porConta = useMemo(() => {
    const desde = addDias(hojeIso(), -29);
    const soma = new Map<string, { moeda: string; valor: number; reais: number }>();
    for (const d of dailies) {
      if (d.data < desde) continue;
      for (const p of d.ads_detalhe ?? []) {
        const s = soma.get(p.conta) ?? { moeda: p.moeda, valor: 0, reais: 0 };
        s.valor += p.valor;
        s.reais += p.reais;
        soma.set(p.conta, s);
      }
    }
    return [...soma.entries()].map(([conta, s]) => ({ conta, ...s })).sort((a, b) => b.reais - a.reais);
  }, [dailies]);
  const nomeDa = (id: string) => lista.find((c) => c.id === id)?.nome ?? `act_${id}`;

  if (!metaDisponivel) {
    return (
      <div className="flex flex-col gap-4 lg:gap-5">
        <PageTitle title="Integração Facebook" />
        <Panel>
          <Vazio>A Integração Facebook funciona só na versão online da dashboard.</Vazio>
        </Panel>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <PageTitle title="Integração Facebook" />

      {(!migracao || (!carregando && !erro && cadastro === null)) && (
        <Aviso tom="aviso" Icon={TriangleAlert}>
          {!migracao
            ? 'Falta rodar as migrações 0019 e 0020 no Supabase para salvar as escolhas desta tela.'
            : 'Falta rodar a migração 0020 no Supabase para o Cadastro de contas (Importar BM).'}
        </Aviso>
      )}

      {/* Sincronização */}
      <Panel
        title="Sincronização"
        hint={ultimaSync ? `Última sincronização ${haQuanto(ultimaSync)}` : 'Ainda não sincronizou'}
        info={
          <>
            <p className="m-0">
              O gasto dos últimos 3 dias das contas marcadas é buscado no Meta quando a dashboard abre, a cada 10 minutos
              enquanto ela está aberta, no Atualizar e, com ela fechada, algumas vezes por dia e antes do fechamento das
              23h. O Meta ainda ajusta um dia depois que ele acaba.
            </p>
            <p className="m-0">
              Sincronizar agora refaz os últimos 30 dias, nunca antes de 15/09, quando a integração começou. Os dias
              lançados à mão antes disso não mudam.
            </p>
            <p className="m-0">
              Comparar busca no Meta os 7 dias antes de ontem e mostra ao lado do valor da dashboard, sem gravar nada.
            </p>
          </>
        }
      >
        <div className={`${MARGEM} py-4 flex flex-wrap gap-2`}>
          <Button
            variante="principal"
            Icon={RefreshCw}
            carregando={ocupado === 'sincronizar'}
            disabled={ocupado !== null}
            onClick={sincronizar}
          >
            Sincronizar agora
          </Button>
          <Button carregando={ocupado === 'comparar'} disabled={ocupado !== null} onClick={comparar}>
            Comparar com a dashboard (7 dias)
          </Button>
        </div>
        {resposta && <ResultadoMeta r={resposta} />}
      </Panel>

      {/* Contas de anúncio */}
      <Panel
        title="Contas de anúncio"
        hint="Marque as contas cujo gasto entra no P&L"
        info={
          cadastro ? (
            <p className="m-0">
              Aparecem as contas do Cadastro de contas, abaixo. Para uma conta nova: Importar BM com o BM ID, o Access
              Token e o Account ID.
            </p>
          ) : (
            <p className="m-0">
              Aparecem as contas liberadas para o usuário do sistema do token. Para uma conta nova aparecer aqui:
              Configurações do negócio → Usuários do sistema → Atribuir ativos → marque a conta com &quot;Ver
              desempenho&quot;.
            </p>
          )
        }
        right={
          <Button
            variante={selecaoMudou ? 'principal' : 'secundario'}
            pequeno
            Icon={selecaoMudou ? Save : undefined}
            carregando={salvando === 'contas'}
            disabled={!selecaoMudou || salvando !== null || !migracao}
            onClick={() => salvar('contas')}
          >
            {selecaoMudou ? 'Salvar seleção' : 'Seleção salva'}
          </Button>
        }
      >
        {carregando ? (
          <Vazio>Buscando as contas no Meta…</Vazio>
        ) : erro ? (
          <Recado risco fio={false}>
            {erro}
          </Recado>
        ) : lista.length === 0 ? (
          <Vazio>
            {cadastro ? 'Nenhuma conta cadastrada. Importe uma BM em Cadastro de contas, abaixo.' : 'Nenhuma conta liberada para o token.'}
          </Vazio>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={`${TH} pl-4 lg:pl-5 w-8`}>
                    <span className="sr-only">Marcada</span>
                  </th>
                  <th className={`${TH} px-3`}>Conta</th>
                  <th className={`${TH} px-3`}>Moeda</th>
                  <th className={`${TH} px-3`}>Status</th>
                  <th className={`${TH} ${COLN} text-right`}>Última sync</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => {
                  const marcada = marcadas.has(c.id);
                  const sincronizada = salvas.includes(c.id) && ultimaSync;
                  return (
                    <tr
                      key={c.id}
                      onClick={() =>
                        setMarcadas((atual) => {
                          const nova = new Set(atual);
                          if (nova.has(c.id)) nova.delete(c.id);
                          else nova.add(c.id);
                          return nova;
                        })
                      }
                      className={`border-t border-line cursor-pointer transition-colors hover:bg-hover ${marcada ? 'bg-gold/10' : ''}`}
                    >
                      <td className={`${TD} pl-4 lg:pl-5 w-8`}>
                        <Marca marcada={marcada} />
                      </td>
                      <td className={`${TD} px-3 min-w-48`}>
                        <div className="font-medium">{c.nome}</div>
                        <div className="text-legenda mono text-dim2 break-all">
                          act_{c.id}
                          {c.business && ` · ${c.business}`}
                          {c.token === 'falta' && <span className="text-yel"> · sem token</span>}
                        </div>
                      </td>
                      <td className={`${tdCor('text-tx2')} px-3 mono whitespace-nowrap`}>{c.moeda}</td>
                      <td className={`${tdCor(c.ativa ? 'text-tx2' : 'text-dim2')} px-3 whitespace-nowrap`}>{c.status}</td>
                      <td className={`${tdCor('text-dim')} ${COLN} text-right mono whitespace-nowrap`}>
                        {sincronizada
                          ? new Date(ultimaSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Cadastro de contas: Importar BM / Manual */}
      {cadastro && <CadastroContas cadastro={cadastro} imposto={cfg?.imposto ?? 12.5} onMudou={cadastroMudou} />}

      {/* Conversão e imposto */}
      <Panel
        title="Conversão de moeda e imposto"
        info={
          <>
            <p className="m-0">
              O dólar das contas em USD é a PTAX de venda do Banco Central + o spread do banco + o IOF. A PTAX de um dia
              sai por volta das 13h; antes disso, e no fim de semana, vale a do último dia útil, e o gasto de hoje troca
              sozinho na próxima sincronização.
            </p>
            <p className="m-0">
              Cada dia guarda o câmbio usado. Mudar spread ou IOF vale da data escolhida em diante e refaz sozinho só
              esses dias; os anteriores não mudam. Apagar uma alteração do histórico devolve esses dias ao câmbio de antes.
            </p>
            <p className="m-0">
              O imposto vale a partir da próxima sincronização: a automática refaz os últimos 3 dias, e Sincronizar agora,
              os últimos 30.
            </p>
          </>
        }
      >
        {!temCotacoes && migracao && (
          <Recado risco fio={false}>
            Falta rodar a migração 0033 no Supabase para a taxa do dólar valer a partir de uma data. Sem ela, trocar a
            taxa muda também os dias de antes.
          </Recado>
        )}
        <CambioDolar
          hoje={hojeIso()}
          cambio={cambio}
          regras={historico.aPartir}
          ocupado={salvando === 'cotacao'}
          desabilitado={!migracao || !temCotacoes}
          onSalvar={(qual, valor, desde) =>
            salvarTaxa(
              { cambio: { [qual]: valor, desde } },
              { desde, ate: hojeIso() },
              `${qual === 'spread' ? 'Spread' : 'IOF'} de ${numBR(valor)}% salvo a partir de ${formatData(desde)}.`,
            )
          }
          onRemover={(desde, em) =>
            salvarTaxa(
              { remover_cotacao_desde: desde, ...(em ? { remover_cotacao_em: em } : {}) },
              { desde, ate: hojeIso() },
              `Alteração de ${formatData(desde)} removida.`,
            )
          }
        />
        <DolarDoDia
          hoje={hojeIso()}
          dias={historico.dias}
          ocupado={salvando === 'cotacao'}
          desabilitado={!migracao || !temCotacoes}
          onSalvar={(dia, valor) =>
            salvarTaxa(
              { cotacao_dia: { dia, valor } },
              { desde: dia, ate: dia },
              valor == null ? `Dólar de ${formatData(dia)} removido.` : `Dólar de R$ ${numBR(valor)} salvo para ${formatData(dia)}.`,
            )
          }
        />
        <CampoNumero
          rotulo="Imposto do Meta nas contas em real"
          ajuda="Contas em BRL: gasto + este imposto. Contas em dólar não pagam."
          valor={imposto}
          onChange={setImposto}
          salvo={cfg != null && lerNum(imposto) === cfg.imposto}
          carregando={salvando === 'imposto'}
          desabilitado={!migracao || !(lerNum(imposto) >= 0)}
          onSalvar={() => salvar('imposto')}
          botao="Salvar imposto"
        />
        {aviso && <Recado>{aviso}</Recado>}
      </Panel>

      {/* Gasto sincronizado */}
      <Panel title="Gasto sincronizado" hint="Últimos 30 dias, por conta">
        {porConta.length === 0 ? (
          <Vazio>Nenhum gasto sincronizado ainda.</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={`${TH} ${COL1}`}>Conta</th>
                  <th className={`${TH} px-3 text-right`}>Original</th>
                  <th className={`${TH} ${COLN} text-right`}>Em reais</th>
                </tr>
              </thead>
              <tbody>
                {porConta.map((p) => (
                  <tr key={p.conta} className="border-t border-line">
                    <td className={`${TD} ${COL1} font-medium`}>{nomeDa(p.conta)}</td>
                    <td className={`${tdCor('text-dim')} px-3 text-right mono whitespace-nowrap`}>
                      {p.moeda} {numBR(p.valor)}
                    </td>
                    <td className={`${TD} ${COLN} text-right mono font-medium whitespace-nowrap`}>
                      {formatBRL(reaisToCents(p.reais))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

const rotuloToken = (t: ContaCadastro['token']) => (t === 'bm' ? 'token salvo' : t === 'vercel' ? 'token da Vercel' : 'sem token');

/** Situação da conta no cadastro, em texto (sem selo). */
function rotuloStatus(c: ContaCadastro): { texto: string; ativa: boolean } {
  const manual = c.status === 'Manual';
  const ativa = c.ativa && !manual;
  return { texto: manual ? 'Manual' : ativa ? 'Ativa' : 'Inativa', ativa };
}

const ABAS = [
  { id: 'bm', label: 'Importar BM' },
  { id: 'manual', label: 'Manual' },
] as const;

const MOEDAS = [
  { id: 'USD', label: 'USD' },
  { id: 'BRL', label: 'BRL' },
] as const;

/**
 * Cadastro de contas, como no BlueSales: Importar BM (BM ID + Access Token
 * + Account IDs → o Meta devolve nome e moeda → você confirma) ou Manual.
 * O token vai para o servidor e não volta mais para a tela.
 */
function CadastroContas({
  cadastro,
  imposto,
  onMudou,
}: {
  cadastro: ContaCadastro[];
  imposto: number;
  onMudou: (cadastro: ContaCadastro[], contasSalvas: string[], removida?: string) => void;
}) {
  const [aba, setAba] = useState<'bm' | 'manual'>('bm');
  const [ocupado, setOcupado] = useState<'buscar' | 'cadastrar' | 'manual' | 'redetectar' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  // Importar BM
  const [bmId, setBmId] = useState('');
  const [token, setToken] = useState('');
  const [ids, setIds] = useState('');
  const [resultados, setResultados] = useState<ResultadoBusca[] | null>(null);
  const [escolhidas, setEscolhidas] = useState<Set<string>>(new Set());
  const bmLimpo = bmId.replace(/\D/g, '');
  const bmTemToken = cadastro.some((c) => c.bm_id === bmLimpo && c.token === 'bm');

  // Manual
  const [mNome, setMNome] = useState('');
  const [mBm, setMBm] = useState('');
  const [mId, setMId] = useState('');
  const [mMoeda, setMMoeda] = useState<'BRL' | 'USD'>('USD');

  // Remover: pede confirmação antes.
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<string | null>(null);

  const nomeDe = (id: string) => cadastro.find((c) => c.id === id)?.nome ?? `act_${id}`;

  async function buscarNomes() {
    setMsg(null);
    setResultados(null);
    setOcupado('buscar');
    const r = await buscarNomesMeta({ bm_id: bmId, token, ids });
    setOcupado(null);
    if (!r.ok) return setMsg({ ok: false, texto: r.aviso });
    setResultados(r.resultados);
    // IDs colados: já vêm marcadas. Lista inteira do token: você escolhe.
    setEscolhidas(new Set(ids.trim() ? r.resultados.filter((x) => x.ok).map((x) => x.id) : []));
  }

  async function cadastrar() {
    setMsg(null);
    setOcupado('cadastrar');
    const r = await cadastrarContasMeta({ bm_id: bmId, token, ids: [...escolhidas] });
    setOcupado(null);
    if (!r.ok) return setMsg({ ok: false, texto: r.aviso });
    onMudou(r.cadastro, r.config.contas);
    setResultados(null);
    setEscolhidas(new Set());
    setBmId('');
    setToken('');
    setIds('');
    const n = r.cadastradas ?? 0;
    const falhas = r.erros?.length ? ` ${r.erros.length} não ${r.erros.length === 1 ? 'entrou' : 'entraram'}: ${r.erros[0].erro}.` : '';
    setMsg({
      ok: true,
      texto: `${n} ${n === 1 ? 'conta cadastrada' : 'contas cadastradas'}.${falhas} Marque em Contas de anúncio, acima, as que entram no P&L.`,
    });
  }

  async function salvarManual() {
    setMsg(null);
    setOcupado('manual');
    const r = await cadastrarManualMeta({ id: mId, nome: mNome, moeda: mMoeda, bm_id: mBm });
    setOcupado(null);
    if (!r.ok) return setMsg({ ok: false, texto: r.aviso });
    onMudou(r.cadastro, r.config.contas);
    setMNome('');
    setMBm('');
    setMId('');
    setMsg({ ok: true, texto: 'Conta cadastrada. Marque em Contas de anúncio, acima, se ela entra no P&L.' });
  }

  async function redetectar() {
    setMsg(null);
    setOcupado('redetectar');
    const r = await redetectarContasMeta();
    setOcupado(null);
    if (!r.ok) return setMsg({ ok: false, texto: r.aviso });
    onMudou(r.cadastro, r.config.contas);
    const erros = r.erros ?? [];
    setMsg(
      erros.length
        ? { ok: false, texto: `Atualizadas, menos ${erros.map((e) => `${nomeDe(e.id)} (${e.erro})`).join('; ')}.` }
        : { ok: true, texto: 'Nome, moeda e status atualizados do Meta.' },
    );
  }

  async function remover(id: string) {
    setMsg(null);
    setConfirmar(null);
    setRemovendo(id);
    const r = await removerContaMeta(id);
    setRemovendo(null);
    if (!r.ok) return setMsg({ ok: false, texto: r.aviso });
    onMudou(r.cadastro, r.config.contas, id);
  }

  const alternar = (id: string) =>
    setEscolhidas((atual) => {
      const nova = new Set(atual);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });

  const temOk = resultados?.some((x) => x.ok) ?? false;
  const todasOk = resultados?.filter((x) => x.ok).length ?? 0;

  return (
    <>
      <Panel
        title="Cadastro de contas"
        info={
          <>
            <p className="m-0">
              Importar BM: com o BM ID, o Access Token e a lista de Account IDs, a dashboard busca no Meta o nome e a moeda
              de cada conta, e você confirma quais cadastrar.
            </p>
            <p className="m-0">
              O token fica guardado só no servidor, junto da BM: depois de salvo ninguém consegue vê-lo, nem pela
              dashboard. Em branco, vale o token já salvo desta BM (ou o da Vercel).
            </p>
            <p className="m-0">
              Manual: cadastra a conta sem consultar o Meta. O gasto é buscado com o token da BM informada (ou o da
              Vercel); use Re-detectar moedas depois para conferir.
            </p>
            <p className="m-0">
              A moeda vem do Meta. Contas em USD têm o gasto convertido para real pelo câmbio de Conversão de moeda e
              imposto e não somam o imposto de {numBR(imposto, 1)}%.
            </p>
          </>
        }
        right={
          <Filtros
            opcoes={ABAS}
            valor={aba}
            onChange={(v) => {
              setAba(v);
              setMsg(null);
            }}
          />
        }
      >
        {aba === 'bm' ? (
          <>
            <div className={`${MARGEM} py-4 lg:py-5 flex flex-col gap-4`}>
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <label className="block">
                  <span className={ROTULO}>BM ID</span>
                  <input
                    value={bmId}
                    onChange={(e) => setBmId(e.target.value)}
                    inputMode="numeric"
                    placeholder="128917744882478"
                    className={`${CAMPO} w-full mono`}
                  />
                </label>
                <label className="block">
                  <span className={ROTULO}>Access Token</span>
                  {/* Mascarado: um print da tela não mostra o token. */}
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={bmTemToken ? 'Token desta BM já salvo. Cole só para trocar' : 'EAA…'}
                    className={`${CAMPO} w-full mono`}
                    data-1p-ignore
                    data-lpignore="true"
                  />
                </label>
              </div>
              <label className="block">
                <span className={ROTULO}>Account IDs</span>
                <textarea
                  value={ids}
                  onChange={(e) => setIds(e.target.value)}
                  rows={3}
                  spellCheck={false}
                  placeholder="1234567890123456, 9876543210987654, …"
                  className={`${AREA} w-full mono resize-y`}
                />
                <span className="block mt-1 text-legenda text-dim2">
                  Sem o prefixo act_, separados por vírgula, espaço ou linha. Em branco, lista todas as contas que o token
                  enxerga.
                </span>
              </label>
              <div>
                <Button
                  variante={temOk ? 'secundario' : 'principal'}
                  carregando={ocupado === 'buscar'}
                  disabled={ocupado !== null || !bmLimpo}
                  onClick={buscarNomes}
                >
                  Buscar nomes
                </Button>
              </div>
            </div>

            {resultados && (
              <div className="border-t border-line">
                <div className={`${MARGEM} py-3 flex items-center justify-between gap-3`}>
                  <span className="text-corpo text-dim">
                    {resultados.length === 0 ? 'O token não enxerga nenhuma conta.' : 'Marque as contas a cadastrar.'}
                  </span>
                  {temOk && (
                    <Button
                      variante="discreto"
                      pequeno
                      onClick={() =>
                        setEscolhidas(
                          escolhidas.size === todasOk ? new Set() : new Set(resultados.filter((x) => x.ok).map((x) => x.id)),
                        )
                      }
                    >
                      {escolhidas.size === todasOk ? 'Desmarcar todas' : 'Marcar todas'}
                    </Button>
                  )}
                </div>
                {resultados.length > 0 && (
                  <div className="max-h-96 overflow-y-auto border-t border-line divide-y divide-line">
                    {resultados.map((x) =>
                      x.ok ? (
                        <button
                          key={x.id}
                          type="button"
                          onClick={() => alternar(x.id)}
                          className={`w-full text-left flex items-center gap-3 ${MARGEM} py-3 transition-colors hover:bg-hover ${
                            escolhidas.has(x.id) ? 'bg-gold/10' : ''
                          }`}
                        >
                          <Marca marcada={escolhidas.has(x.id)} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-corpo font-medium text-tx truncate">{x.nome}</span>
                            <span className="block text-legenda mono text-dim2 break-all">
                              act_{x.id}
                              {x.business && ` · ${x.business}`}
                              {x.cadastrada && ' · já cadastrada'}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block mono text-corpo text-tx2">{x.moeda}</span>
                            <span className={`block text-legenda ${x.ativa ? 'text-tx2' : 'text-dim2'}`}>{x.status}</span>
                          </span>
                        </button>
                      ) : (
                        <div key={x.id} className={`${MARGEM} py-3 flex items-start gap-2 text-corpo`}>
                          <TriangleAlert size={15} className="text-yel shrink-0 mt-0.5" />
                          <span className="min-w-0">
                            <span className="mono text-tx">act_{x.id}</span>
                            <span className="text-dim">: {x.erro}</span>
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                )}
                {temOk && (
                  <div className={`${MARGEM} py-3 border-t border-line flex flex-wrap items-center gap-2`}>
                    <Button
                      variante="principal"
                      Icon={Plus}
                      carregando={ocupado === 'cadastrar'}
                      disabled={ocupado !== null || escolhidas.size === 0}
                      onClick={cadastrar}
                    >
                      {escolhidas.size === 0
                        ? 'Cadastrar'
                        : `Cadastrar ${escolhidas.size} ${escolhidas.size === 1 ? 'conta' : 'contas'}`}
                    </Button>
                    <Button variante="discreto" onClick={() => setResultados(null)}>
                      Cancelar
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className={`${MARGEM} py-4 lg:py-5 flex flex-col gap-4`}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
              <label className="block">
                <span className={ROTULO}>Nome</span>
                <input value={mNome} onChange={(e) => setMNome(e.target.value)} placeholder="CA 11" className={`${CAMPO} w-full`} />
              </label>
              <label className="block">
                <span className={ROTULO}>BM ID (opcional)</span>
                <input value={mBm} onChange={(e) => setMBm(e.target.value)} inputMode="numeric" className={`${CAMPO} w-full mono`} />
              </label>
              <label className="block">
                <span className={ROTULO}>Account ID</span>
                <input value={mId} onChange={(e) => setMId(e.target.value)} inputMode="numeric" className={`${CAMPO} w-full mono`} />
              </label>
              <div>
                <span className={ROTULO}>Moeda</span>
                <Filtros opcoes={MOEDAS} valor={mMoeda} onChange={setMMoeda} />
              </div>
            </div>
            <div>
              <Button
                variante="principal"
                Icon={Plus}
                carregando={ocupado === 'manual'}
                disabled={ocupado !== null || !mId.replace(/\D/g, '')}
                onClick={salvarManual}
              >
                Cadastrar conta
              </Button>
            </div>
          </div>
        )}

        {msg && <Recado risco={!msg.ok}>{msg.texto}</Recado>}

        {/* Contas cadastradas */}
        <div className={`${MARGEM} py-3 border-t border-line flex flex-wrap items-center justify-between gap-2`}>
          <span className="text-corpo font-medium text-tx">Contas cadastradas</span>
          <Button
            variante="discreto"
            pequeno
            Icon={RefreshCw}
            carregando={ocupado === 'redetectar'}
            disabled={ocupado !== null || cadastro.length === 0}
            onClick={redetectar}
          >
            Re-detectar moedas
          </Button>
        </div>
        {cadastro.length === 0 ? (
          <div className="border-t border-line">
            <Vazio>Nenhuma conta cadastrada ainda.</Vazio>
          </div>
        ) : (
          <div className="relative overflow-x-auto border-t border-line">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={`${TH} ${COL1}`}>Nome</th>
                  <th className={`${TH} px-3`}>BM ID</th>
                  <th className={`${TH} px-3`}>Account ID</th>
                  <th className={`${TH} px-3`}>Moeda</th>
                  <th className={`${TH} px-3`}>Status</th>
                  <th className={`${TH} ${COLN}`}>
                    <span className="sr-only">Remover</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cadastro.map((c) => {
                  const st = rotuloStatus(c);
                  return (
                    <tr key={c.id} className="border-t border-line">
                      <td className={`${TD} ${COL1} min-w-40`}>
                        <div className="font-medium">{c.nome}</div>
                        {c.business && <div className="text-legenda text-dim2">{c.business}</div>}
                      </td>
                      <td className={`${TD} px-3 whitespace-nowrap`}>
                        <div className="mono text-tx2">{c.bm_id ?? '—'}</div>
                        <div className={`text-legenda ${c.token === 'falta' ? 'text-yel' : 'text-dim2'}`}>{rotuloToken(c.token)}</div>
                      </td>
                      <td className={`${tdCor('text-tx2')} px-3 mono whitespace-nowrap`}>{c.id}</td>
                      <td className={`${tdCor('text-tx2')} px-3 mono whitespace-nowrap`}>{c.moeda}</td>
                      <td className={`${tdCor(st.ativa ? 'text-tx2' : 'text-dim2')} px-3 whitespace-nowrap`} title={c.status}>
                        {st.texto}
                      </td>
                      <td className={`${TD} ${COLN} text-right whitespace-nowrap`}>
                        <Button
                          variante="discreto"
                          pequeno
                          Icon={Trash2}
                          carregando={removendo === c.id}
                          onClick={() => setConfirmar(c.id)}
                          title="Remover do cadastro"
                          aria-label={`Remover ${c.nome} do cadastro`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        aberto={confirmar !== null}
        titulo="Remover a conta do cadastro"
        mensagem={confirmar ? `${nomeDe(confirmar)} sai do cadastro de contas e da seleção do P&L.` : ''}
        confirmarLabel="Remover"
        onConfirmar={() => confirmar && remover(confirmar)}
        onCancelar={() => setConfirmar(null)}
      />
    </>
  );
}

/** Um número com botão de salvar, numa linha do bloco (o imposto). */
function CampoNumero(p: {
  rotulo: string;
  ajuda: string;
  valor: string;
  onChange: (v: string) => void;
  salvo: boolean;
  carregando: boolean;
  desabilitado: boolean;
  onSalvar: () => void;
  botao: string;
}) {
  return (
    <div className={`${MARGEM} py-4 border-t border-line flex flex-wrap items-center justify-between gap-3`}>
      <div className="min-w-0">
        <div className="text-corpo font-medium text-tx">{p.rotulo}</div>
        <div className="mt-1 text-legenda text-dim2">{p.ajuda}</div>
      </div>
      <div className="flex items-center gap-2">
        <input
          value={p.valor}
          onChange={(e) => p.onChange(e.target.value)}
          inputMode="decimal"
          aria-label={p.rotulo}
          className={`${CAMPO} w-20 mono text-right`}
        />
        <span className="text-corpo text-dim">%</span>
        <Button
          Icon={p.salvo ? undefined : Save}
          carregando={p.carregando}
          disabled={p.salvo || p.desabilitado}
          onClick={p.onSalvar}
        >
          {p.salvo ? 'Salvo' : p.botao}
        </Button>
      </div>
    </div>
  );
}

/** "26/11 às 13:11". */
function quandoPtax(p: { data: string; hora?: string }): string {
  const [, m, d] = p.data.split('-');
  return p.hora ? `${d}/${m} às ${p.hora}` : `${d}/${m}`;
}

const pctBR = (n: number) => `${numBR(n)} %`;

/** "27/11/2026, 11:35". */
function quandoSalvo(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Câmbio das contas em dólar, como o BlueSales (27/11/2026): PTAX de venda
 * do Banco Central + spread do banco + IOF. Cada dia guarda o câmbio usado
 * (a PTAX do próprio dia, assim que sai por volta das 13h; antes disso e em
 * fim de semana, a do último dia útil); mudar spread ou IOF vale da data
 * escolhida em diante e não mexe nos dias de antes.
 *
 * Na tela: uma faixa com a conta de hoje (PTAX, spread, IOF e o câmbio
 * efetivo), os botões de alterar, o editor aberto e o histórico.
 */
function CambioDolar(p: {
  hoje: string;
  cambio: CambioAoVivo | null;
  regras: RegraDolar[];
  ocupado: boolean;
  desabilitado: boolean;
  onSalvar: (qual: 'spread' | 'iof', valor: number, desde: string) => void;
  onRemover: (desde: string, em?: string) => void;
}) {
  const regraHoje = regraDoDia(p.hoje, p.regras);
  const ptaxHoje = ehPtax(regraHoje) ? regraHoje : null;
  const vigente = p.cambio?.vigente ?? null;
  /** Desde quando vale o spread (ou o IOF) de hoje: volta enquanto o dia de
   *  antes tinha o mesmo valor — mudar só o IOF não muda a data do spread. */
  const desdeDe = (qual: 'spread' | 'iof'): string | undefined => {
    if (!ptaxHoje) return undefined;
    let desde = ptaxHoje.desde;
    for (;;) {
      const antes = regraDoDia(addDias(desde, -1), p.regras);
      if (!ehPtax(antes) || antes[qual] !== ptaxHoje[qual] || antes.desde >= desde) break;
      desde = antes.desde;
    }
    return desde;
  };
  // O que mudou em cada alteração: a regra que valia naquele dia antes dela.
  // Histórico: a alteração mais recente primeiro; as fixas antigas (sem data) no fim.
  const historico = [...p.regras].sort((a, b) => (b.em ?? '').localeCompare(a.em ?? '') || ordemDasRegras(a, b));
  const antesDe = (r: RegraDolar) =>
    regraDoDia(
      r.desde,
      // As salvas antes dela (as fixas antigas não têm data: são as mais velhas).
      p.regras.filter((x) => x !== r && (x.em ?? '') < (r.em ?? '')),
    );
  const deAte = (r: RegraDolar): string => {
    if (!ehPtax(r)) return `Taxa fixa R$ ${numBR(r.valor)}`;
    const a = antesDe(r);
    if (!ehPtax(a)) return `${a ? `Taxa fixa R$ ${numBR(a.valor)}` : 'Taxa fixa'} → PTAX + spread ${numBR(r.spread)}% + IOF ${numBR(r.iof)}%`;
    const partes = [
      a.spread !== r.spread ? `Spread ${numBR(a.spread)}% → ${numBR(r.spread)}%` : null,
      a.iof !== r.iof ? `IOF ${numBR(a.iof)}% → ${numBR(r.iof)}%` : null,
    ].filter(Boolean);
    return partes.length ? partes.join(' · ') : `Spread ${numBR(r.spread)}% · IOF ${numBR(r.iof)}%`;
  };

  // Editor de spread ou IOF: vale a partir do dia escolhido.
  const [editando, setEditando] = useState<'spread' | 'iof' | null>(null);
  const [valor, setValor] = useState('');
  const [desde, setDesde] = useState(p.hoje);
  const v = lerNum(valor);
  const max = editando === 'iof' ? 10 : 30;
  const abrir = (qual: 'spread' | 'iof') => {
    const atual = ptaxHoje?.[qual];
    setValor(atual != null ? numBR(atual) : '');
    setDesde(p.hoje);
    setEditando((e) => (e === qual ? null : qual));
  };

  const desdeSpread = desdeDe('spread');
  const desdeIof = desdeDe('iof');
  const ptaxAtrasada = Boolean(ptaxHoje && vigente && vigente.data < p.hoje);

  return (
    <>
      {/* A conta de hoje: PTAX + spread + IOF = câmbio efetivo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 -ml-px -mt-px">
        <Stat
          label="PTAX de venda"
          value={vigente ? `R$ ${numBR(vigente.venda, 4)}` : '—'}
          sub={
            vigente
              ? `${quandoPtax(vigente)}${ptaxAtrasada ? ', a de hoje sai por volta das 13h' : ''}`
              : p.cambio?.erro
                ? 'Banco Central sem resposta agora'
                : undefined
          }
        />
        <Stat
          label="Spread do banco"
          value={ptaxHoje ? pctBR(ptaxHoje.spread) : '—'}
          sub={desdeSpread ? `Desde ${formatData(desdeSpread)}` : undefined}
        />
        <Stat label="IOF" value={ptaxHoje ? pctBR(ptaxHoje.iof) : '—'} sub={desdeIof ? `Desde ${formatData(desdeIof)}` : undefined} />
        <Stat
          label="Câmbio efetivo hoje"
          value={p.cambio?.hoje != null ? `R$ ${numBR(p.cambio.hoje, 4)}` : '—'}
          sub={ptaxHoje ? 'PTAX + spread + IOF' : regraHoje ? 'Taxa fixa' : undefined}
          tom="marca"
        />
      </div>

      <div className={`${MARGEM} py-3 border-t border-line flex flex-wrap items-center gap-2`}>
        <Button pequeno Icon={Pencil} disabled={p.desabilitado || p.ocupado} onClick={() => abrir('spread')} aria-expanded={editando === 'spread'}>
          Alterar spread
        </Button>
        <Button pequeno Icon={Pencil} disabled={p.desabilitado || p.ocupado} onClick={() => abrir('iof')} aria-expanded={editando === 'iof'}>
          Alterar IOF
        </Button>
      </div>

      {editando && (
        <div className={`${MARGEM} py-3 border-t border-line flex flex-wrap items-center gap-2`}>
          <span className="text-corpo text-tx">{editando === 'spread' ? 'Novo spread' : 'Novo IOF'}</span>
          <input
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            inputMode="decimal"
            autoFocus
            aria-label={editando === 'spread' ? 'Novo spread do banco' : 'Novo IOF'}
            className={`${CAMPO} w-20 mono text-right`}
          />
          <span className="text-corpo text-dim">% a partir de</span>
          <input
            type="date"
            value={desde}
            max={p.hoje}
            min={INICIO_INTEGRACAO}
            onChange={(e) => e.target.value && setDesde(e.target.value)}
            aria-label="Vale a partir de"
            className={`${CAMPO} mono`}
          />
          <Button
            variante="principal"
            Icon={Save}
            carregando={p.ocupado}
            disabled={p.desabilitado || !(valor.trim() !== '' && v >= 0 && v <= max)}
            onClick={() => {
              p.onSalvar(editando, v, desde);
              setEditando(null);
            }}
          >
            Salvar
          </Button>
          <Button variante="discreto" onClick={() => setEditando(null)}>
            Cancelar
          </Button>
        </div>
      )}

      {regraHoje && !ehPtax(regraHoje) && (
        <Recado>
          Hoje vale a taxa fixa de R$ {numBR(regraHoje.valor)}
          {regraHoje.desde !== SEMPRE && <> (desde {formatData(regraHoje.desde)})</>}. Salvar spread ou IOF troca para PTAX
          + spread + IOF a partir da data escolhida.
        </Recado>
      )}

      <details className="group border-t border-line">
        <summary
          className={`${MARGEM} py-3 cursor-pointer list-none select-none flex items-center gap-2 text-corpo text-dim hover:text-tx transition-colors`}
        >
          <ChevronRight size={14} className="text-dim2 transition-transform group-open:rotate-90" />
          Histórico de alterações
        </summary>
        {historico.length === 0 ? (
          <div className={`${MARGEM} pb-3 text-corpo text-dim2`}>Nenhuma alteração ainda.</div>
        ) : (
          <div className="border-t border-line divide-y divide-line">
            {historico.map((r, i) => (
              <div key={`${r.desde}-${ehPtax(r) ? r.em ?? i : i}`} className={`${MARGEM} py-2 flex items-center justify-between gap-3`}>
                <div className="min-w-0">
                  <div className="text-corpo text-tx">{deAte(r)}</div>
                  <div className="text-legenda text-dim2">
                    {r.desde === SEMPRE ? 'Antes de tudo' : `Vale a partir de ${formatData(r.desde)}`}
                    {ehPtax(r) && (r.por || r.em) && ` · ${[r.por, quandoSalvo(r.em)].filter(Boolean).join(' · ')}`}
                  </div>
                </div>
                {r.desde !== SEMPRE && (
                  <Button
                    variante="discreto"
                    pequeno
                    Icon={Trash2}
                    disabled={p.ocupado || p.desabilitado}
                    onClick={() => p.onRemover(r.desde, r.em)}
                    title="Desfazer esta alteração (os dias voltam para o câmbio de antes)"
                    aria-label="Desfazer esta alteração"
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </details>
    </>
  );
}

/** O dólar exato que o cartão cobrou num dia — vale só para esse dia. */
function DolarDoDia(p: {
  hoje: string;
  dias: Record<string, number>;
  ocupado: boolean;
  desabilitado: boolean;
  onSalvar: (dia: string, valor: number | null) => void;
}) {
  const [dia, setDia] = useState(p.hoje);
  const [valor, setValor] = useState('');
  const v = lerNum(valor);
  const lista = Object.entries(p.dias).sort((a, b) => b[0].localeCompare(a[0]));
  return (
    <>
      <div className={`${MARGEM} py-4 border-t border-line flex flex-wrap items-center justify-between gap-3`}>
        <div className="min-w-0">
          <div className="text-corpo font-medium text-tx">Dólar de um dia</div>
          <div className="mt-1 text-legenda text-dim2">O valor exato que o cartão cobrou. Vale só nesse dia, no lugar do câmbio acima.</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={dia}
            max={p.hoje}
            min={INICIO_INTEGRACAO}
            onChange={(e) => e.target.value && setDia(e.target.value)}
            aria-label="Dia"
            disabled={p.desabilitado}
            className={`${CAMPO} mono disabled:opacity-50`}
          />
          <input
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            inputMode="decimal"
            placeholder={p.dias[dia] ? numBR(p.dias[dia]) : '6,12'}
            aria-label="Dólar do dia"
            disabled={p.desabilitado}
            className={`${CAMPO} w-24 mono text-right disabled:opacity-50`}
          />
          <Button
            Icon={Save}
            carregando={p.ocupado}
            disabled={p.desabilitado || !(v > 0 && v <= 50)}
            onClick={() => {
              p.onSalvar(dia, v);
              setValor('');
            }}
          >
            Salvar dia
          </Button>
        </div>
      </div>
      {lista.length > 0 && (
        <div className="border-t border-line divide-y divide-line">
          {lista.map(([d, valorDia]) => (
            <div key={d} className={`${MARGEM} py-2 flex items-center justify-between gap-3`}>
              <span className="mono text-corpo text-dim">{formatData(d)}</span>
              <span className="flex items-center gap-2">
                <span className="mono text-corpo text-tx whitespace-nowrap">R$ {numBR(valorDia)}</span>
                <Button
                  variante="discreto"
                  pequeno
                  Icon={Trash2}
                  disabled={p.ocupado || p.desabilitado}
                  onClick={() => p.onSalvar(d, null)}
                  title="Tirar (o dia volta para o câmbio de cima)"
                  aria-label={`Tirar o dólar de ${formatData(d)}`}
                />
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Resultado de uma sincronização ou comparação com o Meta (linhas do bloco Sincronização). */
function ResultadoMeta({ r }: { r: RespostaMeta }) {
  if (!r.ok) {
    return (
      <Recado risco>
        {r.configurado === false ? (
          <>
            <span className="font-semibold">Falta ligar a dashboard ao Meta.</span> {r.aviso}. Depois de corrigir na
            Vercel, faça o Redeploy e espere ficar Ready.
          </>
        ) : (
          r.aviso
        )}
      </Recado>
    );
  }
  const brl = (v: number) => formatBRL(reaisToCents(v));
  return (
    <div className="border-t border-line">
      <div className={`${MARGEM} py-3 text-legenda text-dim`}>
        {r.simulado
          ? 'Comparação: nada foi gravado. Na dashboard é o valor lançado hoje em cada dia.'
          : 'Sincronizado: estes valores já estão na dashboard.'}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className={`${TH} ${COL1}`}>Data</th>
              <th className={`${TH} px-3 text-right`}>No Meta</th>
              <th className={`${TH} px-3 text-right`}>Em R$</th>
              <th className={`${TH} px-3 text-right`}>{r.simulado ? 'Na dashboard' : 'Antes'}</th>
              <th className={`${TH} ${COLN} text-right`}>Diferença</th>
            </tr>
          </thead>
          <tbody>
            {r.dias.map((d) => {
              const dif = Math.round((d.reais - d.na_dashboard) * 100) / 100;
              return (
                <tr key={d.data} className="border-t border-line">
                  <td className={`${TD} ${COL1} mono whitespace-nowrap`}>{formatData(d.data)}</td>
                  <td className={`${tdCor('text-dim')} px-3 text-right mono whitespace-nowrap`}>
                    {d.partes.length === 0
                      ? '—'
                      : d.partes
                          .map((p) =>
                            p.moeda === 'BRL'
                              ? `${brl(p.valor)}${p.imposto ? ` + ${numBR(p.imposto, 1)}% imposto` : ''}`
                              : `${p.moeda} ${p.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} × ${numBR(p.cotacao)}`,
                          )
                          .join(' + ')}
                  </td>
                  <td className={`${TD} px-3 text-right mono font-medium whitespace-nowrap`}>{brl(d.reais)}</td>
                  <td className={`${tdCor('text-dim')} px-3 text-right mono whitespace-nowrap`}>{brl(d.na_dashboard)}</td>
                  {/* Âmbar só na comparação, quando não bate (risco). */}
                  <td
                    className={`${tdCor(dif === 0 ? 'text-dim' : r.simulado ? 'text-yel' : 'text-tx')} ${COLN} text-right mono whitespace-nowrap`}
                  >
                    {dif === 0 ? 'igual' : `${dif > 0 ? '+' : ''}${brl(dif)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

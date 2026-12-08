import { useEffect, useState } from 'react';
import { BadgeCheck, BarChart3, Briefcase, Camera, ChevronDown, ChevronsLeft, ChevronsRight, Download, Ellipsis, Gauge, HandCoins, LayoutDashboard, LogOut, MapPinned, Megaphone, PieChart, Plug, Receipt, RefreshCw, ShieldAlert, ShoppingBag, Target, TrendingUp, Trophy, TriangleAlert, Wallet, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { LogoMark, Wordmark } from '@/components/Logo';
import { usePeriodo } from '@/store/usePeriodo';
import { PeriodSelector } from '@/components/pnl/PeriodSelector';
import { CustoModal } from '@/components/CustoModal';
import { BotaoNotificacoes } from '@/components/BotaoNotificacoes';
import { BotaoTemaCompacto, RodapeConta } from '@/components/RodapeConta';
import { PnlScreen } from '@/screens/PnlScreen';
import { CustosScreen } from '@/screens/CustosScreen';
import { FrustradosScreen } from '@/screens/FrustradosScreen';
import { MetricasAprovadosScreen } from '@/screens/MetricasAprovadosScreen';
import { MapaScreen } from '@/screens/MapaScreen';
import { AlertasScreen } from '@/screens/AlertasScreen';
import { CobrancaScreen } from '@/screens/CobrancaScreen';
import { VizScreen } from '@/screens/VizScreen';
import { MetasLucroScreen } from '@/screens/MetasLucroScreen';
import { ExportScreen } from '@/screens/ExportScreen';
import { AdsScreen } from '@/screens/AdsScreen';
import { FacebookScreen } from '@/screens/FacebookScreen';
import { TaxasScreen } from '@/screens/TaxasScreen';
import { VendasScreen } from '@/screens/VendasScreen';
import { VendasAprovadasScreen } from '@/screens/VendasAprovadasScreen';
import { PrevisaoScreen } from '@/screens/PrevisaoScreen';
import { RankingScreen } from '@/screens/RankingScreen';
import { InstagramScreen } from '@/screens/InstagramScreen';
import { haQuanto } from '@/lib/saudacao';
import { metaDisponivel, sincronizarMeta } from '@/lib/metaAds';
import { useData } from '@/store/DataProvider';
import { useRegistroAlertas } from '@/store/useRegistroAlertas';

/** De quanto em quanto tempo a dashboard aberta busca o gasto do Meta. */
const SYNC_META_MS = 10 * 60_000;

type Tab = 'pnl' | 'vendas' | 'aprovadas' | 'metricas' | 'previsao' | 'ranking' | 'instagram' | 'ads' | 'facebook' | 'custos' | 'taxas' | 'cobranca' | 'frustrados' | 'mapa' | 'alertas' | 'viz' | 'metas' | 'export';

/** `curto` é o rótulo da barra inferior no celular, onde só cabe uma palavra. */
const TABS: { id: Tab; label: string; curto: string; Icon: LucideIcon }[] = [
  { id: 'pnl', label: 'Demonstração de resultados', curto: 'P&L', Icon: BarChart3 },
  { id: 'vendas', label: 'Vendas agendadas', curto: 'Vendas', Icon: ShoppingBag },
  { id: 'aprovadas', label: 'Vendas aprovadas', curto: 'Pagas', Icon: BadgeCheck },
  { id: 'metricas', label: 'Métricas aprovados', curto: 'Métricas', Icon: Gauge },
  { id: 'previsao', label: 'Previsão do mês', curto: 'Previsão', Icon: TrendingUp },
  { id: 'ranking', label: 'Ranking de vendas', curto: 'Ranking', Icon: Trophy },
  { id: 'instagram', label: 'Instagram', curto: 'Insta', Icon: Camera },
  { id: 'ads', label: 'Anúncios (Meta)', curto: 'Ads', Icon: Megaphone },
  { id: 'facebook', label: 'Integração Facebook', curto: 'Face', Icon: Plug },
  { id: 'custos', label: 'Custos variáveis', curto: 'Custos', Icon: Wallet },
  { id: 'taxas', label: 'Taxas de plataforma', curto: 'Taxas', Icon: Receipt },
  { id: 'cobranca', label: 'Fila de cobrança', curto: 'Cobrar', Icon: HandCoins },
  { id: 'frustrados', label: 'Frustrados', curto: 'Perdas', Icon: TriangleAlert },
  { id: 'mapa', label: 'Mapa de frustração', curto: 'Mapa', Icon: MapPinned },
  { id: 'alertas', label: 'Alerta de clientes', curto: 'Alerta', Icon: ShieldAlert },
  { id: 'viz', label: 'Visualização', curto: 'Gráf.', Icon: PieChart },
  { id: 'metas', label: 'Metas e lucro', curto: 'Metas', Icon: Target },
  { id: 'export', label: 'Exportador', curto: 'CSV', Icon: Download },
];

/**
 * Menu lateral: telas soltas e grupos que abrem e fecham na setinha.
 * Tela nova entra aqui — solta ou dentro do grupo certo.
 */
type ItemMenu = { aba: Tab } | { grupo: string; label: string; Icon: LucideIcon; abas: Tab[] };
const MENU_COMPLETO: ItemMenu[] = [
  {
    grupo: 'vendas',
    label: 'Dashboard | Vendas',
    Icon: LayoutDashboard,
    abas: ['pnl', 'vendas', 'aprovadas', 'previsao', 'viz', 'metas', 'instagram', 'ranking'],
  },
  { grupo: 'meta', label: 'Meta Ads', Icon: Megaphone, abas: ['ads', 'facebook'] },
  {
    grupo: 'admin',
    label: 'Gerenciamento administrativo',
    Icon: Briefcase,
    abas: ['metricas', 'cobranca', 'frustrados', 'mapa', 'alertas', 'taxas', 'custos'],
  },
  { aba: 'export' },
];

/** Telas ocultas a pedido do Jonas (02/11/2026; Fila de Cobrança e Mapa de
 *  Frustração em 23/11/2026). O código continua aqui: para voltar uma delas,
 *  é só tirá-la desta lista. */
const OCULTAS: Tab[] = ['previsao', 'instagram', 'export', 'cobranca', 'mapa'];

const MENU: ItemMenu[] = MENU_COMPLETO.flatMap((m): ItemMenu[] => {
  if ('aba' in m) return OCULTAS.includes(m.aba) ? [] : [m];
  const abas = m.abas.filter((a) => !OCULTAS.includes(a));
  return abas.length ? [{ ...m, abas }] : [];
});

/** A mesma ordem do menu, sem os grupos. */
const ORDEM_ABAS: Tab[] = MENU.flatMap((m) => ('aba' in m ? [m.aba] : m.abas));

/** Barra de baixo do celular: quatro atalhos fixos; o resto fica no "Mais". */
const ATALHOS: Tab[] = (['pnl', 'vendas', 'aprovadas', 'ranking'] as Tab[]).filter((a) => ORDEM_ABAS.includes(a));
const abaPorId = (id: Tab) => TABS.find((t) => t.id === id)!;

const KEY_ABA = 'afterpay-pnl:aba';
const KEY_GRUPOS = 'afterpay-pnl:menu-aberto';
const KEY_RECOLHIDO = 'afterpay-pnl:menu-recolhido';

/** Menu lateral recolhido na última visita (só neste aparelho). */
function recolhidoInicial(): boolean {
  try {
    return localStorage.getItem(KEY_RECOLHIDO) === '1';
  } catch {
    return false;
  }
}

/** Grupos abertos da última visita (só neste aparelho). */
function gruposIniciais(): string[] {
  try {
    const salvos = JSON.parse(localStorage.getItem(KEY_GRUPOS) ?? '[]');
    return Array.isArray(salvos) ? salvos.map(String) : [];
  } catch {
    return [];
  }
}

/** Aba salva da última visita. O botão Atualizar recarrega a página
 *  inteira (F5 de verdade), e sem isso o app sempre voltava para o P&L
 *  em vez de recarregar a tela em que você estava. */
function abaInicial(): Tab {
  try {
    const salva = localStorage.getItem(KEY_ABA);
    // Só volta para uma tela que ainda está no menu (não para uma oculta).
    if (salva && ORDEM_ABAS.includes(salva as Tab)) return salva as Tab;
  } catch {
    /* ignora */
  }
  return 'pnl';
}

export function AppShell({ onLogout, email }: { onLogout?: () => void; email?: string; /** Sócio vendo a conta do dono (hoje sem diferença na tela). */ socio?: boolean }) {
  const { preset, periodo, selecionarPreset, definirPersonalizado } = usePeriodo();
  const [tab, setTab] = useState<Tab>(abaInicial);
  const [gruposAbertos, setGruposAbertos] = useState<string[]>(gruposIniciais);
  function alternarGrupo(grupo: string, aberto: boolean) {
    setGruposAbertos((atual) => {
      const novo = aberto ? atual.filter((g) => g !== grupo) : [...atual, grupo];
      try {
        localStorage.setItem(KEY_GRUPOS, JSON.stringify(novo));
      } catch {
        /* ignora */
      }
      return novo;
    });
  }
  // Recolhido = só os ícones, numa faixa fina: sobra tela para os números.
  const [recolhido, setRecolhido] = useState(recolhidoInicial);
  function alternarMenu() {
    setRecolhido((atual) => {
      try {
        localStorage.setItem(KEY_RECOLHIDO, atual ? '0' : '1');
      } catch {
        /* ignora */
      }
      return !atual;
    });
  }
  const [modal, setModal] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  // Folha do "Mais" no celular (as telas que não cabem na barra de baixo).
  const [mais, setMais] = useState(false);
  function irPara(a: Tab) {
    setTab(a);
    setMais(false);
  }

  // "Última atualização": os dados são buscados quando a página abre, e o
  // Atualizar recarrega a página inteira — então é a hora deste carregamento.
  const [carregadoEm] = useState(() => Date.now());
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Gasto do Meta sempre fresco com a dashboard aberta: ao abrir, a cada
  // 10 minutos e ao voltar para a aba. O agendamento do GitHub, que devia
  // rodar de 30 em 30 minutos, na prática roda de 3 em 3 horas.
  const { recarregar, pedidos } = useData();
  // Alertas de clientes: gravados sozinhos pelo servidor; aqui carregados a
  // cada minuto e completados com o que a dashboard acha.
  const registroAlertas = useRegistroAlertas(pedidos);
  useEffect(() => {
    if (!metaDisponivel) return;
    // Guardado na sessão: o Atualizar já sincroniza antes do F5, e a
    // página que volta não precisa repetir.
    const KEY = 'afterpay-pnl:sync-meta';
    const ler = () => {
      try {
        return Number(sessionStorage.getItem(KEY)) || 0;
      } catch {
        return 0;
      }
    };
    let parado = false;
    async function sincronizar() {
      if (document.visibilityState !== 'visible' || Date.now() - ler() < 2 * 60_000) return;
      try {
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* ignora */
      }
      const r = await sincronizarMeta({ dias: 3 }).catch(() => null);
      // Só recarrega os dados se o Meta trouxe um valor diferente.
      if (!parado && r?.ok && !r.simulado && r.dias.some((d) => Math.abs(d.reais - d.na_dashboard) >= 0.01)) {
        await recarregar();
      }
    }
    const primeira = setTimeout(sincronizar, 1500);
    const t = setInterval(sincronizar, SYNC_META_MS);
    document.addEventListener('visibilitychange', sincronizar);
    return () => {
      parado = true;
      clearTimeout(primeira);
      clearInterval(t);
      document.removeEventListener('visibilitychange', sincronizar);
    };
  }, [recarregar]);

  useEffect(() => {
    try {
      localStorage.setItem(KEY_ABA, tab);
    } catch {
      /* ignora */
    }
  }, [tab]);

  /**
   * Busca o gasto do Meta de hoje e recarrega a página inteira, como um F5 —
   * nada de estado antigo em tela. O Meta tem 8 s: se demorar ou falhar, a
   * página recarrega assim mesmo (o agendamento sincroniza depois).
   */
  async function atualizar() {
    if (atualizando) return;
    setAtualizando(true); // spinner até a página trocar
    if (metaDisponivel) {
      await Promise.race([sincronizarMeta({ dias: 3 }), new Promise((r) => setTimeout(r, 8000))]).catch(() => undefined);
      try {
        sessionStorage.setItem('afterpay-pnl:sync-meta', String(Date.now()));
      } catch {
        /* ignora */
      }
    }
    window.location.reload();
  }

  const nome = email ? email.split('@')[0] : 'Jonas';

  return (
    <div className="min-h-screen w-full lg:flex">
      {/* ───────── Menu lateral esquerdo ───────── */}
      <aside
        className={`hidden lg:block lg:z-30 lg:shrink-0 lg:min-h-screen lg:border-r border-line lg:bg-card pt-5 lg:sticky lg:top-0 lg:self-start ${
          recolhido ? 'lg:w-[72px] px-3' : 'lg:w-[250px] px-4'
        }`}
      >
        {recolhido ? (
          // Recolhido: o logo e, embaixo, a seta que abre de novo.
          <div className="flex flex-col items-center gap-2 mb-4">
            <LogoMark size={40} />
            <BotaoSeta Icon={ChevronsRight} rotulo="Abrir o menu" onClick={alternarMenu} />
          </div>
        ) : (
          <div className="flex items-center gap-3 mb-4">
            <LogoMark size={42} />
            <Wordmark />
            <span className="ml-auto">
              <BotaoSeta Icon={ChevronsLeft} rotulo="Recolher o menu" onClick={alternarMenu} />
            </span>
          </div>
        )}

        {recolhido ? (
          // Só os ícones, um por tela; um risco separa os grupos. O nome
          // aparece ao passar o mouse.
          <nav className="flex flex-col items-center gap-1">
            {MENU.map((m, i) => (
              <div
                key={'aba' in m ? m.aba : m.grupo}
                className={`flex flex-col items-center gap-1 w-full ${i > 0 ? 'pt-1 mt-1 border-t border-line' : ''}`}
              >
                {('aba' in m ? [m.aba] : m.abas).map((a) => (
                  <BotaoAbaIcone key={a} aba={a} ativo={tab === a} onClick={() => setTab(a)} />
                ))}
              </div>
            ))}
          </nav>
        ) : (
          <nav className="flex flex-col gap-2">
            {MENU.map((m) => {
              if ('aba' in m) return <BotaoAba key={m.aba} aba={m.aba} ativo={tab === m.aba} onClick={() => setTab(m.aba)} />;
              // O grupo da tela aberta fica aberto — senão ela sumiria do menu.
              const temAtiva = m.abas.includes(tab);
              const aberto = gruposAbertos.includes(m.grupo) || temAtiva;
              return (
                <div key={m.grupo}>
                  <button
                    onClick={() => alternarGrupo(m.grupo, aberto)}
                    aria-expanded={aberto}
                    className={`w-full inline-flex items-center gap-3 px-3 py-3 rounded-lg text-corpo font-semibold text-left transition-colors border border-transparent hover:bg-hover ${
                      temAtiva ? 'text-tx' : 'text-dim hover:text-tx'
                    }`}
                  >
                    <m.Icon size={16} className={`shrink-0 ${temAtiva ? 'text-gold' : 'text-dim2'}`} />
                    <span className="flex-1 whitespace-normal leading-snug">{m.label}</span>
                    <ChevronDown
                      size={15}
                      className={`shrink-0 text-dim2 transition-transform duration-200 ${aberto ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {aberto && (
                    <div className="ml-5 mt-1 pl-3 border-l border-line2 flex flex-col gap-1">
                      {m.abas.map((a) => (
                        <BotaoAba key={a} aba={a} ativo={tab === a} onClick={() => setTab(a)} pequeno />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        )}

        {/* Conta, tema, notificações e sair */}
        <RodapeConta nome={nome} email={email} nuvem={!!onLogout} onLogout={onLogout} compacto={recolhido} />
      </aside>

      {/* ───────── Cabeçalho fixo do celular ───────── */}
      {/* pt-safe: instalado na tela inicial, o app ocupa a tela toda e o
          relógio/bateria ficariam por cima dos botões. */}
      <header className="lg:hidden sticky top-0 z-40 bg-bg border-b border-line pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between gap-2 px-4 h-14">
          <div className="flex items-center gap-3 min-w-0">
            <LogoMark size={30} />
            <span className="text-gold font-semibold text-corpo leading-none truncate">AJ Alpha Company</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <BotaoTemaCompacto />
            <BotaoNotificacoes compacto />
            <button
              onClick={atualizar}
              disabled={atualizando}
              aria-label="Atualizar"
              className="grid place-items-center w-9 h-9 rounded-lg border border-line2 text-tx active:bg-hover disabled:opacity-60"
            >
              <RefreshCw size={16} className={atualizando ? 'animate-spin' : ''} />
            </button>
            {onLogout && (
              <button
                onClick={onLogout}
                aria-label="Sair"
                className="grid place-items-center w-9 h-9 rounded-lg border border-line2 text-dim2 active:bg-hover"
              >
                <LogOut size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="px-4 pb-3">
          <PeriodSelector preset={preset} periodo={periodo} onPreset={selecionarPreset} onCustom={definirPersonalizado} />
        </div>
      </header>

      {/* ───────── Área principal ───────── */}
      <main className="flex-1 min-w-0 px-4 lg:px-6 pt-4 lg:pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-16">
        {/* Barra do topo no computador: períodos à esquerda, atualizar à direita.
            O título fica em cada tela. */}
        <div className="hidden lg:flex items-center gap-4 mb-5 pb-5 border-b border-line">
          <div className="flex-1 min-w-0">
            <PeriodSelector preset={preset} periodo={periodo} onPreset={selecionarPreset} onCustom={definirPersonalizado} />
          </div>
          <span className="text-legenda text-dim2 whitespace-nowrap">Atualizado {haQuanto(carregadoEm, agora)}</span>
          <button
            onClick={atualizar}
            disabled={atualizando}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-card border border-line2 text-corpo font-semibold text-tx hover:bg-hover transition-colors disabled:opacity-60"
            title="Recarregar os dados"
          >
            <RefreshCw size={15} className={atualizando ? 'animate-spin' : ''} />
            Atualizar
          </button>
        </div>

        {tab === 'pnl' && <PnlScreen
            periodo={periodo}
            onAddCusto={() => setModal(true)}
            onLancarManual={() => setTab('ads')}
            alertas={registroAlertas}
            onVerAlertas={() => setTab('alertas')}
          />}
        {tab === 'vendas' && <VendasScreen periodo={periodo} registro={registroAlertas} />}
        {tab === 'aprovadas' && <VendasAprovadasScreen periodo={periodo} />}
        {tab === 'previsao' && <PrevisaoScreen />}
        {tab === 'ranking' && <RankingScreen periodo={periodo} />}
        {tab === 'instagram' && <InstagramScreen periodo={periodo} />}
        {tab === 'ads' && <AdsScreen periodo={periodo} />}
        {tab === 'facebook' && <FacebookScreen />}
        {tab === 'custos' && <CustosScreen periodo={periodo} />}
        {tab === 'taxas' && <TaxasScreen periodo={periodo} />}
        {tab === 'cobranca' && <CobrancaScreen />}
        {tab === 'metricas' && <MetricasAprovadosScreen periodo={periodo} />}
        {tab === 'frustrados' && <FrustradosScreen periodo={periodo} />}
        {tab === 'mapa' && <MapaScreen periodo={periodo} />}
        {tab === 'alertas' && <AlertasScreen registro={registroAlertas} />}
        {tab === 'viz' && <VizScreen periodo={periodo} />}
        {tab === 'metas' && <MetasLucroScreen />}
        {tab === 'export' && <ExportScreen periodo={periodo} />}
      </main>

      {/* ───────── Barra de navegação inferior (celular) ───────── */}
      {/* Quatro atalhos fixos e o "Mais", que abre as outras telas. */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-card border-t border-line2 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5">
          {ATALHOS.map(abaPorId).map(({ id, curto, Icon }) => (
            <BotaoBarra key={id} Icon={Icon} rotulo={curto} ativo={tab === id && !mais} atual={tab === id} onClick={() => irPara(id)} />
          ))}
          <BotaoBarra
            Icon={Ellipsis}
            rotulo="Mais"
            ativo={mais || !ATALHOS.includes(tab)}
            onClick={() => setMais(!mais)}
            expandido={mais}
            paraLeitor={ATALHOS.includes(tab) ? undefined : `, tela atual: ${abaPorId(tab).label}`}
          />
        </div>
      </nav>

      {mais && (
        <div className="lg:hidden fixed inset-0 z-[45]" onClick={() => setMais(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <div
            role="dialog"
            aria-label="Outras telas"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 bg-card border-t border-line2 rounded-t-xl pb-[calc(64px+env(safe-area-inset-bottom))] max-h-[80vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <span className="text-titulo font-semibold text-tx">Telas</span>
              <button
                onClick={() => setMais(false)}
                aria-label="Fechar"
                className="grid place-items-center w-9 h-9 rounded-lg text-dim hover:bg-hover"
              >
                <X size={18} />
              </button>
            </div>
            {MENU.map((m) => {
              const abas = ('aba' in m ? [m.aba] : m.abas).filter((a) => !ATALHOS.includes(a));
              if (!abas.length) return null;
              return (
                <div key={'aba' in m ? m.aba : m.grupo} className="px-4 pb-3">
                  {'grupo' in m && <div className="pt-2 pb-1 text-legenda text-dim2">{m.label}</div>}
                  {abas.map((a) => {
                    const { label, Icon } = abaPorId(a);
                    const ativo = tab === a;
                    return (
                      <button
                        key={a}
                        onClick={() => irPara(a)}
                        aria-current={ativo ? 'page' : undefined}
                        className={`w-full flex items-center gap-3 h-11 px-3 rounded-lg text-corpo text-left ${
                          ativo ? 'bg-hover text-gold2 font-semibold' : 'text-tx active:bg-hover'
                        }`}
                      >
                        <Icon size={17} className={ativo ? 'text-gold' : 'text-dim2'} />
                        {label}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <CustoModal aberto={modal} onClose={() => setModal(false)} />
    </div>
  );
}

/** Um botão da barra de baixo do celular. */
function BotaoBarra({
  Icon,
  rotulo,
  ativo,
  atual = false,
  onClick,
  expandido,
  paraLeitor,
}: {
  Icon: LucideIcon;
  rotulo: string;
  ativo: boolean;
  /** É a tela aberta (vale para o leitor de tela mesmo com o "Mais" aberto). */
  atual?: boolean;
  onClick: () => void;
  expandido?: boolean;
  /** Texto extra só para leitor de tela. */
  paraLeitor?: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={atual ? 'page' : undefined}
      aria-expanded={expandido}
      className={`flex flex-col items-center justify-center gap-1 h-16 transition-colors ${
        ativo ? 'text-gold2' : 'text-dim2 active:text-dim'
      }`}
    >
      <Icon size={20} strokeWidth={ativo ? 2.2 : 1.8} />
      <span className={`text-legenda leading-none ${ativo ? 'font-semibold' : 'font-medium'}`}>
        {rotulo}
        {paraLeitor && <span className="sr-only">{paraLeitor}</span>}
      </span>
    </button>
  );
}

/** Uma tela no menu lateral. Dentro de um grupo vai sem ícone (o ícone é do grupo). */
function BotaoAba({ aba, ativo, onClick, pequeno = false }: { aba: Tab; ativo: boolean; onClick: () => void; pequeno?: boolean }) {
  const { label, Icon } = abaPorId(aba);
  return (
    <button
      onClick={onClick}
      aria-current={ativo ? 'page' : undefined}
      className={`w-full inline-flex items-center gap-3 rounded-lg text-corpo text-left transition-colors ${
        pequeno ? 'px-3 py-2' : 'px-3 py-3'
      } ${ativo ? 'bg-hover text-gold2 font-semibold' : 'text-dim font-medium hover:text-tx hover:bg-hover'}`}
    >
      {!pequeno && <Icon size={16} className={`shrink-0 ${ativo ? 'text-gold' : 'text-dim2'}`} />}
      {/* Nome longo quebra linha em vez de espremer o ícone. */}
      <span className="whitespace-normal leading-snug">{label}</span>
    </button>
  );
}

/** Seta de recolher/abrir o menu lateral. */
function BotaoSeta({ Icon, rotulo, onClick }: { Icon: LucideIcon; rotulo: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={rotulo}
      aria-label={rotulo}
      className="grid place-items-center w-8 h-8 rounded-lg border border-line2 text-dim2 hover:text-tx hover:bg-hover transition-colors"
    >
      <Icon size={16} />
    </button>
  );
}

/** Uma tela no menu recolhido: só o ícone, com o nome ao passar o mouse. */
function BotaoAbaIcone({ aba, ativo, onClick }: { aba: Tab; ativo: boolean; onClick: () => void }) {
  const { label, Icon } = abaPorId(aba);
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-current={ativo ? 'page' : undefined}
      className={`group relative grid place-items-center w-11 h-10 rounded-lg border transition-colors ${
        ativo ? 'bg-hover border-line2 text-gold' : 'border-transparent text-dim2 hover:text-tx hover:bg-hover'
      }`}
    >
      <Icon size={17} />
      <span className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 z-50 whitespace-nowrap rounded-lg border border-line2 bg-card3 px-3 py-2 text-legenda font-semibold text-tx shadow-xl opacity-0 group-hover:opacity-100 transition-opacity">
        {label}
      </span>
    </button>
  );
}

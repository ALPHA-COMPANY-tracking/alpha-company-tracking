// Gasto do Meta Ads: busca, conversão do dólar e soma por dia.
import { describe, expect, it } from 'vitest';
import {
  buscarContas,
  buscarContasPorId,
  buscarGastoConta,
  COTACAO_BLUESALES,
  type ContaCadastrada,
  buscarPtax,
  cambioDoDia,
  cambioEfetivo,
  consolidar,
  cotacaoDoDia,
  cotacaoNaData,
  diasEntre,
  gastoMetaPorDia,
  lerCadastro,
  lerCotacoes,
  lerIds,
  limparToken,
  mesclarCadastro,
  normalizarConta,
  novaCotacaoDesde,
  novaRegraPtax,
  ptaxDoDia,
  regraDoDia,
  SEMPRE,
  ultimaRegraPtax,
  tokensDasContas,
  usaPtax,
} from '../../api/lib-meta';

/** fetch falso: responde conforme o trecho da URL. */
function fetchFalso(respostas: [RegExp, unknown, number?][]) {
  const chamadas: string[] = [];
  const f = async (url: string) => {
    chamadas.push(url);
    const r = respostas.find(([re]) => re.test(url));
    if (!r) throw new Error('URL inesperada: ' + url);
    return { ok: (r[2] ?? 200) < 400, status: r[2] ?? 200, json: async () => r[1] };
  };
  return { f, chamadas };
}

describe('contas e datas', () => {
  it('aceita a conta com ou sem act_', () => {
    expect(normalizarConta('act_123456789')).toBe('123456789');
    expect(normalizarConta(' 123456789 ')).toBe('123456789');
  });

  it('lista os dias do período', () => {
    expect(diasEntre('2026-09-29', '2026-10-02')).toEqual(['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02']);
  });
});

describe('Meta', () => {
  it('lê o gasto diário e segue a paginação', async () => {
    const { f, chamadas } = fetchFalso([
      [/after=PAG2/, { data: [{ spend: '100.50', account_currency: 'USD', date_start: '2026-09-22' }] }],
      [
        /insights/,
        {
          data: [{ spend: '432.10', account_currency: 'USD', date_start: '2026-09-21' }],
          paging: { next: 'https://graph.facebook.com/v23.0/act_1/insights?after=PAG2' },
        },
      ],
    ]);
    const r = await buscarGastoConta({ fetch: f, token: 'SEGREDO', conta: 'act_1', desde: '2026-09-21', ate: '2026-09-22' });
    expect(r.dias).toEqual([
      { conta: '1', moeda: 'USD', data: '2026-09-21', valor: 432.1 },
      { conta: '1', moeda: 'USD', data: '2026-09-22', valor: 100.5 },
    ]);
    expect(chamadas[0]).toContain('time_increment=1');
    expect(decodeURIComponent(chamadas[0])).toContain('"since":"2026-09-21"');
  });

  it('erro do Meta vira mensagem clara — sem vazar o token', async () => {
    const { f } = fetchFalso([[/insights/, { error: { message: 'Invalid OAuth access token.' } }, 400]]);
    const erro = await buscarGastoConta({ fetch: f, token: 'SEGREDO', conta: '1', desde: '2026-09-21', ate: '2026-09-21' }).catch(
      (e: Error) => e.message,
    );
    expect(erro).toBe('Meta (conta 1): Invalid OAuth access token.');
    expect(erro).not.toContain('SEGREDO');
  });
});

describe('contas de anúncio', () => {
  it('lista as contas com moeda e status, em ordem de nome, seguindo a paginação', async () => {
    const { f, chamadas } = fetchFalso([
      [/after=P2/, { data: [{ name: 'ANUNCIOS GREEN', account_id: '1122006140000052', currency: 'BRL', account_status: 1 }] }],
      [
        /adaccounts/,
        {
          data: [
            { name: 'CA 02', account_id: '3036837756510015', currency: 'USD', account_status: 2, business: { name: 'Valentin Wafer' } },
            { name: 'BM 03 - Valentin_Wafer 01', account_id: '652943883845467', currency: 'USD', account_status: 1 },
          ],
          paging: { next: 'https://graph.facebook.com/v23.0/me/adaccounts?after=P2' },
        },
      ],
    ]);
    const contas = await buscarContas({ fetch: f, token: 't' });
    expect(contas.map((c) => c.nome)).toEqual(['ANUNCIOS GREEN', 'BM 03 - Valentin_Wafer 01', 'CA 02']);
    expect(contas[0]).toMatchObject({ id: '1122006140000052', moeda: 'BRL', ativa: true, status: 'Ativa' });
    expect(contas[2]).toMatchObject({ moeda: 'USD', ativa: false, status: 'Desativada', business: 'Valentin Wafer' });
    expect(decodeURIComponent(chamadas[0])).toContain('fields=name,account_id,currency,account_status');
  });
});

describe('contas sem permissão de portfólio', () => {
  it('se o Meta recusar o campo business, lista as contas sem ele', async () => {
    const { f, chamadas } = fetchFalso([
      [/business/, { error: { message: '(#100) Requires business_management permission to access the field.' } }, 400],
      [/adaccounts/, { data: [{ name: 'BM 03 - Valentin_Wafer 01', account_id: '652943883845467', currency: 'USD', account_status: 1 }] }],
    ]);
    const contas = await buscarContas({ fetch: f, token: 't' });
    expect(contas).toEqual([
      { id: '652943883845467', nome: 'BM 03 - Valentin_Wafer 01', moeda: 'USD', ativa: true, status: 'Ativa', business: null },
    ]);
    expect(chamadas).toHaveLength(2);
  });
});

describe('Importar BM', () => {
  it('lê a lista de Account IDs como no BlueSales (vírgula, linha, espaço; com ou sem act_)', () => {
    expect(lerIds('952267262682097, 977061094944541\n1625020658615806  act_1771380094270327,952267262682097')).toEqual([
      '952267262682097',
      '977061094944541',
      '1625020658615806',
      '1771380094270327',
    ]);
    expect(lerIds('')).toEqual([]);
    expect(lerIds(['act_1', '2'])).toEqual(['1', '2']);
  });

  it('limpa o token colado com aspas, espaço ou Bearer', () => {
    expect(limparToken(' "Bearer EAAabc123\n" ')).toBe('EAAabc123');
    expect(limparToken(undefined)).toBe('');
  });

  it('busca nome, moeda e status de cada conta; a sem acesso vem com o motivo, sem o token', async () => {
    const { f, chamadas } = fetchFalso([
      [/act_952267262682097\?/, { name: 'CA 2', currency: 'BRL', account_status: 1, business: { name: 'AeJ ALPHA company LTDA.' } }],
      [/act_1771380094270327\?/, { name: 'CA 7', currency: 'USD', account_status: 2 }],
      [
        /act_999\?/,
        { error: { message: "Unsupported get request. Object with ID 'act_999' does not exist, cannot be loaded due to missing permissions" } },
        400,
      ],
    ]);
    const r = await buscarContasPorId({ fetch: f, token: 'SEGREDO', ids: ['952267262682097', '1771380094270327', '999'] });
    expect(r[0]).toEqual({
      id: '952267262682097',
      ok: true,
      conta: { id: '952267262682097', nome: 'CA 2', moeda: 'BRL', ativa: true, status: 'Ativa', business: 'AeJ ALPHA company LTDA.' },
    });
    expect(r[1]).toMatchObject({ ok: true, conta: { nome: 'CA 7', moeda: 'USD', ativa: false, status: 'Desativada' } });
    expect(r[2]).toEqual({ id: '999', ok: false, erro: 'o token não tem acesso a esta conta (atribua a conta ao usuário do sistema na BM)' });
    expect(JSON.stringify(r)).not.toContain('SEGREDO');
    expect(decodeURIComponent(chamadas[0])).toContain('fields=name,account_id,currency,account_status,business{name}');
  });

  it('token inválido vira mensagem clara', async () => {
    const { f } = fetchFalso([[/act_1\?/, { error: { message: 'Invalid OAuth access token - Cannot parse access token' } }, 400]]);
    const [r] = await buscarContasPorId({ fetch: f, token: 't', ids: ['1'] });
    expect(r).toEqual({ id: '1', ok: false, erro: 'token inválido ou expirado — gere um novo na BM' });
  });

  it('sem permissão de portfólio, busca a conta sem o campo business', async () => {
    const { f, chamadas } = fetchFalso([
      [/business/, { error: { message: '(#100) Requires business_management permission to access the field.' } }, 400],
      [/act_1\?/, { name: 'CA 9', currency: 'BRL', account_status: 1 }],
    ]);
    const [r] = await buscarContasPorId({ fetch: f, token: 't', ids: ['1'] });
    expect(r).toMatchObject({ ok: true, conta: { nome: 'CA 9', business: null } });
    expect(chamadas).toHaveLength(2);
  });

  const conta = (id: string, nome: string, bm_id: string | null): ContaCadastrada => ({
    id,
    nome,
    moeda: 'BRL',
    status: 'Ativa',
    ativa: true,
    business: null,
    bm_id,
    origem: 'bm',
  });

  it('cadastrar de novo a mesma conta substitui; o cadastro fica em ordem de nome', () => {
    const atual = [conta('1', 'CA 9', null), conta('2', 'BM 03', null)];
    const novo = mesclarCadastro(atual, [conta('1', 'CA 9', '128917744882478'), conta('3', 'CA 2', '128917744882478')]);
    expect(novo.map((c) => [c.nome, c.bm_id])).toEqual([
      ['BM 03', null],
      ['CA 2', '128917744882478'],
      ['CA 9', '128917744882478'],
    ]);
  });

  it('cadastro do banco: descarta lixo e completa o nome', () => {
    expect(lerCadastro(null)).toEqual([]);
    expect(lerCadastro([{ id: 'act_5', moeda: 'usd' }, { nome: 'sem id' }])).toEqual([
      { id: '5', nome: 'Conta 5', moeda: 'USD', status: '', ativa: true, business: null, bm_id: null, origem: 'bm' },
    ]);
  });

  it('cada conta usa o token da sua BM; sem BM, o da Vercel; sem nenhum, avisa', () => {
    const cadastro = [conta('1', 'CA 2', '128'), conta('2', 'BM 03', null), conta('3', 'CA 4', '777')];
    const tokensBm = new Map([['128', 'EAA-bm128']]);
    expect(tokensDasContas({ contas: ['1', '2', '3'], cadastro, tokensBm, tokenVercel: 'EAA-vercel' })).toEqual({
      tokens: { '1': 'EAA-bm128', '2': 'EAA-vercel', '3': 'EAA-vercel' },
      faltando: [],
    });
    expect(tokensDasContas({ contas: ['1', '2'], cadastro, tokensBm, tokenVercel: null })).toEqual({
      tokens: { '1': 'EAA-bm128' },
      faltando: ['2'],
    });
  });

  it('o gasto de cada conta é pedido com o token dela', async () => {
    const { f, chamadas } = fetchFalso([
      [/act_1\/insights/, { data: [{ spend: '100', account_currency: 'USD', date_start: '2026-09-25' }] }],
      [/act_2\/insights/, { data: [{ spend: '200', account_currency: 'BRL', date_start: '2026-09-25' }] }],
    ]);
    const dias = await gastoMetaPorDia({
      fetch: f,
      token: 'EAA-vercel',
      tokens: { '2': 'EAA-bm128' },
      contas: ['1', '2'],
      desde: '2026-09-25',
      ate: '2026-09-25',
      cotacaoFixa: 5.4,
      impostoBrlPct: 12.5,
    });
    expect(chamadas[0]).toContain('access_token=EAA-vercel');
    expect(chamadas[1]).toContain('access_token=EAA-bm128');
    expect(dias[0].reais).toBe(765); // 100 × 5,40 + 200 × 1,125
  });
});

describe('dólar', () => {
  it('PTAX: vale a última cotação do dia; fim de semana usa a de sexta', async () => {
    const { f } = fetchFalso([
      [
        /olinda\.bcb\.gov\.br/,
        {
          value: [
            { cotacaoVenda: 5.3, dataHoraCotacao: '2026-09-18 10:05:00.000' },
            { cotacaoVenda: 5.35, dataHoraCotacao: '2026-09-18 13:07:00.000' },
            { cotacaoVenda: 5.4, dataHoraCotacao: '2026-09-21 13:07:00.000' },
          ],
        },
      ],
    ]);
    const cot = await buscarPtax({ fetch: f, desde: '2026-09-19', ate: '2026-09-21' });
    expect(cotacaoNaData(cot, '2026-09-18')).toBe(5.35); // fechamento
    expect(cotacaoNaData(cot, '2026-09-20')).toBe(5.35); // domingo → sexta
    expect(cotacaoNaData(cot, '2026-09-21')).toBe(5.4);
    expect(cotacaoNaData(cot, '2026-09-10')).toBeNull();
  });
});

describe('soma por dia em reais', () => {
  it('converte o dólar, soma as contas e zera o dia sem gasto', () => {
    const dias = consolidar({
      gastos: [
        { conta: '1', moeda: 'USD', data: '2026-09-21', valor: 432.1 },
        { conta: '2', moeda: 'BRL', data: '2026-09-21', valor: 50 },
      ],
      dias: ['2026-09-20', '2026-09-21'],
      cotacao: () => 5.4,
    });
    expect(dias[0]).toEqual({ data: '2026-09-20', reais: 0, partes: [] });
    expect(dias[1].reais).toBe(2383.34); // 432,10 × 5,40 = 2.333,34 + 50,00
    expect(dias[1].partes[0]).toMatchObject({ moeda: 'USD', cotacao: 5.4, reais: 2333.34 });
  });

  it('cotação do BlueSales (R$ 5,40) reproduz os valores dele no centavo', () => {
    // Setembro/2026: US$ do Meta → R$ mostrado no BlueSales.
    const casos: [string, number, number][] = [
      ['2026-09-16', 429.83, 2321.08],
      ['2026-09-17', 400.44, 2162.38],
      ['2026-09-18', 466.7, 2520.18],
      ['2026-09-19', 613.89, 3315.01],
      ['2026-09-21', 498.39, 2691.31],
    ];
    const dias = consolidar({
      gastos: casos.map(([data, valor]) => ({ conta: '1', moeda: 'USD', data, valor })),
      dias: casos.map(([data]) => data),
      cotacao: () => COTACAO_BLUESALES,
    });
    expect(dias.map((d) => d.reais)).toEqual(casos.map(([, , reais]) => reais));
  });

  it('imposto do Meta (12,5%) só nas contas em real; dólar não paga', () => {
    const dias = consolidar({
      gastos: [
        { conta: '1', moeda: 'USD', data: '2026-09-24', valor: 100 },
        { conta: '2', moeda: 'BRL', data: '2026-09-24', valor: 200 },
      ],
      dias: ['2026-09-24'],
      cotacao: () => 5.4,
      impostoBrlPct: 12.5,
    });
    const [usd, brl] = dias[0].partes;
    expect(usd).toMatchObject({ reais: 540 }); // 100 × 5,40, sem imposto
    expect(usd.imposto).toBeUndefined();
    expect(brl).toMatchObject({ reais: 225, imposto: 12.5 }); // 200 × 1,125
    expect(dias[0].reais).toBe(765);
  });

  it('sem cotação não inventa número', () => {
    expect(() =>
      consolidar({ gastos: [{ conta: '1', moeda: 'USD', data: '2026-09-21', valor: 10 }], dias: ['2026-09-21'], cotacao: () => null }),
    ).toThrow('Sem cotação de USD para 2026-09-21');
  });

  it('cotação fixa com acréscimo (ex.: IOF) dispensa o Banco Central', async () => {
    const { f, chamadas } = fetchFalso([
      [/insights/, { data: [{ spend: '100', account_currency: 'USD', date_start: '2026-09-22' }] }],
    ]);
    const dias = await gastoMetaPorDia({
      fetch: f,
      token: 't',
      contas: ['1'],
      desde: '2026-09-22',
      ate: '2026-09-22',
      cotacaoFixa: 5,
      acrescimoPct: 3.5,
    });
    expect(dias[0].reais).toBe(517.5); // 100 × 5 × 1,035
    expect(chamadas.some((u) => u.includes('bcb.gov.br'))).toBe(false);
  });
});

describe('taxa do dólar com data (20/11/2026: 5,40 → 6,15 só a partir do dia)', () => {
  const historico = [
    { desde: '2026-11-20', valor: 6.15 },
    { desde: SEMPRE, valor: 5.4 },
  ];

  it('cada dia usa a taxa que valia nele; o dólar de um dia passa na frente', () => {
    const opts = { aPartir: historico, dias: { '2026-11-21': 6.12 }, fixa: 6.15 };
    expect(cotacaoDoDia('2026-11-19', opts)).toBe(5.4);
    expect(cotacaoDoDia('2026-10-22', opts)).toBe(5.4);
    expect(cotacaoDoDia('2026-11-20', opts)).toBe(6.15);
    expect(cotacaoDoDia('2026-11-21', opts)).toBe(6.12);
    expect(cotacaoDoDia('2026-11-22', opts)).toBe(6.15);
    // Sem histórico: a fixa (null = PTAX).
    expect(cotacaoDoDia('2026-11-19', { aPartir: [], dias: {}, fixa: 5.4 })).toBe(5.4);
    expect(cotacaoDoDia('2026-11-19', { aPartir: [], dias: {}, fixa: null })).toBeNull();
  });

  it('a primeira troca guarda a taxa de antes para trás; trocar no mesmo dia substitui', () => {
    expect(novaCotacaoDesde([], 5.4, '2026-11-20', 6.15)).toEqual(historico);
    expect(novaCotacaoDesde(historico, 6.15, '2026-11-20', 6.2)).toEqual([
      { desde: '2026-11-20', valor: 6.2 },
      { desde: SEMPRE, valor: 5.4 },
    ]);
    expect(novaCotacaoDesde(historico, 6.15, '2026-12-01', 6.3).map((c) => c.desde)).toEqual(['2026-12-01', '2026-11-20', SEMPRE]);
  });

  it('lê o histórico do banco e descarta o que não serve', () => {
    expect(lerCotacoes([{ desde: SEMPRE, valor: '5.4' }, { desde: 'ontem', valor: 6 }, { desde: '2026-11-20', valor: 6.15 }], { '2026-11-21': 6.12, x: 1, '2026-11-22': 0 })).toEqual({
      aPartir: historico,
      dias: { '2026-11-21': 6.12 },
    });
    expect(lerCotacoes(null, null)).toEqual({ aPartir: [], dias: {} });
  });

  it('a sincronização converte cada dia pela sua taxa, sem buscar o Banco Central', async () => {
    const { f, chamadas } = fetchFalso([
      [
        /insights/,
        {
          data: [
            { spend: '100', account_currency: 'USD', date_start: '2026-11-19' },
            { spend: '100', account_currency: 'USD', date_start: '2026-11-20' },
          ],
        },
      ],
    ]);
    const dias = await gastoMetaPorDia({
      fetch: f,
      token: 't',
      contas: ['1'],
      desde: '2026-11-19',
      ate: '2026-11-20',
      cotacaoFixa: 6.15,
      cotacaoDoDia: (d) => cotacaoDoDia(d, { aPartir: historico, dias: {}, fixa: 6.15 }),
    });
    expect(dias.map((d) => d.reais)).toEqual([540, 615]);
    expect(chamadas.some((u) => u.includes('bcb.gov.br'))).toBe(false);
  });
});

describe('câmbio do BlueSales: PTAX + spread + IOF (27/11/2026)', () => {
  // PTAX de venda (fechamento) do Banco Central, como a API devolve.
  const PTAX = {
    value: [
      { cotacaoVenda: 5.9708, dataHoraCotacao: '2026-11-23 13:06:23.798289' },
      { cotacaoVenda: 5.8573, dataHoraCotacao: '2026-11-24 13:07:40.485706' },
      { cotacaoVenda: 5.8825, dataHoraCotacao: '2026-11-25 13:02:42.418138' },
      { cotacaoVenda: 5.7446, dataHoraCotacao: '2026-11-26 13:11:27.937451' },
    ],
  };
  const ptax = [
    { data: '2026-11-19', venda: 5.9 },
    { data: '2026-11-21', venda: 5.95 }, // (sábado não tem; só para o teste de ordem)
    { data: '2026-11-26', venda: 5.7446, hora: '13:11' },
  ];
  // Como ficou no BlueSales: 5,40 até 09/11, 6,15 de 10/11 a 26/11, e a
  // partir de 27/11 PTAX + 6% de spread + 0% de IOF (o "Sistema" ligou com
  // 0% e 3,5% às 11:15; o Jonas trocou às 11:35).
  const regras = novaRegraPtax(
    novaRegraPtax(
      [
        { desde: '2026-11-10', valor: 6.15 },
        { desde: SEMPRE, valor: 5.4 },
      ],
      6.15,
      { desde: '2026-11-27', ptax: true, spread: 0, iof: 3.5, em: '2026-11-27T14:15:00Z', por: 'Sistema' },
    ),
    6.15,
    { desde: '2026-11-27', ptax: true, spread: 6, iof: 0, em: '2026-11-27T14:35:00Z', por: 'Jonas Neto' },
  );

  it('PTAX de venda de fechamento, com a hora de publicação', async () => {
    const { f } = fetchFalso([[/olinda\.bcb\.gov\.br/, PTAX]]);
    const cot = await buscarPtax({ fetch: f, desde: '2026-11-24', ate: '2026-11-27' });
    expect(cot.at(-1)).toEqual({ data: '2026-11-26', venda: 5.7446, hora: '13:11' });
  });

  it('o dia usa a PTAX DELE assim que sai; antes disso (e em feriado) a do último dia útil', () => {
    expect(ptaxDoDia(ptax, '2026-11-26')?.venda).toBe(5.7446); // a do próprio dia
    expect(ptaxDoDia(ptax, '2026-11-27')?.venda).toBe(5.7446); // a de 27/11 ainda não saiu
    expect(ptaxDoDia(ptax, '2026-11-20')?.venda).toBe(5.9); // feriado: a do último dia útil
    expect(ptaxDoDia(ptax, '2026-11-18')).toBeNull();
  });

  it('27/11/2026 como no BlueSales: depois das 13:21 o dia passa para a PTAX dele (R$ 5,5430)', () => {
    const comA27 = [...ptax, { data: '2026-11-27', venda: 5.543, hora: '13:21' }];
    const opts = { regras, dias: {}, fixa: 6.15, ptax: comA27 };
    expect(cambioDoDia('2026-11-27', opts)).toBe(5.8756); // 5,5430 × 1,06
    expect(cambioDoDia('2026-11-28', opts)).toBe(5.8756); // sábado: a de sexta
    expect(cambioDoDia('2026-11-29', opts)).toBe(5.8756); // domingo
  });

  it('o gasto real de 27/11 (US$ 199,49 + US$ 307,88) com a PTAX do dia: o Resultado Diário do BlueSales', async () => {
    const { f } = fetchFalso([
      [/act_1\/insights/, { data: [{ spend: '199.49', account_currency: 'USD', date_start: '2026-11-27' }] }],
      [/act_2\/insights/, { data: [{ spend: '307.88', account_currency: 'USD', date_start: '2026-11-27' }] }],
      [
        /olinda\.bcb\.gov\.br/,
        { value: [...PTAX.value, { cotacaoVenda: 5.543, dataHoraCotacao: '2026-11-27 13:21:05.123456' }] },
      ],
    ]);
    const dias = await gastoMetaPorDia({
      fetch: f,
      token: 't',
      contas: ['1', '2'],
      desde: '2026-11-27',
      ate: '2026-11-27',
      cotacaoFixa: 6.15,
      cotacaoDoDia: (d, p) => cambioDoDia(d, { regras, dias: {}, fixa: 6.15, ptax: p }),
      precisaPtax: true,
    });
    // BlueSales: R$ 2.981,09 (ele não arredonda o câmbio em 4 casas; aqui
    // 5,8756 dá 1 centavo a mais). Com a PTAX de 26/11 eram R$ 3.089,52.
    expect(dias[0].partes.map((x) => x.cotacao)).toEqual([5.8756, 5.8756]);
    expect(Math.abs(dias[0].reais - 2981.09)).toBeLessThanOrEqual(0.01);
  });

  it('câmbio efetivo = PTAX × (1 + spread) × (1 + IOF), com 4 casas', () => {
    expect(cambioEfetivo(5.7446, 6, 0)).toBe(6.0893); // o do BlueSales em 27/11
    expect(cambioEfetivo(5.7446, 0, 3.5)).toBe(5.9457);
    expect(cambioEfetivo(5.7446, 6, 3.5)).toBe(6.3024);
  });

  it('no mesmo dia vale a regra salva por último; os dias de antes não mudam', () => {
    expect(regraDoDia('2026-11-27', regras)).toMatchObject({ spread: 6, iof: 0, por: 'Jonas Neto' });
    expect(regraDoDia('2026-11-26', regras)).toEqual({ desde: '2026-11-10', valor: 6.15 });
    expect(regraDoDia('2026-11-09', regras)).toEqual({ desde: SEMPRE, valor: 5.4 });
    const opts = { regras, dias: {}, fixa: 6.15, ptax };
    expect(cambioDoDia('2026-11-27', opts)).toBe(6.0893);
    expect(cambioDoDia('2026-11-26', opts)).toBe(6.15);
    expect(cambioDoDia('2026-11-05', opts)).toBe(5.4);
    // O dólar digitado para um dia passa na frente de tudo.
    expect(cambioDoDia('2026-11-27', { ...opts, dias: { '2026-11-27': 6.01 } })).toBe(6.01);
  });

  it('mudar com data no passado vale DALI EM DIANTE, por cima de uma regra de data maior', () => {
    // Já existe spread 6% desde 27/11; salvo depois spread 7% desde 20/11.
    const depois = novaRegraPtax(regras, 6.15, { desde: '2026-11-20', ptax: true, spread: 7, iof: 0, em: '2026-11-28T12:00:00Z' });
    expect(regraDoDia('2026-11-28', depois)).toMatchObject({ spread: 7 });
    expect(regraDoDia('2026-11-27', depois)).toMatchObject({ spread: 7 });
    expect(regraDoDia('2026-11-21', depois)).toMatchObject({ spread: 7 });
    expect(regraDoDia('2026-11-19', depois)).toEqual({ desde: '2026-11-10', valor: 6.15 }); // antes da data: não muda
    // O spread/IOF "de agora" é o da regra salva por último.
    expect(ultimaRegraPtax(depois)).toMatchObject({ spread: 7, desde: '2026-11-20' });
    expect(ultimaRegraPtax(regras)).toMatchObject({ spread: 6, iof: 0 });
    // Uma taxa fixa salva depois (com data de salvamento) também manda dali em diante.
    const fixa = novaCotacaoDesde(depois, 6.15, '2026-11-25', 6.2, '2026-11-29T12:00:00Z');
    expect(regraDoDia('2026-11-28', fixa)).toMatchObject({ valor: 6.2 });
    expect(regraDoDia('2026-11-24', fixa)).toMatchObject({ spread: 7 });
  });

  it('conta em dólar com gasto zero no dia de PTAX ainda busca o Banco Central (não trava)', async () => {
    const { f, chamadas } = fetchFalso([
      [/insights/, { data: [{ spend: '0', account_currency: 'USD', date_start: '2026-11-27' }] }],
      [/olinda\.bcb\.gov\.br/, PTAX],
    ]);
    const dias = await gastoMetaPorDia({
      fetch: f,
      token: 't',
      contas: ['1'],
      desde: '2026-11-27',
      ate: '2026-11-27',
      cotacaoFixa: 6.15,
      cotacaoDoDia: (d, p) => cambioDoDia(d, { regras, dias: {}, fixa: 6.15, ptax: p }),
      precisaPtax: true,
    });
    expect(dias[0].reais).toBe(0);
    expect(chamadas.some((u) => u.includes('bcb.gov.br'))).toBe(true);
  });

  it('sem a PTAX do Banco Central não grava com taxa errada', () => {
    expect(() => cambioDoDia('2026-11-27', { regras, dias: {}, fixa: 6.15, ptax: [] })).toThrow(/PTAX/);
    // cotacaoDoDia (só as fixas) não inventa: devolve null no dia de PTAX.
    expect(cotacaoDoDia('2026-11-27', { aPartir: regras, dias: {}, fixa: 6.15 })).toBeNull();
  });

  it('a primeira regra de PTAX guarda a taxa de antes para trás; o histórico guarda cada mudança', () => {
    const primeira = novaRegraPtax([], 6.15, { desde: '2026-11-27', ptax: true, spread: 6, iof: 0 });
    expect(primeira).toEqual([
      { desde: '2026-11-27', ptax: true, spread: 6, iof: 0 },
      { desde: SEMPRE, valor: 6.15 },
    ]);
    expect(regras.filter((r) => r.desde === '2026-11-27')).toHaveLength(2);
  });

  it('lê do banco as duas formas de regra e descarta a inválida', () => {
    const lido = lerCotacoes(
      [
        ...regras,
        { desde: '2026-12-01', ptax: true, spread: 'x', iof: 0 },
        { desde: '2026-12-02', ptax: true, spread: 6, iof: null },
      ],
      {},
    );
    expect(lido.aPartir).toEqual(regras);
  });

  it('só busca o Banco Central quando algum dia usa PTAX', () => {
    expect(usaPtax(regras, {}, '2026-11-20', '2026-11-26')).toBe(false);
    expect(usaPtax(regras, {}, '2026-11-25', '2026-11-27')).toBe(true);
    expect(usaPtax(regras, { '2026-11-27': 6.01 }, '2026-11-25', '2026-11-27')).toBe(false);
  });

  it('a sincronização: 26/11 a R$ 6,15 e 27/11, antes de sair a PTAX dele, a de 26/11 + 6% (R$ 6,0893)', async () => {
    const { f, chamadas } = fetchFalso([
      [
        /insights/,
        {
          data: [
            { spend: '481.17', account_currency: 'USD', date_start: '2026-11-26' },
            { spend: '100', account_currency: 'USD', date_start: '2026-11-27' },
          ],
        },
      ],
      [/olinda\.bcb\.gov\.br/, PTAX],
    ]);
    const dias = await gastoMetaPorDia({
      fetch: f,
      token: 't',
      contas: ['1'],
      desde: '2026-11-26',
      ate: '2026-11-27',
      cotacaoFixa: 6.15,
      cotacaoDoDia: (d, p) => cambioDoDia(d, { regras, dias: {}, fixa: 6.15, ptax: p }),
      precisaPtax: usaPtax(regras, {}, '2026-11-26', '2026-11-27'),
    });
    expect(dias.map((d) => [d.data, d.partes[0].cotacao, d.reais])).toEqual([
      ['2026-11-26', 6.15, 2959.2], // igual ao Resultado Diário do BlueSales
      ['2026-11-27', 6.0893, 608.93],
    ]);
    expect(chamadas.some((u) => u.includes('bcb.gov.br'))).toBe(true);
  });
});

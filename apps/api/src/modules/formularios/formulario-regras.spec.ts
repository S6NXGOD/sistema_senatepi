import {
  CHAVE_DA_IMAGEM,
  MAX_OPCOES,
  MAX_PERGUNTAS,
  NAO_VAI,
  OUTRO,
  Pergunta,
  Respostas,
  VAI,
  chaveDoOutro,
  colunasDasRespostas,
  conferirRespostas,
  cpfConfere,
  linkValido,
  mascaraDeCpf,
  mascaraDeTelefone,
  medidasDaImagem,
  paragrafos,
  pendenciasParaAbrir,
  perguntasDoFormulario,
  perguntasVisiveis,
  respostasGravadas,
  situacaoDoFormulario,
  slugDoTitulo,
  slugValido,
} from './formulario-regras';

const p = (dados: Partial<Pergunta> & Pick<Pergunta, 'id' | 'tipo'>) => perguntasDoFormulario([{ rotulo: 'Pergunta', ...dados }])[0];

/** A festa de Parnaíba, do jeito que estava no Google Forms — montada só com peças genéricas. */
const FESTA = perguntasDoFormulario([
  { id: 'nome', tipo: 'nome', rotulo: 'Nome completo do profissional de enfermagem:', obrigatoria: true },
  { id: 'vai', tipo: 'presenca', rotulo: 'Você vai comparecer?' },
  {
    id: 'junto', tipo: 'acompanhantes', rotulo: 'Nome completo do acompanhante:', maximo: 1,
    mostrarSe: { perguntaId: 'vai', opcoes: [VAI] },
  },
  { id: 'cidade', tipo: 'texto', rotulo: 'Cidade de origem:', obrigatoria: true },
]);
const responderFesta = (r: Respostas) => conferirRespostas(FESTA, r);

describe('a festa de Parnaíba, com peças genéricas', () => {
  it('quem vai com acompanhante conta como duas pessoas', () => {
    const c = responderFesta({ nome: 'Maria da  Silva', vai: VAI, junto: ['João Souza'], cidade: 'Parnaíba' });
    expect(c.erros).toEqual({});
    expect(c).toMatchObject({ vai: true, pessoas: 2, identificacao: 'Maria da Silva' });
    expect(c.gravadas.map((r) => r.texto)).toEqual(['Maria da Silva', 'Sim, confirmo minha presença.', 'João Souza', 'Parnaíba']);
  });

  it('quem vai sem acompanhante conta como uma: o acompanhante é opcional', () => {
    expect(responderFesta({ nome: 'Maria da Silva', vai: VAI, junto: [''], cidade: 'Parnaíba' })).toMatchObject({ erros: {}, vai: true, pessoas: 1 });
  });

  it('quem não vai não ocupa vaga, e o acompanhante digitado antes de mudar de ideia não é gravado', () => {
    const c = responderFesta({ nome: 'Maria da Silva', vai: NAO_VAI, junto: ['João Souza'], cidade: 'Parnaíba' });
    expect(c).toMatchObject({ erros: {}, vai: false, pessoas: 0 });
    expect(c.gravadas.map((r) => r.id)).toEqual(['nome', 'vai', 'cidade']);
  });

  it('diz tudo o que falta de uma vez, e não um campo por envio', () => {
    expect(responderFesta({}).erros).toEqual({ nome: 'Preencha este campo.', vai: 'Escolha uma opção.', cidade: 'Preencha este campo.' });
  });

  it('nome sem sobrenome não identifica ninguém na porta', () => {
    expect(responderFesta({ nome: 'Maria', vai: VAI, cidade: 'Parnaíba' }).erros).toEqual({ nome: 'Escreva o nome completo, com sobrenome.' });
  });

  it('pode abrir', () => {
    expect(pendenciasParaAbrir({ titulo: 'Festa — Confirmação de presença', perguntas: FESTA })).toEqual([]);
  });
});

describe('o que está gravado vira pergunta, ou não vira nada', () => {
  it.each([[null], [undefined], ['texto'], [{}], [[null, 1, 'x', {}, { id: 'a' }, { tipo: 'texto' }, { id: 'A B', tipo: 'texto' }, { id: 'a', tipo: 'inventado' }]]])(
    '%p não derruba a página', (gravado) => expect(perguntasDoFormulario(gravado)).toEqual([]),
  );

  it('id repetido entra uma vez: a resposta é guardada pelo id', () => {
    expect(perguntasDoFormulario([{ id: 'a', tipo: 'texto', rotulo: '1' }, { id: 'a', tipo: 'nome', rotulo: '2' }])).toHaveLength(1);
  });

  it('campo que não é do tipo não fica pendurado', () => {
    const texto = p({ id: 'a', tipo: 'texto', opcoes: [{ id: 'x', texto: 'X' }], outro: true, minimo: 1, maximo: 5, unica: true, imagemKey: 'formularios/x' });
    expect(texto).toMatchObject({ opcoes: [], outro: false, minimo: null, maximo: null, unica: false, imagemKey: null });
  });

  it('a presença é sempre obrigatória e só tem as duas respostas — o texto delas é da equipe', () => {
    const vai = p({ id: 'v', tipo: 'presenca', obrigatoria: false, opcoes: [{ id: VAI, texto: 'Vou, sim!' }, { id: 'talvez', texto: 'Talvez' }] });
    expect(vai.obrigatoria).toBe(true);
    expect(vai.opcoes).toEqual([{ id: VAI, texto: 'Vou, sim!' }, { id: NAO_VAI, texto: 'Não poderei ir.' }]);
  });

  it('respeita os tetos', () => {
    const muitas = Array.from({ length: MAX_PERGUNTAS + 5 }, (_, i) => ({ id: `p${i}`, tipo: 'texto', rotulo: 'x' }));
    expect(perguntasDoFormulario(muitas)).toHaveLength(MAX_PERGUNTAS);
    const opcoes = Array.from({ length: MAX_OPCOES + 5 }, (_, i) => ({ id: `o${i}`, texto: String(i) }));
    expect(p({ id: 'a', tipo: 'lista', opcoes }).opcoes).toHaveLength(MAX_OPCOES);
  });

  it('normalizar de novo não muda nada: é o que se grava e o que se lê', () => {
    expect(perguntasDoFormulario(JSON.parse(JSON.stringify(FESTA)))).toEqual(FESTA);
  });
});

describe('"só aparece se"', () => {
  const camisa = perguntasDoFormulario([
    { id: 'quer', tipo: 'escolha', rotulo: 'Quer camisa?', opcoes: [{ id: 's', texto: 'Sim' }, { id: 'n', texto: 'Não' }], outro: true },
    { id: 'tam', tipo: 'lista', rotulo: 'Tamanho', obrigatoria: true, opcoes: [{ id: 'p', texto: 'P' }, { id: 'gg', texto: 'GG' }], mostrarSe: { perguntaId: 'quer', opcoes: ['s', OUTRO] } },
    { id: 'obs', tipo: 'texto', rotulo: 'Recado', mostrarSe: { perguntaId: 'tam', opcoes: ['gg'] } },
  ]);
  const visiveis = (r: Respostas) => perguntasVisiveis(camisa, r).map((x) => x.id);

  it('pergunta escondida não é cobrada', () => {
    expect(visiveis({ quer: 'n' })).toEqual(['quer']);
    expect(conferirRespostas(camisa, { quer: 'n' }).erros).toEqual({});
    expect(conferirRespostas(camisa, { quer: 's' }).erros).toEqual({ tam: 'Escolha uma opção.' });
  });

  it('a condição vale em cadeia: some a do meio, some a do fim', () => {
    expect(visiveis({ quer: 's', tam: 'gg' })).toEqual(['quer', 'tam', 'obs']);
    expect(visiveis({ quer: 'n', tam: 'gg' })).toEqual(['quer']);
  });

  it('"Outro" também serve de condição', () => {
    expect(visiveis({ quer: OUTRO, [chaveDoOutro('quer')]: 'Depende' })).toEqual(['quer', 'tam']);
  });

  it('condição que aponta para frente, ou para o que não existe, cai', () => {
    const [a, b] = perguntasDoFormulario([
      { id: 'a', tipo: 'texto', rotulo: 'A', mostrarSe: { perguntaId: 'b', opcoes: ['x'] } },
      { id: 'b', tipo: 'escolha', rotulo: 'B', opcoes: [{ id: 'x', texto: 'X' }, { id: 'y', texto: 'Y' }], mostrarSe: { perguntaId: 'sumiu', opcoes: ['x'] } },
    ]);
    expect([a.mostrarSe, b.mostrarSe]).toEqual([null, null]);
  });

  it('a opção da condição foi apagada: não some calada, impede de abrir', () => {
    const lista = perguntasDoFormulario([
      { id: 'b', tipo: 'escolha', rotulo: 'B', opcoes: [{ id: 'x', texto: 'X' }, { id: 'y', texto: 'Y' }] },
      { id: 'a', tipo: 'texto', rotulo: 'A', mostrarSe: { perguntaId: 'b', opcoes: ['apagada'] } },
    ]);
    expect(lista[1].mostrarSe).toEqual({ perguntaId: 'b', opcoes: [] });
    expect(pendenciasParaAbrir({ titulo: 'Teste', perguntas: lista })).toEqual([{ perguntaId: 'a', mensagem: expect.stringContaining('com qual resposta') }]);
  });
});

describe('o que falta para abrir', () => {
  const falta = (perguntas: unknown[], resto: object = {}) =>
    pendenciasParaAbrir({ titulo: 'Camisas', perguntas: perguntasDoFormulario(perguntas), ...resto }).map((x) => x.mensagem);
  const TEXTO = { id: 't', tipo: 'texto', rotulo: 'Nome' };

  it.each<[string, unknown[], object, string]>([
    ['sem título', [TEXTO], { titulo: ' ' }, 'Dê um título ao formulário.'],
    ['sem pergunta nenhuma', [], {}, 'Acrescente ao menos uma pergunta.'],
    ['só com bloco de texto', [{ id: 'c', tipo: 'conteudo', ajuda: 'Oi' }], {}, 'Acrescente ao menos uma pergunta.'],
    ['pergunta sem texto', [{ ...TEXTO, rotulo: '' }], {}, 'A pergunta 1 está sem texto.'],
    ['bloco vazio', [TEXTO, { id: 'c', tipo: 'conteudo' }], {}, 'O bloco 2 está vazio: escreva um texto ou ponha uma imagem.'],
    ['uma opção só', [{ id: 'e', tipo: 'escolha', rotulo: 'Tamanho', opcoes: [{ id: 'p', texto: 'P' }] }], {}, 'A pergunta "Tamanho" precisa de ao menos 2 opções.'],
    ['opção em branco', [{ id: 'e', tipo: 'escolha', rotulo: 'Tamanho', opcoes: [{ id: 'p', texto: 'P' }, { id: 'm', texto: ' ' }] }], {}, 'A pergunta "Tamanho" tem uma opção em branco.'],
    ['opções iguais', [{ id: 'e', tipo: 'escolha', rotulo: 'Cidade', opcoes: [{ id: 'p', texto: 'Parnaíba' }, { id: 'm', texto: 'parnaiba' }] }], {}, 'A pergunta "Cidade" tem duas opções iguais.'],
    ['mínimo acima do máximo', [{ id: 'n', tipo: 'numero', rotulo: 'Idade', minimo: 10, maximo: 5 }], {}, 'Na pergunta "Idade", o mínimo passa do máximo.'],
    ['término antes do começo', [TEXTO], { inicio: '2027-01-15T20:00:00-03:00', fim: '2027-01-15T19:00:00-03:00' }, 'O término precisa ser depois do começo.'],
    ['término sem começo', [TEXTO], { fim: '2027-01-15T19:00:00-03:00' }, 'Informe quando começa, já que há um horário de término.'],
    ['duas presenças', [{ id: 'a', tipo: 'presenca', rotulo: 'Vai?' }, { id: 'b', tipo: 'presenca', rotulo: 'Vai mesmo?' }], {}, 'Só cabe uma pergunta de presença: é por ela que as pessoas são contadas.'],
  ])('%s', (_oQue, perguntas, resto, esperado) => expect(falta(perguntas, resto)).toEqual([esperado]));

  it('"Outro" conta como opção', () => {
    expect(falta([{ id: 'e', tipo: 'escolha', rotulo: 'Tamanho', outro: true, opcoes: [{ id: 'p', texto: 'P' }] }])).toEqual([]);
  });
});

describe('cada tipo de resposta', () => {
  const um = (pergunta: Pergunta, valor: string | string[], outro?: string) =>
    conferirRespostas([pergunta], { [pergunta.id]: valor, ...(outro === undefined ? {} : { [chaveDoOutro(pergunta.id)]: outro }) });
  const texto = (pergunta: Pergunta, valor: string | string[], outro?: string) => {
    const c = um(pergunta, valor, outro);
    return c.erros[pergunta.id] ?? c.gravadas[0]?.texto ?? null;
  };

  it('telefone: aceita com ou sem máscara, 0 e +55; recusa o que não é telefone', () => {
    const tel = p({ id: 't', tipo: 'telefone' });
    for (const v of ['86999998888', '(86) 99999-8888', '086 99999-8888', '+55 86 99999-8888', '5586999998888']) expect(texto(tel, v)).toBe('(86) 99999-8888');
    expect(texto(tel, '8633031426')).toBe('(86) 3303-1426');
    // 55 é também o DDD de Santa Maria (RS): com 11 dígitos, é DDD.
    expect(texto(tel, '55999998888')).toBe('(55) 99999-8888');
    for (const v of ['99999-8888', '0000000000', '86899998888', 'não tenho']) expect(texto(tel, v)).toBe('Confira o telefone: DDD e número.');
  });

  it('CPF pelo dígito, e-mail em minúsculas', () => {
    const cpf = p({ id: 'c', tipo: 'cpf' });
    expect(texto(cpf, '52998224725')).toBe('529.982.247-25');
    expect(texto(cpf, '529.982.247-24')).toBe('Este CPF não parece certo. Confira os números.');
    expect([cpfConfere('111.111.111-11'), cpfConfere('529982247')]).toEqual([false, false]);
    const email = p({ id: 'e', tipo: 'email' });
    expect(texto(email, ' Maria@Exemplo.COM ')).toBe('maria@exemplo.com');
    expect(texto(email, 'maria@exemplo')).toBe('Confira o e-mail.');
  });

  it('data que não existe é recusada', () => {
    const data = p({ id: 'd', tipo: 'data' });
    expect(texto(data, '1990-02-28')).toBe('28/02/1990');
    for (const v of ['1990-02-30', '30/02/1990', '0990-01-01']) expect(texto(data, v)).toBe('Confira a data.');
  });

  it('número com vírgula, dentro do que a equipe pediu', () => {
    const n = p({ id: 'n', tipo: 'numero', minimo: 1, maximo: 10 });
    expect(texto(n, '2,5')).toBe('2,5');
    expect(texto(n, '0')).toBe('O menor número aceito é 1.');
    expect(texto(n, '11')).toBe('O maior número aceito é 10.');
    expect(texto(n, 'dois')).toBe('Use só números.');
  });

  const CORES = [{ id: 'az', texto: 'Azul' }, { id: 've', texto: 'Verde' }, { id: 'pr', texto: 'Preto' }];

  it('várias: na ordem da equipe, até o máximo', () => {
    const v = p({ id: 'v', tipo: 'varias', opcoes: CORES, maximo: 2 });
    expect(texto(v, ['pr', 'az'])).toBe('Azul, Preto');
    expect(texto(v, ['pr', 'az', 've'])).toBe('Marque no máximo 2 opções.');
  });

  it('"Outro" pede o texto e guarda o que foi escrito', () => {
    const e = p({ id: 'e', tipo: 'escolha', opcoes: CORES, outro: true });
    expect(texto(e, OUTRO)).toBe('Escreva qual é a outra opção.');
    expect(texto(e, OUTRO, ' Lilás ')).toBe('Lilás');
    expect(um(e, OUTRO, 'Lilás').gravadas[0].opcoes).toEqual([OUTRO]);
  });

  it('opção que não existe mais não é gravada', () => {
    const e = p({ id: 'e', tipo: 'escolha', opcoes: CORES });
    expect(texto(e, 'sumiu')).toBe('As opções mudaram. Escolha de novo.');
    expect(texto(e, ['az', 've'])).toBe('Escolha só uma opção.');
  });

  it('acompanhantes até o máximo, um a um', () => {
    const a = p({ id: 'a', tipo: 'acompanhantes', maximo: 2 });
    expect(um(a, ['Ana Lima', '', 'Rui Lima'])).toMatchObject({ pessoas: 3, vai: null, gravadas: [{ nomes: ['Ana Lima', 'Rui Lima'] }] });
    expect(texto(a, ['Ana', 'Rui', 'Bia'])).toBe('Aqui cabem no máximo 2 acompanhantes.');
  });

  it('o que não é texto não passa, e caractere que o banco recusa sai', () => {
    const t = p({ id: 't', tipo: 'texto' });
    expect(texto(t, 42 as never)).toBeNull();
    expect(texto(t, { a: 1 } as never)).toBeNull();
    expect(texto(t, 'Ana\u0000 \ud83c Lima')).toBe('Ana Lima');
    // O emoji inteiro fica: é o meio emoji que derruba a gravação.
    expect(texto(t, 'Oi 🎉')).toBe('Oi 🎉');
  });

  it('CPF e telefone que não podem se repetir saem apontados', () => {
    const c = um(p({ id: 'c', tipo: 'cpf', rotulo: 'CPF', unica: true }), '52998224725');
    expect(c.unicas).toEqual([{ id: 'c', pergunta: 'CPF', texto: '529.982.247-25' }]);
  });

  it('o CPF nunca vira o nome de quem respondeu', () => {
    expect(um(p({ id: 'c', tipo: 'cpf' }), '52998224725').identificacao).toBeNull();
  });
});

describe('está recebendo respostas?', () => {
  const agora = new Date('2027-01-10T12:00:00-03:00');
  const f = (dados: object) => ({ status: 'ABERTO', encerraEm: null, limite: null, ...dados });
  it.each<[string, object, number, string]>([
    ['rascunho', { status: 'RASCUNHO' }, 0, 'RASCUNHO'],
    ['aberto sem prazo e sem vagas contadas', {}, 5000, 'ABERTO'],
    ['encerrado à mão', { status: 'ENCERRADO' }, 0, 'ENCERRADO'],
    ['prazo que vence neste minuto', { encerraEm: agora }, 0, 'ENCERRADO'],
    ['prazo de amanhã', { encerraEm: '2027-01-11T12:00:00-03:00' }, 0, 'ABERTO'],
    ['última vaga ainda livre', { limite: 100 }, 99, 'ABERTO'],
    ['vagas cheias', { limite: 100 }, 100, 'ESGOTADO'],
    ['vagas passadas (a equipe restaurou uma)', { limite: 100 }, 101, 'ESGOTADO'],
  ])('%s', (_oQue, dados, pessoas, esperado) => expect(situacaoDoFormulario(f(dados), pessoas, agora)).toBe(esperado));
});

describe('a planilha e a lista', () => {
  it('pergunta tirada depois continua com coluna: a resposta foi dada', () => {
    const antigas = conferirRespostas(FESTA, { nome: 'Ana Lima', vai: VAI, cidade: 'Luzilândia' }).gravadas;
    const hoje = FESTA.filter((x) => x.id !== 'cidade');
    expect(colunasDasRespostas(hoje, [antigas]).map((c) => c.titulo)).toEqual([
      'Nome completo do profissional de enfermagem:', 'Você vai comparecer?', 'Nome completo do acompanhante:', 'Cidade de origem:',
    ]);
  });

  it('gravado estragado não derruba a lista', () => {
    expect(respostasGravadas({ id: 'x' })).toEqual([]);
    expect(respostasGravadas([null, { id: 'a' }, { id: 'a', texto: 'ok' }])).toHaveLength(1);
  });
});

describe('links, medidas e máscaras', () => {
  it('o link sai do título, cortado em palavra inteira', () => {
    expect(slugDoTitulo('Festa — Confirmação de presença')).toBe('festa-confirmacao-de-presenca');
    expect(slugDoTitulo('🎉 15 de janeiro!')).toBe('15-de-janeiro');
    const longo = slugDoTitulo('Assembleia Geral Extraordinária dos Profissionais de Enfermagem do Estado');
    expect(longo).toBe('assembleia-geral-extraordinaria-dos-profissionais');
    expect(slugValido(longo)).toBe(true);
    expect(slugDoTitulo('🎉🎉')).toBe('');
  });

  it('link de prévia, acento e hífen solto não servem de link', () => {
    for (const s of ['previa', 'ab', 'festa-', 'fésta', 'Festa', 'a--b']) expect(slugValido(s)).toBe(false);
  });

  it('só http(s) vira link de mapa', () => {
    expect(linkValido('https://maps.app.goo.gl/abc')).toBe(true);
    for (const u of ['javascript:alert(1)', 'maps.google.com', '', 'data:text/html,x']) expect(linkValido(u)).toBe(false);
  });

  it('as medidas da imagem saem do nome; caminho estranho não passa', () => {
    const key = 'formularios/3f9a1c02-1111-4222-8333-444455556666/1080x1350.webp';
    expect(medidasDaImagem(key)).toEqual({ largura: 1080, altura: 1350 });
    for (const k of ['filiados/x/foto.webp', `../${key}`, key.replace('1080', '0'), null]) expect(medidasDaImagem(k)).toBeNull();
    expect(CHAVE_DA_IMAGEM.test(`${key}\n`)).toBe(false);
  });

  it('as máscaras acompanham quem digita, e quem cola', () => {
    expect(['529', '5299', '5299822', '5299822472', '52998224725'].map(mascaraDeCpf)).toEqual(['529', '529.9', '529.982.2', '529.982.247-2', '529.982.247-25']);
    expect(['8', '869', '8699999', '86999998888', '+55 (86) 99999-8888'].map(mascaraDeTelefone)).toEqual(['8', '(86) 9', '(86) 9999-9', '(86) 99999-8888', '(86) 99999-8888']);
  });

  it('parágrafos: mantém as quebras, sem buraco', () => {
    expect(paragrafos('  Oi  \r\n\r\n\r\n\r\nTchau ', 100)).toBe('Oi\n\nTchau');
  });
});

import {
  ESTADO_VAZIO, MODELOS, acrescentar, candidatasACondicao, comArte, corpoDoFormulario, devolver, duplicarPergunta, estadoDoFormulario, fraseDaCondicao,
  lerRascunhoGuardado, modeloPorId, mover, mudou, novaPergunta, opcoesComTextos, opcoesDoTexto, paginaDoEstado, pendenciasDoEditor, podeAcrescentar,
  problemasParaSalvar, respostasDeExemplo, semArte, terminaNoDiaSeguinte, tiposParecidos, tirar, trocarTipo, type EstadoDoEditor,
} from './formularios-editor';
import type { FormularioDaEquipe } from './formularios';
import { conferirRespostas, perguntasVisiveis, type Pergunta } from './formulario-regras';

const AGORA = new Date('2026-12-27T12:00:00-03:00');
const estado = (p: Partial<EstadoDoEditor> = {}): EstadoDoEditor => ({ ...ESTADO_VAZIO, ...p });

/** O que a API devolveria depois de gravar este corpo (ela devolve os instantes em UTC). */
function doServidor(e: EstadoDoEditor): FormularioDaEquipe {
  const c = corpoDoFormulario(e);
  const utc = (v: string | null) => (v ? new Date(v).toISOString() : null);
  return {
    ...c, id: 'f1', slug: c.slug ?? 'do-titulo', status: 'RASCUNHO', situacao: 'RASCUNHO',
    arte: e.arte, miniaturaUrl: null, coresDaArte: e.coresDaArte, imagens: e.imagens,
    inicio: utc(c.inicio), fim: utc(c.fim), encerraEm: utc(c.encerraEm),
    criadoPor: null, createdAt: '', updatedAt: '', descartadas: 0, respostas: 0, confirmados: 0, naoVao: 0, pessoas: 0, ultimaEm: null,
  };
}

describe('o que está nos campos vai e volta sem mudar', () => {
  const casos: Record<string, Partial<EstadoDoEditor>> = {
    'só o começo': { dia: '2027-01-15', hora: '20:00' },
    'festa que vira a noite': { dia: '2027-01-15', hora: '20:00', horaFim: '02:00' },
    'manhã': { dia: '2027-03-02', hora: '08:00', horaFim: '12:00' },
    'dois dias': { dia: '2027-03-02', hora: '08:00', diaFim: '2027-03-03', horaFim: '10:00' },
    'três dias, sem hora no fim': { dia: '2027-03-02', hora: '08:00', diaFim: '2027-03-04' },
    'sem hora marcada': { dia: '2027-05-01' },
    'sem data nenhuma': {},
    'com prazo, vagas e textos': {
      prazoDia: '2027-01-10', limite: '300', descricao: '🎉 Festa\n\n*Traga* a carteirinha', localNome: 'Momentus', localMapaUrl: 'https://maps.app.goo.gl/x', mensagemFinal: 'Até lá!', cor: '#aa3300',
    },
    'prazo com hora': { prazoDia: '2027-01-10', prazoHora: '18:00' },
  };
  for (const [nome, p] of Object.entries(casos)) {
    it(nome, () => {
      const antes = estado({ titulo: 'Festa', slug: 'festa', ...p });
      const volta = estadoDoFormulario(doServidor(antes));
      expect(volta).toEqual(antes);
      expect(mudou(antes, volta)).toBe(false);
    });
  }

  it('o término de madrugada é do dia seguinte', () => {
    const e = estado({ titulo: 'Festa', dia: '2027-01-31', hora: '20:00', horaFim: '02:00' });
    expect(terminaNoDiaSeguinte(e)).toBe(true);
    expect(corpoDoFormulario(e).fim).toBe('2027-02-01T02:00:00-03:00');
  });

  it('espaço a mais não conta como mudança; texto trocado conta', () => {
    const a = estado({ titulo: 'Festa' });
    expect(mudou(a, { ...a, titulo: 'Festa ' })).toBe(false);
    expect(mudou(a, { ...a, titulo: 'Festa 2' })).toBe(true);
  });

  it('a opção em branco que sobrou não vai para a API', () => {
    const p = novaPergunta('escolha', { rotulo: 'Tamanho' });
    p.opcoes[0].texto = 'P';
    p.opcoes.push({ id: 'g', texto: 'G' });
    const e = estado({ titulo: 'Camisa', perguntas: [p] });
    expect(corpoDoFormulario(e).perguntas[0].opcoes.map((o) => o.texto)).toEqual(['P', 'G']);
    expect(pendenciasDoEditor(e, AGORA)).toEqual([]);
  });
});

describe('perguntas', () => {
  const presenca = novaPergunta('presenca');
  const nome = novaPergunta('nome');

  it('o acompanhante nasce preso ao "sim" quando há pergunta de presença', () => {
    const l = acrescentar([nome, presenca], 'acompanhantes');
    expect(l[2].mostrarSe).toEqual({ perguntaId: presenca.id, opcoes: ['sim'] });
    expect(fraseDaCondicao(l[2], l)).toBe('Só aparece para quem responder “Sim, confirmo minha presença.” em “Você vai comparecer?”.');
    expect(acrescentar([nome], 'acompanhantes')[1].mostrarSe).toBeNull();
    expect(podeAcrescentar(l, 'presenca')).toBe(false);
    expect(podeAcrescentar(l, 'texto')).toBe(true);
  });

  it('mover: a pergunta não passa na frente daquela de que depende', () => {
    const l = acrescentar([nome, presenca], 'acompanhantes');
    expect(mover(l, l[2].id, -1)).toEqual({ motivo: expect.stringContaining('precisa vir depois dela') });
    expect(mover(l, presenca.id, 1)).toEqual({ motivo: expect.stringContaining('precisa vir depois dela') });
    const ok = mover(l, presenca.id, -1) as { perguntas: Pergunta[] };
    expect(ok.perguntas.map((p) => p.tipo)).toEqual(['presenca', 'nome', 'acompanhantes']);
    // Nas pontas, nada acontece.
    expect((mover(l, l[0].id, -1) as { perguntas: Pergunta[] }).perguntas).toEqual(l);
    expect((mover(l, l[2].id, 1) as { perguntas: Pergunta[] }).perguntas).toEqual(l);
  });

  it('tirar: quem dependia passa a aparecer sempre, e a tela sabe quem é', () => {
    const l = acrescentar([nome, presenca], 'acompanhantes');
    const r = tirar(l, presenca.id);
    expect(r.soltas.map((p) => p.tipo)).toEqual(['acompanhantes']);
    expect(r.perguntas.map((p) => p.mostrarSe)).toEqual([null, null]);
  });

  it('desfazer: ela volta para o lugar, com a condição de quem dependia — e o que se mexeu depois fica', () => {
    const antes = [...acrescentar([nome, presenca], 'acompanhantes'), novaPergunta('texto', { rotulo: 'Cidade' })];
    const mexida = tirar(antes, presenca.id).perguntas.map((p) => (p.rotulo === 'Cidade' ? { ...p, rotulo: 'Cidade de origem' } : p));
    const volta = devolver([...mexida, novaPergunta('cpf')], antes, presenca.id);
    expect(volta.map((p) => p.tipo)).toEqual(['nome', 'presenca', 'acompanhantes', 'texto', 'cpf']);
    expect(volta[2].mostrarSe).toEqual({ perguntaId: presenca.id, opcoes: ['sim'] });
    expect(volta[3].rotulo).toBe('Cidade de origem');
    // Dois toques no Desfazer, ou a pergunta já de volta: nada se duplica.
    expect(devolver(volta, antes, presenca.id)).toEqual(volta);
    // A primeira da lista volta para o começo.
    expect(devolver(tirar(antes, nome.id).perguntas, antes, nome.id).map((p) => p.id)).toEqual(antes.map((p) => p.id));
  });

  it('trocar o tipo guarda o que foi escrito, as opções e a condição', () => {
    const p = novaPergunta('escolha', {
      rotulo: 'Tamanho', maximo: 3, opcoes: [{ id: 'p', texto: 'P' }, { id: 'm', texto: 'M' }], mostrarSe: { perguntaId: presenca.id, opcoes: ['sim'] },
    });
    expect(trocarTipo(p, 'lista')).toEqual({ ...p, tipo: 'lista', maximo: null });
    // O texto que veio pronto acompanha o tipo.
    expect(trocarTipo(novaPergunta('cpf', { unica: true }), 'email')).toMatchObject({ tipo: 'email', rotulo: novaPergunta('email').rotulo, unica: true });
    expect(trocarTipo(novaPergunta('cpf', { unica: true }), 'texto').unica).toBe(false);
    expect(tiposParecidos('presenca')).toEqual(['presenca']);
    expect(tiposParecidos('varias')).toContain('escolha');
  });

  it('duplicar: ids novos na pergunta e nas opções', () => {
    const p = novaPergunta('escolha', { rotulo: 'Tamanho', opcoes: [{ id: 'p', texto: 'P' }, { id: 'm', texto: 'M' }] });
    const l = duplicarPergunta([p, nome], p.id);
    expect(l.map((x) => x.rotulo)).toEqual(['Tamanho', 'Tamanho', 'Nome completo']);
    expect(new Set(l.map((x) => x.id)).size).toBe(3);
    expect(l[1].opcoes.map((o) => o.texto)).toEqual(['P', 'M']);
    expect(l[1].opcoes.some((o) => o.id === 'p')).toBe(false);
  });

  it('só pergunta de opções, e que venha antes, serve de condição', () => {
    const escolha = novaPergunta('escolha', { opcoes: [{ id: 'a', texto: 'A' }, { id: 'b', texto: 'B' }] });
    const l = [nome, presenca, novaPergunta('escolha'), escolha, novaPergunta('texto')];
    expect(candidatasACondicao(l, l[4].id).map((p) => p.id)).toEqual([presenca.id, escolha.id]);
    expect(candidatasACondicao(l, nome.id)).toEqual([]);
  });

  it('colar uma lista vira opções', () => {
    expect(opcoesDoTexto('PP\nP\r\nM\n\n g \nG')).toEqual(['PP', 'P', 'M', 'g']);
    expect(opcoesDoTexto('• Teresina\n- Parnaíba\n1. Picos\n2) Floriano')).toEqual(['Teresina', 'Parnaíba', 'Picos', 'Floriano']);
    expect(opcoesDoTexto('PP, P, M, G')).toEqual(['PP', 'P', 'M', 'G']);
    expect(opcoesDoTexto('Manhã, das 8h às 12h; Tarde')).toEqual(['Manhã, das 8h às 12h', 'Tarde']);
    expect(opcoesDoTexto('Sim, vou\nNão vou')).toEqual(['Sim, vou', 'Não vou']);
    expect(opcoesDoTexto('')).toEqual([]);
  });

  it('reescrever a lista guarda o id de quem continuou', () => {
    const antes = [{ id: 'p', texto: 'P' }, { id: 'm', texto: 'M' }];
    const depois = opcoesComTextos(antes, ['PP', 'm', 'P']);
    expect(depois.map((o) => o.texto)).toEqual(['PP', 'm', 'P']);
    expect(depois[1].id).toBe('m');
    expect(depois[2].id).toBe('p');
    expect(['p', 'm']).not.toContain(depois[0].id);
  });

  it('corrigir o texto de uma opção não a transforma em outra; trocar a lista inteira, sim', () => {
    const antes = [{ id: 'p', texto: 'P' }, { id: 'm', texto: 'Medio' }, { id: 'g', texto: 'G' }];
    expect(opcoesComTextos(antes, ['P', 'Médio (M)', 'G']).map((o) => o.id)).toEqual(['p', 'm', 'g']);
    expect(opcoesComTextos(antes, ['Manhã', 'Tarde', 'Noite']).some((o) => ['p', 'm', 'g'].includes(o.id))).toBe(false);
    // Saiu uma e entrou outra em lugar diferente: são coisas diferentes.
    expect(opcoesComTextos(antes, ['XG', 'P', 'Medio']).map((o) => o.id).slice(1)).toEqual(['p', 'm']);
    expect(opcoesComTextos(antes, ['XG', 'P', 'Medio'])[0].id).not.toBe('g');
  });
});

describe('modelos', () => {
  for (const m of MODELOS.filter((x) => x.id !== 'branco')) {
    it(`${m.nome}: com título, já abre — e a resposta de exemplo passa`, () => {
      const e = estado({ ...m.montar(), titulo: m.exemploDeTitulo });
      expect(pendenciasDoEditor(e, AGORA)).toEqual([]);
      const c = conferirRespostas(paginaDoEstado(e).perguntas, respostasDeExemplo(e.perguntas));
      expect(c.erros).toEqual({});
      expect(c.gravadas.length).toBeGreaterThan(0);
    });
  }

  it('confirmação de presença: quem não vai não vê o acompanhante, e não conta', () => {
    const { perguntas } = estado(modeloPorId('presenca').montar());
    const [, presenca] = perguntas!;
    expect(perguntasVisiveis(perguntas!, { [presenca.id]: 'nao' }).map((p) => p.tipo)).toEqual(['nome', 'presenca', 'texto']);
    const c = conferirRespostas(perguntas!, respostasDeExemplo(perguntas!));
    expect([c.vai, c.pessoas]).toEqual([true, 2]);
  });

  it('cada montagem tem ids próprios', () => {
    const ids = () => modeloPorId('presenca').montar().perguntas!.map((p) => p.id);
    expect(ids().some((id) => ids().includes(id))).toBe(false);
  });

  it('modelo desconhecido cai no primeiro', () => {
    expect(modeloPorId('???').id).toBe('presenca');
    expect(modeloPorId(null).id).toBe('presenca');
  });
});

describe('o que falta', () => {
  const pronto = estado({ ...modeloPorId('presenca').montar(), titulo: 'Festa' });

  it('sem título não salva nem abre — e diz uma vez só', () => {
    const e = { ...pronto, titulo: ' ' };
    expect(problemasParaSalvar(e)).toEqual(['Dê um título ao formulário.']);
    expect(pendenciasDoEditor(e, AGORA).map((p) => p.mensagem)).toEqual(['Dê um título ao formulário.']);
  });

  it('horário sem dia, mapa que não é link, vagas que não são número, link com acento', () => {
    expect(problemasParaSalvar({ ...pronto, hora: '20:00' })).toEqual(['Escolha o dia, já que há um horário.']);
    expect(problemasParaSalvar({ ...pronto, prazoHora: '18:00' })).toEqual(['Escolha o dia do prazo para responder.']);
    expect(problemasParaSalvar({ ...pronto, localMapaUrl: 'maps' })[0]).toContain('https://');
    expect(problemasParaSalvar({ ...pronto, limite: 'muitas' })[0]).toContain('número');
    expect(problemasParaSalvar({ ...pronto, limite: '0' })[0]).toContain('número');
    expect(problemasParaSalvar({ ...pronto, slug: 'festação' })[0]).toContain('sem acento');
    expect(problemasParaSalvar(pronto)).toEqual([]);
  });

  it('prazo vencido não abre', () => {
    expect(pendenciasDoEditor({ ...pronto, prazoDia: '2026-12-20' }, AGORA).map((p) => p.mensagem)).toEqual(['O prazo para responder já passou.']);
    expect(pendenciasDoEditor({ ...pronto, prazoDia: '2026-12-27' }, AGORA)).toEqual([]);
  });

  it('aponta a pergunta com problema', () => {
    const p = novaPergunta('escolha', { rotulo: 'Tamanho' });
    expect(pendenciasDoEditor({ ...pronto, perguntas: [...pronto.perguntas, p] }, AGORA)).toEqual([
      { perguntaId: p.id, mensagem: 'A pergunta "Tamanho" precisa de ao menos 2 opções.' },
    ]);
  });
});

describe('a cor acompanha a arte', () => {
  const arte = (key: string, cores: string[]) => ({ key, url: `/${key}`, largura: 1080, altura: 1350, cores });

  it('a primeira arte dá a cor; trocar a arte troca a cor; tirar a arte devolve a da casa', () => {
    const um = comArte(estado(), arte('a', ['#aa3300', '#112233']));
    expect([um.arte?.key, um.cor]).toEqual(['a', '#aa3300']);
    const dois = comArte(um, arte('b', ['#004488']));
    expect([dois.arte?.key, dois.cor, dois.coresDaArte]).toEqual(['b', '#004488', ['#004488']]);
    expect(semArte(dois)).toEqual(estado());
  });

  it('a cor escolhida à mão fica, venha a arte que vier', () => {
    const escolhida = estado({ cor: '#550055' });
    expect(comArte(escolhida, arte('a', ['#aa3300'])).cor).toBe('#550055');
    expect(semArte(comArte(escolhida, arte('a', ['#aa3300']))).cor).toBe('#550055');
    // Escolheu uma das cores da própria arte: também é escolha.
    expect(comArte(comArte(estado(), arte('a', ['#aa3300'])), arte('b', ['#004488']), true).cor).toBe('#aa3300');
  });

  it('arte em preto e branco não tem cor a dar', () => {
    expect(comArte(estado(), arte('a', [])).cor).toBeNull();
  });
});

describe('o que ficou sem salvar no aparelho', () => {
  const em = '2026-12-27T12:00:00.000Z';

  it('vai e volta', () => {
    const e = estado({ ...modeloPorId('presenca').montar(), titulo: 'Festa', dia: '2027-01-15' });
    expect(lerRascunhoGuardado(JSON.stringify({ estado: e, em, versao: 'v1' }))).toEqual({ estado: e, em, versao: 'v1' });
  });

  it('de uma versão antiga da tela: o que falta vem vazio, o que não existe mais sai', () => {
    const r = lerRascunhoGuardado(JSON.stringify({ estado: { titulo: 'Festa', dia: 15, campoVelho: 1, perguntas: 'x' }, em }));
    expect(r).toEqual({ estado: estado({ titulo: 'Festa' }), em, versao: null });
  });

  it('o que não se lê não vale', () => {
    for (const t of [null, '', 'xx', '{}', '{"estado":{}}', JSON.stringify({ estado: {}, em: 'ontem' })]) expect(lerRascunhoGuardado(t)).toBeNull();
  });
});

describe('a prévia', () => {
  it('é a página que o público receberia — com a opção que ainda está sendo escrita', () => {
    const e = estado({ titulo: 'Camisa do evento', limite: '50', localMapaUrl: 'isto não é link', perguntas: [novaPergunta('escolha', { rotulo: 'Tamanho' })] });
    const p = paginaDoEstado(e);
    expect(p).toMatchObject({ situacao: 'ABERTO', slug: 'camisa-do-evento', restam: 50, localMapaUrl: null });
    expect(p.perguntas[0].opcoes).toHaveLength(2);
  });
});

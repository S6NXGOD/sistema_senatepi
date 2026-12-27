import {
  FORMULARIO_PADRAO,
  MAX_PERGUNTAS,
  PERGUNTAS_PRONTAS,
  acrescentarPergunta,
  ehFormularioPadrao,
  esquemaDoCheckout,
  formularioDaTemporada,
  formularioParaSalvar,
  moverPergunta,
  mudarCampo,
  mudarPergunta,
  novoIdDePergunta,
  problemasDoFormulario,
  removerPergunta,
  respostasDeExemplo,
  respostasDoFormulario,
  respostasParaEnviar,
  resumoDoFormulario,
  valoresIniciaisDoCheckout,
  type FormularioDaTemporada,
} from './colonia-formulario';

/**
 * O formulário da reserva montado pela diretoria (24/12/2026). A
 * normalização é GÊMEA da do servidor (apps/api/.../colonia-regras.spec.ts):
 * a mesma entrada, o mesmo JSON — se um lado mudar, os dois testes caem.
 */

const base = (perguntas: FormularioDaTemporada['perguntas'] = []): FormularioDaTemporada => ({
  campos: { ...FORMULARIO_PADRAO.campos },
  perguntas,
});

describe('o formulário gravado → o que vale (gêmeo do servidor)', () => {
  it('a mesma normalização do servidor, letra por letra', () => {
    const entrada = {
      campos: { coren: 'oculto', email: 'obrigatorio', cidade: 'qualquer coisa', nome: 'oculto' },
      perguntas: [
        { id: 'p_camisa', tipo: 'escolha', rotulo: '  Tamanho  da camisa ', opcoes: ['P', 'M', 'm', '', 'G'], obrigatoria: true },
        { id: 'p_pet', tipo: 'sim_nao', rotulo: 'Vai levar pet?', ajuda: '  Só de pequeno porte. ' },
        { id: 'p_pet', tipo: 'texto', rotulo: 'Repetida pelo id' },
        { id: 'p_x', tipo: 'texto', rotulo: 'tamanho da Camisa' },
        { id: 'p_y', tipo: 'escolha', rotulo: 'Uma opção só', opcoes: ['A'] },
        { id: 'p z', tipo: 'texto', rotulo: 'Id com espaço' },
        { id: 'p_w', tipo: 'data', rotulo: 'Tipo desconhecido' },
        { id: 'p_n', tipo: 'numero', rotulo: 'Quantas pessoas vão?' },
      ],
    };
    expect(JSON.stringify(formularioDaTemporada(entrada))).toBe(
      '{"campos":{"dataNascimento":"obrigatorio","coren":"oculto","email":"obrigatorio","localTrabalho":"obrigatorio","cidade":"obrigatorio"},"perguntas":[{"id":"p_camisa","tipo":"escolha","rotulo":"Tamanho da camisa","ajuda":null,"obrigatoria":true,"opcoes":["P","M","G"]},{"id":"p_pet","tipo":"sim_nao","rotulo":"Vai levar pet?","ajuda":"Só de pequeno porte.","obrigatoria":false,"opcoes":[]},{"id":"p_n","tipo":"numero","rotulo":"Quantas pessoas vão?","ajuda":null,"obrigatoria":false,"opcoes":[]}]}',
    );
  });

  it('nada gravado (julho, ou a API anterior) é o formulário de sempre', () => {
    expect(formularioDaTemporada(null)).toEqual(FORMULARIO_PADRAO);
    expect(formularioDaTemporada(undefined)).toEqual(FORMULARIO_PADRAO);
    expect(formularioDaTemporada('lixo')).toEqual(FORMULARIO_PADRAO);
    expect(ehFormularioPadrao(formularioDaTemporada(null))).toBe(true);
    expect(ehFormularioPadrao(mudarCampo(FORMULARIO_PADRAO, 'email', 'oculto'))).toBe(false);
  });

  it(`no máximo ${MAX_PERGUNTAS} perguntas`, () => {
    const perguntas = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, tipo: 'texto', rotulo: `Pergunta ${i}` }));
    expect(formularioDaTemporada({ perguntas }).perguntas).toHaveLength(MAX_PERGUNTAS);
  });
});

describe('o montador', () => {
  it('pergunta nova: id que não muda com o texto; a de escolha nasce com duas opções em branco', () => {
    const seq = [0.1, 0.1, 0.2];
    const sorteio = () => seq.shift() ?? 0.3;
    const a = acrescentarPergunta(base(), { tipo: 'escolha', rotulo: 'Tamanho da camisa' }, sorteio);
    expect(a.id).toMatch(/^p_[0-9a-z]{6}$/);
    expect(a.formulario.perguntas[0]).toMatchObject({ tipo: 'escolha', opcoes: ['', ''], obrigatoria: false, ajuda: null });
    // O sorteio repetiu o mesmo id: tenta de novo, nunca dois iguais.
    const b = acrescentarPergunta(a.formulario, {}, sorteio);
    expect(b.id).not.toBe(a.id);
    // Sorteio viciado não trava a tela: conta até achar um id livre.
    expect(novoIdDePergunta([{ id: 'p_000000' }, { id: 'p_2' }], () => 0)).toBe('p_3');
  });

  it('cheio: não acrescenta', () => {
    let f = base();
    for (let i = 0; i < MAX_PERGUNTAS; i++) f = acrescentarPergunta(f, { rotulo: `P${i}` }).formulario;
    const r = acrescentarPergunta(f, { rotulo: 'Uma a mais' });
    expect(r.id).toBeNull();
    expect(r.formulario.perguntas).toHaveLength(MAX_PERGUNTAS);
  });

  it('mudar o tipo: vira escolha com duas opções; deixa de ser, sem opções', () => {
    const { formulario, id } = acrescentarPergunta(base(), { rotulo: 'Quem vai?' });
    const escolha = mudarPergunta(formulario, id!, { tipo: 'escolha' });
    expect(escolha.perguntas[0].opcoes).toEqual(['', '']);
    expect(mudarPergunta(escolha, id!, { tipo: 'texto' }).perguntas[0].opcoes).toEqual([]);
  });

  it('subir, descer e tirar', () => {
    let f = base();
    for (const r of ['A', 'B', 'C']) f = acrescentarPergunta(f, { rotulo: r }).formulario;
    const [a, , c] = f.perguntas;
    expect(moverPergunta(f, c.id, -1).perguntas.map((p) => p.rotulo)).toEqual(['A', 'C', 'B']);
    expect(moverPergunta(f, a.id, -1)).toBe(f); // a primeira não sobe
    expect(removerPergunta(f, a.id).perguntas.map((p) => p.rotulo)).toEqual(['B', 'C']);
  });

  it('o que impede salvar, dito antes de ir (as mesmas recusas do servidor)', () => {
    const f = base([
      { id: 'a', tipo: 'texto', rotulo: '  ', ajuda: null, obrigatoria: false, opcoes: [] },
      { id: 'b', tipo: 'escolha', rotulo: 'Camisa', ajuda: null, obrigatoria: false, opcoes: ['P', ' p '] },
      { id: 'c', tipo: 'texto', rotulo: 'camisa', ajuda: null, obrigatoria: false, opcoes: [] },
    ]);
    expect(problemasDoFormulario(f)).toEqual([
      'A 1ª pergunta do formulário está sem texto.',
      '"Camisa": dê ao menos 2 opções para escolher.',
      'A pergunta "camisa" aparece duas vezes no formulário.',
    ]);
    expect(problemasDoFormulario(FORMULARIO_PADRAO)).toEqual([]);
  });

  it('para salvar: o padrão vai como null; o resto, limpo', () => {
    expect(formularioParaSalvar(base())).toBeNull();
    const f = base([{ id: 'p_1', tipo: 'escolha', rotulo: '  Camisa  ', ajuda: '  ', obrigatoria: true, opcoes: ['P', '', 'p', 'M'] }]);
    expect(formularioParaSalvar(f)?.perguntas[0]).toEqual({
      id: 'p_1', tipo: 'escolha', rotulo: 'Camisa', ajuda: null, obrigatoria: true, opcoes: ['P', 'M'],
    });
  });

  it('o resumo em uma frase', () => {
    expect(resumoDoFormulario(FORMULARIO_PADRAO)).toBe(
      'Nome, CPF, telefone e formação, data de nascimento, número do coren, e-mail, local de trabalho e cidade e uf.',
    );
    const enxuto = mudarCampo(mudarCampo(FORMULARIO_PADRAO, 'coren', 'oculto'), 'email', 'oculto');
    const comPergunta = acrescentarPergunta(enxuto, PERGUNTAS_PRONTAS[0]).formulario;
    expect(resumoDoFormulario(comPergunta)).toBe(
      'Nome, CPF, telefone e formação, data de nascimento, local de trabalho e cidade e uf + 1 pergunta da temporada. Não pede número do coren e e-mail.',
    );
  });
});

describe('o formulário que o filiado preenche', () => {
  const valido = {
    nomeCompleto: 'Maria da Silva',
    cpf: '123.456.789-09',
    telefone: '(86) 99999-0000',
    formacao: 'ENFERMEIRO' as const,
    aceiteTermoNoShow: true as const,
    consentimentoLgpd: true as const,
  };

  it('nada em inglês: o formulário em branco só fala português', () => {
    const f = acrescentarPergunta(FORMULARIO_PADRAO, { tipo: 'escolha', rotulo: 'Camisa', opcoes: ['P', 'M'], obrigatoria: true }).formulario;
    const r = esquemaDoCheckout(f).safeParse({});
    const mensagens = r.success ? [] : r.error.issues.map((i) => i.message);
    expect(mensagens.length).toBeGreaterThan(5);
    expect(mensagens.filter((m) => /required|expected|invalid input/i.test(m))).toEqual([]);
    // E os valores iniciais começam todos em branco, com uma resposta vazia por pergunta.
    const v = valoresIniciaisDoCheckout(f);
    expect([v.cpf, v.coren, v.respostas?.[f.perguntas[0].id]]).toEqual(['', '', '']);
  });

  it('o CPF tem de existir: 11 números quaisquer não passam (26/12/2026)', () => {
    const dizer = (cpf: string) => {
      const r = esquemaDoCheckout(FORMULARIO_PADRAO).safeParse({ ...valido, cpf });
      return r.success ? [] : r.error.issues.filter((i) => i.path[0] === 'cpf').map((i) => i.message);
    };
    expect(dizer('123.456.789-09')).toEqual([]);
    expect(dizer('123.456.789-00')).toEqual(['Este CPF não parece certo. Confira os números.']);
    expect(dizer('111.111.111-11')).toEqual(['Este CPF não parece certo. Confira os números.']);
    expect(dizer('123.456')).toEqual(['Informe os 11 números do CPF']);
  });

  it('o padrão pede o de sempre', () => {
    const r = esquemaDoCheckout(FORMULARIO_PADRAO).safeParse(valido);
    expect(r.success).toBe(false);
    const campos = r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
    expect(campos).toEqual(expect.arrayContaining(['dataNascimento', 'coren', 'localTrabalho1', 'cidade', 'estado']));
    expect(campos).not.toContain('email');
  });

  it('o que a temporada não pede não é cobrado; o opcional aceita vazio', () => {
    let f = FORMULARIO_PADRAO;
    for (const c of ['dataNascimento', 'coren', 'localTrabalho', 'cidade'] as const) f = mudarCampo(f, c, 'oculto');
    expect(esquemaDoCheckout(f).safeParse(valido).success).toBe(true);
    const opcional = mudarCampo(f, 'coren', 'opcional');
    expect(esquemaDoCheckout(opcional).safeParse({ ...valido, coren: '' }).success).toBe(true);
    expect(esquemaDoCheckout(opcional).safeParse({ ...valido, coren: '1234567' }).success).toBe(false);
  });

  it('as perguntas: obrigatória sem resposta, número que não é número', () => {
    let f = FORMULARIO_PADRAO;
    for (const c of ['dataNascimento', 'coren', 'localTrabalho', 'cidade'] as const) f = mudarCampo(f, c, 'oculto');
    const n = acrescentarPergunta(f, { tipo: 'numero', rotulo: 'Quantas pessoas?', obrigatoria: true });
    const s = acrescentarPergunta(n.formulario, { tipo: 'sim_nao', rotulo: 'Leva criança?' });
    const esquema = esquemaDoCheckout(s.formulario);
    const erro = (respostas: Record<string, string>) => {
      const r = esquema.safeParse({ ...valido, respostas });
      return r.success ? null : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    };
    // Nunca tocada: a mensagem é a nossa, em português — não o "Required" do zod.
    expect(erro({})).toEqual([`respostas.${n.id}: Responda esta pergunta`]);
    expect(erro({ [n.id!]: '' })).toEqual([`respostas.${n.id}: Responda esta pergunta`]);
    expect(erro({ [n.id!]: 'quatro' })).toEqual([`respostas.${n.id}: Um número de 0 a 999`]);
    expect(erro({ [n.id!]: '4' })).toBeNull();
    expect(erro({ [n.id!]: '4', [s.id!]: 'Sim' })).toBeNull();
  });

  it('o que vai ao servidor: só o preenchido, o número como número; nada → o campo nem vai', () => {
    const f = base([
      { id: 'n', tipo: 'numero', rotulo: 'Quantas?', ajuda: null, obrigatoria: true, opcoes: [] },
      { id: 't', tipo: 'texto', rotulo: 'Placa', ajuda: null, obrigatoria: false, opcoes: [] },
    ]);
    expect(respostasParaEnviar(f, { n: ' 04 ', t: '  ' })).toEqual({ n: 4 });
    expect(respostasParaEnviar(f, {})).toBeUndefined();
    expect(respostasParaEnviar(base(), { n: '4' })).toBeUndefined();
  });

  it('no comprovante: o número perde o zero da frente; o texto fica como veio', () => {
    const f = base([
      { id: 'n', tipo: 'numero', rotulo: 'Quantas?', ajuda: null, obrigatoria: true, opcoes: [] },
      { id: 't', tipo: 'texto', rotulo: 'Placa', ajuda: null, obrigatoria: false, opcoes: [] },
      { id: 'v', tipo: 'texto', rotulo: 'Vazia', ajuda: null, obrigatoria: false, opcoes: [] },
    ]);
    expect(respostasDoFormulario(f, { n: '04', t: '0123', v: ' ' })).toEqual([
      { id: 'n', pergunta: 'Quantas?', resposta: '4' },
      { id: 't', pergunta: 'Placa', resposta: '0123' },
    ]);
  });

  it('respostas de exemplo plausíveis para a prévia do comprovante', () => {
    const f = base([
      { id: 'a', tipo: 'numero', rotulo: 'Quantas?', ajuda: null, obrigatoria: true, opcoes: [] },
      { id: 'b', tipo: 'escolha', rotulo: 'Camisa', ajuda: null, obrigatoria: false, opcoes: ['', 'M', 'G'] },
      { id: 'c', tipo: 'sim_nao', rotulo: '', ajuda: null, obrigatoria: false, opcoes: [] },
    ]);
    expect(respostasDeExemplo(f).map((r) => [r.pergunta, r.resposta])).toEqual([
      ['Quantas?', '4'], ['Camisa', 'M'], ['Pergunta sem texto', 'Sim'],
    ]);
  });
});

import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { montar } from './banco-de-teste';
import { SalvarFormularioDto } from './dto/formularios.dto';
import { NAO_VAI, VAI } from './formulario-regras';
import { celula } from './formularios.service';

const EU = { userId: 'u1', ip: '10.0.0.1', userAgent: 'teste' };
const VISITA = { ip: '200.0.0.9', userAgent: 'celular' };

/** A festa: nome, presença, um acompanhante e a cidade — peças que servem a qualquer convite. */
const FESTA: SalvarFormularioDto = {
  titulo: 'Festa — Confirmação de presença',
  descricao: '🎉 Festa\n👥 Cada profissional tem direito a um acompanhante.',
  inicio: '2027-01-15T20:00:00-03:00',
  localNome: 'Clube',
  mensagemFinal: 'Leve um documento com foto.',
  perguntas: [
    { id: 'nome', tipo: 'nome', rotulo: 'Nome completo', obrigatoria: true },
    { id: 'vai', tipo: 'presenca', rotulo: 'Você vai comparecer?' },
    { id: 'junto', tipo: 'acompanhantes', rotulo: 'Acompanhante', maximo: 1, mostrarSe: { perguntaId: 'vai', opcoes: [VAI] } },
    { id: 'cidade', tipo: 'texto', rotulo: 'Cidade', obrigatoria: true },
  ],
};
const VOU = { nome: 'Maria da Silva', vai: VAI, junto: ['João Souza'], cidade: 'Parnaíba' };
const NAO_VOU = { nome: 'Rita Alves', vai: NAO_VAI, cidade: 'Teresina' };

type Banco = ReturnType<typeof montar>;
async function aberto(dados: Partial<SalvarFormularioDto> = {}) {
  const b = montar();
  const { id, slug } = await b.service.criar({ ...FESTA, ...dados }, EU);
  await b.service.mudarStatus(id, 'ABERTO', EU);
  const responder = (respostas: object, envioId: string = randomUUID()) =>
    b.service.responder(slug, { envioId, respostas: respostas as Record<string, unknown> }, VISITA);
  return { ...b, id, slug, responder };
}
/** A recusa como a tela a recebe: o texto, os campos e o código. */
const recusa = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    const erro = e as { getStatus(): number; getResponse(): Record<string, unknown> };
    return { status: erro.getStatus(), ...erro.getResponse() } as Record<string, unknown>;
  }
  throw new Error('Era para recusar.');
};
const frases = (b: Pick<Banco, 'registros'>) => b.registros.map((r) => r.descricao);

describe('montar um formulário', () => {
  it('nasce em rascunho, com o link tirado do título — e o segundo igual ganha número', async () => {
    const b = montar();
    const um = await b.service.criar(FESTA, EU);
    const dois = await b.service.criar(FESTA, EU);
    expect([um.slug, dois.slug]).toEqual(['festa-confirmacao-de-presenca', 'festa-confirmacao-de-presenca-2']);
    expect(await b.service.obter(um.id)).toMatchObject({ status: 'RASCUNHO', criadoPor: 'Ana', respostas: 0 });
    expect(frases(b)[0]).toBe('Formulário "Festa — Confirmação de presença" criado com 4 perguntas — em rascunho');
  });

  it('título só de emoji ainda ganha link', async () => {
    expect((await montar().service.criar({ ...FESTA, titulo: '🎉🎉🎉' }, EU)).slug).toBe('formulario');
  });

  it('link escolhido é respeitado ou recusado, nunca trocado calado', async () => {
    const b = montar();
    expect((await b.service.criar({ ...FESTA, slug: 'festa' }, EU)).slug).toBe('festa');
    expect(await recusa(b.service.criar({ ...FESTA, slug: 'festa' }, EU))).toMatchObject({ status: 409, message: expect.stringContaining('já é de outro formulário') });
    expect(await recusa(b.service.criar({ ...FESTA, slug: 'Fésta Já' }, EU))).toMatchObject({ status: 400 });
    expect(b.formularios).toHaveLength(1);
  });

  it('rascunho salva pela metade; pergunta que chegou estragada, não', async () => {
    const b = montar();
    await b.service.criar({ titulo: 'Camisas', perguntas: [{ id: 'a', tipo: 'texto', rotulo: '' }] }, EU);
    expect(await recusa(b.service.criar({ titulo: 'Camisas', perguntas: [{ tipo: 'texto' }] }, EU))).toMatchObject({ status: 400 });
    expect(b.formularios).toHaveLength(1);
  });

  it('mapa que não é endereço da internet é recusado: viraria link na página', async () => {
    expect(await recusa(montar().service.criar({ ...FESTA, localMapaUrl: 'javascript:alert(1)' }, EU))).toMatchObject({ status: 400 });
  });

  it('dois editando: o segundo salvamento é recusado, e não apaga o primeiro', async () => {
    const b = montar();
    const { id, updatedAt } = await b.service.criar(FESTA, EU);
    const versao = updatedAt.toISOString();
    await b.service.atualizar(id, { ...FESTA, titulo: 'Festa de janeiro', versao }, EU);
    expect(await recusa(b.service.atualizar(id, { ...FESTA, titulo: 'Outro nome', versao }, EU))).toMatchObject({ status: 409, codigo: 'VERSAO' });
    expect(b.formularios[0].titulo).toBe('Festa de janeiro');
  });

  it('a auditoria diz o que mudou; salvar sem mudar nada não vira registro', async () => {
    const b = montar();
    const { id } = await b.service.criar(FESTA, EU);
    await b.service.atualizar(id, FESTA, EU);
    expect(b.registros).toHaveLength(1);
    await b.service.atualizar(id, { ...FESTA, limite: 150, perguntas: FESTA.perguntas.slice(0, 2) }, EU);
    expect(frases(b)[1]).toBe('Formulário "Festa — Confirmação de presença" alterado — vagas e perguntas');
    expect((b.registros[1].metadata as { alteracoes: unknown[] }).alteracoes).toContainEqual(
      expect.objectContaining({ campo: 'perguntas', de: ['Nome completo', 'Você vai comparecer?', 'Acompanhante', 'Cidade'], para: ['Nome completo', 'Você vai comparecer?'] }),
    );
  });

  it('aberto, não aceita salvar o que deixaria a página quebrada', async () => {
    const f = await aberto();
    const r = await recusa(f.service.atualizar(f.id, { ...FESTA, perguntas: [{ id: 'nome', tipo: 'nome', rotulo: '' }] }, EU));
    expect(r).toMatchObject({ status: 400, message: ['A pergunta 1 está sem texto.'] });
    expect(f.formularios[0].perguntas).toHaveLength(4);
  });

  it('o link que já recebeu resposta não muda', async () => {
    const f = await aberto();
    await f.service.atualizar(f.id, { ...FESTA, slug: 'festa' }, EU);
    await f.service.responder('festa', { envioId: randomUUID(), respostas: VOU }, VISITA);
    expect(await recusa(f.service.atualizar(f.id, { ...FESTA, slug: 'outra' }, EU))).toMatchObject({ status: 400, message: expect.stringContaining('/formulario/festa já recebeu respostas') });
    // Sem mandar o link, ele fica como está.
    expect((await f.service.atualizar(f.id, FESTA, EU)).slug).toBe('festa');
  });
});

describe('abrir e encerrar', () => {
  it('incompleto não abre, e diz tudo o que falta', async () => {
    const b = montar();
    const { id } = await b.service.criar({ titulo: 'Oi', perguntas: [] }, EU);
    expect(await recusa(b.service.mudarStatus(id, 'ABERTO', EU))).toMatchObject({ status: 400, message: ['Dê um título ao formulário.', 'Acrescente ao menos uma pergunta.'] });
  });

  it('com o prazo já vencido não abre: nasceria encerrado', async () => {
    const b = montar();
    const { id } = await b.service.criar({ ...FESTA, encerraEm: '2020-01-01T12:00:00-03:00' }, EU);
    expect(await recusa(b.service.mudarStatus(id, 'ABERTO', EU))).toMatchObject({ status: 400, message: expect.stringContaining('01/01/2020') });
  });

  it('encerra, reabre, e rascunho não se encerra', async () => {
    const f = await aberto();
    expect(await f.service.mudarStatus(f.id, 'ENCERRADO', EU)).toMatchObject({ situacao: 'ENCERRADO' });
    expect(await f.service.mudarStatus(f.id, 'ABERTO', EU)).toMatchObject({ situacao: 'ABERTO' });
    const b = montar();
    const { id } = await b.service.criar(FESTA, EU);
    expect(await recusa(b.service.mudarStatus(id, 'ENCERRADO', EU))).toMatchObject({ status: 400 });
  });
});

describe('o link público', () => {
  it('rascunho responde o mesmo que link que não existe', async () => {
    const b = montar();
    const { slug } = await b.service.criar(FESTA, EU);
    expect(await recusa(b.service.publico(slug))).toEqual(await recusa(b.service.publico('nao-existe')));
  });

  it('não conta o que é da equipe', async () => {
    const f = await aberto();
    await f.responder(VOU);
    const pagina = await f.service.publico(f.slug);
    expect(Object.keys(pagina).sort()).toEqual([
      'arte', 'cor', 'descricao', 'encerraEm', 'fim', 'imagens', 'inicio', 'localEndereco', 'localMapaUrl', 'localNome', 'perguntas', 'restam', 'situacao', 'slug', 'titulo',
    ]);
    expect(pagina.restam).toBeNull();
    expect(JSON.stringify(pagina)).not.toMatch(/Leve um documento|Maria|u1/);
  });

  it('encerrado, as perguntas nem saem daqui; a prévia da equipe continua inteira', async () => {
    const f = await aberto();
    await f.service.mudarStatus(f.id, 'ENCERRADO', EU);
    expect(await f.service.publico(f.slug)).toMatchObject({ situacao: 'ENCERRADO', perguntas: [] });
    expect(await f.service.previa(f.id)).toMatchObject({ situacao: 'ABERTO', perguntas: { length: 4 }, mensagemFinal: 'Leve um documento com foto.' });
  });
});

describe('responder', () => {
  it('guarda a resposta e só então mostra a mensagem do fim', async () => {
    const f = await aberto();
    expect(await f.responder(VOU)).toMatchObject({ ok: true, vai: true, pessoas: 2, mensagemFinal: 'Leve um documento com foto.' });
    await f.responder(NAO_VOU);
    expect(await f.service.obter(f.id)).toMatchObject({ respostas: 2, confirmados: 1, naoVao: 1, pessoas: 2 });
    expect(f.respostas[0]).toMatchObject({ identificacao: 'Maria da Silva', ip: '200.0.0.9' });
  });

  it('o mesmo envio, repetido pelo celular, é uma resposta só', async () => {
    const f = await aberto();
    const envio = randomUUID();
    const [um, dois] = [await f.responder(VOU, envio), await f.responder(VOU, envio)];
    expect(dois).toEqual(um);
    expect(f.respostas).toHaveLength(1);
  });

  it('o que falta volta por pergunta, e nada é gravado', async () => {
    const f = await aberto();
    expect(await recusa(f.responder({ vai: VAI }))).toMatchObject({ status: 400, erros: { nome: 'Preencha este campo.', cidade: 'Preencha este campo.' } });
    expect(f.respostas).toHaveLength(0);
  });

  it('encerrado com a página aberta: recusa, e diz por quê', async () => {
    const f = await aberto();
    await f.service.mudarStatus(f.id, 'ENCERRADO', EU);
    expect(await recusa(f.responder(VOU))).toMatchObject({ status: 409, codigo: 'ENCERRADO' });
  });

  it('formulário todo opcional não aceita resposta em branco', async () => {
    const f = await aberto({ perguntas: [{ id: 'a', tipo: 'texto', rotulo: 'Sugestão' }] });
    expect(await recusa(f.responder({ a: '  ' }))).toMatchObject({ status: 400, message: 'Preencha ao menos uma pergunta.' });
  });
});

describe('as vagas são de pessoas', () => {
  it('casal não cabe na última vaga; quem vai só, cabe; quem não vai sempre pode dizer', async () => {
    const f = await aberto({ limite: 3 });
    await f.responder(VOU);
    expect((await f.service.publico(f.slug)).restam).toBe(1);
    expect(await recusa(f.responder(VOU))).toMatchObject({ codigo: 'VAGAS', restam: 1, message: 'Resta só 1 vaga, e esta resposta é de 2 pessoas.' });
    await f.responder({ ...VOU, junto: [] });
    expect(await f.service.publico(f.slug)).toMatchObject({ situacao: 'ESGOTADO', perguntas: [], restam: 0 });
    expect(await recusa(f.responder({ ...VOU, junto: [] }))).toMatchObject({ codigo: 'ESGOTADO', message: 'As vagas acabaram.' });
    expect(await f.responder(NAO_VOU)).toMatchObject({ vai: false, pessoas: 0 });
  });

  it('descartar devolve a vaga', async () => {
    const f = await aberto({ limite: 2 });
    await f.responder(VOU);
    const [r] = await f.service.respostas(f.id);
    await f.service.descartar(f.id, r.id, 'Era um teste', EU);
    await f.responder(VOU);
    expect(await f.service.obter(f.id)).toMatchObject({ respostas: 1, pessoas: 2, descartadas: 1 });
  });

  it('só entra na fila quem tem o que disputar', async () => {
    const livre = await aberto();
    await livre.responder(VOU);
    expect(livre.travas).toEqual([]);
    const comVagas = await aberto({ limite: 10 });
    await comVagas.responder(VOU);
    expect(comVagas.travas).toEqual([`formulario:${comVagas.id}`]);
  });
});

describe('muita gente no mesmo minuto', () => {
  type Transacao = (faz: (tx: unknown) => Promise<unknown>) => Promise<unknown>;

  it('grava uma de cada vez: a última vaga é de uma pessoa só, e a fila não segura conexões do banco', async () => {
    const f = await aberto({ limite: 5 });
    const transacao = f.prisma.$transaction as Transacao;
    let abertas = 0;
    let maisAoMesmoTempo = 0;
    f.prisma.$transaction = async (faz: Parameters<Transacao>[0]) => {
      maisAoMesmoTempo = Math.max(maisAoMesmoTempo, ++abertas);
      try { return await transacao(faz); } finally { abertas -= 1; }
    };
    const r = await Promise.allSettled(Array.from({ length: 12 }, () => f.responder({ ...VOU, junto: [] })));
    expect(r.map((x) => x.status === 'fulfilled')).toEqual([...Array(5).fill(true), ...Array(7).fill(false)]);
    expect(maisAoMesmoTempo).toBe(1);
    expect((await f.service.obter(f.id)).pessoas).toBe(5);
  });

  it('banco ocupado: 503, que o celular tenta de novo sozinho — e a fila segue', async () => {
    for (const code of ['P2024', 'P2028']) {
      const f = await aberto();
      const transacao = f.prisma.$transaction;
      f.prisma.$transaction = async () => { throw new Prisma.PrismaClientKnownRequestError('cheio', { code, clientVersion: 'teste' }); };
      expect(await recusa(f.responder(VOU))).toMatchObject({ status: 503, message: expect.stringContaining('envie de novo') });
      f.prisma.$transaction = transacao;
      await f.responder(VOU);
      expect(f.respostas).toHaveLength(1);
    }
  });
});

describe('o que não pode se repetir', () => {
  const CAMISA = { titulo: 'Camisas', perguntas: [{ id: 'cpf', tipo: 'cpf', rotulo: 'CPF', obrigatoria: true, unica: true }] };

  it('o mesmo CPF não responde duas vezes, com ou sem máscara — e volta a poder se a primeira foi descartada', async () => {
    const f = await aberto(CAMISA);
    await f.responder({ cpf: '529.982.247-25' });
    expect(await recusa(f.responder({ cpf: '52998224725' }))).toMatchObject({ status: 400, erros: { cpf: 'Já recebemos uma resposta com este mesmo dado.' } });
    expect(f.travas).toHaveLength(2);
    await f.service.descartar(f.id, f.respostas[0].id as string, undefined, EU);
    await f.responder({ cpf: '52998224725' });
    expect(f.respostas).toHaveLength(2);
  });
});

describe('as respostas, do lado da equipe', () => {
  it('descartar guarda quem e por quê; restaurar desfaz; resposta de outro formulário não se alcança', async () => {
    const f = await aberto();
    await f.responder(VOU);
    const id = f.respostas[0].id as string;
    await f.service.descartar(f.id, id, ' Era um teste ', EU);
    expect((await f.service.respostas(f.id))[0]).toMatchObject({ descarte: { por: 'Ana', motivo: 'Era um teste' } });
    expect(frases(f).at(-1)).toBe('Resposta de Maria da Silva descartada no formulário "Festa — Confirmação de presença" — Era um teste');
    await f.service.restaurar(f.id, id, EU);
    expect((await f.service.respostas(f.id))[0].descarte).toBeNull();
    const outro = await f.service.criar(FESTA, EU);
    expect(await recusa(f.service.descartar(outro.id, id, undefined, EU))).toMatchObject({ status: 404 });
  });

  it('a lista não leva o IP de quem respondeu', async () => {
    const f = await aberto();
    await f.responder(VOU);
    expect(JSON.stringify(await f.service.respostas(f.id))).not.toMatch(/200\.0\.0\.9|celular/);
  });

  it('a planilha soma o que vale, na ordem em que chegou, e fica registrado quem baixou', async () => {
    const f = await aberto();
    await f.responder(VOU);
    await f.responder({ ...NAO_VOU, nome: 'Rita; "a" Alves' });
    await f.responder({ ...VOU, nome: 'Teste Teste' });
    await f.service.descartar(f.id, f.respostas[2].id as string, undefined, EU);
    const { nome, conteudo } = await f.service.planilha(f.id, EU);
    expect(nome).toMatch(/^Respostas.*\.csv$/);
    expect(conteudo.charCodeAt(0)).toBe(0xfeff);
    const linhas = conteudo.slice(1).split('\r\n').map((l) => l.replace(/^[^;]*;/, ''));
    expect(linhas).toEqual([
      'Nome completo;Você vai comparecer?;Acompanhante;Cidade;Pessoas',
      'Maria da Silva;Sim, confirmo minha presença.;João Souza;Parnaíba;2',
      '"Rita; ""a"" Alves";Não poderei ir.;;Teresina;0',
    ]);
    expect(f.registros.at(-1)).toMatchObject({ acao: 'EXPORT', descricao: expect.stringContaining('2 respostas') });
  });

  it('resposta que parece fórmula abre como texto no Excel; número negativo continua número', () => {
    expect(['=HYPERLINK("http://x")', '+55', '@soma', '-5', '-5,5', '-a', 'Ana'].map(celula)).toEqual([
      `"'=HYPERLINK(""http://x"")"`, `'+55`, `'@soma`, '-5', '-5,5', `'-a`, 'Ana',
    ]);
  });
});

describe('duplicar e apagar', () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );

  it('a cópia tem a própria arte: apagar o original não a leva', async () => {
    const b = montar();
    const arte = await b.service.enviarImagem(PNG);
    const { id } = await b.service.criar({ ...FESTA, arteKey: arte.key, inicio: '2020-01-15T20:00:00-03:00', encerraEm: '2090-01-01T00:00:00-03:00' }, EU);
    const copia = await b.service.duplicar(id, EU);
    expect(b.arquivos.size).toBe(4);
    await b.service.excluir(id, 0, EU);
    const f = await b.service.obter(copia.id);
    expect(f).toMatchObject({ titulo: 'Cópia de Festa — Confirmação de presença', status: 'RASCUNHO', arte: { largura: 1, altura: 1 } });
    expect(f.arteKey).not.toBe(arte.key);
    expect([...b.arquivos.keys()]).toContain(f.arteKey);
    expect(b.arquivos.size).toBe(2);
    // A data da festa passada não vem; o prazo que ainda não venceu, sim.
    expect([f.inicio, f.encerraEm?.getUTCFullYear()]).toEqual([null, 2090]);
  });

  it('duas abas salvaram o mesmo rascunho: apagar um não leva a arte do outro', async () => {
    const b = montar();
    const arte = await b.service.enviarImagem(PNG);
    const tabela = await b.service.enviarImagem(PNG);
    const dados = { ...FESTA, arteKey: arte.key, perguntas: [...FESTA.perguntas, { id: 'medidas', tipo: 'conteudo', rotulo: 'Tabela', imagemKey: tabela.key }] };
    const [um, outro] = [await b.service.criar(dados as never, EU), await b.service.criar(dados as never, EU)];
    await b.service.excluir(um.id, 0, EU);
    expect([...b.arquivos.keys()]).toEqual(expect.arrayContaining([arte.key, tabela.key]));
    await b.service.excluir(outro.id, 0, EU);
    expect(b.arquivos.size).toBe(0);
  });

  it('a tela relê o formulário a cada meio minuto: as cores da arte se calculam uma vez só', async () => {
    const b = montar();
    const arte = await b.service.enviarImagem(PNG);
    const { id } = await b.service.criar({ ...FESTA, arteKey: arte.key }, EU);
    const primeira = (await b.service.obter(id)).coresDaArte;
    expect(primeira.length).toBeGreaterThan(0);
    b.arquivos.clear();
    expect((await b.service.obter(id)).coresDaArte).toEqual(primeira);
  });

  it('o que não é imagem é recusado com uma frase, não com um erro do sharp', async () => {
    expect(await recusa(montar().service.enviarImagem(Buffer.from('%PDF')))).toMatchObject({ status: 400, message: 'Não consegui abrir esta imagem. Envie em JPG, PNG ou WebP.' });
  });

  it('chegou resposta entre a pergunta e o "sim": não apaga', async () => {
    const f = await aberto();
    await f.responder(VOU);
    expect(await recusa(f.service.excluir(f.id, 0, EU))).toMatchObject({ status: 409, message: 'Este formulário agora tem 1 resposta. Confira antes de apagar.' });
    expect(f.formularios).toHaveLength(1);
    await f.service.excluir(f.id, 1, EU);
    expect([f.formularios.length, f.respostas.length]).toEqual([0, 0]);
    expect(frases(f).at(-1)).toBe('Formulário "Festa — Confirmação de presença" apagado com 1 resposta');
  });
});

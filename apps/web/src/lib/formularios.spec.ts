import { api } from './api';
import { compartilharNoWhatsApp, conviteDoFormulario, enviarResposta, estadoDoLink } from './formularios';
import { novaPergunta } from './formularios-editor';

const CORPO = { envioId: '11111111-1111-4111-8111-111111111111', respostas: { a: 'Ana Lima' } };
const RECIBO = { vai: true, pessoas: 1, mensagemFinal: null, respostas: [] };
const falha = (status?: number) => Object.assign(new Error('x'), status ? { response: { status } } : {});

describe('enviar a resposta', () => {
  const post = jest.spyOn(api, 'post');
  const esperas: number[] = [];
  const esperar = async (ms: number) => { esperas.push(ms); };
  beforeEach(() => { post.mockReset(); esperas.length = 0; });

  it('muita gente ao mesmo tempo, ou o sinal que caiu: tenta de novo com o MESMO envio', async () => {
    post.mockRejectedValueOnce(falha(429)).mockRejectedValueOnce(falha()).mockResolvedValueOnce({ data: RECIBO });
    await expect(enviarResposta('festa', CORPO, esperar)).resolves.toEqual(RECIBO);
    expect(post).toHaveBeenCalledTimes(3);
    expect(new Set(post.mock.calls.map((c) => c[1]))).toEqual(new Set([CORPO]));
    expect(esperas).toEqual([1200, 3500]);
  });

  it('recusa de verdade não se repete', async () => {
    for (const status of [400, 404, 409]) {
      post.mockReset();
      post.mockRejectedValue(falha(status));
      await expect(enviarResposta('festa', CORPO, esperar)).rejects.toMatchObject({ response: { status } });
      expect(post).toHaveBeenCalledTimes(1);
    }
  });

  it('desiste depois de quatro tentativas', async () => {
    post.mockRejectedValue(falha(503));
    await expect(enviarResposta('festa', CORPO, esperar)).rejects.toBeDefined();
    expect(post).toHaveBeenCalledTimes(4);
  });
});

describe('o convite', () => {
  const link = 'https://exemplo.org/formulario/festa';

  it('o que é, quando, onde, até quando — e o link no fim', () => {
    expect(conviteDoFormulario({
      titulo: 'Festa – Confirmação de presença', inicio: '2027-01-15T23:00:00.000Z', fim: null,
      localNome: 'Momentus – Parnaíba-PI', encerraEm: '2027-01-11T02:59:00.000Z',
    }, link)).toBe([
      '*Festa – Confirmação de presença*', '',
      'Quando: sexta-feira, 15 de janeiro de 2027, a partir das 20h',
      'Onde: Momentus – Parnaíba-PI',
      'Responda até domingo, 10 de janeiro', '',
      link,
    ].join('\n'));
  });

  it('sem data nem lugar, só o título e o link', () => {
    expect(conviteDoFormulario({ titulo: 'Camisa', inicio: null, fim: null, localNome: null, encerraEm: null }, link)).toBe(`*Camisa*\n\n${link}`);
  });

  it('o link do WhatsApp leva o texto inteiro', () => {
    expect(decodeURIComponent(compartilharNoWhatsApp('*Festa*\nàs 20h & mais').split('text=')[1])).toBe('*Festa*\nàs 20h & mais');
  });
});

describe('o link está no ar?', () => {
  const AGORA = new Date('2026-12-27T12:00:00-03:00');
  const base = {
    titulo: 'Festa', status: 'ABERTO' as const, situacao: 'ABERTO' as const, inicio: null, fim: null,
    perguntas: [novaPergunta('nome'), novaPergunta('presenca')], encerraEm: null, limite: null,
  };
  const ver = (extra: Partial<Parameters<typeof estadoDoLink>[0]>, pessoas = 0) => estadoDoLink({ ...base, ...extra }, pessoas, AGORA);

  it('aberto: até quando e quantas vagas', () => {
    expect(ver({})).toEqual({ acao: 'encerrar', frase: 'Recebendo respostas, sem prazo para terminar.' });
    expect(ver({ encerraEm: '2027-01-11T02:59:00.000Z', limite: 150 }, 138).frase).toBe('Recebendo respostas até domingo, 10 de janeiro. Restam 12 vagas.');
    expect(ver({ limite: 10 }, 9).frase).toContain('Resta 1 vaga.');
  });

  it('parou sozinho: o botão leva ao que resolve', () => {
    expect(ver({ situacao: 'ESGOTADO', limite: 150 }, 150)).toEqual({ acao: 'mudar-vagas', frase: 'As 150 vagas foram preenchidas: quem abre o link lê que não há mais lugar.' });
    expect(ver({ situacao: 'ENCERRADO', encerraEm: '2026-12-26T02:59:00.000Z' })).toMatchObject({ acao: 'mudar-prazo', frase: expect.stringContaining('terminou (25/12/2026, 23:59)') });
  });

  it('encerrado pela equipe reabre — mas não com o prazo vencido', () => {
    expect(ver({ status: 'ENCERRADO', situacao: 'ENCERRADO' }).acao).toBe('reabrir');
    expect(ver({ status: 'ENCERRADO', situacao: 'ENCERRADO', encerraEm: '2026-12-26T02:59:00.000Z' }).acao).toBe('mudar-prazo');
  });

  it('rascunho: abre quando está completo; incompleto, diz o que falta', () => {
    const rascunho = { status: 'RASCUNHO' as const, situacao: 'RASCUNHO' as const };
    expect(ver(rascunho)).toEqual({ acao: 'abrir', frase: 'O link ainda não abre: só a equipe vê este formulário.' });
    expect(ver({ ...rascunho, perguntas: [] })).toMatchObject({ acao: 'completar', frase: expect.stringMatching(/^O link ainda não abre\. .+/) });
    expect(ver({ ...rascunho, encerraEm: '2026-12-26T02:59:00.000Z' })).toMatchObject({ acao: 'mudar-prazo', frase: expect.stringContaining('marcado já passou') });
  });
});

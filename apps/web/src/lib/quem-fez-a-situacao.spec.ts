import {
  fraseDoEncaminhamento, quemFezASituacao, quemFezNaConsulta,
  type Encaminhamento, type PessoaResumo,
} from './atendimentos';

/**
 * QUEM FEZ E QUANDO — a linha embaixo da situação, na lista da triagem.
 *
 * "Em consulta marcada ou consulta atendida até outras modalidades, é
 * interessante mostrar quem fez e com a fotinha. E que horas que fez e
 * quando." — o dono, 29/11/2026, com o print do outro sistema dele.
 *
 * As horas são de Teresina (UTC-3): 19:45Z é 16:45 aqui. Sexta, 27/11/2026;
 * segunda, 30/11/2026.
 */

const ANA: PessoaResumo = { id: 'u-ana', nome: 'Ana Souza', nomeExibicao: 'Dra. Ana', avatarUrl: 'https://fotos/ana.jpg' };
const MURILO: PessoaResumo = { id: 'u-murilo', nome: 'Murilo Lima', nomeExibicao: 'Dr. Murilo' };
const IVO: PessoaResumo = { id: 'u-ivo', nome: 'Ivo Ramos', nomeExibicao: null };

const consulta = (extra: Partial<Encaminhamento>): Encaminhamento => ({
  estado: 'AGENDADA',
  compromissoId: 'c-1',
  inicio: '2026-11-30T18:00:00.000Z',
  responsavel: ANA,
  linkReuniao: null,
  local: null,
  ...extra,
});

describe('a consulta de pé: quem ATENDE e a hora DA CONSULTA', () => {
  it('marcada', () => {
    expect(quemFezNaConsulta(consulta({}))).toEqual({
      pessoa: ANA,
      quando: '2026-11-30T18:00:00.000Z',
      frase: 'Consulta com a Dra. Ana marcada para seg, 30/11 às 15:00.',
      compromissoId: 'c-1',
    });
  });

  it('hoje e em consulta: a mesma pessoa e a mesma hora', () => {
    for (const estado of ['HOJE', 'EM_CONSULTA'] as const) {
      expect(quemFezNaConsulta(consulta({ estado }))).toMatchObject({ pessoa: ANA, quando: '2026-11-30T18:00:00.000Z' });
    }
  });

  /** A hora que aparece é a marcada — a frase diz que ninguém registrou. */
  it('ficou para trás', () => {
    expect(quemFezNaConsulta(consulta({ estado: 'FICOU_PARA_TRAS', inicio: '2026-11-24T13:00:00.000Z' }))?.frase)
      .toBe('Consulta com a Dra. Ana marcada para ter, 24/11 às 10:00, sem registro de atendimento.');
  });

  it('remarcada diz de quando para quando', () => {
    expect(
      quemFezNaConsulta(consulta({ remarcacoes: 1, dataOriginal: '2026-11-27T13:00:00.000Z' }))?.frase,
    ).toBe('Consulta com a Dra. Ana remarcada para seg, 30/11 às 15:00 (era sex, 27/11 às 10:00).');
  });
});

describe('a consulta atendida: quem a registrou e quando', () => {
  const atendida = (extra: Partial<Encaminhamento>) =>
    consulta({ estado: 'ATENDIDA', inicio: '2026-11-27T19:30:00.000Z', ...extra });

  it('pela dona da consulta', () => {
    expect(quemFezNaConsulta(atendida({ concluidoEm: '2026-11-27T19:45:00.000Z', concluidoPor: ANA }))).toEqual({
      pessoa: ANA,
      quando: '2026-11-27T19:45:00.000Z',
      frase: 'Consulta atendida por Dra. Ana em sex, 27/11 às 16:45.',
      compromissoId: 'c-1',
    });
  });

  /**
   * Concluir a consulta de outro é permitido — quem cobriu é quem sabe o
   * desfecho. O rosto é de quem fez; a frase diz de quem era.
   */
  it('por outra pessoa: o rosto é de quem fez, e a frase diz de quem era', () => {
    const r = quemFezNaConsulta(atendida({ concluidoEm: '2026-11-27T19:45:00.000Z', concluidoPor: MURILO }));
    expect(r?.pessoa).toBe(MURILO);
    expect(r?.frase).toBe('Consulta da Dra. Ana atendida por Dr. Murilo em sex, 27/11 às 16:45.');
  });

  /** A API de antes não manda o carimbo: sem ele, nada de linha — nunca a hora marcada no lugar. */
  it('sem o carimbo, não chuta', () => {
    expect(quemFezNaConsulta(atendida({}))).toBeNull();
  });

  /** Usuário apagado: a coluna vira nula, a hora fica. */
  it('com a hora e sem a pessoa, mostra a hora', () => {
    expect(quemFezNaConsulta(atendida({ concluidoEm: '2026-11-27T19:45:00.000Z', concluidoPor: null }))).toMatchObject({
      pessoa: null,
      frase: 'Consulta atendida em sex, 27/11 às 16:45.',
    });
  });
});

describe('a consulta cancelada: quem cancelou e quando', () => {
  it('com o nome de quem atenderia', () => {
    expect(
      quemFezNaConsulta(consulta({ estado: 'CANCELADA', canceladoEm: '2026-11-27T19:45:00.000Z', canceladoPor: IVO })),
    ).toMatchObject({
      pessoa: IVO,
      quando: '2026-11-27T19:45:00.000Z',
      frase: 'Consulta com a Dra. Ana cancelada por Ivo Ramos em sex, 27/11 às 16:45.',
    });
  });

  it('sem o carimbo, não chuta', () => {
    expect(quemFezNaConsulta(consulta({ estado: 'CANCELADA' }))).toBeNull();
  });
});

describe('o atendimento inteiro', () => {
  /** O selo "Cancelado" aparece sempre, e o fato da linha é dele — mesmo com consulta. */
  it('cancelado manda, com ou sem consulta', () => {
    const r = quemFezASituacao({
      status: 'CANCELADO',
      encaminhamento: consulta({}),
      canceladoEm: '2026-11-27T19:45:00.000Z',
      canceladoPor: IVO,
    });
    expect(r).toEqual({
      pessoa: IVO,
      quando: '2026-11-27T19:45:00.000Z',
      frase: 'Atendimento cancelado por Ivo Ramos em sex, 27/11 às 16:45.',
      compromissoId: null,
    });
  });

  /** Cancelado antes de 14/09/2026 não tem as colunas: nada de linha. */
  it('cancelado sem carimbo, nada', () => {
    expect(quemFezASituacao({ status: 'CANCELADO', encaminhamento: consulta({}) })).toBeNull();
  });

  it('concluído sem consulta: quem concluiu', () => {
    expect(
      quemFezASituacao({ status: 'CONCLUIDO', concluidoEm: '2026-11-27T19:45:00.000Z', concluidoPor: IVO }),
    ).toMatchObject({ pessoa: IVO, frase: 'Atendimento concluído por Ivo Ramos em sex, 27/11 às 16:45.', compromissoId: null });
  });

  /** O chip diz "Consulta atendida": a pessoa é a da consulta, não a de quem fechou o atendimento. */
  it('concluído com a consulta atendida: o fato é da consulta', () => {
    const r = quemFezASituacao({
      status: 'CONCLUIDO',
      encaminhamento: consulta({ estado: 'ATENDIDA', concluidoEm: '2026-11-27T19:45:00.000Z', concluidoPor: ANA }),
      concluidoEm: '2026-11-28T12:00:00.000Z',
      concluidoPor: IVO,
    });
    expect(r).toMatchObject({ pessoa: ANA, quando: '2026-11-27T19:45:00.000Z', compromissoId: 'c-1' });
  });

  /**
   * Sem desfecho, a triagem é a única coisa que aconteceu — e quem a registrou
   * já está na coluna dela. O resolvido no ato ainda aberto não grava autor.
   */
  it('pendente sem consulta: nada', () => {
    expect(quemFezASituacao({ status: 'PENDENTE' })).toBeNull();
    expect(quemFezASituacao({ status: 'PENDENTE', encaminhamento: null })).toBeNull();
  });

  /** A API da janela de troca não manda as colunas: a linha não aparece, e nada quebra. */
  it('API de antes: nada', () => {
    expect(quemFezASituacao({ status: 'CONCLUIDO' })).toBeNull();
  });
});

/**
 * A GAVETA DIZ O MESMO QUE A LINHA. Duas telas que discordam sobre quem
 * atendeu é pior que nenhuma: a gaveta dizia "atendida por" o DONO da consulta
 * mesmo quando quem a registrou foi outro.
 */
describe('a frase da gaveta e a linha da lista concordam', () => {
  it('atendida, com o atendimento ainda aberto', () => {
    const e = consulta({ estado: 'ATENDIDA', concluidoEm: '2026-11-27T19:45:00.000Z', concluidoPor: MURILO });
    expect(fraseDoEncaminhamento(e, 'PENDENTE')).toBe(
      'Consulta da Dra. Ana atendida por Dr. Murilo em sex, 27/11 às 16:45. Falta concluir o atendimento.',
    );
    expect(fraseDoEncaminhamento(e, 'CONCLUIDO')).toBe(quemFezNaConsulta(e)!.frase.replace(/\.$/, ''));
  });

  it('cancelada, com a demanda aberta', () => {
    const e = consulta({ estado: 'CANCELADA', canceladoEm: '2026-11-27T19:45:00.000Z', canceladoPor: IVO });
    expect(fraseDoEncaminhamento(e, 'PENDENTE')).toBe(
      'Consulta com a Dra. Ana cancelada por Ivo Ramos em sex, 27/11 às 16:45. Ninguém vai atender se não houver outra.',
    );
  });

  /** Sem o carimbo (API de antes), a frase de sempre. */
  it('sem carimbo, a frase de antes', () => {
    expect(fraseDoEncaminhamento(consulta({ estado: 'ATENDIDA' }), 'CONCLUIDO')).toBe('Consulta atendida por Dra. Ana');
    expect(fraseDoEncaminhamento(consulta({ estado: 'CANCELADA' }), 'CONCLUIDO')).toBe('A consulta com a Dra. Ana foi cancelada.');
  });
});

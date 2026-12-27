const mockApi = { post: jest.fn(), patch: jest.fn() };
jest.mock('./api', () => ({ api: { post: (...a: unknown[]) => mockApi.post(...a), patch: (...a: unknown[]) => mockApi.patch(...a) } }));

import { cancelarReserva, guardarQuartos, liberarQuarto, type InscritoSorteio, type LotePainel, type QuartoPainel, type Suplente } from './colonia';
import {
  destinoDaVaga,
  efeitoDeGuardar,
  emLotes,
  guardadosDaConfiguracao,
  guardadosLivres,
  motivoParaNaoGuardar,
  nosLotes,
  oferecidos,
  opcoesDeGuardar,
  quartosNosLotes,
  relatoDeGuardar,
  resumoDosGuardados,
  sabeGuardar,
  sugestaoDeGuardar,
} from './colonia-guardados';
import { guardadoEm, palavrasDaTemporada } from './colonia-temporada';

/**
 * O QUARTO RESERVA DA DIRETORIA (26/12/2026). O cenário é o da produção no dia
 * do pedido — Janeiro de 2027, 6 quartos em 5 lotes: o 1, o 4 e o 5 só por
 * sorteio e livres; o 2 esgotado; o 3 com os Quartos 1 a 3 reservados.
 */
const QUARTO = palavrasDaTemporada(['Quarto']);
const nomeDe = (q: { numero: number }) => `Quarto ${q.numero}`;

interface Pedido {
  sorteio?: boolean;
  /** Números com reserva. */
  ocupados?: number[];
  guardados?: number[];
  inscritos?: number;
  suplentes?: string[];
  /** Números que são vaga de sorteio num lote direto (julho: o 6). */
  vagasDeSorteio?: number[];
}

function lote(numero: number, p: Pedido = {}): LotePainel {
  const quartos: QuartoPainel[] = [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `l${numero}q${n}`,
    numero: n,
    climatizacao: 'AR_CONDICIONADO',
    modoReserva: p.sorteio || p.vagasDeSorteio?.includes(n) ? 'SORTEIO_OU_MANUAL' : 'RESERVA_DIRETA',
    disponivel: false,
    ocupado: !!p.ocupados?.includes(n),
    guardado: p.guardados?.includes(n) ? { motivo: null, em: null, por: null } : null,
  }));
  return {
    lote: { id: `l${numero}`, numero, dataInicio: '2027-01-22T17:00:00.000Z', dataFim: '2027-01-24T15:00:00.000Z', sorteio: !!p.sorteio },
    quartos,
    ocupacao: [],
    inscritos: Array.from({ length: p.inscritos ?? 0 }, (_, i) => ({ id: `i${i}` }) as InscritoSorteio),
    suplentes: (p.suplentes ?? []).map((nomeCompleto, i) => ({ id: `s${i}`, nomeCompleto, posicao: i + 1 }) as Suplente),
    sorteioHabilitado: false,
    esgotado: false,
    quarto6AlocadoManualmente: false,
  };
}

const JANEIRO = [
  lote(1, { sorteio: true, inscritos: 12 }),
  lote(2, { ocupados: [1, 2, 3, 4, 5, 6] }),
  lote(3, { ocupados: [1, 2, 3] }),
  lote(4, { sorteio: true }),
  lote(5, { sorteio: true, inscritos: 1 }),
];
const NINGUEM = new Set<string>();

describe('o que já vem marcado ao abrir "Guardar quarto"', () => {
  it('janeiro: o Quarto 6 nos quatro lotes em que cabe — e nada no que esgotou', () => {
    expect([...sugestaoDeGuardar(JANEIRO)]).toEqual(['l1q6', 'l3q6', 'l4q6', 'l5q6']);
  });

  it('o mesmo quarto em todos os lotes, mesmo que o de número maior falte em um deles', () => {
    const lotes = [lote(1, { ocupados: [6] }), lote(2), lote(3, { ocupados: [5] })];
    // O 6 e o 5 cabem em dois lotes; o 4, nos três.
    expect([...sugestaoDeGuardar(lotes)]).toEqual(['l1q4', 'l2q4', 'l3q4']);
  });

  it('segue o que já está guardado nos outros lotes, e o lote que já tem não ganha outro', () => {
    const lotes = [lote(1, { guardados: [2] }), lote(2), lote(3)];
    expect([...sugestaoDeGuardar(lotes)]).toEqual(['l2q2', 'l3q2']);
    // Aberto por UM lote: ainda conhece o que os outros guardaram.
    expect([...sugestaoDeGuardar([lotes[1]], lotes)]).toEqual(['l2q2']);
    expect([...sugestaoDeGuardar([lotes[0]], lotes)]).toEqual([]);
  });

  it('julho: um de reserva direta antes de tirar a única vaga do sorteio', () => {
    expect([...sugestaoDeGuardar([lote(1, { vagasDeSorteio: [6] })])]).toEqual(['l1q5']);
    // Só sobrou a do sorteio, e ninguém se inscreveu: ela serve.
    expect([...sugestaoDeGuardar([lote(1, { vagasDeSorteio: [6], ocupados: [1, 2, 3, 4, 5] })])]).toEqual(['l1q6']);
    // Com gente na fila, não: o sorteio ficaria sem quarto.
    expect([...sugestaoDeGuardar([lote(1, { vagasDeSorteio: [6], ocupados: [1, 2, 3, 4, 5], inscritos: 3 })])]).toEqual([]);
  });
});

describe('quais quartos dá para guardar', () => {
  it('o MESMO texto do servidor (o teste gêmeo está em colonia-regras.spec.ts)', () => {
    const q = { nome: 'Quarto 6', lote: 4, ocupado: false, modoReserva: 'SORTEIO_OU_MANUAL', sorteioLivres: 6, naFila: 12 };
    expect(motivoParaNaoGuardar(q)).toBeNull();
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 2 })).toBeNull();
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 1, naFila: 0 })).toBeNull();
    expect(motivoParaNaoGuardar({ ...q, modoReserva: 'RESERVA_DIRETA', sorteioLivres: 0 })).toBeNull();
    expect(motivoParaNaoGuardar({ ...q, ocupado: true })).toBe('Quarto 6 do Lote 4 já tem reserva: ninguém sai da vaga.');
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 1 })).toBe('Quarto 6 é o último do sorteio do Lote 4, que já tem 12 pessoas inscritas.');
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 1, naFila: 1 })).toContain('já tem 1 pessoa inscrita.');
  });

  it('o que tem reserva e o que já está guardado aparecem, com o motivo, mas não se tocam', () => {
    const ops = opcoesDeGuardar(lote(3, { ocupados: [1], guardados: [6] }), new Set(['l3q1', 'l3q5', 'l3q6']), nomeDe);
    expect(ops.map((o) => [o.nome, o.marcado, o.jaGuardado, !!o.motivo])).toEqual([
      ['Quarto 1', false, false, true],
      ['Quarto 2', false, false, false],
      ['Quarto 3', false, false, false],
      ['Quarto 4', false, false, false],
      ['Quarto 5', true, false, false],
      ['Quarto 6', false, true, true],
    ]);
    expect(ops[0].motivo).toBe('Quarto 1 do Lote 3 já tem reserva: ninguém sai da vaga.');
    expect(ops[5].motivo).toBe('Quarto 6 do Lote 3 já está guardado.');
  });

  it('com gente inscrita, marcar vai até sobrar um: o último do sorteio trava — e desmarcar destrava', () => {
    const l = lote(1, { sorteio: true, inscritos: 12, ocupados: [1, 2, 3] });
    const podem = (...ids: string[]) => opcoesDeGuardar(l, new Set(ids), nomeDe).filter((o) => !o.motivo).map((o) => o.nome);
    expect(podem()).toEqual(['Quarto 4', 'Quarto 5', 'Quarto 6']);
    expect(podem('l1q6')).toEqual(['Quarto 4', 'Quarto 5', 'Quarto 6']);
    // 5 e 6 marcados: sobra o 4 para 12 pessoas — ele não sai. Os marcados continuam tocáveis (para desmarcar).
    expect(podem('l1q5', 'l1q6')).toEqual(['Quarto 5', 'Quarto 6']);
    // Sem ninguém inscrito, o lote inteiro pode.
    const vazio = lote(4, { sorteio: true });
    expect(opcoesDeGuardar(vazio, new Set([1, 2, 3, 4, 5].map((n) => `l4q${n}`)), nomeDe).every((o) => !o.motivo)).toBe(true);
  });

  it('o guardado não conta como vaga do sorteio que sobra', () => {
    const l = lote(1, { sorteio: true, inscritos: 2, ocupados: [1, 2, 3, 4], guardados: [6] });
    expect(opcoesDeGuardar(l, NINGUEM, nomeDe).find((o) => o.nome === 'Quarto 5')?.motivo).toContain('é o último do sorteio');
  });
});

describe('o que muda, dito antes de guardar', () => {
  const efeito = (l: LotePainel, ...ids: string[]) => efeitoDeGuardar(l, new Set(ids), QUARTO);

  it('lote de sorteio: de quantos para quantos, e quantos estão inscritos', () => {
    expect(efeito(JANEIRO[0])).toBe('6 quartos no sorteio · 12 inscritos.');
    expect(efeito(JANEIRO[0], 'l1q6')).toBe('O sorteio passa de 6 para 5 quartos · 12 inscritos.');
    expect(efeito(JANEIRO[4], 'l5q6')).toBe('O sorteio passa de 6 para 5 quartos · 1 inscrito.');
    expect(efeito(JANEIRO[3], 'l4q6')).toBe('O sorteio passa de 6 para 5 quartos.');
  });

  it('lote direto: quantos ficam no link', () => {
    expect(efeito(JANEIRO[2])).toBe('3 quartos para reservar no link.');
    expect(efeito(JANEIRO[2], 'l3q6')).toBe('Ficam 2 quartos para reservar no link.');
    expect(efeito(JANEIRO[2], 'l3q5', 'l3q6')).toBe('Fica 1 quarto para reservar no link.');
    expect(efeito(JANEIRO[2], 'l3q4', 'l3q5', 'l3q6')).toBe('O link fica sem quarto para reservar.');
  });

  it('lote cheio: ninguém sai', () => {
    expect(efeito(JANEIRO[1])).toBe('Sem vaga: ninguém sai para guardar.');
  });

  it('julho, com os dois jeitos no mesmo lote', () => {
    const julho = lote(1, { vagasDeSorteio: [6] });
    expect(efeito(julho, 'l1q5')).toBe('Ficam 4 quartos para reservar no link · 1 quarto no sorteio.');
    expect(efeito(julho, 'l1q6')).toBe('5 quartos para reservar no link · o lote fica sem sorteio.');
  });

  it('o que já estava guardado não volta para a conta', () => {
    expect(efeito(lote(4, { sorteio: true, guardados: [6] }), 'l4q5')).toBe('O sorteio passa de 5 para 4 quartos.');
  });
});

describe('o retrato da temporada', () => {
  it('ninguém guardado: sem frase, e nenhum lote cobrado', () => {
    expect(resumoDosGuardados(JANEIRO, nomeDe)).toEqual({ frase: null, sem: [] });
  });

  it('o Quarto 6 em quatro lotes, e o que ficou sem — com o motivo', () => {
    const lotes = JANEIRO.map((l) => (l.lote.numero === 2 ? l : lote(l.lote.numero, { guardados: [6] })));
    expect(resumoDosGuardados(lotes, nomeDe)).toEqual({
      frase: 'Quarto 6 nos Lotes 1, 3, 4 e 5',
      sem: [{ numero: 2, cheio: true }],
    });
  });

  it('quartos diferentes por lote, em ordem de quarto; com o diretor nele, continua guardado', () => {
    const lotes = [lote(1, { guardados: [6] }), lote(2, { guardados: [5, 6], ocupados: [5] }), lote(3)];
    expect(resumoDosGuardados(lotes, nomeDe)).toEqual({
      frase: 'Quarto 5 no Lote 2; Quarto 6 nos Lotes 1 e 2',
      sem: [{ numero: 3, cheio: false }],
    });
  });

  it('oferecido é o que não está guardado; livre para a diretoria é o guardado sem ninguém', () => {
    const l = lote(1, { guardados: [5, 6], ocupados: [1, 5] });
    expect(oferecidos(l.quartos).map((q) => q.numero)).toEqual([1, 2, 3, 4]);
    expect(guardadosLivres(l.quartos).map((q) => q.numero)).toEqual([6]);
  });

  it('a API anterior não manda o campo: a tela não oferece o que ela não faz', () => {
    expect(sabeGuardar(JANEIRO)).toBe(true);
    const antiga = JANEIRO.map((l) => ({ quartos: l.quartos.map((q) => ({ ...q, guardado: undefined })) }));
    expect(sabeGuardar(antiga)).toBe(false);
    expect(sabeGuardar([])).toBe(false);
  });
});

describe('o que vai ao servidor — campo novo só quando preenchido', () => {
  // A API anterior (na janela de troca do deploy) recusa campo que não conhece.
  beforeEach(() => {
    mockApi.post.mockReset().mockResolvedValue({ data: {} });
    mockApi.patch.mockReset().mockResolvedValue({ data: {} });
  });

  it('cancelar sem guardar é o pedido de sempre', async () => {
    await cancelarReserva('r1', 'Cancelado pela diretoria', null);
    await cancelarReserva('r1', 'Cancelado pela diretoria');
    for (const c of mockApi.patch.mock.calls) expect(c).toEqual(['/colonia/admin/reservas/r1/cancelar', { motivo: 'Cancelado pela diretoria' }]);
  });

  it('cancelar guardando: marca, e o "para quem" só vai escrito', async () => {
    await cancelarReserva('r1', 'x', { motivo: '  ' });
    await cancelarReserva('r1', 'x', { motivo: ' Diretor de plantão ' });
    expect(mockApi.patch.mock.calls.map((c) => c[1])).toEqual([
      { motivo: 'x', guardar: true },
      { motivo: 'x', guardar: true, motivoGuardado: 'Diretor de plantão' },
    ]);
  });

  it('guardar e liberar', async () => {
    await guardarQuartos(['a', 'b'], '');
    await guardarQuartos(['a'], ' Emergência ');
    await liberarQuarto('a');
    expect(mockApi.post.mock.calls).toEqual([
      ['/colonia/admin/quartos/guardar', { quartoIds: ['a', 'b'] }],
      ['/colonia/admin/quartos/guardar', { quartoIds: ['a'], motivo: 'Emergência' }],
      ['/colonia/admin/quartos/a/liberar', {}],
    ]);
  });
});

describe('o relato depois de guardar', () => {
  it('junta os lotes do mesmo quarto; o que não deu vai à parte, com o motivo do servidor', () => {
    const g = (lote: number, nome = 'Quarto 6') => ({ quartoId: `${lote}-${nome}`, nome, lote });
    expect(relatoDeGuardar({ guardados: [g(1), g(4), g(5)], recusados: [{ quartoId: 'x', motivo: 'Quarto 6 do Lote 3 já tem reserva: ninguém sai da vaga.' }] }))
      .toEqual({
        sucesso: 'Guardado para a diretoria: Quarto 6 nos Lotes 1, 4 e 5.',
        aviso: 'Não deu para guardar: Quarto 6 do Lote 3 já tem reserva: ninguém sai da vaga.',
      });
    expect(relatoDeGuardar({ guardados: [g(1)], recusados: [] })).toEqual({ sucesso: 'Guardado para a diretoria: Quarto 6 no Lote 1.', aviso: null });
    expect(relatoDeGuardar({ guardados: [], recusados: [] })).toEqual({ sucesso: null, aviso: null });
  });

  it('na tela de configurar: o que já está guardado, sem repetir o quarto', () => {
    expect(guardadosDaConfiguracao([{ nome: 'Quarto 5', guardadaNos: [] }, { nome: 'Quarto 6 ', guardadaNos: [1, 3, 4, 5] }])).toBe('Quarto 6 nos Lotes 1, 3, 4 e 5');
    expect(guardadosDaConfiguracao([{ nome: 'Quarto 1' }, { nome: 'Quarto 2', guardadaNos: [] }])).toBeNull();
  });

  it('por extenso', () => {
    expect([emLotes([1]), emLotes([4, 1]), emLotes([5, 1, 3])]).toEqual(['Lote 1', 'Lotes 1 e 4', 'Lotes 1, 3 e 5']);
    expect([nosLotes([2]), nosLotes([2, 1])]).toEqual(['no Lote 2', 'nos Lotes 1 e 2']);
    expect(quartosNosLotes([{ nome: 'Chalé 2', lote: 1 }, { nome: 'Chalé 3', lote: 1 }])).toBe('Chalé 2 no Lote 1; Chalé 3 no Lote 1');
    expect([guardadoEm(QUARTO), guardadoEm(QUARTO, 2), guardadoEm(palavrasDaTemporada(['Quarto', 'Chalé']), 2)])
      .toEqual(['guardado', 'guardados', 'guardadas']);
  });
});

describe('para onde vai a vaga que abre — a regra do servidor, dita antes', () => {
  const direto = { modoReserva: 'RESERVA_DIRETA', guardado: null };
  const sorteado = { modoReserva: 'SORTEIO_OU_MANUAL', guardado: null };
  const reserva = { motivo: null, em: null, por: null };

  it('cancelar: o direto volta ao link; o de sorteio é do 1º suplente ou volta a ser sorteado', () => {
    expect(destinoDaVaga(lote(1), direto)).toEqual({ tipo: 'link' });
    expect(destinoDaVaga(lote(1, { suplentes: ['Ana', 'Bia'] }), sorteado)).toEqual({ tipo: 'suplente', nome: 'Ana', posicao: 1 });
    expect(destinoDaVaga(lote(1, { inscritos: 3 }), sorteado)).toEqual({ tipo: 'sorteio', inscritos: 3 });
  });

  it('cancelar a reserva do quarto guardado: continua com a diretoria, com ou sem fila', () => {
    expect(destinoDaVaga(lote(1), { ...direto, guardado: reserva })).toEqual({ tipo: 'diretoria' });
    expect(destinoDaVaga(lote(1, { suplentes: ['Ana'] }), { ...sorteado, guardado: reserva })).toEqual({ tipo: 'diretoria' });
  });

  it('liberar: deixa de ser da diretoria e segue o caminho de qualquer vaga', () => {
    expect(destinoDaVaga(lote(1), { ...direto, guardado: reserva }, true)).toEqual({ tipo: 'link' });
    expect(destinoDaVaga(lote(1, { suplentes: ['Ana'] }), { ...sorteado, guardado: reserva }, true)).toMatchObject({ tipo: 'suplente', nome: 'Ana' });
    expect(destinoDaVaga(lote(1), { ...sorteado, guardado: reserva }, true)).toEqual({ tipo: 'sorteio', inscritos: 0 });
  });
});

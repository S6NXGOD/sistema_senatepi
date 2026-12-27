import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DescricaoDaUnidade,
  EstruturaAtual,
  PeriodoPedido,
  UnidadeAtual,
  UnidadePedida,
  anoDaTemporada,
  chaveDaCategoria,
  colunasDasPerguntas,
  ehFormularioPadrao,
  errosDoFormulario,
  faltaNoCheckout,
  formularioDaTemporada,
  FORMULARIO_PADRAO,
  respostasDoCheckout,
  respostasGravadas,
  valoresDoCheckout,
  climatizacaoDe,
  descricaoDaUnidade,
  destaquesDoTexto,
  embaralhar,
  emLotes,
  errosDasUnidades,
  errosDosPeriodos,
  estadoDoLote,
  guardadaNaTemporada,
  limparComodidades,
  modoNoLote,
  momentoCurto,
  motivoParaNaoGuardar,
  outraDaMesmaOpcao,
  planejarEstrutura,
  slugValido,
  urlDeMapaValida,
} from './colonia-regras';

/**
 * A COLÔNIA SE CONFIGURA PELA TELA (23/12/2026).
 *
 * A temporada de julho de 2026 nasceu de um seed no código e a regra do
 * sorteio dizia "quarto 6". A próxima (outro lugar, chalés, outras datas) é
 * configurada pela diretoria — e a produção tem 24 reservas e 9 suplentes de
 * julho que nenhuma edição pode levar embora.
 */

const d = (iso: string) => new Date(iso);

// O desenho real de julho de 2026: 3 ar + 2 ventilador diretos, 1 de sorteio.
const JULHO: UnidadePedida[] = [
  { numero: 1, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' },
  { numero: 2, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' },
  { numero: 3, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' },
  { numero: 4, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA' },
  { numero: 5, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA' },
  { numero: 6, climatizacao: 'VENTILADOR', modoReserva: 'SORTEIO_OU_MANUAL' },
];
const unidadesDoLote = (lista: UnidadePedida[]) => lista.map((u) => ({ id: `q${u.numero}`, modoReserva: u.modoReserva }));

// Como a temporada de julho de 2026 está no banco: tipo e camas na TEMPORADA.
const TEMPORADA_JULHO = { unidadeNome: 'Quarto', estruturaUnidade: '2 camas de casal, 1 cama de solteiro e suportes para redes' };
/** A acomodação como o serviço a lê do banco (julho: sem tipo gravado). */
const atualDe = (u: UnidadePedida, historico: number): UnidadeAtual => ({
  numero: u.numero,
  climatizacao: u.climatizacao,
  modoReserva: u.modoReserva,
  descricao: u.descricao ?? descricaoDaUnidade(u, TEMPORADA_JULHO),
  historico,
});
/** O que a tela nova manda para julho sem mexer em nada: a descrição resolvida. */
const comDescricao = (u: UnidadePedida, mudar: Partial<DescricaoDaUnidade> = {}): UnidadePedida => ({
  ...u,
  descricao: { ...descricaoDaUnidade(u, TEMPORADA_JULHO), ...mudar },
});
const ocupadas = (...numeros: number[]) => new Set(numeros.map((n) => `q${n}`));

describe('estadoDoLote — o sorteio sem "quarto 6"', () => {
  const lote = unidadesDoLote(JULHO);

  it('julho de 2026, tudo livre: reserva direta aberta, sorteio fechado', () => {
    expect(estadoDoLote(lote, ocupadas())).toMatchObject({
      diretasDisponiveis: 5, sorteioLivres: 1, sorteioHabilitado: false, esgotado: false,
    });
  });

  it('as cinco diretas ocupadas e a vaga de sorteio livre: o sorteio abre', () => {
    expect(estadoDoLote(lote, ocupadas(1, 2, 3, 4, 5))).toMatchObject({ sorteioHabilitado: true, esgotado: false });
  });

  it('tudo ocupado (inclui a vaga de sorteio alocada pela diretoria): esgotado', () => {
    expect(estadoDoLote(lote, ocupadas(1, 2, 3, 4, 5, 6))).toMatchObject({ sorteioHabilitado: false, esgotado: true });
  });

  it('o lote 4 de julho (5 livre, 6 sorteado): direta aberta, sem fila', () => {
    expect(estadoDoLote(lote, ocupadas(1, 2, 3, 4, 6))).toMatchObject({
      diretasDisponiveis: 1, sorteioHabilitado: false, esgotado: false,
    });
  });

  it('temporada SEM vaga de sorteio: esgota quando as diretas acabam e nunca abre fila', () => {
    const semSorteio = unidadesDoLote(JULHO.slice(0, 5));
    expect(estadoDoLote(semSorteio, ocupadas(1, 2, 3, 4, 5))).toMatchObject({
      sorteioTotal: 0, sorteioHabilitado: false, esgotado: true,
    });
  });

  it('duas vagas de sorteio, uma já tomada: a fila continua aberta para a outra', () => {
    const duas = unidadesDoLote([...JULHO, { numero: 7, climatizacao: 'AR_CONDICIONADO', modoReserva: 'SORTEIO_OU_MANUAL' }]);
    expect(estadoDoLote(duas, ocupadas(1, 2, 3, 4, 5, 7))).toMatchObject({ sorteioLivres: 1, sorteioHabilitado: true });
  });

  it('temporada só de sorteio: a fila abre de saída (não há direta para esgotar)', () => {
    const so = unidadesDoLote([{ numero: 1, climatizacao: 'VENTILADOR', modoReserva: 'SORTEIO_OU_MANUAL' }]);
    expect(estadoDoLote(so, ocupadas())).toMatchObject({ sorteioHabilitado: true, esgotado: false });
  });
});

describe('o quarto reserva da diretoria (26/12/2026)', () => {
  /** O mesmo lote com alguns números guardados. */
  const guardando = (lista: UnidadePedida[], ...numeros: number[]) =>
    unidadesDoLote(lista).map((u) => ({ ...u, guardado: numeros.includes(Number(u.id.slice(1))) }));
  const soSorteio = JULHO.map((u) => ({ ...u, modoReserva: 'SORTEIO_OU_MANUAL' as const }));

  it('no lote só de sorteio, 6 com 1 guardado é um sorteio de 5', () => {
    expect(estadoDoLote(guardando(soSorteio, 6), ocupadas())).toEqual({
      diretasTotal: 0, diretasDisponiveis: 0, sorteioTotal: 5, sorteioLivres: 5, sorteioHabilitado: true, esgotado: false,
    });
  });

  it('com o diretor alocado nele, a conta do público é a mesma', () => {
    const lote = guardando(soSorteio, 6);
    expect(estadoDoLote(lote, ocupadas(6))).toEqual(estadoDoLote(lote, ocupadas()));
  });

  it('só sobrou o guardado: o lote está esgotado', () => {
    expect(estadoDoLote(guardando(JULHO, 5), ocupadas(1, 2, 3, 4, 6))).toMatchObject({ diretasDisponiveis: 0, esgotado: true });
  });

  it('uma direta guardada não segura a fila do sorteio: ela abre quando as OUTRAS acabam', () => {
    expect(estadoDoLote(guardando(JULHO, 5), ocupadas(1, 2, 3, 4))).toMatchObject({ sorteioHabilitado: true, esgotado: false });
  });

  it('a única vaga de sorteio guardada: o lote não tem sorteio', () => {
    expect(estadoDoLote(guardando(JULHO, 6), ocupadas(1, 2, 3, 4, 5))).toMatchObject({ sorteioTotal: 0, sorteioHabilitado: false, esgotado: true });
  });

  it('quem perde a disputa nunca cai no quarto da diretoria', () => {
    const quartos = [1, 2, 3].map((numero) => ({
      id: `q${numero}`, numero, climatizacao: 'AR_CONDICIONADO' as const, modoReserva: 'RESERVA_DIRETA' as const, guardado: numero === 2,
    }));
    expect(outraDaMesmaOpcao(quartos, 'q1', ocupadas(1), ocupadas(1), TEMPORADA_JULHO)?.id).toBe('q3');
    expect(outraDaMesmaOpcao(quartos, 'q1', ocupadas(1, 3), ocupadas(1), TEMPORADA_JULHO)).toBeNull();
    // E quem estava com a página aberta NELE acha outro igual.
    expect(outraDaMesmaOpcao(quartos, 'q2', ocupadas(1), ocupadas(2), TEMPORADA_JULHO)?.id).toBe('q3');
  });

  const q = { nome: 'Quarto 6', lote: 4, ocupado: false, modoReserva: 'SORTEIO_OU_MANUAL', sorteioLivres: 6, naFila: 12 };
  it('pode guardar: o livre, com ou sem fila, enquanto sobrar quarto para o sorteio', () => {
    expect(motivoParaNaoGuardar(q)).toBeNull();
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 2 })).toBeNull();
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 1, naFila: 0 })).toBeNull();
    // O de reserva direta não é vaga da fila: o último dele pode.
    expect(motivoParaNaoGuardar({ ...q, modoReserva: 'RESERVA_DIRETA', sorteioLivres: 0 })).toBeNull();
  });

  it('não pode: o que tem reserva (ninguém sai) e o último de um sorteio com gente inscrita', () => {
    expect(motivoParaNaoGuardar({ ...q, ocupado: true })).toBe('Quarto 6 do Lote 4 já tem reserva: ninguém sai da vaga.');
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 1 })).toBe('Quarto 6 é o último do sorteio do Lote 4, que já tem 12 pessoas inscritas.');
    expect(motivoParaNaoGuardar({ ...q, sorteioLivres: 1, naFila: 1 })).toContain('já tem 1 pessoa inscrita.');
  });

  it('é o quarto reserva da TEMPORADA quando está guardado em todo lote em que cabia guardar', () => {
    const [guardado, livre, tomado] = [{ guardado: true, ocupado: false }, { guardado: false, ocupado: false }, { guardado: false, ocupado: true }];
    expect(guardadaNaTemporada([guardado, tomado, guardado, guardado])).toBe(true);
    expect(guardadaNaTemporada([guardado, livre, guardado])).toBe(false);
    expect(guardadaNaTemporada([tomado, tomado])).toBe(false);
    expect(guardadaNaTemporada([])).toBe(false);
  });

  it('diz os lotes por extenso', () => {
    expect([emLotes([1]), emLotes([4, 1]), emLotes([5, 1, 3])]).toEqual(['Lote 1', 'Lotes 1 e 4', 'Lotes 1, 3 e 5']);
  });
});

describe('embaralhar — a ordem do sorteio é uniforme', () => {
  it('com um sorteador fixo, o resultado é previsível (Fisher–Yates)', () => {
    // aleatorio(n) = 0 sempre: troca cada posição com a primeira.
    expect(embaralhar(['a', 'b', 'c', 'd'], () => 0)).toEqual(['b', 'c', 'd', 'a']);
    expect(embaralhar(['a', 'b', 'c'], (n) => n - 1)).toEqual(['a', 'b', 'c']);
  });

  it('não altera a lista original e não perde ninguém', () => {
    const original = ['a', 'b', 'c', 'd', 'e'];
    const r = embaralhar(original);
    expect(original).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect([...r].sort()).toEqual(original);
  });

  it('as 6 ordens de 3 inscritos saem com a mesma frequência (o antigo sort aleatório não saía)', () => {
    const contagem = new Map<string, number>();
    const N = 30_000;
    for (let i = 0; i < N; i++) {
      const k = embaralhar(['a', 'b', 'c']).join('');
      contagem.set(k, (contagem.get(k) ?? 0) + 1);
    }
    expect(contagem.size).toBe(6);
    for (const v of contagem.values()) {
      expect(v).toBeGreaterThan(N / 6 * 0.9);
      expect(v).toBeLessThan(N / 6 * 1.1);
    }
  });
});

describe('textos da configuração', () => {
  it('destaques: um por linha, sem marcador nem linha vazia', () => {
    expect(destaquesDoTexto('• A 200 m da praia\n\n - Dá para ir a pé  \r\n')).toEqual(['A 200 m da praia', 'Dá para ir a pé']);
    expect(destaquesDoTexto(null)).toEqual([]);
  });

  it('o link do mapa só aceita http(s) — vira href na página pública', () => {
    expect(urlDeMapaValida('https://maps.app.goo.gl/qmtzkZSe9rb9ZmP78')).toBe(true);
    expect(urlDeMapaValida('javascript:alert(1)')).toBe(false);
    expect(urlDeMapaValida('maps.google.com')).toBe(false);
  });

  it('o link público: minúsculas, números e hífen; "previa" é da diretoria', () => {
    expect(slugValido('janeiro-2027')).toBe(true);
    expect(slugValido('Janeiro 2027')).toBe(false);
    expect(slugValido('janeiro--2027')).toBe(false);
    expect(slugValido('previa')).toBe(false);
    expect(slugValido('ab')).toBe(false);
  });

  it('o ano é o do primeiro check-in NO FUSO DE TERESINA', () => {
    // 31/12 às 23h em Teresina já é 01/01 em UTC.
    expect(anoDaTemporada([{ dataInicio: d('2026-12-31T23:00:00-03:00') }])).toBe(2026);
    expect(anoDaTemporada([{ dataInicio: d('2027-07-10T14:00:00-03:00') }, { dataInicio: d('2027-01-08T14:00:00-03:00') }])).toBe(2027);
  });

  it('as mensagens dizem o período em horário de Teresina', () => {
    expect(momentoCurto(d('2026-07-10T13:00:00.000Z'))).toBe('sex 10/07 10h');
    expect(momentoCurto(d('2026-07-12T17:30:00.000Z'))).toBe('dom 12/07 14h30');
  });
});

describe('errosDosPeriodos', () => {
  const p = (ini: string, fim: string): PeriodoPedido => ({ dataInicio: d(ini), dataFim: d(fim) });

  it('o desenho de julho (sai 12h, entra 14h no mesmo dia) é válido', () => {
    expect(errosDosPeriodos([
      p('2026-07-10T10:00:00-03:00', '2026-07-12T12:00:00-03:00'),
      p('2026-07-12T14:00:00-03:00', '2026-07-14T12:00:00-03:00'),
    ])).toEqual([]);
  });

  it('check-out no mesmo minuto do próximo check-in também vale', () => {
    expect(errosDosPeriodos([
      p('2027-01-08T14:00:00-03:00', '2027-01-10T12:00:00-03:00'),
      p('2027-01-10T12:00:00-03:00', '2027-01-12T12:00:00-03:00'),
    ])).toEqual([]);
  });

  it('período que começa antes do anterior terminar é recusado — e diz qual', () => {
    const erros = errosDosPeriodos([
      p('2027-01-08T14:00:00-03:00', '2027-01-10T12:00:00-03:00'),
      p('2027-01-09T14:00:00-03:00', '2027-01-11T12:00:00-03:00'),
    ]);
    expect(erros).toHaveLength(1);
    expect(erros[0]).toContain('sáb 09/01 14h');
  });

  it('fim antes do início, mais de 31 dias e lista vazia são recusados', () => {
    expect(errosDosPeriodos([p('2027-01-10T14:00:00-03:00', '2027-01-08T12:00:00-03:00')])[0]).toContain('termina antes de começar');
    expect(errosDosPeriodos([p('2027-01-01T14:00:00-03:00', '2027-02-15T12:00:00-03:00')])[0]).toContain('31 dias');
    expect(errosDosPeriodos([])).toEqual(['Informe ao menos um lote.']);
  });
});

describe('planejarEstrutura — acrescentar sempre, nunca perder o que tem reserva', () => {
  const lotesJulho = [
    ['2026-07-10T10:00:00-03:00', '2026-07-12T12:00:00-03:00', 6],
    ['2026-07-12T14:00:00-03:00', '2026-07-14T12:00:00-03:00', 4],
    ['2026-07-14T14:00:00-03:00', '2026-07-16T12:00:00-03:00', 3],
    ['2026-07-16T14:00:00-03:00', '2026-07-18T12:00:00-03:00', 5],
    ['2026-07-18T14:00:00-03:00', '2026-07-20T12:00:00-03:00', 6],
  ] as const;
  // A produção em 23/12/2026: 24 reservas em 5 lotes, todas as acomodações usadas.
  const julho: EstruturaAtual = {
    lotes: lotesJulho.map(([ini, fim, n], i) => ({ id: `L${i + 1}`, numero: i + 1, dataInicio: d(ini), dataFim: d(fim), historico: n })),
    unidades: JULHO.map((u) => atualDe(u, 4)),
    filaDoSorteio: 9,
  };
  const periodosJulho = julho.lotes.map((l) => ({ id: l.id, dataInicio: l.dataInicio, dataFim: l.dataFim }));

  it('salvar julho sem mexer na estrutura: nenhuma mudança', () => {
    const r = planejarEstrutura(julho, { periodos: periodosJulho, unidades: JULHO });
    expect(r.erros).toEqual([]);
    expect(r.plano).toMatchObject({
      lotesRemover: [], lotesAtualizar: [], lotesCriar: [], unidadesRemover: [], unidadesAtualizar: [], unidadesCriar: [],
    });
  });

  it('mudar a data de um período de julho: recusado, dizendo qual', () => {
    // Check-in uma hora mais tarde: não encosta em ninguém — só a trava recusa.
    const periodos = periodosJulho.map((p, i) => (i === 1 ? { ...p, dataInicio: d('2026-07-12T15:00:00-03:00') } : p));
    const r = planejarEstrutura(julho, { periodos, unidades: JULHO });
    expect(r.plano).toBeNull();
    expect(r.erros[0]).toContain('O lote 2 (dom 12/07 14h → ter 14/07 12h) já tem reservas');
  });

  it('apagar um período de julho: recusado (apagar o lote apagaria as reservas em cascata)', () => {
    const r = planejarEstrutura(julho, { periodos: periodosJulho.slice(1), unidades: JULHO });
    expect(r.plano).toBeNull();
    expect(r.erros[0]).toContain('não pode ser apagado');
  });

  it('trocar o tipo ou apagar uma acomodação com reserva: recusado', () => {
    const trocada = JULHO.map((u) => (u.numero === 4 ? { ...u, climatizacao: 'AR_CONDICIONADO' as const } : u));
    // As mensagens dizem o NOME que está no comprovante.
    expect(planejarEstrutura(julho, { periodos: periodosJulho, unidades: trocada }).erros[0]).toBe(
      'Quarto 4 já tem reservas registradas: o tipo dele fica como está.',
    );
    expect(planejarEstrutura(julho, { periodos: periodosJulho, unidades: JULHO.slice(0, 5) }).erros[0]).toBe(
      'Quarto 6 já tem reservas registradas e não pode sair da temporada.',
    );
  });

  it('ACRESCENTAR a julho é permitido: período novo vira o 6, acomodação nova entra em todos', () => {
    const novoPeriodo = { dataInicio: d('2026-07-20T14:00:00-03:00'), dataFim: d('2026-07-22T12:00:00-03:00') };
    const nova: UnidadePedida = { numero: 7, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' };
    const r = planejarEstrutura(julho, { periodos: [...periodosJulho, novoPeriodo], unidades: [...JULHO, nova] });
    expect(r.erros).toEqual([]);
    expect(r.plano!.lotesCriar).toHaveLength(1);
    expect(r.plano!.unidadesCriar).toEqual([nova]);
    // Os números que já saíram em comprovante ficam; o novo entra depois.
    expect(r.plano!.numeracao).toEqual([
      ...julho.lotes.map((l) => ({ ref: { id: l.id }, numero: l.numero })),
      { ref: { novo: 0 }, numero: 6 },
    ]);
  });

  it('temporada NOVA: tudo criado e numerado em ordem de data, mesmo vindo fora de ordem', () => {
    const vazio: EstruturaAtual = { lotes: [], unidades: [], filaDoSorteio: 0 };
    const r = planejarEstrutura(vazio, {
      periodos: [
        { dataInicio: d('2027-01-10T14:00:00-03:00'), dataFim: d('2027-01-12T12:00:00-03:00') },
        { dataInicio: d('2027-01-08T14:00:00-03:00'), dataFim: d('2027-01-10T12:00:00-03:00') },
      ],
      unidades: JULHO,
    });
    expect(r.erros).toEqual([]);
    expect(r.plano!.lotesCriar).toHaveLength(2);
    expect(r.plano!.unidadesCriar).toHaveLength(6);
    expect(r.plano!.numeracao).toEqual([
      { ref: { novo: 1 }, numero: 1 },
      { ref: { novo: 0 }, numero: 2 },
    ]);
  });

  it('rascunho (nada reservado): muda datas, apaga período, troca tipo e renumera em ordem', () => {
    const rascunho: EstruturaAtual = {
      lotes: [
        { id: 'A', numero: 1, dataInicio: d('2027-01-08T14:00:00-03:00'), dataFim: d('2027-01-10T12:00:00-03:00'), historico: 0 },
        { id: 'B', numero: 2, dataInicio: d('2027-01-10T14:00:00-03:00'), dataFim: d('2027-01-12T12:00:00-03:00'), historico: 0 },
      ],
      unidades: JULHO.map((u) => atualDe(u, 0)),
      filaDoSorteio: 0,
    };
    const r = planejarEstrutura(rascunho, {
      periodos: [
        { id: 'B', dataInicio: d('2027-01-03T14:00:00-03:00'), dataFim: d('2027-01-05T12:00:00-03:00') },
        { dataInicio: d('2027-01-05T14:00:00-03:00'), dataFim: d('2027-01-07T12:00:00-03:00') },
      ],
      unidades: [
        ...JULHO.slice(0, 4),
        { numero: 5, climatizacao: 'AR_CONDICIONADO', modoReserva: 'SORTEIO_OU_MANUAL' },
      ],
    });
    expect(r.erros).toEqual([]);
    expect(r.plano!.lotesRemover).toEqual(['A']);
    expect(r.plano!.lotesAtualizar).toHaveLength(1);
    expect(r.plano!.unidadesRemover).toEqual([6]);
    expect(r.plano!.unidadesAtualizar).toEqual([{ numero: 5, climatizacao: 'AR_CONDICIONADO', modoReserva: 'SORTEIO_OU_MANUAL' }]);
    expect(r.plano!.numeracao).toEqual([
      { ref: { id: 'B' }, numero: 1 },
      { ref: { novo: 0 }, numero: 2 },
    ]);
  });

  it('com gente na fila do sorteio, a vaga de sorteio não some nem vira direta', () => {
    const comFila: EstruturaAtual = {
      lotes: [{ id: 'A', numero: 1, dataInicio: d('2027-01-08T14:00:00-03:00'), dataFim: d('2027-01-10T12:00:00-03:00'), historico: 3 }],
      unidades: JULHO.map((u) => atualDe(u, 0)),
      filaDoSorteio: 3,
    };
    const periodos = [{ id: 'A', dataInicio: comFila.lotes[0].dataInicio, dataFim: comFila.lotes[0].dataFim }];
    expect(planejarEstrutura(comFila, { periodos, unidades: JULHO.slice(0, 5) }).erros[0]).toContain('fila do sorteio');
    const virouDireta = JULHO.map((u) => (u.numero === 6 ? { ...u, modoReserva: 'RESERVA_DIRETA' as const } : u));
    expect(planejarEstrutura(comFila, { periodos, unidades: virouDireta }).erros[0]).toContain('continua de sorteio');
  });

  it('período de outra temporada (id desconhecido) é recusado', () => {
    const r = planejarEstrutura(julho, {
      periodos: [...periodosJulho, { id: 'INTRUSO', dataInicio: d('2026-08-01T14:00:00-03:00'), dataFim: d('2026-08-03T12:00:00-03:00') }],
      unidades: JULHO,
    });
    expect(r.erros[0]).toContain('não pertence a esta temporada');
  });
});

describe('lote só de sorteio — "de segunda a sexta é direto, no fim de semana é sorteio" (24/12/2026)', () => {
  // Janeiro de 2027 como a diretoria descreveu: o 1º lote entra na sexta
  // (22/01) — sorteio; o de domingo também; os do meio da semana, diretos.
  const CHALES: UnidadePedida[] = [1, 2, 3, 4].map((n) => ({ numero: n, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' }));
  const sex = { dataInicio: d('2027-01-22T14:00:00-03:00'), dataFim: d('2027-01-24T12:00:00-03:00') };
  const dom = { dataInicio: d('2027-01-24T14:00:00-03:00'), dataFim: d('2027-01-26T12:00:00-03:00') };
  const ter = { dataInicio: d('2027-01-26T14:00:00-03:00'), dataFim: d('2027-01-28T12:00:00-03:00') };

  it('no lote de sorteio toda acomodação é sorteada; nos outros, cada uma tem o seu jeito', () => {
    expect(modoNoLote(true, 'RESERVA_DIRETA')).toBe('SORTEIO_OU_MANUAL');
    expect(modoNoLote(true, 'SORTEIO_OU_MANUAL')).toBe('SORTEIO_OU_MANUAL');
    expect(modoNoLote(false, 'RESERVA_DIRETA')).toBe('RESERVA_DIRETA');
    expect(modoNoLote(false, 'SORTEIO_OU_MANUAL')).toBe('SORTEIO_OU_MANUAL');
  });

  it('o lote de sorteio abre a fila desde o primeiro minuto (não há direta para esgotar)', () => {
    const quartos = CHALES.map((u) => ({ id: `q${u.numero}`, modoReserva: modoNoLote(true, u.modoReserva) }));
    expect(estadoDoLote(quartos, new Set())).toMatchObject({
      diretasTotal: 0, sorteioTotal: 4, sorteioLivres: 4, sorteioHabilitado: true, esgotado: false,
    });
  });

  it('temporada nova: cada lote nasce com o jeito marcado na tela; sem marca, o de sempre', () => {
    const vazio: EstruturaAtual = { lotes: [], unidades: [], filaDoSorteio: 0 };
    const r = planejarEstrutura(vazio, {
      periodos: [{ ...sex, sorteio: true }, { ...dom, sorteio: true }, { ...ter, sorteio: false }, { ...ter, dataInicio: d('2027-01-28T14:00:00-03:00'), dataFim: d('2027-01-30T12:00:00-03:00') }],
      unidades: CHALES,
    });
    expect(r.erros).toEqual([]);
    expect(r.plano!.lotesCriar.map((l) => l.sorteio)).toEqual([true, true, false, false]);
    expect(r.plano!.lotesRemodelar).toEqual([]);
  });

  const rascunho = (historico: number[], sorteio: boolean[]): EstruturaAtual => ({
    lotes: [sex, dom].map((p, i) => ({ id: `L${i + 1}`, numero: i + 1, ...p, historico: historico[i], sorteio: sorteio[i] })),
    unidades: CHALES.map((u) => atualDe(u, 0)),
    filaDoSorteio: 0,
  });

  it('sem ninguém no lote, ele troca de jeito à vontade — e as acomodações dele se refazem', () => {
    const atual = rascunho([0, 0], [false, true]);
    const r = planejarEstrutura(atual, {
      periodos: [{ id: 'L1', ...sex, sorteio: true }, { id: 'L2', ...dom, sorteio: false }],
      unidades: CHALES,
    });
    expect(r.erros).toEqual([]);
    expect(r.plano!.lotesAtualizar).toEqual([
      { id: 'L1', ...sex, sorteio: true },
      { id: 'L2', ...dom, sorteio: false },
    ]);
    expect(r.plano!.lotesRemodelar).toEqual(['L1', 'L2']);
  });

  it('sem `sorteio` no pedido (a tela anterior), o lote fica como está — nada se refaz', () => {
    const atual = rascunho([0, 0], [true, false]);
    const r = planejarEstrutura(atual, { periodos: [{ id: 'L1', ...sex }, { id: 'L2', ...dom }], unidades: CHALES });
    expect(r.erros).toEqual([]);
    expect(r.plano!.lotesAtualizar).toEqual([]);
    expect(r.plano!.lotesRemodelar).toEqual([]);
  });

  it('mudar a data de um lote de sorteio mantém o sorteio', () => {
    const atual = rascunho([0, 0], [true, false]);
    const novaSex = { dataInicio: d('2027-01-22T15:00:00-03:00'), dataFim: sex.dataFim };
    const r = planejarEstrutura(atual, { periodos: [{ id: 'L1', ...novaSex }, { id: 'L2', ...dom }], unidades: CHALES });
    expect(r.plano!.lotesAtualizar).toEqual([{ id: 'L1', ...novaSex, sorteio: true }]);
    expect(r.plano!.lotesRemodelar).toEqual([]);
  });

  it('lote com inscritos não deixa de ser sorteio; lote com reserva direta não vira sorteio', () => {
    const atual = rascunho([5, 2], [true, false]);
    const r = planejarEstrutura(atual, {
      periodos: [{ id: 'L1', ...sex, sorteio: false }, { id: 'L2', ...dom, sorteio: true }],
      unidades: CHALES,
    });
    expect(r.plano).toBeNull();
    expect(r.erros).toEqual([
      'O lote 1 (sex 22/01 14h → dom 24/01 12h) já tem inscritos no sorteio: continua só de sorteio.',
      'O lote 2 (dom 24/01 14h → ter 26/01 12h) já tem reservas registradas: continua com reserva direta.',
    ]);
  });

  it('com gente num lote de sorteio, nenhuma acomodação sai: todas são vagas dele', () => {
    const atual = rascunho([3, 0], [true, false]);
    const r = planejarEstrutura(atual, {
      periodos: [{ id: 'L1', ...sex }, { id: 'L2', ...dom }],
      unidades: CHALES.slice(0, 3),
    });
    expect(r.plano).toBeNull();
    expect(r.erros[0]).toBe('Quarto 4 é uma das vagas do lote 1, que é só de sorteio e já tem gente nele: fica na temporada.');
  });

  it('acrescentar acomodação com um lote de sorteio cheio de gente é permitido (mais vaga, nunca menos)', () => {
    const atual = rascunho([3, 0], [true, false]);
    const nova: UnidadePedida = { numero: 5, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA' };
    const r = planejarEstrutura(atual, { periodos: [{ id: 'L1', ...sex }, { id: 'L2', ...dom }], unidades: [...CHALES, nova] });
    expect(r.erros).toEqual([]);
    expect(r.plano!.unidadesCriar).toEqual([nova]);
  });
});

describe('o que cada acomodação é (24/12/2026)', () => {
  it('julho de 2026 (sem tipo gravado) continua sendo "Quarto 6 — Ventilador", com as camas da temporada', () => {
    expect(descricaoDaUnidade({ numero: 6, climatizacao: 'VENTILADOR' }, TEMPORADA_JULHO)).toEqual({
      tipo: 'Quarto',
      nome: 'Quarto 6',
      comodidades: ['Ventilador'],
      capacidade: null,
      camas: '2 camas de casal, 1 cama de solteiro e suportes para redes',
      detalhe: null,
    });
    // Temporada sem nome de acomodação gravado: "Quarto", como sempre.
    expect(descricaoDaUnidade({ numero: 1, climatizacao: 'AR_CONDICIONADO' }, {}).nome).toBe('Quarto 1');
  });

  it('a acomodação nova diz o que ela é — e a temporada não se mete', () => {
    const chale = { numero: 9, climatizacao: 'AR_CONDICIONADO', tipo: 'Chalé', nome: 'Chalé 2', comodidades: ['Ar-condicionado', 'TV', ' tv '], capacidade: 6, camas: '2 de casal' };
    expect(descricaoDaUnidade(chale, TEMPORADA_JULHO)).toEqual({
      tipo: 'Chalé', nome: 'Chalé 2', comodidades: ['Ar-condicionado', 'TV'], capacidade: 6, camas: '2 de casal', detalhe: null,
    });
    // Sem nome, o tipo e o número; sem camas, nada (não herda as de julho).
    expect(descricaoDaUnidade({ ...chale, nome: null, camas: null }, TEMPORADA_JULHO)).toMatchObject({ nome: 'Chalé 9', camas: null });
  });

  it('o que tem: sem vazio, sem espaço sobrando, sem repetir ("TV" = "tv")', () => {
    expect(limparComodidades(['  TV ', 'tv', '', 'Wi-Fi', 'wi fi', 'Frigobar', null])).toEqual(['TV', 'Wi-Fi', 'Frigobar']);
  });

  it('a coluna antiga do ar sai do que tem', () => {
    expect(climatizacaoDe(['TV', 'Ar-condicionado'])).toBe('AR_CONDICIONADO');
    expect(climatizacaoDe(['ar condicionado'])).toBe('AR_CONDICIONADO');
    expect(climatizacaoDe(['Ventilador', 'TV'])).toBe('VENTILADOR');
    // Sem ar e sem ventilador (um chalé arejado): a coluna antiga fica VENTILADOR.
    expect(climatizacaoDe([])).toBe('VENTILADOR');
  });

  it('a mesma opção para quem reserva: tipo, o que tem (em qualquer ordem), lotação, camas e detalhe — não o nome', () => {
    const base = { tipo: 'Chalé', comodidades: ['Ar-condicionado', 'TV'], capacidade: 6, camas: '2 de casal' };
    expect(chaveDaCategoria(base)).toBe(chaveDaCategoria({ ...base, comodidades: ['tv', 'ar condicionado'] }));
    expect(chaveDaCategoria(base)).not.toBe(chaveDaCategoria({ ...base, tipo: 'Apartamento' }));
    expect(chaveDaCategoria(base)).not.toBe(chaveDaCategoria({ ...base, comodidades: ['Ar-condicionado'] }));
    expect(chaveDaCategoria(base)).not.toBe(chaveDaCategoria({ ...base, capacidade: 4 }));
    expect(chaveDaCategoria(base)).not.toBe(chaveDaCategoria({ ...base, camas: '1 de casal' }));
    // O chalé "de frente para o mar" não é trocado por um que não é.
    expect(chaveDaCategoria(base)).not.toBe(chaveDaCategoria({ ...base, detalhe: 'De frente para o mar' }));
    expect(chaveDaCategoria({ ...base, detalhe: null })).toBe(chaveDaCategoria({ ...base, detalhe: '  ' }));
  });

  it('a chave é a MESMA da tela — o teste gêmeo está em apps/web/src/lib/colonia-temporada.spec.ts', () => {
    // A página agrupa as opções por esta chave e o servidor troca a reserva
    // por outra da mesma chave: se um lado mudar a conta, os dois testes caem.
    expect(chaveDaCategoria({ tipo: 'Chalé', comodidades: ['TV', 'Ar-condicionado'], capacidade: 6, camas: ' 2 de Casal ' }))
      .toBe('["chale",["ar condicionado","tv"],6,"2 de casal",""]');
    expect(chaveDaCategoria({ tipo: 'Quarto', comodidades: [], capacidade: null, camas: null }))
      .toBe('["quarto",[],null,"",""]');
    expect(chaveDaCategoria({ tipo: 'Chalé', comodidades: [], capacidade: null, camas: null, detalhe: ' De frente para o Mar ' }))
      .toBe('["chale",[],null,"","de frente para o mar"]');
  });

  it('o detalhe de cada uma vem do banco; julho não tem', () => {
    const chale = { numero: 3, climatizacao: 'AR_CONDICIONADO', tipo: 'Chalé', nome: 'Chalé Azul', comodidades: [], detalhe: 'Térreo, perto da piscina' };
    expect(descricaoDaUnidade(chale, {}).detalhe).toBe('Térreo, perto da piscina');
    expect(descricaoDaUnidade({ ...chale, detalhe: '' }, {}).detalhe).toBeNull();
    expect(descricaoDaUnidade({ numero: 6, climatizacao: 'VENTILADOR' }, TEMPORADA_JULHO).detalhe).toBeNull();
  });
});

describe('outraDaMesmaOpcao — quem perde a disputa fica com outra igual', () => {
  const chale = (n: number, modo = 'RESERVA_DIRETA') => ({
    id: `q${n}`, numero: n, climatizacao: 'AR_CONDICIONADO', modoReserva: modo,
    tipo: 'Chalé', nome: `Chalé ${n}`, comodidades: ['Ar-condicionado', 'TV'], capacidade: 6, camas: null,
  });
  const apto = (n: number) => ({
    id: `q${n}`, numero: n, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA',
    tipo: 'Apartamento', nome: `Apartamento ${n}`, comodidades: ['Ventilador'], capacidade: 4, camas: null,
  });
  // 3 chalés diretos, 2 apartamentos e 1 chalé IGUAL, mas de sorteio.
  const lote = [apto(4), chale(2), chale(1), chale(3), apto(5), chale(6, 'SORTEIO_OU_MANUAL')];
  const t = {};

  it('o chalé pedido acabou de ser tomado: vai o próximo chalé livre', () => {
    expect(outraDaMesmaOpcao(lote, 'q1', ocupadas(1), new Set(['q1']), t)?.id).toBe('q2');
    expect(outraDaMesmaOpcao(lote, 'q1', ocupadas(1, 2), new Set(['q1', 'q2']), t)?.id).toBe('q3');
  });

  it('os chalés diretos acabaram: nem apartamento (outra opção) nem o chalé do sorteio', () => {
    expect(outraDaMesmaOpcao(lote, 'q1', ocupadas(1, 2, 3), new Set(['q1']), t)).toBeNull();
  });

  it('julho de 2026: o quarto com ar tomado leva a outro COM AR, nunca ao de ventilador', () => {
    const julho = JULHO.map((u) => ({ ...u, id: `q${u.numero}` }));
    expect(outraDaMesmaOpcao(julho, 'q1', ocupadas(1), new Set(['q1']), TEMPORADA_JULHO)?.id).toBe('q2');
    expect(outraDaMesmaOpcao(julho, 'q3', ocupadas(1, 2, 3), new Set(['q3']), TEMPORADA_JULHO)).toBeNull();
  });
});

describe('planejarEstrutura com a tela nova (tipo, nome e o que tem)', () => {
  const lote = { id: 'L1', numero: 1, dataInicio: d('2026-07-10T10:00:00-03:00'), dataFim: d('2026-07-12T12:00:00-03:00'), historico: 6 };
  const periodos = [{ id: 'L1', dataInicio: lote.dataInicio, dataFim: lote.dataFim }];
  const julho: EstruturaAtual = { lotes: [lote], unidades: JULHO.map((u) => atualDe(u, 4)), filaDoSorteio: 0 };
  const iguais = JULHO.map((u) => comDescricao(u));

  it('a tela nova salva julho sem mexer: nenhuma mudança (a descrição resolvida é a mesma)', () => {
    const r = planejarEstrutura(julho, { periodos, unidades: iguais });
    expect(r.erros).toEqual([]);
    expect(r.plano!.unidadesAtualizar).toEqual([]);
  });

  it('com reserva, o nome e o tipo ficam — o nome está no comprovante', () => {
    const renomeada = iguais.map((u) => (u.numero === 6 ? comDescricao(u, { nome: 'Apto 6' }) : u));
    expect(planejarEstrutura(julho, { periodos, unidades: renomeada }).erros).toEqual([
      'Quarto 6 já tem reservas registradas: o tipo, o nome e o jeito de reservar ficam como estão.',
    ]);
    const virouChale = iguais.map((u) => (u.numero === 2 ? comDescricao(u, { tipo: 'Chalé' }) : u));
    expect(planejarEstrutura(julho, { periodos, unidades: virouChale }).erros[0]).toContain('Quarto 2 já tem reservas');
  });

  it('com reserva, o que tem só cresce: tirar o ventilador de quem reservou é recusado', () => {
    const semVentilador = iguais.map((u) => (u.numero === 4 ? comDescricao(u, { comodidades: ['Ar-condicionado'] }) : u));
    expect(planejarEstrutura(julho, { periodos, unidades: semVentilador }).erros).toEqual([
      'Quarto 4 já tem reservas registradas: dá para acrescentar ao que tem nele, não tirar (Ventilador).',
    ]);
  });

  it('com reserva, ACRESCENTAR a TV e corrigir camas e lotação é permitido — e grava a descrição inteira', () => {
    const comTv = iguais.map((u) =>
      u.numero <= 3 ? comDescricao(u, { comodidades: ['Ar-condicionado', 'TV'], camas: '2 de casal e 1 de solteiro', capacidade: 5 }) : u,
    );
    const r = planejarEstrutura(julho, { periodos, unidades: comTv });
    expect(r.erros).toEqual([]);
    expect(r.plano!.unidadesAtualizar.map((u) => u.numero)).toEqual([1, 2, 3]);
    expect(r.plano!.unidadesAtualizar[0].descricao).toEqual({
      tipo: 'Quarto', nome: 'Quarto 1', comodidades: ['Ar-condicionado', 'TV'], capacidade: 5, camas: '2 de casal e 1 de solteiro', detalhe: null,
    });
  });

  it('com reserva, o detalhe também se corrige (é texto, como as camas)', () => {
    const comDetalhe = iguais.map((u) => (u.numero === 1 ? comDescricao(u, { detalhe: 'O mais perto da piscina' }) : u));
    const r = planejarEstrutura(julho, { periodos, unidades: comDetalhe });
    expect(r.erros).toEqual([]);
    expect(r.plano!.unidadesAtualizar.map((u) => [u.numero, u.descricao?.detalhe])).toEqual([[1, 'O mais perto da piscina']]);
  });

  it('temporada nova com quartos, apartamentos e chalés juntos', () => {
    const vazio: EstruturaAtual = { lotes: [], unidades: [], filaDoSorteio: 0 };
    const u = (numero: number, descricao: DescricaoDaUnidade, modo: UnidadePedida['modoReserva'] = 'RESERVA_DIRETA'): UnidadePedida => ({
      numero, climatizacao: climatizacaoDe(descricao.comodidades), modoReserva: modo, descricao,
    });
    const unidades = [
      u(1, { tipo: 'Quarto', nome: 'Quarto 1', comodidades: ['Ar-condicionado'], capacidade: 3, camas: null, detalhe: null }),
      u(2, { tipo: 'Apartamento', nome: 'Apto 101', comodidades: ['Ventilador', 'Cozinha'], capacidade: 4, camas: null, detalhe: null }),
      u(3, { tipo: 'Chalé', nome: 'Chalé 1', comodidades: ['Ar-condicionado', 'TV', 'Churrasqueira'], capacidade: 6, camas: '2 de casal e 1 beliche', detalhe: null }),
      u(4, { tipo: 'Chalé', nome: 'Chalé 2', comodidades: ['Ar-condicionado', 'TV', 'Churrasqueira'], capacidade: 6, camas: '2 de casal e 1 beliche', detalhe: 'Vista para o mar' }, 'SORTEIO_OU_MANUAL'),
    ];
    const r = planejarEstrutura(vazio, { periodos: [{ dataInicio: d('2027-01-08T14:00:00-03:00'), dataFim: d('2027-01-10T12:00:00-03:00') }], unidades });
    expect(r.erros).toEqual([]);
    expect(r.plano!.unidadesCriar).toEqual(unidades);
  });

  it('dois com o mesmo nome, tipo que não existe e lotação absurda são recusados', () => {
    const q = (numero: number, mudar: Partial<DescricaoDaUnidade>): UnidadePedida => ({
      numero, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA',
      descricao: { tipo: 'Chalé', nome: `Chalé ${numero}`, comodidades: [], capacidade: null, camas: null, detalhe: null, ...mudar },
    });
    expect(errosDasUnidades([q(1, {}), q(2, { nome: ' chalé 1' })])).toEqual([
      'O nome chalé 1 aparece duas vezes nas acomodações. Cada uma precisa de um nome só dela.',
    ]);
    expect(errosDasUnidades([q(1, { tipo: 'Barraca' })])[0]).toContain('Tipo de acomodação desconhecido');
    expect(errosDasUnidades([q(1, { capacidade: 0 })])[0]).toContain('a lotação vai de 1 a 30');
    expect(errosDasUnidades([q(1, {}), q(2, {})])).toEqual([]);
  });
});

describe('o serviço não volta a depender do número da acomodação', () => {
  // Lê o CÓDIGO sem os comentários: os comentários contam a história do
  // "quarto 6" de propósito, e uma negativa casaria com a explicação.
  const semComentarios = (arquivo: string) =>
    readFileSync(join(__dirname, arquivo), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|\s)\/\/.*$/gm, '$1');

  it.each(['colonia.service.ts', 'colonia-temporadas.service.ts'])('%s não compara o número com 6', (arquivo) => {
    const codigo = semComentarios(arquivo);
    // Controle positivo: a regra nova está lá (o arquivo foi lido de verdade).
    expect(codigo).toMatch(/SORTEIO_OU_MANUAL/);
    expect(codigo).not.toMatch(/numero\s*(===|==|:)\s*6\b/);
  });
});

describe('o formulário da reserva (24/12/2026)', () => {
  it('nada gravado é o formulário de sempre (o de julho de 2026)', () => {
    expect(formularioDaTemporada(null)).toEqual(FORMULARIO_PADRAO);
    expect(formularioDaTemporada({})).toEqual(FORMULARIO_PADRAO);
    expect(FORMULARIO_PADRAO.campos).toEqual({
      dataNascimento: 'obrigatorio', coren: 'obrigatorio', email: 'opcional', localTrabalho: 'obrigatorio', cidade: 'obrigatorio',
    });
    expect(ehFormularioPadrao(formularioDaTemporada(null))).toBe(true);
  });

  it('a normalização é a MESMA da tela — o teste gêmeo está em apps/web/src/lib/colonia-formulario.spec.ts', () => {
    const gravado = {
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
    expect(JSON.stringify(formularioDaTemporada(gravado))).toBe(
      '{"campos":{"dataNascimento":"obrigatorio","coren":"oculto","email":"obrigatorio","localTrabalho":"obrigatorio","cidade":"obrigatorio"},'
      + '"perguntas":[{"id":"p_camisa","tipo":"escolha","rotulo":"Tamanho da camisa","ajuda":null,"obrigatoria":true,"opcoes":["P","M","G"]},'
      + '{"id":"p_pet","tipo":"sim_nao","rotulo":"Vai levar pet?","ajuda":"Só de pequeno porte.","obrigatoria":false,"opcoes":[]},'
      + '{"id":"p_n","tipo":"numero","rotulo":"Quantas pessoas vão?","ajuda":null,"obrigatoria":false,"opcoes":[]}]}',
    );
  });

  it('salvar recusa dizendo o que está errado', () => {
    expect(errosDoFormulario({ perguntas: [{ id: 'a', tipo: 'texto', rotulo: '  ' }] })).toEqual(['Toda pergunta do formulário precisa de um texto.']);
    expect(errosDoFormulario({ perguntas: [{ id: 'a', tipo: 'texto', rotulo: 'Placa' }, { id: 'b', tipo: 'texto', rotulo: 'placa ' }] }))
      .toEqual(['A pergunta "placa" aparece duas vezes no formulário.']);
    expect(errosDoFormulario({ perguntas: [{ id: 'a', tipo: 'escolha', rotulo: 'Camisa', opcoes: ['P', 'p'] }] }))
      .toEqual(['"Camisa": dê ao menos 2 opções para escolher.']);
    expect(errosDoFormulario({ perguntas: Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, tipo: 'texto', rotulo: `P${i}` })) }))
      .toEqual(['No máximo 10 perguntas no formulário.']);
    expect(errosDoFormulario({ perguntas: [{ id: 'a', tipo: 'escolha', rotulo: 'Camisa', opcoes: ['P', 'M'] }] })).toEqual([]);
    expect(errosDoFormulario(null)).toEqual([]);
  });

  describe('o checkout público pelo formulário da temporada', () => {
    const completo = {
      dataNascimento: '1990-05-20', coren: '123456-ENF', email: 'a@b.com',
      localTrabalho1: 'HUT', localTrabalho2: '', cidade: 'Teresina', estado: 'pi',
    };

    it('no padrão, faltar o que julho exigia ainda é recusado (o DTO ficou opcional, a regra não)', () => {
      const f = FORMULARIO_PADRAO;
      expect(faltaNoCheckout(f, completo)).toBeNull();
      expect(faltaNoCheckout(f, { ...completo, dataNascimento: undefined })).toBe('Informe a data de nascimento.');
      expect(faltaNoCheckout(f, { ...completo, coren: '' })).toBe('Informe o número do COREN.');
      expect(faltaNoCheckout(f, { ...completo, localTrabalho1: '  ' })).toBe('Informe o local de trabalho.');
      expect(faltaNoCheckout(f, { ...completo, estado: undefined })).toBe('Informe a cidade e a UF.');
      // O e-mail continua opcional no padrão.
      expect(faltaNoCheckout(f, { ...completo, email: undefined })).toBeNull();
    });

    it('a temporada que não pede o COREN aceita sem ele; a que exige e-mail recusa sem', () => {
      const f = formularioDaTemporada({ campos: { coren: 'oculto', email: 'obrigatorio', dataNascimento: 'opcional' } });
      expect(faltaNoCheckout(f, { ...completo, coren: undefined, dataNascimento: undefined })).toBeNull();
      expect(faltaNoCheckout(f, { ...completo, email: '' })).toBe('Informe o e-mail.');
    });

    it('o que a temporada não pergunta não é gravado, nem se vier; coluna obrigatória recebe vazio', () => {
      const f = formularioDaTemporada({ campos: { coren: 'oculto', localTrabalho: 'oculto', cidade: 'oculto', dataNascimento: 'oculto' } });
      expect(valoresDoCheckout(f, completo)).toEqual({
        dataNascimento: null, coren: null, email: 'a@b.com', localTrabalho1: '', localTrabalho2: null, cidade: '', estado: '',
      });
      // Sem formulário (a alocação da diretoria): grava o que vier, a UF em maiúscula.
      expect(valoresDoCheckout(null, completo)).toEqual({
        dataNascimento: '1990-05-20', coren: '123456-ENF', email: 'a@b.com', localTrabalho1: 'HUT', localTrabalho2: null, cidade: 'Teresina', estado: 'PI',
      });
    });
  });

  describe('as respostas às perguntas da temporada', () => {
    const f = formularioDaTemporada({
      perguntas: [
        { id: 'pessoas', tipo: 'numero', rotulo: 'Quantas pessoas vão?', obrigatoria: true },
        { id: 'pet', tipo: 'sim_nao', rotulo: 'Vai levar pet?' },
        { id: 'camisa', tipo: 'escolha', rotulo: 'Tamanho da camisa', opcoes: ['P', 'M', 'G'] },
        { id: 'obs', tipo: 'texto', rotulo: 'Alguma necessidade especial?' },
      ],
    });

    it('grava com o texto da pergunta do dia, a opção como está escrita e o sim/não por extenso', () => {
      expect(respostasDoCheckout(f, { pessoas: '04', pet: false, camisa: ' g ', obs: '  Cadeira de rodas ', intrusa: 'x' })).toEqual({
        erro: null,
        respostas: [
          { id: 'pessoas', pergunta: 'Quantas pessoas vão?', resposta: '4' },
          { id: 'pet', pergunta: 'Vai levar pet?', resposta: 'Não' },
          { id: 'camisa', pergunta: 'Tamanho da camisa', resposta: 'G' },
          { id: 'obs', pergunta: 'Alguma necessidade especial?', resposta: 'Cadeira de rodas' },
        ],
      });
    });

    it('opcional em branco não entra; obrigatória em branco é recusada', () => {
      expect(respostasDoCheckout(f, { pessoas: 2 })).toEqual({ erro: null, respostas: [{ id: 'pessoas', pergunta: 'Quantas pessoas vão?', resposta: '2' }] });
      expect(respostasDoCheckout(f, { pet: true })).toEqual({ respostas: null, erro: 'Responda: Quantas pessoas vão?' });
      expect(respostasDoCheckout(f, undefined).erro).toBe('Responda: Quantas pessoas vão?');
    });

    it('o que não cabe na pergunta é recusado com a pergunta no texto', () => {
      expect(respostasDoCheckout(f, { pessoas: 'quatro' }).erro).toBe('"Quantas pessoas vão?": informe um número de 0 a 999.');
      expect(respostasDoCheckout(f, { pessoas: 2, camisa: 'XG' }).erro).toBe('"Tamanho da camisa": escolha uma das opções.');
      expect(respostasDoCheckout(f, { pessoas: 2, pet: 'talvez' }).erro).toBe('Responda "Vai levar pet?" com sim ou não.');
      expect(respostasDoCheckout(f, { pessoas: 2, obs: 'x'.repeat(501) }).erro).toBe('"Alguma necessidade especial?": no máximo 500 letras.');
    });

    it('sem perguntas, nada a gravar', () => {
      expect(respostasDoCheckout(FORMULARIO_PADRAO, { qualquer: 'coisa' })).toEqual({ erro: null, respostas: [] });
    });

    it('a planilha: uma coluna por pergunta de hoje e, depois, as de respostas antigas', () => {
      const antigas = respostasGravadas([{ id: 'velha', pergunta: 'Pergunta removida', resposta: 'Sim' }, { lixo: true }, null]);
      expect(antigas).toEqual([{ id: 'velha', pergunta: 'Pergunta removida', resposta: 'Sim' }]);
      expect(colunasDasPerguntas(f, [antigas, []]).map((c) => c.titulo)).toEqual([
        'Quantas pessoas vão?', 'Vai levar pet?', 'Tamanho da camisa', 'Alguma necessidade especial?', 'Pergunta removida',
      ]);
    });
  });
});

describe('as reservas que nascem de uma inscrição levam as respostas junto', () => {
  // Quatro caminhos criam reserva; os dois que nascem de inscrição no sorteio
  // (o sorteio e a promoção do suplente) precisam copiar as respostas — sem
  // isto, quem respondeu "vai com 4 pessoas" na fila chega à reserva sem nada.
  const codigo = readFileSync(join(__dirname, 'colonia.service.ts'), 'utf8');

  it('toda criação de reserva ou inscrição trata as respostas', () => {
    const criacoes = codigo.match(/tx\.colonia(Reserva|SorteioInscricao)\.create\(/g) ?? [];
    // Controle: são os 5 de hoje (direta, alocação, suplente, sorteio, inscrição).
    expect(criacoes).toHaveLength(5);
    const respostas = codigo.match(/this\.colunaDasRespostas\(/g) ?? [];
    // A alocação da diretoria não passa pelo formulário público: as outras 4 tratam.
    expect(respostas).toHaveLength(4);
  });
});

describe('quem ganha uma vaga sai das outras filas (24/12/2026)', () => {
  // "O usuário pode participar dos dois sorteios, mas se ganhar em um,
  // automaticamente é apagado." Quatro caminhos dão vaga — a reserva direta,
  // a alocação da diretoria, o sorteio e a promoção do suplente — e TODOS
  // precisam tirar a pessoa das outras filas. Um caminho esquecido deixa
  // alguém com vaga numa fila; o sorteio seguinte a escolheria (e o índice
  // de uma vaga por pessoa derrubaria o sorteio inteiro).
  const codigo = readFileSync(join(__dirname, 'colonia.service.ts'), 'utf8').replace(/\r\n/g, '\n');
  const inicioDeMetodo = /\n  (?:private |async |private async )+\w+\(|\n  \w+\(/g;
  const metodoEm = (pos: number) => {
    const inicios = [...codigo.matchAll(inicioDeMetodo)].map((m) => m.index!);
    const ini = Math.max(...inicios.filter((i) => i < pos));
    const fim = Math.min(...inicios.filter((i) => i > pos), codigo.length);
    return { nome: codigo.slice(ini, fim).match(/(\w+)\(/)![1], corpo: codigo.slice(ini, fim) };
  };

  it('todo método que cria reserva também chama sairDasFilas', () => {
    const criacoes = [...codigo.matchAll(/tx\.coloniaReserva\.create\(/g)].map((m) => metodoEm(m.index!));
    // Controle: os quatro caminhos de hoje.
    expect(criacoes.map((m) => m.nome).sort()).toEqual(
      ['alocacaoManual', 'promoverProximoSuplente', 'realizarSorteio', 'reservarAcomodacao'],
    );
    for (const m of criacoes) expect({ metodo: m.nome, sai: m.corpo.includes('this.sairDasFilas(') }).toEqual({ metodo: m.nome, sai: true });
  });

  it('a fila trava o CPF por LOTE, não por temporada: ninguém mais barra a segunda inscrição pela temporada', () => {
    expect(codigo).not.toMatch(/garantirCpfLivre/);
    const entrar = metodoEm(codigo.indexOf('async entrarNoSorteio('));
    expect(entrar.nome).toBe('entrarNoSorteio');
    expect(entrar.corpo).toContain('f.loteId === dto.loteId');
  });
});

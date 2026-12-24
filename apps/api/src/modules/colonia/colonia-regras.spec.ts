import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EstruturaAtual,
  PeriodoPedido,
  UnidadePedida,
  anoDaTemporada,
  destaquesDoTexto,
  embaralhar,
  errosDosPeriodos,
  estadoDoLote,
  momentoCurto,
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
    unidades: JULHO.map((u) => ({ ...u, historico: 4 })),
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
    expect(planejarEstrutura(julho, { periodos: periodosJulho, unidades: trocada }).erros[0]).toContain('acomodação 4');
    expect(planejarEstrutura(julho, { periodos: periodosJulho, unidades: JULHO.slice(0, 5) }).erros[0]).toContain('acomodação 6');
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
      unidades: JULHO.map((u) => ({ ...u, historico: 0 })),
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
      unidades: JULHO.map((u) => ({ ...u, historico: 0 })),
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

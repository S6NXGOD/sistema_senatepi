import {
  DESENHO_JULHO,
  gerarPeriodos,
  intervaloDaTemporada,
  isoTeresina,
  momentoCurto,
  noitesEntre,
  nomeDaAcomodacao,
  nomeSugerido,
  partesTeresina,
  problemasDosPeriodos,
  regraDaAnterior,
  renumerar,
  resumoDasUnidades,
  rotuloDoPeriodo,
  slugDoNome,
  slugValido,
  somarDias,
  tituloDoSorteio,
  vagasDeSorteio,
} from './colonia-temporada';

/**
 * A temporada nova começa do que valeu na anterior. Os dados de julho de 2026
 * abaixo são os da produção (horários como a API devolve, em UTC).
 */
const JULHO_2026 = [
  { dataInicio: '2026-07-10T13:00:00.000Z', dataFim: '2026-07-12T15:00:00.000Z' },
  { dataInicio: '2026-07-12T17:00:00.000Z', dataFim: '2026-07-14T15:00:00.000Z' },
  { dataInicio: '2026-07-14T17:00:00.000Z', dataFim: '2026-07-16T15:00:00.000Z' },
  { dataInicio: '2026-07-16T17:00:00.000Z', dataFim: '2026-07-18T15:00:00.000Z' },
  { dataInicio: '2026-07-18T17:00:00.000Z', dataFim: '2026-07-20T15:00:00.000Z' },
];

describe('datas sempre no relógio de Teresina', () => {
  it('o input vira ISO com -03:00 e volta igual', () => {
    expect(isoTeresina('2027-01-08', '14:00')).toBe('2027-01-08T14:00:00-03:00');
    expect(partesTeresina('2026-07-10T13:00:00.000Z')).toEqual({ data: '2026-07-10', hora: '10:00' });
    // 23h de 31/12 em Teresina ainda é 31/12, mesmo sendo 02h de 01/01 em UTC.
    expect(partesTeresina('2027-01-01T02:00:00.000Z')).toEqual({ data: '2026-12-31', hora: '23:00' });
  });

  it('somar dias atravessa mês e ano', () => {
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('noites são dias de calendário: entra 10/07 10h, sai 12/07 12h = 2 noites', () => {
    expect(noitesEntre(JULHO_2026[0].dataInicio, JULHO_2026[0].dataFim)).toBe(2);
  });
});

describe('a nova temporada começa da regra da anterior', () => {
  it('julho de 2026: 5 períodos, 2 noites, entra 14h, sai 12h (o 1º às 10h é exceção)', () => {
    expect(regraDaAnterior(JULHO_2026)).toEqual({ quantidade: 5, noites: 2, horaCheckin: '14:00', horaCheckout: '12:00' });
  });

  it('a mesma regra a partir de 10/07/2026 refaz os períodos 2 a 5 de julho, minuto a minuto', () => {
    const gerados = gerarPeriodos({ primeiroCheckin: '2026-07-10', quantidade: 5, noites: 2, horaCheckin: '14:00', horaCheckout: '12:00' });
    expect(gerados).toHaveLength(5);
    gerados.slice(1).forEach((p, i) => {
      expect(Date.parse(p.dataInicio)).toBe(Date.parse(JULHO_2026[i + 1].dataInicio));
      expect(Date.parse(p.dataFim)).toBe(Date.parse(JULHO_2026[i + 1].dataFim));
    });
  });

  it('sem a primeira data não há o que gerar', () => {
    expect(gerarPeriodos({ primeiroCheckin: '', quantidade: 5, noites: 2, horaCheckin: '14:00', horaCheckout: '12:00' })).toEqual([]);
  });

  it('temporada sem períodos (rascunho vazio) cai no padrão de julho', () => {
    expect(regraDaAnterior([])).toEqual({ quantidade: 5, noites: 2, horaCheckin: '14:00', horaCheckout: '12:00' });
  });
});

describe('problemas ao lado de cada período', () => {
  it('julho não tem problema nenhum', () => {
    expect(problemasDosPeriodos(JULHO_2026).size).toBe(0);
  });

  it('check-out antes do check-in e sobreposição apontam o período certo', () => {
    const r = problemasDosPeriodos([
      { dataInicio: isoTeresina('2027-01-08', '14:00'), dataFim: isoTeresina('2027-01-10', '12:00') },
      { dataInicio: isoTeresina('2027-01-09', '14:00'), dataFim: isoTeresina('2027-01-11', '12:00') },
      { dataInicio: isoTeresina('2027-01-15', '14:00'), dataFim: isoTeresina('2027-01-14', '12:00') },
    ]);
    expect(r.get(0)).toBeUndefined();
    expect(r.get(1)).toBe('Começa antes do lote anterior terminar.');
    expect(r.get(2)).toBe('O check-out está antes do check-in.');
  });
});

describe('nome e link', () => {
  it('segue o padrão de "Colônia de Julho 2026" / "julho-2026"', () => {
    expect(nomeSugerido('2027-01-08')).toBe('Colônia de Janeiro 2027');
    expect(slugDoNome('Colônia de Julho 2026')).toBe('julho-2026');
    expect(slugDoNome('Colônia de Março 2027')).toBe('marco-2027');
    expect(slugDoNome('Férias na Praia — 2027!')).toBe('ferias-na-praia-2027');
  });

  it('o link gerado sempre passa na mesma regra do servidor', () => {
    for (const n of ['Colônia de Janeiro 2027', 'Colônia de Férias do SENATEPI 2027', 'Chalés de Julho'])
      expect(slugValido(slugDoNome(n))).toBe(true);
    expect(slugValido('previa')).toBe(false);
  });
});

describe('acomodações', () => {
  it('rascunho: renumera em sequência', () => {
    const r = renumerar([DESENHO_JULHO[0], DESENHO_JULHO[3], DESENHO_JULHO[5]]);
    expect(r.map((u) => u.numero)).toEqual([1, 2, 3]);
  });

  it('com reserva: os números ficam e a nova entra depois do maior', () => {
    const r = renumerar([
      { ...DESENHO_JULHO[0], travada: true },
      { ...DESENHO_JULHO[5], travada: true },
      { numero: 0, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' },
    ]);
    expect(r.map((u) => u.numero)).toEqual([1, 6, 7]);
  });

  it('o resumo diz o desenho em uma frase', () => {
    expect(resumoDasUnidades(DESENHO_JULHO, 'Quarto'))
      .toBe('6 quartos em cada lote: 3 com ar e 2 com ventilador para reserva direta, e 1 por sorteio.');
    expect(resumoDasUnidades(DESENHO_JULHO.slice(0, 3), 'Chalé'))
      .toBe('3 chalés em cada lote: 3 com ar para reserva direta.');
  });

  it('o título do sorteio: julho continua "Quarto 6 (Ventilador)"; várias vagas dizem quantas', () => {
    expect(tituloDoSorteio(vagasDeSorteio(DESENHO_JULHO), 'Quarto')).toBe('Sorteio do Quarto 6 (Ventilador)');
    const duas = [...DESENHO_JULHO, { numero: 7, climatizacao: 'AR_CONDICIONADO' as const, modoReserva: 'SORTEIO_OU_MANUAL' as const }];
    expect(tituloDoSorteio(vagasDeSorteio(duas), 'Chalé')).toBe('Sorteio de 2 chalés');
    expect(tituloDoSorteio(vagasDeSorteio(DESENHO_JULHO.slice(0, 5)), 'Chalé')).toBeNull();
    expect(nomeDaAcomodacao('Chalé', 3)).toBe('Chalé 3');
    expect(nomeDaAcomodacao(undefined, 6)).toBe('Quarto 6');
  });
});

describe('o nome de cada lote no formulário bate com o do painel', () => {
  it('rascunho (nada reservado): vale a posição — o servidor renumera pela data', () => {
    expect(rotuloDoPeriodo({ id: 'a', numero: 4, ...JULHO_2026[0] }, 0, false)).toBe('Lote 1');
    expect(rotuloDoPeriodo({ ...JULHO_2026[1] }, 1, false)).toBe('Lote 2');
  });

  it('com reserva: o existente mostra o SEU número, mesmo fora de posição; o novo não promete número', () => {
    // Julho com o período 3 tirado: o 4 continua "Período 4", como no comprovante.
    expect(rotuloDoPeriodo({ id: 'l4', numero: 4, ...JULHO_2026[3], travado: true }, 2, true)).toBe('Lote 4');
    expect(rotuloDoPeriodo({ ...JULHO_2026[4] }, 4, true)).toBe('Lote novo');
  });
});

describe('exibição', () => {
  it('momento curto e intervalo da temporada no fuso de Teresina', () => {
    expect(momentoCurto('2026-07-10T13:00:00.000Z')).toBe('sex, 10/07 · 10h');
    expect(intervaloDaTemporada(JULHO_2026[0].dataInicio, JULHO_2026[4].dataFim)).toBe('10/07 a 20/07/2026');
    expect(intervaloDaTemporada(null, null)).toBeNull();
  });
});

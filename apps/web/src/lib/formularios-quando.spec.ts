import {
  arquivoDeAgenda, dataCurta, diaEHora, haQuanto, horaPorExtenso, instanteDe, linkDoGoogleAgenda, prazoPorExtenso, quandoDoFormulario,
} from './formularios-quando';

const FESTA = '2027-01-15T20:00:00-03:00';

describe('quando é', () => {
  it('a festa de 15 de janeiro, às 20h', () => {
    expect(quandoDoFormulario(FESTA)).toEqual({ data: 'Sexta-feira, 15 de janeiro de 2027', hora: 'A partir das 20h' });
    // O que a API devolve é o mesmo instante, em UTC — já dia 15, 23h.
    expect(quandoDoFormulario('2027-01-15T23:00:00.000Z')).toEqual(quandoDoFormulario(FESTA));
  });

  it('com término: no mesmo dia, ou de madrugada', () => {
    expect(quandoDoFormulario(FESTA, '2027-01-16T02:00:00-03:00')).toEqual({ data: 'Sexta-feira, 15 de janeiro de 2027', hora: 'Das 20h às 2h' });
    expect(quandoDoFormulario('2027-03-02T08:30:00-03:00', '2027-03-02T13:00:00-03:00')?.hora).toBe('Das 8h30 às 13h');
    expect(quandoDoFormulario('2027-03-02T13:00:00-03:00', '2027-03-03T01:00:00-03:00')?.hora).toBe('Das 13h à 1h');
  });

  it('vários dias, no mesmo mês, em dois meses e na virada do ano', () => {
    const data = (a: string, b: string) => quandoDoFormulario(`${a}T08:00:00-03:00`, `${b}T18:00:00-03:00`)?.data;
    expect(data('2027-01-15', '2027-01-17')).toBe('De 15 a 17 de janeiro de 2027');
    expect(data('2027-03-01', '2027-03-03')).toBe('De 1º a 3 de março de 2027');
    expect(data('2027-01-30', '2027-02-02')).toBe('De 30 de janeiro a 2 de fevereiro de 2027');
    expect(data('2026-12-30', '2027-01-02')).toBe('De 30 de dezembro de 2026 a 2 de janeiro de 2027');
    expect(quandoDoFormulario('2027-01-15T08:00:00-03:00', '2027-01-17T12:00:00-03:00')?.hora).toBe('Começa às 8h e termina às 12h');
  });

  it('sem hora marcada, só o dia; sem dia, nada', () => {
    expect(quandoDoFormulario('2027-05-01T00:00:00-03:00')).toEqual({ data: 'Sábado, 1º de maio de 2027', hora: null });
    expect(quandoDoFormulario(null)).toBeNull();
    expect(quandoDoFormulario('')).toBeNull();
    expect(quandoDoFormulario('não é data')).toBeNull();
  });

  it('as horas', () => {
    expect(['20:00', '20:30', '08:05', '00:30'].map(horaPorExtenso)).toEqual(['20h', '20h30', '8h05', '0h30']);
  });

  it('dia e hora vão e voltam no fuso de Teresina', () => {
    expect(diaEHora('2027-01-16T01:30:00.000Z')).toEqual({ dia: '2027-01-15', hora: '22:30' });
    expect(instanteDe('2027-01-15', '22:30')).toBe('2027-01-15T22:30:00-03:00');
    expect(diaEHora(instanteDe('2027-02-28', '00:00'))).toEqual({ dia: '2027-02-28', hora: '00:00' });
    expect(instanteDe('', '20:00')).toBeNull();
    expect(instanteDe('2027-01-15', '')).toBeNull();
    expect(diaEHora(null)).toEqual({ dia: '', hora: '' });
  });

  it('o prazo: a hora só aparece quando não é o fim do dia', () => {
    expect(prazoPorExtenso('2027-01-10T23:59:00-03:00')).toBe('domingo, 10 de janeiro');
    expect(prazoPorExtenso('2027-01-10T18:00:00-03:00')).toBe('domingo, 10 de janeiro, às 18h');
    expect(dataCurta('2027-01-11T01:00:00.000Z')).toBe('10/01/2027');
  });

  it('a última resposta', () => {
    const agora = new Date('2026-12-27T15:00:00-03:00');
    expect(haQuanto('2026-12-27T14:05:00-03:00', agora)).toBe('hoje às 14:05');
    expect(haQuanto('2026-12-27T01:00:00.000Z', agora)).toBe('ontem às 22:00');
    expect(haQuanto('2026-12-20T08:00:00-03:00', agora)).toBe('20/12 às 08:00');
    expect(haQuanto('2025-12-20T08:00:00-03:00', agora)).toBe('20/12/2025 às 08:00');
  });
});

describe('pôr na agenda', () => {
  const c = { titulo: 'Festa; com, vírgula', inicio: FESTA, fim: null, onde: 'Momentus – Parnaíba-PI', link: 'https://exemplo.org/formulario/festa' };

  it('Google: três horas quando não há término', () => {
    const u = new URL(linkDoGoogleAgenda(c));
    expect(u.searchParams.get('dates')).toBe('20270115T230000Z/20270116T020000Z');
    expect(u.searchParams.get('text')).toBe('Festa; com, vírgula');
    expect(u.searchParams.get('location')).toBe('Momentus – Parnaíba-PI');
  });

  it('sem hora, o dia inteiro — e o último dia inclusive', () => {
    expect(new URL(linkDoGoogleAgenda({ ...c, inicio: '2027-05-01T00:00:00-03:00' })).searchParams.get('dates')).toBe('20270501/20270502');
    expect(new URL(linkDoGoogleAgenda({ ...c, inicio: '2027-05-01T00:00:00-03:00', fim: '2027-05-03T18:00:00-03:00' })).searchParams.get('dates')).toBe('20270501/20270504');
  });

  it('.ics: escapa, dobra a linha comprida e não corta letra', () => {
    const ics = arquivoDeAgenda({ ...c, titulo: `Assembleia; ${'á'.repeat(80)}` }, new Date('2026-12-27T12:00:00Z'));
    expect(ics).toContain('DTSTART:20270115T230000Z\r\nDTEND:20270116T020000Z\r\n');
    expect(ics).toContain('SUMMARY:Assembleia\\; ');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    for (const linha of ics.split('\r\n')) expect(new TextEncoder().encode(linha).length).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, '')).toContain('á'.repeat(80));
    expect(arquivoDeAgenda({ ...c, inicio: '2027-05-01T00:00:00-03:00' })).toContain('DTSTART;VALUE=DATE:20270501');
  });
});

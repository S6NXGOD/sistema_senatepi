import { periodoPorExtenso, resumoDoLink } from './colonia-cartao';
import type { Disponibilidade, LoteDisp } from './colonia';

const SENATEPI = { sigla: 'SENATEPI', descricao: 'Sindicato da Enfermagem do Piauí' };

/** Um lote como a vitrine manda (as datas em UTC, como a API grava). */
function lote(numero: number, inicio: string, fim: string, extra: Partial<LoteDisp> & { sorteio?: boolean } = {}): LoteDisp {
  const { sorteio, ...resto } = extra;
  return {
    lote: { id: `l${numero}`, numero, dataInicio: inicio, dataFim: fim, sorteio },
    quartos: [],
    arDisponivel: true,
    ventiladorDiretoDisponivel: true,
    sorteioHabilitado: false,
    esgotado: false,
    quarto6AlocadoManualmente: false,
    ...resto,
  };
}

/** Janeiro de 2027 como está na produção em 24/12/2026: lotes 1, 4 e 5 só de sorteio. */
function janeiro(): Disponibilidade {
  return {
    temporada: {
      id: 't-jan', nome: 'Colônia de Janeiro 2027', ano: 2027, slug: 'janeiro-2027', status: 'ATIVA',
      local: {
        nome: 'Colônia de Férias SENATEPI - 2027',
        cidade: 'Luís Correia · PI',
        destaques: ['A 400 metros da Praia Peito de Moça.', 'Perto o suficiente para ir a pé até as praias.'],
        mapaUrl: null,
        fotoUrl: 'https://api.exemplo/uploads/colonia/t-jan/foto.webp?exp=1798154531&sig=AAA',
      },
    },
    lotes: [
      lote(1, '2027-01-22T15:00:00.000Z', '2027-01-24T15:00:00.000Z', { sorteio: true }),
      lote(2, '2027-01-24T17:00:00.000Z', '2027-01-26T15:00:00.000Z', { sorteio: false }),
      lote(3, '2027-01-26T17:00:00.000Z', '2027-01-28T15:00:00.000Z', { sorteio: false }),
      lote(4, '2027-01-28T17:00:00.000Z', '2027-01-30T15:00:00.000Z', { sorteio: true }),
      lote(5, '2027-01-30T17:00:00.000Z', '2027-02-01T15:00:00.000Z', { sorteio: true }),
    ],
  };
}

describe('periodoPorExtenso — do primeiro check-in ao último check-out', () => {
  it('no mesmo mês, o mês uma vez só', () => {
    expect(periodoPorExtenso('2026-07-10T13:00:00Z', '2026-07-20T15:00:00Z')).toBe('10 a 20 de julho');
  });

  it('virando o mês, "1º" no primeiro dia', () => {
    expect(periodoPorExtenso('2027-01-22T15:00:00Z', '2027-02-01T15:00:00Z')).toBe('22 de janeiro a 1º de fevereiro');
  });

  it('virando o ano, os dois anos', () => {
    expect(periodoPorExtenso('2026-12-28T15:00:00Z', '2027-01-03T15:00:00Z'))
      .toBe('28 de dezembro de 2026 a 3 de janeiro de 2027');
  });

  it('conta o dia em Teresina, não em UTC (o contêiner roda em UTC)', () => {
    // 01/02 às 02h UTC ainda é 31/01, 23h, no Piauí.
    expect(periodoPorExtenso('2027-01-22T15:00:00Z', '2027-02-01T02:00:00Z')).toBe('22 a 31 de janeiro');
  });
});

describe('resumoDoLink — o cartão que o WhatsApp mostra', () => {
  it('janeiro de 2027: onde, quando e como se reserva', () => {
    const r = resumoDoLink(janeiro(), SENATEPI);
    expect(r.titulo).toBe('Colônia de Janeiro 2027 · SENATEPI');
    expect(r.nome).toBe('Colônia de Janeiro 2027');
    expect(r.lugar).toBe('Luís Correia · PI');
    expect(r.periodo).toBe('22 de janeiro a 1º de fevereiro');
    expect(r.destaque).toBe('A 400 metros da Praia Peito de Moça');
    expect(r.selos).toEqual([
      { texto: 'Reservas abertas', tom: 'aberto' },
      { texto: 'Sorteio nos lotes 1, 4 e 5', tom: 'sorteio' },
    ]);
    expect(r.descricao).toBe(
      'De 22 de janeiro a 1º de fevereiro, em Luís Correia · PI. Lotes 2 e 3 com reserva direta; lotes 1, 4 e 5 por sorteio.',
    );
    expect(r.alt).toBe('Colônia de Janeiro 2027 — Luís Correia · PI — 22 de janeiro a 1º de fevereiro');
  });

  it('não diz quantas vagas sobram: a prévia fica guardada na mensagem e envelheceria', () => {
    const r = resumoDoLink(janeiro(), SENATEPI);
    const tudo = [r.titulo, r.descricao, r.alt, ...r.selos.map((s) => s.texto)].join(' | ');
    expect(tudo).not.toMatch(/\d+\s+vagas?/i);
  });

  it('a ordem dos lotes vem do número, não da ordem em que a API mandou', () => {
    const d = janeiro();
    d.lotes.reverse();
    expect(resumoDoLink(d, SENATEPI).selos[1].texto).toBe('Sorteio nos lotes 1, 4 e 5');
  });

  it('um lote só de sorteio e um direto: singular dos dois lados', () => {
    const d = janeiro();
    d.lotes = d.lotes.slice(0, 2);
    const r = resumoDoLink(d, SENATEPI);
    expect(r.selos[1].texto).toBe('Sorteio no lote 1');
    expect(r.descricao).toMatch(/Lote 2 com reserva direta; lote 1 por sorteio\.$/);
  });

  it('julho de 2026 (sorteio só do quarto 6, nenhum lote só de sorteio): "Reserve pelo link"', () => {
    const d = janeiro();
    d.lotes = d.lotes.map((l) => ({ ...l, lote: { ...l.lote, sorteio: undefined } }));
    const r = resumoDoLink(d, SENATEPI);
    expect(r.selos).toEqual([{ texto: 'Reservas abertas', tom: 'aberto' }]);
    expect(r.descricao).toMatch(/\. Reserve pelo link\.$/);
  });

  it('tudo por sorteio: ninguém reserva, inscreve-se', () => {
    const d = janeiro();
    d.lotes = d.lotes.map((l) => ({ ...l, lote: { ...l.lote, sorteio: true } }));
    const r = resumoDoLink(d, SENATEPI);
    expect(r.selos).toEqual([
      { texto: 'Inscrições abertas', tom: 'aberto' },
      { texto: 'Vagas por sorteio', tom: 'sorteio' },
    ]);
    expect(r.descricao).toMatch(/Todas as vagas são por sorteio: inscreva-se pelo link\.$/);
  });

  it('com todos os lotes esgotados, não anuncia "Reservas abertas"', () => {
    const d = janeiro();
    d.lotes = d.lotes.map((l) => ({ ...l, esgotado: true }));
    expect(resumoDoLink(d, SENATEPI).selos[0]).toEqual({ texto: 'Vagas preenchidas', tom: 'neutro' });
  });

  it('nome que já leva a sigla não a repete no título', () => {
    const d = janeiro();
    d.temporada.nome = 'Colônia SENATEPI 2027';
    expect(resumoDoLink(d, SENATEPI).titulo).toBe('Colônia SENATEPI 2027');
  });

  it('destaque longo demais para o selo da imagem fica de fora; o ponto final sai', () => {
    const d = janeiro();
    d.temporada.local!.destaques = ['Uma casa ampla, arejada, com varanda e churrasqueira, a poucos passos do mar.'];
    expect(resumoDoLink(d, SENATEPI).destaque).toBeNull();
    d.temporada.local!.destaques = ['', 'Pé na areia.'];
    expect(resumoDoLink(d, SENATEPI).destaque).toBe('Pé na areia');
  });

  it('sem cidade, o nome do lugar; sem lugar nenhum, a frase não fica pela metade', () => {
    const d = janeiro();
    d.temporada.local!.cidade = null;
    expect(resumoDoLink(d, SENATEPI).lugar).toBe('Colônia de Férias SENATEPI - 2027');
    d.temporada.local = undefined;
    const r = resumoDoLink(d, SENATEPI);
    expect(r.lugar).toBeNull();
    expect(r.descricao).toMatch(/^De 22 de janeiro a 1º de fevereiro\. Lotes 2 e 3/);
  });

  it('link fechado ou endereço errado (a API não mostra): cartão genérico, sem promessa', () => {
    const r = resumoDoLink(null, SENATEPI);
    expect(r.titulo).toBe('Colônia de Férias · SENATEPI');
    expect(r.descricao).toBe('Reservas e sorteios da colônia de férias do Sindicato da Enfermagem do Piauí.');
    expect(r.selos).toEqual([]);
    expect(r.periodo).toBeNull();
    expect(r.fotoUrl).toBeNull();
  });

  describe('versão da imagem (vai na URL para o WhatsApp buscar a nova)', () => {
    it('a assinatura da foto, renovada a cada visita, NÃO muda a versão', () => {
      const a = janeiro();
      const b = janeiro();
      b.temporada.local!.fotoUrl = 'https://api.exemplo/uploads/colonia/t-jan/foto.webp?exp=1900000000&sig=BBB';
      expect(resumoDoLink(a, SENATEPI).versao).toBe(resumoDoLink(b, SENATEPI).versao);
    });

    it('trocar a foto, as datas ou o jeito de reservar de um lote muda', () => {
      const base = resumoDoLink(janeiro(), SENATEPI).versao;
      const foto = janeiro();
      foto.temporada.local!.fotoUrl = 'https://api.exemplo/uploads/colonia/t-jan/outra.webp?exp=1&sig=A';
      const sorteio = janeiro();
      sorteio.lotes[1].lote.sorteio = true;
      const datas = janeiro();
      datas.lotes[4].lote.dataFim = '2027-02-02T15:00:00.000Z';
      for (const d of [foto, sorteio, datas]) expect(resumoDoLink(d, SENATEPI).versao).not.toBe(base);
    });
  });
});

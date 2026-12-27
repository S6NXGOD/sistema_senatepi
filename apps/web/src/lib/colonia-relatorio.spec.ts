import { foraDaFontePadrao } from './pdf-graficos';
import { linhasDaTemporada, linhasDoLote, quartoLabel, subtituloDoLote } from './colonia-relatorio';
import type { Ocupante, QuartoPainel } from './colonia';

/**
 * OS RELATÓRIOS DA COLÔNIA EM PDF (24/12/2026). O do lote dizia "10:00h →
 * 12/07": a fonte padrão do PDF não tem a seta, e o jsPDF reescreve a linha
 * inteira num formato que sai embaralhado no papel — em silêncio.
 */
const ocupante = (mudar: Partial<Ocupante>): Ocupante => ({
  reservaId: 'r1', quartoNumero: 4, climatizacao: 'VENTILADOR', origem: 'RESERVA_DIRETA', alocacaoManual: false,
  nomeCompleto: 'Ana Teste', cpf: '00000000191', coren: null, formacao: 'ENFERMEIRO', telefone: '86999990000',
  email: null, localTrabalho1: 'Hospital', localTrabalho2: null, cidade: 'Teresina', estado: 'PI',
  createdAt: '2026-07-01T12:00:00.000Z', filiadoId: null, filiadoCandidatos: 0, sincronizadoEm: null,
  ...mudar,
});

const quarto = (numero: number, mudar: Partial<QuartoPainel> = {}): QuartoPainel => ({
  id: `q${numero}`, numero, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA', disponivel: false, ocupado: false, guardado: null, ...mudar,
});

describe('a lista de conferência do lote e o quarto reserva da diretoria (26/12/2026)', () => {
  const T = { unidadeNome: 'Quarto', estrutura: null };
  const reserva = { motivo: 'Para a diretora Maria', em: null, por: 'Ana' };

  it('o guardado entra na ordem dos quartos, dito como é — e o livre comum continua fora da lista', () => {
    const linhas = linhasDoLote({
      ocupacao: [ocupante({ quartoNumero: 6, nomeCompleto: 'Zélia' }), ocupante({ quartoNumero: 1, nomeCompleto: 'Bruno' })],
      quartos: [quarto(1, { ocupado: true }), quarto(2), quarto(4, { guardado: reserva }), quarto(6, { ocupado: true })],
    }, T);
    expect(linhas.map((l) => [l[0], l[1]])).toEqual([
      ['Quarto 1 · Ventilador', 'Bruno'],
      ['Quarto 4 · Ventilador', 'Guardado para a diretoria'],
      ['Quarto 6 · Ventilador', 'Zélia'],
    ]);
    // Toda linha tem as mesmas colunas, e o motivo não vai para o papel.
    expect(new Set(linhas.map((l) => l.length)).size).toBe(1);
    expect(JSON.stringify(linhas)).not.toContain('Maria');
    expect(foraDaFontePadrao(linhas.flat().join(' '))).toEqual([]);
  });

  it('com alguém alocado nele, a linha é a da pessoa — uma só', () => {
    const linhas = linhasDoLote({
      ocupacao: [ocupante({ quartoNumero: 4, nomeCompleto: 'Diretor de Plantão' })],
      quartos: [quarto(4, { ocupado: true, guardado: reserva })],
    }, T);
    expect(linhas.map((l) => l[1])).toEqual(['Diretor de Plantão']);
  });

  it('o relatório completo é a mesma lista, lote a lote, com o número do lote na frente', () => {
    const lote = (numero: number) => ({ id: `l${numero}`, numero, dataInicio: '2027-01-22T17:00:00.000Z', dataFim: '2027-01-24T15:00:00.000Z' });
    const linhas = linhasDaTemporada([
      { lote: lote(1), ocupacao: [ocupante({ quartoNumero: 2, nomeCompleto: 'Bia' }), ocupante({ quartoNumero: 1, nomeCompleto: 'Caio' })], quartos: [quarto(1, { ocupado: true }), quarto(2, { ocupado: true })] },
      { lote: lote(3), ocupacao: [], quartos: [quarto(5), quarto(6, { guardado: reserva })] },
    ], T);
    expect(linhas.map((l) => l.slice(0, 3))).toEqual([
      ['1', 'Quarto 1 · Ventilador', 'Caio'],
      ['1', 'Quarto 2 · Ventilador', 'Bia'],
      ['3', 'Quarto 6 · Ventilador', 'Guardado para a diretoria'],
    ]);
    // Uma coluna por título: Lote, Acomodação, Nome, CPF, COREN, Profissão, Telefone, Origem, Presença.
    expect(linhas.every((l) => l.length === 9)).toBe(true);
  });

  it('a API anterior (sem o campo) dá a lista de sempre', () => {
    const linhas = linhasDoLote({ ocupacao: [ocupante({})], quartos: [quarto(4, { ocupado: true, guardado: undefined }), quarto(5, { guardado: undefined })] }, T);
    expect(linhas).toHaveLength(1);
  });
});

describe('relatórios da colônia em PDF', () => {
  it('o subtítulo do lote só tem letras que a fonte do PDF desenha', () => {
    const t = subtituloDoLote('Colônia de Julho 2026', {
      lote: { id: 'l2', numero: 2, dataInicio: '2026-07-12T17:00:00.000Z', dataFim: '2026-07-14T15:00:00.000Z' },
    });
    expect(t).toBe('Colônia de Julho 2026 — Lote 2 · Check-in 12/07 (Domingo) às 14:00h · Check-out 14/07 (Terça-feira) às 12:00h');
    expect(foraDaFontePadrao(t)).toEqual([]);
  });

  it('a coluna da acomodação: o nome e o que tem — julho continua "Quarto 4 · Ventilador"', () => {
    expect(quartoLabel(ocupante({}), { unidadeNome: 'Quarto', estrutura: null })).toBe('Quarto 4 · Ventilador');
    expect(quartoLabel(ocupante({
      quartoNumero: 7, climatizacao: 'AR_CONDICIONADO',
      acomodacao: { tipo: 'Chalé', nome: 'Chalé Azul', comodidades: ['Ar-condicionado', 'TV', 'Frigobar'], capacidade: 6, camas: null },
    }), null)).toBe('Chalé Azul · Ar-condicionado, TV');
  });
});

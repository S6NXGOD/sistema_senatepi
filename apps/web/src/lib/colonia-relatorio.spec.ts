import { foraDaFontePadrao } from './pdf-graficos';
import { quartoLabel, subtituloDoLote } from './colonia-relatorio';
import type { Ocupante } from './colonia';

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

import { linhaDaAcomodacao, montarTextoCompartilhamento, planoDoComprovante, type ComprovanteInfo } from './colonia-comprovante';

/**
 * O comprovante como PLANO (24/12/2026): o PDF, a tela de sucesso e a prévia
 * da diretoria leem o mesmo plano — o que a diretoria confere é o que o
 * filiado leva.
 */

const AGORA = new Date('2026-12-24T16:20:00-03:00');

const reserva: ComprovanteInfo = {
  protocolo: '9f8e7d6c-1111-4222-8333-444455556666',
  tipo: 'RESERVA',
  campanha: 'Colônia de Janeiro 2027',
  nome: 'Maria da Silva',
  cpf: '12345678909',
  loteNumero: 2,
  dataInicio: '2027-01-10T14:00:00-03:00',
  dataFim: '2027-01-12T12:00:00-03:00',
  acomodacao: {
    tipo: 'Chalé', nome: 'Chalé Azul', comodidades: ['Ar-condicionado', 'TV'], capacidade: 6, camas: '2 de casal',
    detalhe: 'De frente para o mar',
  },
  local: { nome: 'Colônia de Férias do SENATEPI', cidade: 'Luís Correia · PI', mapaUrl: 'https://maps.app.goo.gl/abc' },
  criadoEm: '2026-12-24T14:30:00-03:00',
  respostas: [
    { pergunta: 'Quantas pessoas vão?', resposta: '4' },
    { pergunta: 'Placa do carro', resposta: '' },
  ],
  avisos: ['Leve roupa de cama'],
};

describe('o plano do comprovante', () => {
  it('a reserva: protocolo curto, datas, a acomodação inteira, respostas e avisos', () => {
    const p = planoDoComprovante(reserva, AGORA);
    expect(p.titulo).toBe('Comprovante de Reserva');
    expect(p.status).toBe('Reserva confirmada');
    expect(p.protocolo).toBe('9F8E-7D6C');
    expect(p.protocoloCompleto).toBe(reserva.protocolo);
    expect(p.emitidoEm).toBe('24/12/2026 às 16:20');
    expect(p.lote).toBe('Lote 2');
    expect(p.noites).toBe('2 noites');
    expect(p.acomodacao).toEqual({
      titulo: 'Chalé Azul', tipo: 'Chalé', itens: ['Ar-condicionado', 'TV'], camas: '2 de casal', lotacao: 'Até 6 pessoas',
      detalhe: 'De frente para o mar',
    });
    expect(p.titular).toEqual([{ rotulo: 'Nome', valor: 'Maria da Silva' }, { rotulo: 'CPF', valor: '123.456.789-09' }]);
    // Resposta em branco não ocupa linha.
    expect(p.respostas).toEqual([{ pergunta: 'Quantas pessoas vão?', resposta: '4' }]);
    expect(p.avisos).toEqual(['Leve roupa de cama']);
    expect(p.exemplo).toBe(false);
  });

  it('até quando cancelar: 24 horas depois da reserva, no relógio de Teresina', () => {
    expect(planoDoComprovante(reserva, AGORA).prazo).toBe(
      'Você pode cancelar sem penalidade até 25/12 às 14h30 (24 horas depois da reserva). Depois disso, valem as penalidades do Termo de No-Show.',
    );
    // Sem a hora da reserva (comprovante antigo), o plano não inventa prazo.
    expect(planoDoComprovante({ ...reserva, criadoEm: null }, AGORA).prazo).toBeNull();
  });

  it('a inscrição no sorteio: outro título, a vaga no lugar da acomodação e sem prazo', () => {
    const p = planoDoComprovante({ ...reserva, tipo: 'SORTEIO', vagaDoSorteio: 'Quarto 6 (Ventilador)' }, AGORA);
    expect(p.titulo).toBe('Comprovante de Inscrição no Sorteio');
    expect(p.status).toBe('Inscrição no sorteio confirmada');
    expect(p.acomodacao?.titulo).toBe('Quarto 6 (Ventilador) — por sorteio');
    expect(p.acomodacao?.itens).toEqual([]);
    expect(p.prazo).toBeNull();
  });

  it('a linha da acomodação: o tipo só quando o nome não diz, e o que tem', () => {
    const a = planoDoComprovante(reserva, AGORA).acomodacao!;
    // "Chalé Azul" já diz que é chalé.
    expect(linhaDaAcomodacao(a)).toBe('Ar-condicionado, TV');
    expect(linhaDaAcomodacao({ ...a, titulo: 'Apto 101', tipo: 'Apartamento' })).toBe('Apartamento · Ar-condicionado, TV');
    expect(linhaDaAcomodacao({ ...a, titulo: 'Suíte Master', tipo: 'Quarto', itens: [] })).toBe('Quarto');
    expect(linhaDaAcomodacao({ ...a, titulo: 'Chalé', itens: [] })).toBeNull();
  });

  it('o texto do WhatsApp leva o protocolo curto e o detalhe', () => {
    const texto = montarTextoCompartilhamento(reserva, 'https://exemplo.org/colonia/janeiro-2027');
    expect(texto).toContain('🔖 Protocolo: 9F8E-7D6C');
    expect(texto).toContain('🛏️ Chalé Azul — Ar-condicionado, TV');
    expect(texto).toContain('De frente para o mar');
    expect(texto.endsWith('https://exemplo.org/colonia/janeiro-2027')).toBe(true);
  });
});

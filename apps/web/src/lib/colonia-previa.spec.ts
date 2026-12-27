import { FORMULARIO_PADRAO, mudarCampo } from './colonia-formulario';
import { planoDoComprovante, protocoloCurto } from './colonia-comprovante';
import {
  comprovanteDeExemplo,
  ehMensagemDaPrevia,
  linhasDoTexto,
  rascunhoDaPrevia,
  type EntradaDaPrevia,
} from './colonia-previa';
import { DESENHO_JULHO, agruparEmCartoes, guardadasNoCartao, isoTeresina, palavrasDaTemporada, type UnidadeConfig } from './colonia-temporada';
import { acomodacoesDaTemporada, lotesComSorteio, lotesDaFilaNoErro, lotesPorExtenso, quantosPorLote, vagaDoSorteioDe } from './colonia';

/**
 * A prévia ao vivo (24/12/2026): o formulário da temporada vira a MESMA
 * `Disponibilidade` que a API manda para a página pública.
 */

const AGORA = new Date('2026-12-24T15:00:00-03:00');

const entrada = (mudanca: Partial<EntradaDaPrevia> = {}): EntradaDaPrevia => ({
  nome: 'Colônia de Janeiro 2027',
  slug: 'janeiro-2027',
  localNome: '',
  localCidade: 'Luís Correia · PI',
  localDestaques: '• A 200 m da praia\n\n - Dá para ir a pé  \r\n',
  localMapaUrl: 'https://maps.app.goo.gl/abc',
  fotoUrl: null,
  unidades: agruparEmCartoes(DESENHO_JULHO),
  periodos: [
    { dataInicio: isoTeresina('2027-01-10', '14:00'), dataFim: isoTeresina('2027-01-12', '12:00') },
    { dataInicio: isoTeresina('2027-01-08', '10:00'), dataFim: isoTeresina('2027-01-10', '12:00') },
  ],
  dataEscolhida: true,
  avisos: 'Leve roupa de cama\n- Sem som alto depois das 22h',
  formulario: FORMULARIO_PADRAO,
  nomePadraoDoLugar: 'Colônia de Férias do SENATEPI',
  ...mudanca,
});

describe('o rascunho da página', () => {
  it('uma coisa por linha: a MESMA regra do servidor (o teste gêmeo de destaquesDoTexto está em colonia-regras.spec.ts)', () => {
    expect(linhasDoTexto('• A 200 m da praia\n\n - Dá para ir a pé  \r\n')).toEqual(['A 200 m da praia', 'Dá para ir a pé']);
    expect(linhasDoTexto(null)).toEqual([]);
  });

  it('o que a API mandaria: lugar, avisos e os lotes em ordem de data, numerados pela posição', () => {
    const { data, semDatas } = rascunhoDaPrevia(entrada(), AGORA);
    expect(semDatas).toBe(false);
    expect(data.temporada).toMatchObject({
      nome: 'Colônia de Janeiro 2027',
      slug: 'janeiro-2027',
      status: 'ATIVA',
      ano: 2027,
      avisos: ['Leve roupa de cama', 'Sem som alto depois das 22h'],
      local: {
        nome: 'Colônia de Férias do SENATEPI',
        cidade: 'Luís Correia · PI',
        destaques: ['A 200 m da praia', 'Dá para ir a pé'],
        mapaUrl: 'https://maps.app.goo.gl/abc',
        fotoUrl: null,
      },
    });
    expect(data.lotes.map((l) => [l.lote.numero, l.lote.dataInicio])).toEqual([
      [1, '2027-01-08T10:00:00-03:00'],
      [2, '2027-01-10T14:00:00-03:00'],
    ]);
  });

  it('nada reservado: toda de reserva direta livre; a de sorteio espera; julho continua com o quarto 6 no sorteio', () => {
    const { data } = rascunhoDaPrevia(entrada(), AGORA);
    const l = data.lotes[0];
    expect(l.quartos.map((q) => [q.numero, q.disponivel, q.climatizacao])).toEqual([
      [1, true, 'AR_CONDICIONADO'], [2, true, 'AR_CONDICIONADO'], [3, true, 'AR_CONDICIONADO'],
      [4, true, 'VENTILADOR'], [5, true, 'VENTILADOR'], [6, false, 'VENTILADOR'],
    ]);
    expect([l.sorteioHabilitado, l.esgotado, l.sorteioTotal]).toEqual([false, false, 1]);
  });

  it('só de sorteio: a fila abre já (a conta do servidor, com nada ocupado)', () => {
    const unidades: UnidadeConfig[] = DESENHO_JULHO.map((u) => ({ ...u, modoReserva: 'SORTEIO_OU_MANUAL' }));
    const l = rascunhoDaPrevia(entrada({ unidades }), AGORA).data.lotes[0];
    expect([l.sorteioHabilitado, l.esgotado]).toEqual([true, false]);
  });

  it('antes de escolher o 1º check-in: sem lotes na página, e um lote de exemplo para o formulário e o comprovante', () => {
    const r = rascunhoDaPrevia(entrada({ dataEscolhida: false }), AGORA);
    expect(r.semDatas).toBe(true);
    expect(r.data.lotes).toHaveLength(1);
    expect(r.data.lotes[0].lote).toMatchObject({ numero: 1, dataInicio: '2027-01-23T14:00:00-03:00', dataFim: '2027-01-25T12:00:00-03:00' });
  });

  it('lote com data errada fica de fora (o formulário já aponta ao lado dele)', () => {
    const periodos = [
      { dataInicio: isoTeresina('2027-01-08', '14:00'), dataFim: isoTeresina('2027-01-07', '12:00') },
      { dataInicio: isoTeresina('2027-01-10', '14:00'), dataFim: isoTeresina('2027-01-12', '12:00') },
    ];
    expect(rascunhoDaPrevia(entrada({ periodos }), AGORA).data.lotes.map((l) => l.lote.dataInicio)).toEqual(['2027-01-10T14:00:00-03:00']);
  });

  it('com reserva: o lote existente mantém o número do comprovante; o novo ganha o próximo', () => {
    const periodos = [
      { id: 'a', numero: 3, travado: true, dataInicio: isoTeresina('2027-01-08', '14:00'), dataFim: isoTeresina('2027-01-10', '12:00') },
      { dataInicio: isoTeresina('2027-01-05', '14:00'), dataFim: isoTeresina('2027-01-07', '12:00') },
    ];
    expect(rascunhoDaPrevia(entrada({ periodos }), AGORA).data.lotes.map((l) => l.lote.numero)).toEqual([4, 3]);
  });

  it('link de mapa que não é http(s) não vira link; o detalhe vai limpo; o formulário vai normalizado', () => {
    const unidades = agruparEmCartoes(DESENHO_JULHO).map((u, i) => (i === 0 ? { ...u, detalhe: '  De frente   para o mar ' } : u));
    const r = rascunhoDaPrevia(entrada({
      localMapaUrl: 'javascript:alert(1)',
      unidades,
      formulario: mudarCampo(FORMULARIO_PADRAO, 'coren', 'oculto'),
    }), AGORA);
    expect(r.data.temporada.local?.mapaUrl).toBeNull();
    expect(r.data.lotes[0].quartos[0].detalhe).toBe('De frente para o mar');
    expect(r.data.lotes[0].quartos[1].detalhe).toBeNull();
    expect(r.data.temporada.formulario?.campos.coren).toBe('oculto');
  });
});

describe('o comprovante de exemplo', () => {
  it('a primeira de reserva direta do primeiro lote, uma filiada de exemplo, marcado como EXEMPLO', () => {
    const { data } = rascunhoDaPrevia(entrada(), AGORA);
    const info = comprovanteDeExemplo(data, 'RESERVA', null, AGORA);
    expect(info).toMatchObject({
      tipo: 'RESERVA',
      campanha: 'Colônia de Janeiro 2027',
      nome: 'Maria Exemplo da Silva',
      loteNumero: 1,
      exemplo: true,
      avisos: ['Leve roupa de cama', 'Sem som alto depois das 22h'],
    });
    expect(info.acomodacao?.nome).toBe('Quarto 1');
    const plano = planoDoComprovante(info, AGORA);
    expect(plano.exemplo).toBe(true);
    expect(plano.protocolo).toBe('A1B2-C3D4');
    expect(plano.titular).toEqual([{ rotulo: 'Nome', valor: 'Maria Exemplo da Silva' }, { rotulo: 'CPF', valor: '000.000.000-00' }]);
  });

  it('sem nome ainda: "Nova temporada"; na inscrição do sorteio, sem acomodação', () => {
    const { data } = rascunhoDaPrevia(entrada({ nome: '  ' }), AGORA);
    const info = comprovanteDeExemplo(data, 'SORTEIO', 'Quarto 6 (Ventilador)', AGORA);
    expect(info.campanha).toBe('Nova temporada');
    expect(info.acomodacao).toBeNull();
    expect(planoDoComprovante(info, AGORA).acomodacao?.titulo).toBe('Quarto 6 (Ventilador) — por sorteio');
  });
});

describe('a conversa com o iframe', () => {
  it('só o formato certo passa (a origem e a janela são conferidas por quem recebe)', () => {
    expect(ehMensagemDaPrevia({ fonte: 'colonia-previa', tipo: 'pronta' })).toBe(true);
    expect(ehMensagemDaPrevia({ fonte: 'colonia-previa', tipo: 'aba', aba: 'comprovante' })).toBe(true);
    expect(ehMensagemDaPrevia({ fonte: 'colonia-previa', tipo: 'aba', aba: 'outra' })).toBe(false);
    expect(ehMensagemDaPrevia({ fonte: 'colonia-previa', tipo: 'estado', aba: 'pagina', rascunho: {} })).toBe(true);
    expect(ehMensagemDaPrevia({ fonte: 'colonia-previa', tipo: 'estado', aba: 'pagina' })).toBe(false);
    expect(ehMensagemDaPrevia({ fonte: 'outra', tipo: 'pronta' })).toBe(false);
    expect(ehMensagemDaPrevia('colonia-previa')).toBe(false);
    expect(ehMensagemDaPrevia(null)).toBe(false);
  });
});

describe('o protocolo curto', () => {
  it('"a1b2c3d4-…" → "A1B2-C3D4"; o que não é id fica como está', () => {
    expect(protocoloCurto('a1b2c3d4-0000-4000-8000-000000000000')).toBe('A1B2-C3D4');
    expect(protocoloCurto('PRÉVIA')).toBe('PRÉVIA');
  });
});

describe('lote só de sorteio — "no fim de semana a modalidade é sorteio" (24/12/2026)', () => {
  // Janeiro de 2027 como a diretoria descreveu: o 1º lote entra na sexta e é
  // sorteio; o seguinte é direto pelo formulário.
  const periodos = [
    { dataInicio: isoTeresina('2027-01-22', '14:00'), dataFim: isoTeresina('2027-01-24', '12:00'), sorteio: true },
    { dataInicio: isoTeresina('2027-01-24', '14:00'), dataFim: isoTeresina('2027-01-26', '12:00') },
  ];

  it('no lote de sorteio toda acomodação é sorteada e a fila abre já; o outro lote fica como era', () => {
    const [sexta, domingo] = rascunhoDaPrevia(entrada({ periodos }), AGORA).data.lotes;
    expect(sexta.lote).toMatchObject({ numero: 1, sorteio: true });
    expect(sexta.quartos.every((q) => q.modoReserva === 'SORTEIO_OU_MANUAL' && !q.disponivel)).toBe(true);
    expect([sexta.sorteioHabilitado, sexta.esgotado, sexta.sorteioTotal, sexta.sorteioLivres]).toEqual([true, false, 6, 6]);
    expect(domingo.lote).toMatchObject({ numero: 2, sorteio: false });
    expect(domingo.quartos.filter((q) => q.disponivel)).toHaveLength(5);
    expect([domingo.sorteioHabilitado, domingo.sorteioTotal]).toEqual([false, 1]);
  });

  it('o comprovante de exemplo da reserva sai do lote direto; o da inscrição, do lote de sorteio', () => {
    const { data } = rascunhoDaPrevia(entrada({ periodos }), AGORA);
    const reserva = comprovanteDeExemplo(data, 'RESERVA', null, AGORA);
    expect([reserva.loteNumero, reserva.acomodacao?.nome]).toEqual([2, 'Quarto 1']);
    const inscricao = comprovanteDeExemplo(data, 'SORTEIO', vagaDoSorteioDe(data, data.lotes[0].lote.id), AGORA);
    expect(inscricao.loteNumero).toBe(1);
    expect(inscricao.vagaDoSorteio).toBe('um dos 6 quartos do Lote 1');
  });

  it('a vaga do sorteio: no lote de sorteio, as dele; fora dele, só as de sorteio dos lotes de sempre', () => {
    const { data } = rascunhoDaPrevia(entrada({ periodos }), AGORA);
    expect(vagaDoSorteioDe(data, data.lotes[0].lote.id)).toBe('um dos 6 quartos do Lote 1');
    // O lote direto continua com o quarto 6 de julho — não "um dos 6 quartos".
    expect(vagaDoSorteioDe(data, data.lotes[1].lote.id)).toBe('Quarto 6 (Ventilador)');
    expect(vagaDoSorteioDe(data)).toBe('Quarto 6 (Ventilador)');
    expect(lotesComSorteio(data)).toBe(2);
  });
});

describe('o quarto reserva da diretoria não aparece na página (26/12/2026)', () => {
  const QUARTO = palavrasDaTemporada(['Quarto']);
  const seis = agruparEmCartoes(DESENHO_JULHO.map((u) => ({ ...u, comodidades: ['Ar-condicionado'], modoReserva: 'RESERVA_DIRETA' as const })));
  const janeiro = [
    { dataInicio: isoTeresina('2027-01-22', '14:00'), dataFim: isoTeresina('2027-01-24', '12:00'), sorteio: true },
    { dataInicio: isoTeresina('2027-01-24', '14:00'), dataFim: isoTeresina('2027-01-26', '12:00') },
  ];

  it('temporada nova com 1 guardado: 5 no sorteio e 5 no link, em cada lote', () => {
    const { data } = rascunhoDaPrevia(entrada({ unidades: guardadasNoCartao(seis, 'g1', 1), periodos: janeiro }), AGORA);
    expect(data.lotes.map((l) => l.quartos.map((q) => q.nome))).toEqual([
      ['Quarto 1', 'Quarto 2', 'Quarto 3', 'Quarto 4', 'Quarto 5'],
      ['Quarto 1', 'Quarto 2', 'Quarto 3', 'Quarto 4', 'Quarto 5'],
    ]);
    expect([data.lotes[0].sorteioTotal, data.lotes[0].sorteioLivres, data.lotes[0].sorteioHabilitado]).toEqual([5, 5, true]);
    expect(vagaDoSorteioDe(data, data.lotes[0].lote.id)).toBe('um dos 5 quartos do Lote 1');
    expect(quantosPorLote(data.lotes, acomodacoesDaTemporada(data.lotes), QUARTO)).toBe('5 quartos em cada lote');
    // A página não sabe que existe um guardado: o mesmo silêncio da API.
    expect(JSON.stringify(data)).not.toContain('guardad');
  });

  it('a que já existe: guardado só nos lotes do painel, e o número é o de ANTES de renumerar pela data', () => {
    // O lote 2 (gravado) agora vem antes do 1: a página os mostra renumerados, mas o guardado é do lote 1 gravado.
    const periodos = [
      { id: 'a', numero: 1, dataInicio: isoTeresina('2027-01-24', '14:00'), dataFim: isoTeresina('2027-01-26', '12:00') },
      { id: 'b', numero: 2, dataInicio: isoTeresina('2027-01-22', '14:00'), dataFim: isoTeresina('2027-01-24', '12:00') },
    ];
    const unidades = seis.map((u) => ({ ...u, guardadaNos: u.numero === 6 ? [1] : [] }));
    const { data } = rascunhoDaPrevia(entrada({ unidades, periodos }), AGORA);
    expect(data.lotes.map((l) => [l.lote.numero, l.lote.dataInicio.slice(0, 10), l.quartos.length])).toEqual([
      [1, '2027-01-22', 6],
      [2, '2027-01-24', 5],
    ]);
    expect(quantosPorLote(data.lotes, acomodacoesDaTemporada(data.lotes), QUARTO)).toBe('até 6 quartos por lote');
    expect(acomodacoesDaTemporada(data.lotes).map((q) => q.numero)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('todos guardados: o lote aparece esgotado, sem sorteio — e nada quebra', () => {
    const { data } = rascunhoDaPrevia(entrada({ unidades: guardadasNoCartao(seis, 'g1', 6), periodos: janeiro }), AGORA);
    for (const l of data.lotes)
      expect([l.quartos.length, l.esgotado, l.sorteioHabilitado, l.sorteioTotal]).toEqual([0, true, false, 0]);
    expect(vagaDoSorteioDe(data, data.lotes[0].lote.id)).toBeNull();
    expect(acomodacoesDaTemporada(data.lotes)).toEqual([]);
    const info = comprovanteDeExemplo(data, 'RESERVA', null, AGORA);
    expect(info.acomodacao).toBeNull();
    expect(planoDoComprovante(info, AGORA).protocolo).toBe('A1B2-C3D4');
  });

  it('sem as datas ainda, o lote de exemplo também não o mostra', () => {
    const { data } = rascunhoDaPrevia(entrada({ unidades: guardadasNoCartao(seis, 'g1', 1), dataEscolhida: false }), AGORA);
    expect(data.lotes[0].quartos).toHaveLength(5);
  });

  it('no alto da página: a acomodação que só um lote oferece aparece; "por sorteio" só se for nos lotes de sempre', () => {
    const { data } = rascunhoDaPrevia(entrada({ unidades: seis, periodos: janeiro }), AGORA);
    const [sorteio, direto] = data.lotes;
    const sem6 = (l: (typeof data.lotes)[number]) => ({ ...l, quartos: l.quartos.filter((q) => q.numero !== 6) });
    const frase = (lotes: typeof data.lotes) => quantosPorLote(lotes, acomodacoesDaTemporada(lotes), QUARTO);
    // Guardado no lote de sorteio, ou no direto: nada some, e nada vira "por sorteio" na temporada inteira.
    for (const lotes of [[sem6(sorteio), direto], [sorteio, sem6(direto)]]) {
      expect(acomodacoesDaTemporada(lotes).map((q) => q.numero)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(frase(lotes)).toBe('até 6 quartos por lote');
    }
    // Só há lotes de sorteio: aí é de todos. E a vaga de sorteio de julho, num lote de sempre, continua dita.
    expect(frase([sorteio])).toBe('6 quartos em cada lote, por sorteio');
    const julho = { ...direto, quartos: direto.quartos.map((q) => (q.numero === 6 ? { ...q, modoReserva: 'SORTEIO_OU_MANUAL' as const } : q)) };
    expect(frase([sorteio, julho])).toBe('6 quartos em cada lote, 1 por sorteio');
  });
});

describe('a reserva direta de quem espera um sorteio (24/12/2026)', () => {
  const erro = (status: number, data: unknown) => ({ response: { status, data } });

  it('o 409 EM_FILA_DE_SORTEIO devolve os lotes; qualquer outro erro, null', () => {
    expect(lotesDaFilaNoErro(erro(409, { codigo: 'EM_FILA_DE_SORTEIO', lotes: [1, 5], message: '…' }))).toEqual([1, 5]);
    expect(lotesDaFilaNoErro(erro(409, { message: 'Esta acomodação acabou de ser reservada' }))).toBeNull();
    expect(lotesDaFilaNoErro(erro(400, { codigo: 'EM_FILA_DE_SORTEIO', lotes: [1] }))).toBeNull();
    expect(lotesDaFilaNoErro(new Error('rede'))).toBeNull();
    expect(lotesDaFilaNoErro(erro(409, { codigo: 'EM_FILA_DE_SORTEIO', lotes: ['1', 2] }))).toEqual([2]);
  });

  it('os lotes por extenso, como o servidor escreve', () => {
    expect(lotesPorExtenso([1])).toBe('do Lote 1');
    expect(lotesPorExtenso([1, 5])).toBe('dos Lotes 1 e 5');
    expect(lotesPorExtenso([1, 2, 5])).toBe('dos Lotes 1, 2 e 5');
    expect(lotesPorExtenso([])).toBe('');
  });
});

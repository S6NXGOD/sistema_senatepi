import {
  DESENHO_JULHO,
  periodosParaSalvar,
  acomodacaoDe,
  agruparEmCartoes,
  alternarComodidade,
  cartoesDasUnidades,
  chaveDaCategoria,
  comHora,
  comQuantidade,
  comodidadeEmFrase,
  concluirNome,
  contar,
  dataPlausivel,
  diaCurto,
  diaDaSemana,
  explicacaoDoLote,
  fraseDosLotes,
  gerarPeriodos,
  guardadaNoLote,
  guardadasNoCartao,
  horaFalada,
  intervaloDaTemporada,
  isoTeresina,
  limparComodidades,
  lotesPadrao,
  momentoCurto,
  moverLotes,
  mudarCartao,
  noitesEntre,
  nomeRepetido,
  nomeSugerido,
  nomeSugeridoDosLotes,
  novoCartao,
  opcoesDeAcomodacao,
  ordenarComodidades,
  padraoDosLotes,
  palavrasDaTemporada,
  partesTeresina,
  primeiroCheckin,
  problemasDosPeriodos,
  proximoLote,
  quadroDosLotes,
  quantidadeNoCartao,
  refazerEmSequencia,
  removerCartao,
  renomearUnidade,
  renumerar,
  resumoDasUnidades,
  rotuloCurto,
  rotuloDoPeriodo,
  separarUnidade,
  slugDoNome,
  slugValido,
  somarDias,
  sorteioNoCartao,
  titulosDasOpcoes,
  tituloDoSorteio,
  unidadeDaConfiguracao,
  unidadesParaSalvar,
  vagasDeSorteio,
  type UnidadeConfig,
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

describe('a mesma regra de julho, gerada', () => {
  it('a partir de 10/07/2026 refaz os períodos 2 a 5 de julho, minuto a minuto', () => {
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
});

/** "sex, 10/07 · 10h → dom, 12/07 · 12h" para conferir uma lista inteira de uma vez. */
const lidos = (lista: { dataInicio: string; dataFim: string }[]) =>
  lista.map((p) => `${momentoCurto(p.dataInicio)} → ${momentoCurto(p.dataFim)}`);

describe('"igual da outra vez": a lista é a verdade e o padrão é LIDO dela', () => {
  it('julho de 2026 lido: 5 lotes de 2 noites, emendados, 14h/12h — e o 1º às 10h dito como exceção', () => {
    const p = padraoDosLotes(JULHO_2026);
    expect(p).toMatchObject({ quantidade: 5, noites: 2, folga: 0, horaCheckin: '14:00', horaCheckout: '12:00', noitesIguais: true, folgaIgual: true });
    expect(p.foraDoHorario).toEqual([{ posicao: 0, campo: 'inicio', hora: '10:00' }]);
    expect(fraseDosLotes(p)).toBe(
      '5 lotes de 2 noites, um emendado no outro: no dia em que um sai, o próximo entra. Check-in às 14h e check-out às 12h — o 1º lote entra às 10h.',
    );
  });

  it('escolher 28/12 move julho inteiro: 28→30, 30→01, 01→03, 03→05, 05→07, horários intactos', () => {
    const dez = moverLotes(JULHO_2026, '2026-12-28');
    expect(lidos(dez)).toEqual([
      'seg, 28/12 · 10h → qua, 30/12 · 12h',
      'qua, 30/12 · 14h → sex, 01/01 · 12h',
      'sex, 01/01 · 14h → dom, 03/01 · 12h',
      'dom, 03/01 · 14h → ter, 05/01 · 12h',
      'ter, 05/01 · 14h → qui, 07/01 · 12h',
    ]);
    expect(fraseDosLotes(padraoDosLotes(dez))).toBe(fraseDosLotes(padraoDosLotes(JULHO_2026)));
    expect(primeiroCheckin(dez)).toBe('2026-12-28');
  });

  it('o print do dono: UM lote de 10 noites é dito como é — a frase nunca mais diz "5 lotes de 2"', () => {
    const um = [{ dataInicio: isoTeresina('2026-12-28', '14:00'), dataFim: isoTeresina('2027-01-07', '12:00') }];
    expect(fraseDosLotes(padraoDosLotes(um))).toBe('1 lote de 10 noites. Check-in às 14h e check-out às 12h.');
  });

  it('ano no meio da digitação ("0002-12-28") é ignorado: o fuso de 1902 entortaria os horários', () => {
    expect(dataPlausivel('0002-12-28')).toBe(false);
    expect(dataPlausivel('2027-01-08')).toBe(true);
    expect(moverLotes(JULHO_2026, '0002-12-28')).toBe(JULHO_2026);
  });

  it('noites e folga refazem em sequência, cada lote com os SEUS horários', () => {
    const dez = moverLotes(JULHO_2026, '2026-12-28');
    const comFolga = refazerEmSequencia(dez, 1, 1, { horaCheckin: '14:00', horaCheckout: '12:00' });
    expect(lidos(comFolga).slice(0, 3)).toEqual([
      'seg, 28/12 · 10h → ter, 29/12 · 12h',
      'qua, 30/12 · 14h → qui, 31/12 · 12h',
      'sex, 01/01 · 14h → sáb, 02/01 · 12h',
    ]);
    expect(fraseDosLotes(padraoDosLotes(comFolga))).toBe(
      '5 lotes de 1 noite, com 1 dia livre entre um e outro. Check-in às 14h e check-out às 12h — o 1º lote entra às 10h.',
    );
  });

  it('a mesma hora para todos apaga a exceção; mais um lote entra no fim seguindo o padrão', () => {
    const dez = comHora(moverLotes(JULHO_2026, '2026-12-28'), 'inicio', '14:00');
    expect(padraoDosLotes(dez).foraDoHorario).toEqual([]);
    const seis = comQuantidade(dez, 6, padraoDosLotes(dez));
    expect(lidos(seis).at(-1)).toBe('qui, 07/01 · 14h → sáb, 09/01 · 12h');
    const tres = comQuantidade(seis, 3, padraoDosLotes(seis));
    expect(lidos(tres)).toEqual(lidos(dez).slice(0, 3));
  });

  it('diminuir nunca tira lote com reserva', () => {
    const travados = JULHO_2026.map((p, i) => ({ ...p, travado: i === 4 }));
    const r = comQuantidade(travados, 2, padraoDosLotes(travados));
    expect(r).toHaveLength(2);
    expect(r.some((p) => p.travado)).toBe(true);
  });

  it('o próximo lote respeita a folga do padrão', () => {
    const comFolga = refazerEmSequencia(JULHO_2026, 2, 1, { horaCheckin: '14:00', horaCheckout: '12:00' });
    const prox = proximoLote(comFolga, padraoDosLotes(comFolga))!;
    expect(`${momentoCurto(prox.dataInicio)} → ${momentoCurto(prox.dataFim)}`).toBe('sáb, 25/07 · 14h → seg, 27/07 · 12h');
  });

  it('banco novo começa com o desenho de julho', () => {
    expect(fraseDosLotes(padraoDosLotes(lotesPadrao()))).toBe(
      '5 lotes de 2 noites, um emendado no outro: no dia em que um sai, o próximo entra. Check-in às 14h e check-out às 12h.',
    );
  });
});

describe('o quadro: os lotes no calendário', () => {
  it('28/12 a 07/01: 11 dias, dezembro e janeiro, barras na hora certa e sem ninguém por cima', () => {
    const q = quadroDosLotes(moverLotes(JULHO_2026, '2026-12-28'))!;
    expect(q.dias).toHaveLength(11);
    expect(q.dias[0]).toEqual({ data: '2026-12-28', semana: 'seg', dia: 28, fimDeSemana: false });
    expect(q.meses).toEqual([{ rotulo: 'dez', inicio: 0, dias: 4 }, { rotulo: 'jan', inicio: 4, dias: 7 }]);
    expect(q.faixas).toBe(1);
    expect(q.barras.every((b) => !b.sobreposta && b.faixa === 0)).toBe(true);
    // Lote 1 entra 10h do dia 0 e sai 12h do dia 2; o 2 entra 14h do dia 2 — um fio entre os dois.
    expect(q.barras[0].inicio).toBeCloseTo((10 / 24) / 11);
    expect(q.barras[0].fim).toBeCloseTo((2 + 12 / 24) / 11);
    expect(q.barras[1].inicio).toBeCloseTo((2 + 14 / 24) / 11);
  });

  it('lote por cima do outro desce uma faixa e acende', () => {
    const q = quadroDosLotes([
      { dataInicio: isoTeresina('2027-01-08', '14:00'), dataFim: isoTeresina('2027-01-10', '12:00') },
      { dataInicio: isoTeresina('2027-01-09', '14:00'), dataFim: isoTeresina('2027-01-11', '12:00') },
    ])!;
    expect(q.faixas).toBe(2);
    expect(q.barras.map((b) => [b.faixa, b.sobreposta])).toEqual([[0, true], [1, true]]);
  });

  it('sem data nenhuma, ou longo demais, não desenha', () => {
    expect(quadroDosLotes([{ dataInicio: '', dataFim: '' }])).toBeNull();
    expect(quadroDosLotes([{ dataInicio: isoTeresina('2027-01-01', '14:00'), dataFim: isoTeresina('2027-04-01', '12:00') }])).toBeNull();
  });

  it('dia curto, dia da semana e hora falada', () => {
    expect(diaCurto('2026-12-28')).toBe('seg, 28/12');
    expect(diaDaSemana('2026-12-28')).toBe('segunda-feira');
    expect(horaFalada('14:00')).toBe('14h');
    expect(horaFalada('09:30')).toBe('9h30');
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

  it('o print do dono: lote 1 esticado até 07/01 acende TODOS os que ficaram por baixo, não só o vizinho', () => {
    const dez = moverLotes(JULHO_2026, '2026-12-28');
    const esticado = [{ ...dez[0], dataFim: isoTeresina('2027-01-07', '12:00') }, ...dez.slice(1)];
    expect([...problemasDosPeriodos(esticado).keys()].sort()).toEqual([1, 2, 3, 4]);
  });
});

describe('nome e link', () => {
  it('o nome sai do mês com MAIS NOITES: 28/12 a 07/01 é janeiro', () => {
    expect(nomeSugeridoDosLotes(moverLotes(JULHO_2026, '2026-12-28'))).toBe('Colônia de Janeiro 2027');
    expect(nomeSugeridoDosLotes(JULHO_2026)).toBe('Colônia de Julho 2026');
    expect(nomeSugeridoDosLotes([])).toBe('');
  });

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

describe('acomodações: cada uma diz o que é', () => {
  const julho = () => agruparEmCartoes(DESENHO_JULHO);
  const travar = (lista: UnidadeConfig[]) => lista.map((u) => ({ ...u, travada: true }));
  const nomes = (lista: readonly UnidadeConfig[]) => lista.map((u) => u.nome);

  it('rascunho: renumera em sequência', () => {
    const r = renumerar([DESENHO_JULHO[0], DESENHO_JULHO[3], DESENHO_JULHO[5]]);
    expect(r.map((u) => u.numero)).toEqual([1, 2, 3]);
  });

  it('com reserva: os números ficam e a nova entra depois do maior', () => {
    const r = renumerar([
      { ...DESENHO_JULHO[0], travada: true },
      { ...DESENHO_JULHO[5], travada: true },
      { ...DESENHO_JULHO[1], numero: 0 },
    ]);
    expect(r.map((u) => u.numero)).toEqual([1, 6, 7]);
  });

  it('a chave da opção é a MESMA do servidor (o teste gêmeo está em colonia-regras.spec.ts)', () => {
    expect(chaveDaCategoria({ tipo: 'Chalé', comodidades: ['TV', 'Ar-condicionado'], capacidade: 6, camas: ' 2 de Casal ' }))
      .toBe('["chale",["ar condicionado","tv"],6,"2 de casal",""]');
    expect(chaveDaCategoria({ tipo: 'Quarto', comodidades: [], capacidade: null, camas: null }))
      .toBe('["quarto",[],null,"",""]');
    expect(chaveDaCategoria({ tipo: 'Chalé', comodidades: [], capacidade: null, camas: null, detalhe: ' De frente para o Mar ' }))
      .toBe('["chale",[],null,"","de frente para o mar"]');
  });

  it('o detalhe separa a opção: o chalé "de frente para o mar" não se mistura com os outros', () => {
    const lista: UnidadeConfig[] = [1, 2, 3].map((numero) => ({
      numero, nome: `Chalé ${numero}`, tipo: 'Chalé', comodidades: ['Ar-condicionado'], capacidade: 6, camas: '',
      detalhe: numero === 3 ? 'De frente para o mar' : '', modoReserva: 'RESERVA_DIRETA',
    }));
    const opcoes = opcoesDeAcomodacao(lista, (u) => ({ ...u, camas: u.camas || null, detalhe: u.detalhe || null }));
    // Iguais em tudo menos no detalhe: a de uma só leva o NOME dela.
    expect(opcoes.map((o) => [o.titulo, o.unidades.map((u) => u.numero), o.detalhe])).toEqual([
      ['Chalé', [1, 2], null],
      ['Chalé 3', [3], 'De frente para o mar'],
    ]);
    expect(resumoDasUnidades(lista)).toBe('3 em cada lote: 2 chalés e Chalé 3.');
  });

  it('empate de títulos: o nome de quem é uma só; o detalhe de quem são várias; senão, número', () => {
    expect(titulosDasOpcoes([
      { tipo: 'Chalé', comodidades: [], capacidade: null, nomes: ['Chalé 1', 'Chalé 2'], detalhe: 'Perto da piscina' },
      { tipo: 'Chalé', comodidades: [], capacidade: null, nomes: ['Chalé 3', 'Chalé 4'], detalhe: 'De frente para o mar' },
    ]).map((t) => t.titulo)).toEqual(['Chalé · Perto da piscina', 'Chalé · De frente para o mar']);
    expect(titulosDasOpcoes([
      { tipo: 'Chalé', comodidades: [], capacidade: null, nomes: ['Chalé Azul'] },
      { tipo: 'Chalé', comodidades: [], capacidade: null, nomes: ['Chalé Verde'] },
    ]).map((t) => t.titulo)).toEqual(['Chalé Azul', 'Chalé Verde']);
  });

  it('o que tem: sem repetir, na ordem das sugestões, e um toque liga e desliga', () => {
    expect(limparComodidades(['  TV ', 'tv', '', null, 'Wi-Fi'])).toEqual(['TV', 'Wi-Fi']);
    expect(ordenarComodidades(['Churrasqueira', 'Micro-ondas', 'TV', 'Ar-condicionado'])).toEqual(['Ar-condicionado', 'TV', 'Churrasqueira', 'Micro-ondas']);
    expect(alternarComodidade(['Ventilador'], 'TV')).toEqual(['Ventilador', 'TV']);
    expect(alternarComodidade(['Ventilador', 'TV'], 'tv')).toEqual(['Ventilador']);
    // Ar e ventilador não brigam: há quarto com os dois.
    expect(alternarComodidade(['Ventilador'], 'Ar-condicionado')).toEqual(['Ar-condicionado', 'Ventilador']);
  });

  it('o item no meio da frase: "com ar-condicionado", "com TV", "com acessibilidade"', () => {
    expect(comodidadeEmFrase('Ar-condicionado')).toBe('ar-condicionado');
    expect(comodidadeEmFrase('TV')).toBe('TV');
    expect(comodidadeEmFrase('Acessível')).toBe('acessibilidade');
    expect(comodidadeEmFrase('Micro-ondas')).toBe('micro-ondas');
    expect(comodidadeEmFrase('TV a cabo')).toBe('TV a cabo');
  });

  it('os títulos das opções: julho continua "com ar" × "com ventilador"; tipos diferentes bastam pelo nome', () => {
    expect(titulosDasOpcoes([
      { tipo: 'Quarto', comodidades: ['Ar-condicionado'], capacidade: null },
      { tipo: 'Quarto', comodidades: ['Ventilador'], capacidade: null },
    ]).map((t) => t.titulo)).toEqual(['Quarto com ar-condicionado', 'Quarto com ventilador']);
    expect(titulosDasOpcoes([
      { tipo: 'Quarto', comodidades: ['Ventilador'], capacidade: 4 },
      { tipo: 'Apartamento', comodidades: ['Ar-condicionado', 'TV'], capacidade: 4 },
      { tipo: 'Chalé', comodidades: ['Ar-condicionado', 'Cozinha'], capacidade: 6 },
    ]).map((t) => t.titulo)).toEqual(['Quarto', 'Apartamento', 'Chalé']);
  });

  it('dois do mesmo tipo: o que um tem e o outro não, depois a lotação — nunca dois títulos iguais', () => {
    const com = titulosDasOpcoes([
      { tipo: 'Chalé', comodidades: ['Ar-condicionado', 'TV', 'Frigobar'], capacidade: 6 },
      { tipo: 'Chalé', comodidades: ['Ar-condicionado'], capacidade: 6 },
    ]);
    expect(com.map((t) => t.titulo)).toEqual(['Chalé com TV e frigobar', 'Chalé']);
    expect(com[0].destaque).toBe('TV');
    expect(titulosDasOpcoes([
      { tipo: 'Chalé', comodidades: ['Ar-condicionado'], capacidade: 4 },
      { tipo: 'Chalé', comodidades: ['Ar-condicionado'], capacidade: 6 },
    ]).map((t) => t.titulo)).toEqual(['Chalé para 4 pessoas', 'Chalé para 6 pessoas']);
    // Só as camas mudam: ganham número, para o filiado poder dizer qual quer.
    expect(titulosDasOpcoes([
      { tipo: 'Chalé', comodidades: [], capacidade: null },
      { tipo: 'Chalé', comodidades: [], capacidade: null },
    ]).map((t) => t.titulo)).toEqual(['Chalé', 'Chalé (2)']);
  });

  it('as opções de julho: 3 com ar diretos; 3 com ventilador, 1 por sorteio', () => {
    const opcoes = opcoesDeAcomodacao(DESENHO_JULHO, (u) => ({ ...u, camas: u.camas || null }));
    expect(opcoes.map((o) => [o.titulo, o.unidades.map((u) => u.numero), o.sorteio])).toEqual([
      ['Quarto com ar-condicionado', [1, 2, 3], 0],
      ['Quarto com ventilador', [4, 5, 6], 1],
    ]);
  });

  it('o resumo diz o desenho em uma frase', () => {
    expect(resumoDasUnidades(DESENHO_JULHO))
      .toBe('6 em cada lote: 3 quartos com ar-condicionado e 3 quartos com ventilador (1 por sorteio).');
    const chales = DESENHO_JULHO.slice(0, 3).map((u) => ({ ...u, tipo: 'Chalé', nome: `Chalé ${u.numero}` }));
    expect(resumoDasUnidades(chales)).toBe('Em cada lote: 3 chalés.');
    expect(resumoDasUnidades([...DESENHO_JULHO.slice(0, 2), { ...chales[0], numero: 3 }]))
      .toBe('3 em cada lote: 2 quartos e 1 chalé.'); // um tipo de quarto só: o tipo basta
    expect(resumoDasUnidades([])).toBe('Nenhuma acomodação ainda.');
  });

  it('as palavras da página: "seu chalé" quando todos são chalés; "sua acomodação" quando misturam', () => {
    expect(palavrasDaTemporada(['Chalé', 'Chalé'])).toMatchObject({ singular: 'chalé', plural: 'chalés', seu: 'seu', um: 'um' });
    expect(palavrasDaTemporada(['Quarto', 'Chalé'])).toMatchObject({ singular: 'acomodação', plural: 'acomodações', seu: 'sua', um: 'uma' });
    expect(palavrasDaTemporada([]).singular).toBe('acomodação');
    expect(contar(1, palavrasDaTemporada(['Quarto']))).toBe('1 quarto');
  });

  it('julho, lido de uma API que só conhece o ar/ventilador, vira o que sempre foi', () => {
    const t = { unidadeNome: 'Quarto', estruturaUnidade: '2 camas de casal, 1 cama de solteiro e suportes para redes' };
    expect(unidadeDaConfiguracao({ numero: 4, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA', travada: true }, t)).toEqual({
      numero: 4, nome: 'Quarto 4', tipo: 'Quarto', comodidades: ['Ventilador'], capacidade: null,
      camas: t.estruturaUnidade, detalhe: '', modoReserva: 'RESERVA_DIRETA', travada: true, comodidadesGravadas: ['Ventilador'],
    });
    // A API nova: o que veio dela manda, e a temporada não se mete.
    expect(unidadeDaConfiguracao(
      { numero: 2, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA', tipo: 'Chalé', nome: 'Chalé Azul', comodidades: ['TV', 'tv', 'Ar-condicionado'], capacidade: 6, camas: null },
      t,
    )).toMatchObject({ nome: 'Chalé Azul', tipo: 'Chalé', comodidades: ['TV', 'Ar-condicionado'], capacidade: 6, camas: '' });
    expect(acomodacaoDe({ numero: 3, tipo: 'Chalé' }).nome).toBe('Chalé 3');
    expect(acomodacaoDe({ numero: 6, climatizacao: 'VENTILADOR' }, null))
      .toEqual({ tipo: 'Quarto', nome: 'Quarto 6', comodidades: ['Ventilador'], capacidade: null, camas: null, detalhe: null });
  });

  it('o rótulo que cabe no celular', () => {
    expect(rotuloCurto('Chalé 2')).toBe('C2');
    expect(rotuloCurto('Apto 101')).toBe('A101');
    expect(rotuloCurto('Quarto 10')).toBe('Q10');
    expect(rotuloCurto('Suíte Master')).toBe('SM');
  });

  it('o formulário abre julho em dois cartões: "com ar" e "com ventilador"', () => {
    const cartoes = cartoesDasUnidades(julho());
    expect(cartoes.map((c) => [c.grupo, c.unidades.length, c.sorteio])).toEqual([['g1', 3, 0], ['g2', 3, 1]]);
  });

  it('mais um no cartão: copia o cartão e entra antes do sorteio (rascunho renumera e renomeia)', () => {
    const r = quantidadeNoCartao(julho(), 'g2', 4);
    expect(r.map((u) => [u.numero, u.nome, u.comodidades[0], u.modoReserva === 'SORTEIO_OU_MANUAL'])).toEqual([
      [1, 'Quarto 1', 'Ar-condicionado', false], [2, 'Quarto 2', 'Ar-condicionado', false], [3, 'Quarto 3', 'Ar-condicionado', false],
      [4, 'Quarto 4', 'Ventilador', false], [5, 'Quarto 5', 'Ventilador', false], [6, 'Quarto 6', 'Ventilador', false],
      [7, 'Quarto 7', 'Ventilador', true],
    ]);
    // Menos: sai primeiro a de reserva direta do fim; o sorteio fica.
    const menos = quantidadeNoCartao(r, 'g2', 2);
    expect(menos.filter((u) => u.grupo === 'g2').map((u) => u.modoReserva)).toEqual(['RESERVA_DIRETA', 'SORTEIO_OU_MANUAL']);
  });

  it('com reserva: a nova ganha o próximo número e o primeiro nome livre; a reservada não sai', () => {
    const r = quantidadeNoCartao(travar(julho()), 'g2', 4);
    const nova = r.find((u) => !u.travada)!;
    expect([nova.numero, nova.nome]).toEqual([7, 'Quarto 7']);
    expect(nomes(r)).toContain('Quarto 6');
    expect(quantidadeNoCartao(travar(julho()), 'g2', 1)).toHaveLength(6);
    expect(removerCartao(travar(julho()), 'g1')).toHaveLength(6);
  });

  it('o sorteio de cada cartão: as do fim; a reservada não muda de jeito', () => {
    const r = sorteioNoCartao(julho(), 'g1', 1);
    expect(r.filter((u) => u.grupo === 'g1').map((u) => u.modoReserva)).toEqual(['RESERVA_DIRETA', 'RESERVA_DIRETA', 'SORTEIO_OU_MANUAL']);
    expect(sorteioNoCartao(julho(), 'g2', 0).every((u) => u.modoReserva === 'RESERVA_DIRETA')).toBe(true);
    expect(sorteioNoCartao(travar(julho()), 'g2', 0)).toEqual(travar(julho()));
  });

  it('mudar o tipo do cartão refaz os nomes automáticos; quem tem reserva fica como está e só ganha coisas', () => {
    const r = mudarCartao(julho(), 'g1', { tipo: 'Chalé' });
    expect(nomes(r)).toEqual(['Chalé 1', 'Chalé 2', 'Chalé 3', 'Quarto 1', 'Quarto 2', 'Quarto 3']);
    const travado = mudarCartao(travar(julho()), 'g1', { tipo: 'Chalé', comodidades: ['TV'] });
    expect(travado[0]).toMatchObject({ tipo: 'Quarto', nome: 'Quarto 1', comodidades: ['Ar-condicionado', 'TV'] });
  });

  it('com reserva, o que acabou de entrar ainda pode sair — o cadeado é do que estava gravado', () => {
    const gravado = julho().map((u) => ({ ...u, travada: true, comodidadesGravadas: [...u.comodidades] }));
    const comTv = mudarCartao(gravado, 'g2', { comodidades: ['Ventilador', 'TV'] });
    expect(cartoesDasUnidades(comTv)[1].comodidadesTravadas).toEqual(['Ventilador']);
    const semTv = mudarCartao(comTv, 'g2', { comodidades: ['Ventilador'] });
    expect(semTv.filter((u) => u.grupo === 'g2').map((u) => u.comodidades)).toEqual([['Ventilador'], ['Ventilador'], ['Ventilador']]);
    // O que estava gravado não sai nem se alguém tentar.
    expect(mudarCartao(gravado, 'g2', { comodidades: [] })[3].comodidades).toEqual(['Ventilador']);
  });

  it('outra acomodação: um tipo que ainda não está na temporada, com nome e número próprios', () => {
    const { unidades, grupo } = novoCartao(julho());
    const nova = unidades.find((u) => u.grupo === grupo)!;
    expect([grupo, nova.tipo, nova.nome, nova.numero, nova.comodidades]).toEqual(['g3', 'Apartamento', 'Apartamento 1', 7, []]);
    expect(removerCartao(unidades, grupo)).toHaveLength(6);
  });

  it('deixar uma diferente: sai do cartão das iguais para um só dela, logo depois, com tudo o que tinha', () => {
    const { unidades, grupo } = separarUnidade(julho(), 2);
    expect(grupo).toBe('g3');
    // Rascunho: vai para depois do cartão dela e a numeração se refaz em sequência.
    expect(unidades.map((u) => [u.numero, u.nome, u.grupo])).toEqual([
      [1, 'Quarto 1', 'g1'], [2, 'Quarto 2', 'g1'], [3, 'Quarto 3', 'g3'],
      [4, 'Quarto 4', 'g2'], [5, 'Quarto 5', 'g2'], [6, 'Quarto 6', 'g2'],
    ]);
    const separada = unidades.find((u) => u.grupo === 'g3')!;
    expect(separada.comodidades).toEqual(['Ar-condicionado']);
    // Daí ela muda sozinha: o detalhe só dela.
    const mudou = mudarCartao(unidades, 'g3', { detalhe: 'Térreo' });
    expect(mudou.filter((u) => u.detalhe === 'Térreo')).toHaveLength(1);
    // Sozinha no cartão, nada a separar.
    expect(separarUnidade(mudou, separada.numero).grupo).toBeNull();
  });

  it('o nome à mão: apagar para reescrever não traz o automático de volta; renomear um não faz os outros pularem', () => {
    const apagado = renomearUnidade(julho(), 1, '');
    expect(apagado[0].nome).toBe('');
    expect(concluirNome(apagado, 1)[0].nome).toBe('Quarto 1');
    const suite = concluirNome(renomearUnidade(julho(), 1, '  Suíte   Master '), 1);
    expect(nomes(suite)).toEqual(['Suíte Master', 'Quarto 2', 'Quarto 3', 'Quarto 4', 'Quarto 5', 'Quarto 6']);
    // Com reserva, o nome não muda (pode estar num comprovante).
    expect(renomearUnidade(travar(julho()), 1, 'Outro')[0].nome).toBe('Quarto 1');
  });

  it('antes de salvar: nome vazio vira o automático; nome repetido é apontado', () => {
    const vazio = julho().map((u, i) => (i === 2 ? { ...u, nome: '   ', nomeProprio: true } : u));
    expect(unidadesParaSalvar(vazio)[2].nome).toBe('Quarto 3');
    const repetido = julho().map((u, i) => (i === 1 ? { ...u, nome: 'quarto 1', nomeProprio: true } : u));
    expect(nomeRepetido(repetido)).toBe('quarto 1');
    expect(nomeRepetido(julho())).toBeNull();
  });

  it('o título do sorteio: julho continua "Quarto 6 (Ventilador)"; várias vagas dizem quantas', () => {
    const descrever = (u: UnidadeConfig) => ({ ...u, camas: u.camas || null });
    expect(tituloDoSorteio(vagasDeSorteio(DESENHO_JULHO, descrever))).toBe('Sorteio do Quarto 6 (Ventilador)');
    const chale = { ...DESENHO_JULHO[0], numero: 7, tipo: 'Chalé', nome: 'Chalé 1', modoReserva: 'SORTEIO_OU_MANUAL' as const };
    expect(tituloDoSorteio(vagasDeSorteio([chale, { ...chale, numero: 8, nome: 'Chalé 2' }], descrever))).toBe('Sorteio de 2 chalés');
    expect(tituloDoSorteio(vagasDeSorteio([...DESENHO_JULHO, chale], descrever))).toBe('Sorteio de 2 acomodações');
    expect(tituloDoSorteio(vagasDeSorteio(DESENHO_JULHO.slice(0, 5), descrever))).toBeNull();
    expect(tituloDoSorteio([{ nome: 'Suíte Master', tipo: 'Quarto', comodidades: ['Ar-condicionado'] }])).toBe('Sorteio — Suíte Master (Ar-condicionado)');
  });
});

/**
 * O QUARTO RESERVA DA DIRETORIA no formulário (26/12/2026): "de maneira
 * genérica, que possa ser usado em outras vezes". Na temporada nova ele já
 * nasce guardado; nas que existem, o painel manda e o formulário só respeita.
 */
describe('o quarto reserva da diretoria no formulário', () => {
  const julho = () => agruparEmCartoes(DESENHO_JULHO);
  const jeito = (l: readonly UnidadeConfig[], grupo = 'g2') =>
    l.filter((u) => u.grupo === grupo).map((u) => `${u.numero}${u.guardada ? ' guardado' : u.modoReserva === 'SORTEIO_OU_MANUAL' ? ' sorteio' : ''}`);
  /** Seis quartos iguais, como janeiro de 2027. */
  const seis = (mudar: (u: UnidadeConfig) => Partial<UnidadeConfig> = () => ({})) =>
    agruparEmCartoes(DESENHO_JULHO.map((u) => ({ ...u, comodidades: ['Ar-condicionado'], modoReserva: 'RESERVA_DIRETA' as const, ...mudar(u) })));

  it('guardar: a última de reserva direta; o sorteio só encolhe quando não há outra', () => {
    expect(jeito(guardadasNoCartao(julho(), 'g2', 1))).toEqual(['4', '5 guardado', '6 sorteio']);
    expect(jeito(guardadasNoCartao(julho(), 'g2', 2))).toEqual(['4 guardado', '5 guardado', '6 sorteio']);
    expect(jeito(guardadasNoCartao(julho(), 'g2', 3))).toEqual(['4 guardado', '5 guardado', '6 guardado']);
    expect(jeito(guardadasNoCartao(seis(), 'g1', 1), 'g1')).toEqual(['1', '2', '3', '4', '5', '6 guardado']);
    // Só o cartão tocado muda.
    expect(guardadasNoCartao(julho(), 'g2', 3).filter((u) => u.grupo === 'g1').some((u) => u.guardada)).toBe(false);
  });

  it('de um em um, voltar desfaz na ordem contrária — e o sorteio volta a ser sorteio', () => {
    let l = julho();
    for (const n of [1, 2, 3]) l = guardadasNoCartao(l, 'g2', n);
    expect(cartoesDasUnidades(l)[1]).toMatchObject({ guardadas: 3, sorteio: 0 });
    l = guardadasNoCartao(l, 'g2', 2);
    expect(jeito(l)).toEqual(['4 guardado', '5 guardado', '6 sorteio']);
    l = guardadasNoCartao(l, 'g2', 1);
    expect(jeito(l)).toEqual(['4', '5 guardado', '6 sorteio']);
    expect(jeito(guardadasNoCartao(l, 'g2', 0))).toEqual(['4', '5', '6 sorteio']);
  });

  it('o sorteio do cartão é entre as que não estão guardadas', () => {
    const l = guardadasNoCartao(julho(), 'g2', 1);
    expect(cartoesDasUnidades(l)[1]).toMatchObject({ sorteio: 1, guardadas: 1 });
    // Mais um no sorteio: o 4. O guardado (5) não é tocado, e fica antes dos de sorteio.
    const mais = sorteioNoCartao(l, 'g2', 2);
    expect(mais.filter((u) => u.guardada)).toHaveLength(1);
    expect(cartoesDasUnidades(mais)[1]).toMatchObject({ sorteio: 2, guardadas: 1 });
    expect(cartoesDasUnidades(sorteioNoCartao(mais, 'g2', 3))[1]).toMatchObject({ sorteio: 2, guardadas: 1 });
  });

  it('diminuir a quantidade: o quarto da diretoria é o último a sair; aumentar não guarda ninguém', () => {
    const l = guardadasNoCartao(seis(), 'g1', 1);
    expect(jeito(quantidadeNoCartao(l, 'g1', 3), 'g1')).toEqual(['1', '2', '3 guardado']);
    expect(jeito(quantidadeNoCartao(l, 'g1', 1), 'g1')).toEqual(['1 guardado']);
    expect(cartoesDasUnidades(quantidadeNoCartao(l, 'g1', 8))[0]).toMatchObject({ guardadas: 1 });
  });

  it('o que está guardado no painel não sai da temporada nem troca de número', () => {
    // Sem reserva nenhuma, mas com o Quarto 6 guardado nos Lotes 1 e 3.
    const l = seis((u) => ({ guardadaNos: u.numero === 6 ? [1, 3] : [], guardada: false }));
    expect(cartoesDasUnidades(l)[0]).toMatchObject({ naoSaem: 1, travadas: 0, guardadas: 0 });
    // Tirar um: some o 5, e o 6 continua o Quarto 6 — é por ele que o painel o chama.
    expect(quantidadeNoCartao(l, 'g1', 5).map((u) => [u.numero, u.nome])).toEqual([1, 2, 3, 4, 6].map((n) => [n, `Quarto ${n}`]));
    expect(quantidadeNoCartao(l, 'g1', 1).map((u) => u.nome)).toEqual(['Quarto 6']);
    expect(removerCartao(l, 'g1').map((u) => u.nome)).toEqual(['Quarto 6']);
    // Uma nova entra depois do maior, com nome próprio — e nasce aberta.
    const nova = quantidadeNoCartao(l, 'g1', 7).find((u) => !u.guardadaNos)!;
    expect([nova.numero, nova.nome, !!nova.guardada]).toEqual([7, 'Quarto 7', false]);
  });

  it('na temporada que já existe, o contador só mexe no que é novo', () => {
    const existentes = seis((u) => ({ travada: true, guardadaNos: u.numero === 6 ? [1] : [], ...(u.numero === 6 ? { guardada: true } : {}) }));
    expect(guardadasNoCartao(existentes, 'g1', 3)).toBe(existentes);
    const comNova = quantidadeNoCartao(existentes, 'g1', 7);
    const r = guardadasNoCartao(comNova, 'g1', 1);
    expect(r.filter((u) => u.guardada).map((u) => u.numero).sort()).toEqual([6, 7]);
    expect(guardadasNoCartao(r, 'g1', 0).filter((u) => u.guardada).map((u) => u.numero)).toEqual([6]);
  });

  it('deixar uma diferente: o guardado vai guardado para o cartão dele', () => {
    const l = guardadasNoCartao(seis(), 'g1', 1);
    const { unidades, grupo } = separarUnidade(l, 6);
    expect(unidades.filter((u) => u.grupo === grupo).map((u) => u.guardada)).toEqual([true]);
    expect(cartoesDasUnidades(unidades).map((c) => c.guardadas)).toEqual([0, 1]);
  });

  it('o resumo diz os dois: por sorteio e guardado', () => {
    expect(resumoDasUnidades(guardadasNoCartao(julho(), 'g2', 1)))
      .toBe('6 em cada lote: 3 quartos com ar-condicionado e 3 quartos com ventilador (1 por sorteio, 1 guardado para a diretoria).');
    expect(resumoDasUnidades(guardadasNoCartao(seis(), 'g1', 2))).toBe('Em cada lote: 6 quartos (2 guardados para a diretoria).');
    expect(resumoDasUnidades(guardadasNoCartao(seis(), 'g1', 6))).toBe('Em cada lote: 6 quartos (guardados para a diretoria).');
  });

  it('lote a lote: no que já existe vale o painel; no lote novo e na acomodação nova, como ela nasce', () => {
    const seisGuardado = { guardada: true, guardadaNos: [1, 3] };
    expect(guardadaNoLote(seisGuardado, { id: 'l1', numero: 1 })).toBe(true);
    expect(guardadaNoLote(seisGuardado, { id: 'l2', numero: 2 })).toBe(false);
    expect(guardadaNoLote(seisGuardado, {})).toBe(true);
    // Guardado num lote só não é a regra da temporada: o lote novo nasce aberto.
    expect(guardadaNoLote({ guardada: false, guardadaNos: [1] }, {})).toBe(false);
    // Acomodação nova: guardada em todos, inclusive nos lotes que já existem.
    expect(guardadaNoLote({ guardada: true }, { id: 'l2', numero: 2 })).toBe(true);
    expect(guardadaNoLote({}, { id: 'l2', numero: 2 })).toBe(false);
  });

  describe('a frase de cada lote', () => {
    const frase = (l: readonly UnidadeConfig[], sorteio = false) => explicacaoDoLote({ sorteio }, l, palavrasDaTemporada(l.map((u) => u.tipo)));

    it('sem ninguém guardado, a de sempre', () => {
      expect(frase(seis())).toBe('Pelo formulário, por ordem de chegada.');
      expect(frase(julho())).toBe('Pelo formulário, por ordem de chegada; 1 por sorteio quando as diretas acabarem.');
      expect(frase(seis(), true)).toBe('Os 6 quartos deste lote vão a sorteio — a fila abre junto com o link.');
      expect(frase(seis().slice(0, 1), true)).toBe('O quarto deste lote vai a sorteio — a fila abre junto com o link.');
    });

    it('com guardado: a conta já vem sem ele', () => {
      const um = guardadasNoCartao(seis(), 'g1', 1);
      expect(frase(um)).toBe('Pelo formulário, por ordem de chegada; 1 guardado para a diretoria.');
      expect(frase(um, true)).toBe('5 quartos deste lote vão a sorteio e 1 fica com a diretoria — a fila abre junto com o link.');
      expect(frase(guardadasNoCartao(seis(), 'g1', 5), true)).toBe('1 quarto deste lote vai a sorteio e 5 ficam com a diretoria — a fila abre junto com o link.');
      expect(frase(guardadasNoCartao(julho(), 'g2', 1)))
        .toBe('Pelo formulário, por ordem de chegada; 1 por sorteio quando as diretas acabarem e 1 guardado para a diretoria.');
    });

    it('tudo guardado: nada vai ao link', () => {
      expect(frase(guardadasNoCartao(seis(), 'g1', 6))).toBe('Os 6 quartos deste lote ficam com a diretoria: nada vai ao link.');
      expect(frase(guardadasNoCartao(seis().slice(0, 1), 'g1', 1), true)).toBe('O quarto deste lote fica com a diretoria: nada vai ao link.');
    });

    it('tipos misturados são "acomodações": guardada, no feminino', () => {
      const mistura = guardadasNoCartao([...seis().slice(0, 2), ...novoCartao(seis().slice(0, 2)).unidades.slice(2)], 'g2', 1);
      expect(frase(mistura)).toBe('Pelo formulário, por ordem de chegada; 1 guardada para a diretoria.');
    });
  });

  it('da API para a tela: o que está guardado e onde; sem o campo (API anterior), nada', () => {
    const t = { unidadeNome: 'Quarto', estruturaUnidade: null };
    const u = { numero: 6, modoReserva: 'RESERVA_DIRETA' as const, tipo: 'Quarto', nome: 'Quarto 6', comodidades: [] };
    expect(unidadeDaConfiguracao({ ...u, guardada: true, guardadaNos: [1, 3, 4, 5] }, t)).toMatchObject({ guardada: true, guardadaNos: [1, 3, 4, 5] });
    const antiga = unidadeDaConfiguracao(u, t);
    expect('guardada' in antiga || 'guardadaNos' in antiga).toBe(false);
  });

  it('ao salvar, o quarto da diretoria continua sendo ele', () => {
    const l = guardadasNoCartao(seis(), 'g1', 1);
    expect(unidadesParaSalvar(l).map((u) => !!u.guardada)).toEqual([false, false, false, false, false, true]);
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

describe('os lotes como vão ao servidor — o sorteio só quando precisa (24/12/2026)', () => {
  const sexta = { id: 'L1', dataInicio: '2027-01-22T14:00:00-03:00', dataFim: '2027-01-24T12:00:00-03:00' };
  const domingo = { id: 'L2', dataInicio: '2027-01-24T14:00:00-03:00', dataFim: '2027-01-26T12:00:00-03:00' };

  it('ninguém marcou sorteio: sai como sempre saiu (a API anterior não recusa nada)', () => {
    const lista = [{ ...sexta, sorteio: false }, domingo, { dataInicio: domingo.dataFim, dataFim: '2027-01-28T12:00:00-03:00' }];
    expect(periodosParaSalvar(lista, [sexta, domingo])).toEqual([
      { id: 'L1', dataInicio: sexta.dataInicio, dataFim: sexta.dataFim },
      { id: 'L2', dataInicio: domingo.dataInicio, dataFim: domingo.dataFim },
      { dataInicio: domingo.dataFim, dataFim: '2027-01-28T12:00:00-03:00' },
    ]);
  });

  it('marcado vai `true`; desmarcado de um que ERA de sorteio vai `false`; o resto não leva o campo', () => {
    const iniciais = [{ ...sexta, sorteio: true }, domingo];
    const lista = [{ ...sexta, sorteio: false }, { ...domingo, sorteio: true }, { dataInicio: 'x', dataFim: 'y', sorteio: true }];
    expect(periodosParaSalvar(lista, iniciais)).toEqual([
      { id: 'L1', dataInicio: sexta.dataInicio, dataFim: sexta.dataFim, sorteio: false },
      { id: 'L2', dataInicio: domingo.dataInicio, dataFim: domingo.dataFim, sorteio: true },
      { dataInicio: 'x', dataFim: 'y', sorteio: true },
    ]);
  });
});

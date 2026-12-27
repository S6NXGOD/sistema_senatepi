import { CTX, Linha, TEM, de, janeiro2027 } from './fixture-janeiro-2027';

/**
 * O QUARTO RESERVA DA DIRETORIA (26/12/2026).
 *
 * "São 6 quartos disponíveis, porém queríamos deixar 1 reservado já para um
 * diretor. Divulgamos o link e um dos lotes esgotou rápido. Decidimos não tirar
 * ninguém, mas queria poder deixar no sistema 1 quarto reserva, que ele não
 * entra no sorteio e nem fica disponível para reservar no lote."
 *
 * Aqui o SERVIÇO roda de verdade sobre um banco em memória (`fixture-janeiro-2027`):
 * ler o fonte e achar a palavra "guardado" não provaria que o quarto não vaza.
 */

// ---------------------------------------------------------------------------

describe('o pedido: um quarto reserva em cada lote, sem tirar ninguém do que esgotou', () => {
  it('guarda onde há vaga; no lote cheio diz por quê — e as 9 reservas continuam de pé', async () => {
    const j = janeiro2027();
    const antes = j.vivas().map((r) => r.id);
    const r = await j.guardar('l1q6', 'l2q6', 'l3q6', 'l4q6', 'l5q6');
    expect(r.guardados.map((g) => `${g.nome} do Lote ${g.lote}`)).toEqual([
      'Quarto 6 do Lote 1', 'Quarto 6 do Lote 3', 'Quarto 6 do Lote 4', 'Quarto 6 do Lote 5',
    ]);
    expect(r.recusados).toEqual([{ quartoId: 'l2q6', motivo: 'Quarto 6 do Lote 2 já tem reserva: ninguém sai da vaga.' }]);
    expect(j.vivas().map((x) => x.id)).toEqual(antes);
  });

  it('a página pública vê um lote de 5: nas vagas, no sorteio e na lista de quartos', async () => {
    const j = janeiro2027();
    await j.guardar('l1q6', 'l3q6');
    expect(await j.vitrine(1)).toMatchObject({ sorteioTotal: 5, sorteioLivres: 5, sorteioHabilitado: true, esgotado: false });
    const tres = await j.vitrine(3);
    expect(tres.quartos.map((q) => [q.numero, q.disponivel])).toEqual([[1, false], [2, false], [3, false], [4, true], [5, true]]);
    expect(await j.vitrine(2)).toMatchObject({ esgotado: true });
    // Nada do que é da diretoria sai para quem visita o link.
    const tudo = JSON.stringify(await j.colonia.disponibilidade('janeiro-2027'));
    expect(tudo).not.toContain('l1q6');
    expect(tudo).not.toMatch(/guardado|Diretor de eventos|Francisca/i);
  });

  it('o painel mostra o quarto, para quem é e quem guardou; a auditoria registra', async () => {
    const j = janeiro2027();
    await j.guardar('l1q6');
    const q = (await j.painel(1)).quartos.find((x) => x.numero === 6)!;
    expect(q).toMatchObject({ ocupado: false, guardado: { motivo: 'Diretor de eventos', por: 'Francisca' } });
    expect((await j.painel(1)).quartos.filter((x) => x.guardado)).toHaveLength(1);
    expect(j.b.auditoria.at(-1)).toMatchObject({
      entidade: 'ColoniaQuarto', entidadeId: 'l1q6', userId: 'u-diretoria',
      descricao: 'Quarto 6 do Lote 1 guardado para a diretoria — Diretor de eventos',
    });
  });

  it('guardar de novo não é erro e não troca quem guardou nem o motivo', async () => {
    const j = janeiro2027();
    await j.guardar('l1q6');
    const antes = { ...j.quarto('l1q6') };
    const registros = j.b.auditoria.length;
    const r = await j.colonia.guardarQuartos({ quartoIds: ['l1q6'], motivo: 'outro' }, { userId: 'u-outro' });
    expect(r).toMatchObject({ guardados: [{ quartoId: 'l1q6' }], recusados: [] });
    expect(j.quarto('l1q6')).toEqual(antes);
    expect(j.b.auditoria).toHaveLength(registros);
  });
});

describe('guardar com a temporada sendo editada no mesmo instante', () => {
  it('o quarto que saiu da temporada com a tela aberta volta com o motivo — e os outros são guardados', async () => {
    const j = janeiro2027();
    const r = await j.guardar('l1q6', 'sumiu', 'l3q6');
    expect(r.guardados.map((g) => g.quartoId)).toEqual(['l1q6', 'l3q6']);
    expect(r.recusados).toEqual([{ quartoId: 'sumiu', motivo: 'Acomodação não encontrada — recarregue a página.' }]);
  });

  it('entra na fila de quem salva a configuração: quando chega a vez, o quarto já não existe', async () => {
    const j = janeiro2027();
    // Quem salvou a configuração estava com a trava e tirou o Quarto 6 da temporada.
    const executar = j.b.prisma.$executeRaw;
    j.b.prisma.$executeRaw = async (sql: TemplateStringsArray, ...valores: unknown[]) => {
      await executar(sql, ...valores);
      if (valores[0] === 'colonia-config:t') j.b.t.quartos = j.b.t.quartos.filter((q) => q.numero !== 6);
    };
    const r = await j.guardar('l1q6');
    expect(r).toEqual({ guardados: [], recusados: [{ quartoId: 'l1q6', motivo: 'Acomodação não encontrada — recarregue a página.' }] });
  });
});

describe('o quarto guardado não vaza por nenhum dos caminhos que dão vaga', () => {
  it('reserva direta com a página aberta nele: a pessoa fica com outro igual', async () => {
    const j = janeiro2027();
    await j.guardar('l3q4');
    const r = await j.reservar('l3q4', 1);
    expect(r.quartoId).toBe('l3q5');
    expect(j.vivas('l3').some((x) => x.quartoId === 'l3q4')).toBe(false);
  });

  it('só sobrou o guardado: a reserva é recusada, sem dizer que é da diretoria', async () => {
    const j = janeiro2027();
    await j.guardar('l3q6');
    await j.reservar('l3q4', 1);
    await j.reservar('l3q5', 2);
    expect(await j.vitrine(3)).toMatchObject({ esgotado: true });
    await expect(j.reservar('l3q6', 3)).rejects.toThrow('Esta acomodação não está mais disponível neste lote.');
    expect(j.vivas('l3')).toHaveLength(5);
  });

  it('sorteio: 8 inscritos para 6 quartos com 1 guardado → 5 contemplados, 3 suplentes, e o guardado fora', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 8));
    await j.guardar('l1q6');
    const r = await j.colonia.realizarSorteio('l1', CTX);
    expect(r.vencedores).toHaveLength(5);
    expect(r.suplentes).toHaveLength(3);
    expect(j.vivas('l1').map((x) => x.quartoId).sort()).toEqual(['l1q1', 'l1q2', 'l1q3', 'l1q4', 'l1q5']);
  });

  it('suplente: quando um contemplado desiste, ele fica com o quarto dele — não com o guardado', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 8));
    await j.guardar('l1q6');
    await j.colonia.realizarSorteio('l1', CTX);
    const saiu = j.vivas('l1')[0];
    const r = await j.colonia.cancelarReserva(saiu.id, {}, CTX);
    expect(r.suplentePromovido).toMatchObject({ posicaoSuplente: 1 });
    expect(j.vivas('l1').find((x) => x.id === r.suplentePromovido!.reservaId)!.quartoId).toBe(saiu.quartoId);
    expect(j.quarto('l1q6').guardado).toBe(true);
  });

  it('com todos os quartos do sorteio guardados, a fila não abre e o sorteio não roda', async () => {
    const j = janeiro2027();
    await j.guardar(...de(1, 6).map((n) => `l4q${n}`));
    expect(await j.vitrine(4)).toMatchObject({ quartos: [], sorteioTotal: 0, sorteioHabilitado: false, esgotado: true });
    await expect(j.inscrever('l4', 1)).rejects.toThrow('já foram preenchidas');
    await expect(j.colonia.realizarSorteio('l4', CTX)).rejects.toThrow('libere um para sortear');
  });
});

describe('a diretoria aloca quem quiser no quarto dela', () => {
  it('com gente inscrita no sorteio: no guardado pode, nos outros não fura a fila', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', 1, 2);
    await j.guardar('l1q6');
    await expect(j.alocar('l1q5', 50)).rejects.toThrow('não pode furar a fila');
    await j.alocar('l1q6', 50);
    expect(j.vivas('l1')).toMatchObject([{ quartoId: 'l1q6', alocacaoManual: true, nomeCompleto: 'Pessoa 50' }]);
    // O sorteio dos outros cinco segue de pé, com as duas pessoas na fila.
    expect(await j.vitrine(1)).toMatchObject({ sorteioTotal: 5, sorteioLivres: 5, sorteioHabilitado: true });
    expect(j.fila('l1')).toHaveLength(2);
  });

  it('cancelar a reserva do diretor devolve o quarto à diretoria: nem link, nem suplente', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 8));
    await j.guardar('l1q6');
    const diretor = await j.alocar('l1q6', 50);
    await j.colonia.realizarSorteio('l1', CTX);
    const r = await j.colonia.cancelarReserva(diretor.id, {}, CTX);
    expect(r).toMatchObject({ suplentePromovido: null, quartoGuardado: true });
    expect(j.vivas('l1')).toHaveLength(5);
    expect(j.fila('l1', 'NAO_SORTEADO')).toHaveLength(3);
    expect(j.quarto('l1q6')).toMatchObject({ guardado: true, guardadoMotivo: 'Diretor de eventos' });
  });
});

describe('o lote que esgotou: guardar na hora em que alguém desiste', () => {
  it('a vaga não volta ao link nem por um segundo — e a reserva cancelada continua registrada', async () => {
    const j = janeiro2027();
    const r = await j.colonia.cancelarReserva('r6', { motivo: 'Desistiu', guardar: true, motivoGuardado: ' Diretor  de eventos ' }, CTX);
    expect(r).toMatchObject({ status: 'CANCELADA_ADMIN', quartoGuardado: true, suplentePromovido: null });
    expect(j.quarto('l2q6')).toMatchObject({ guardado: true, guardadoMotivo: 'Diretor de eventos', guardadoPor: 'u-diretoria' });
    expect(await j.vitrine(2)).toMatchObject({ esgotado: true });
    await expect(j.reservar('l2q6', 1)).rejects.toThrow('não está mais disponível');
    await j.alocar('l2q6', 50);
    expect(j.vivas('l2')).toHaveLength(6);
  });

  it('sem marcar, tudo como sempre: a vaga volta ao link na hora', async () => {
    const j = janeiro2027();
    const r = await j.colonia.cancelarReserva('r6', {}, CTX);
    expect(r.quartoGuardado).toBe(false);
    expect((await j.vitrine(2)).quartos.find((q) => q.numero === 6)).toMatchObject({ disponivel: true });
    await j.reservar('l2q6', 1);
  });

  it('num lote já sorteado, guardar deixa os suplentes esperando; não guardar chama o primeiro', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 8));
    await j.colonia.realizarSorteio('l1', CTX);
    const [a, bb] = j.vivas('l1');
    expect((await j.colonia.cancelarReserva(a.id, { guardar: true }, CTX)).suplentePromovido).toBeNull();
    expect(j.fila('l1', 'NAO_SORTEADO')).toHaveLength(2);
    expect((await j.colonia.cancelarReserva(bb.id, {}, CTX)).suplentePromovido).toMatchObject({ posicaoSuplente: 1 });
  });

  it('cancelar duas vezes é recusado e não mexe no quarto', async () => {
    const j = janeiro2027();
    await j.colonia.cancelarReserva('r6', {}, CTX);
    await expect(j.colonia.cancelarReserva('r6', { guardar: true }, CTX)).rejects.toThrow('já está cancelada');
    expect(j.quarto('l2q6').guardado).toBe(false);
  });
});

describe('liberar devolve o quarto para quem é de direito', () => {
  it('reserva direta: volta ao link', async () => {
    const j = janeiro2027();
    await j.guardar('l3q6');
    const r = await j.colonia.liberarQuarto('l3q6', CTX);
    expect(r).toMatchObject({ nome: 'Quarto 6', lote: 3, suplentePromovido: null });
    expect(j.quarto('l3q6')).toMatchObject({ guardado: false, guardadoMotivo: null, guardadoEm: null, guardadoPor: null });
    expect((await j.vitrine(3)).quartos.find((q) => q.numero === 6)).toMatchObject({ disponivel: true });
  });

  it('antes do sorteio: volta a ser sorteado', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 8));
    await j.guardar('l1q6');
    await j.colonia.liberarQuarto('l1q6', CTX);
    expect((await j.colonia.realizarSorteio('l1', CTX)).vencedores).toHaveLength(6);
  });

  it('depois do sorteio: é do primeiro suplente, que sai das outras filas', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 6));
    await j.inscrever('l4', ...de(1, 6));
    await j.guardar('l1q6');
    await j.colonia.realizarSorteio('l1', CTX);
    const primeiro = j.fila('l1', 'NAO_SORTEADO')[0];
    const r = await j.colonia.liberarQuarto('l1q6', CTX);
    expect(r.suplentePromovido).toMatchObject({ cpf: primeiro.cpf, posicaoSuplente: 1, saiuDasFilas: [4] });
    expect(j.vivas('l1').find((x) => x.quartoId === 'l1q6')).toMatchObject({ cpf: primeiro.cpf, origem: 'SORTEIO' });
    expect(j.quarto('l1q6').guardado).toBe(false);
    expect(j.fila('l4')).toHaveLength(0);
  });

  it('com alguém alocado nele: a pessoa fica, e o quarto deixa de ser da diretoria', async () => {
    const j = janeiro2027();
    await j.guardar('l3q6');
    const diretor = await j.alocar('l3q6', 50);
    await j.colonia.liberarQuarto('l3q6', CTX);
    expect(j.vivas('l3').map((r) => r.id)).toContain(diretor.id);
    await j.colonia.cancelarReserva(diretor.id, {}, CTX);
    expect((await j.vitrine(3)).quartos.find((q) => q.numero === 6)).toMatchObject({ disponivel: true });
  });

  it('de sorteio, já sorteado e com o diretor nele: ninguém entra por cima; quando ele sai, é do suplente', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 8));
    await j.guardar('l1q6');
    const diretor = await j.alocar('l1q6', 50);
    await j.colonia.realizarSorteio('l1', CTX);
    expect((await j.colonia.liberarQuarto('l1q6', CTX)).suplentePromovido).toBeNull();
    expect(j.vivas('l1')).toHaveLength(6);
    expect(j.fila('l1', 'NAO_SORTEADO')).toHaveLength(3);
    expect((await j.colonia.cancelarReserva(diretor.id, {}, CTX)).suplentePromovido).toMatchObject({ posicaoSuplente: 1 });
  });

  it('o que não está guardado não se libera', async () => {
    const j = janeiro2027();
    await expect(j.colonia.liberarQuarto('l3q6', CTX)).rejects.toThrow('Quarto 6 do Lote 3 já não está guardado.');
  });
});

describe('o sorteio com gente inscrita encolhe, mas não acaba', () => {
  it('o último quarto do sorteio não se guarda enquanto houver fila', async () => {
    const j = janeiro2027();
    await j.inscrever('l4', 1, 2, 3);
    const r = await j.guardar(...de(1, 6).map((n) => `l4q${n}`));
    expect(r.guardados).toHaveLength(5);
    expect(r.recusados).toMatchObject([{ quartoId: 'l4q6', motivo: 'Quarto 6 é o último do sorteio do Lote 4, que já tem 3 pessoas inscritas.' }]);
    expect((await j.colonia.realizarSorteio('l4', CTX)).vencedores).toHaveLength(1);
  });
});

describe('as travas: guardar, liberar e cancelar na mesma ordem do sorteio', () => {
  const ORDEM = ['colonia-sorteios:t', 'sorteio:l1', 'reserva:l1:l1q6'];

  it('guardar pega antes a da configuração (que quem salva a temporada também pega primeiro)', async () => {
    const j = janeiro2027();
    await j.guardar('l1q6');
    expect(j.b.travas).toEqual(['colonia-config:t', ...ORDEM]);
  });

  it.each([
    ['liberar', async (j: ReturnType<typeof janeiro2027>) => {
      await j.guardar('l1q6');
      j.b.travas = [];
      await j.colonia.liberarQuarto('l1q6', CTX);
    }],
    ['cancelar', async (j: ReturnType<typeof janeiro2027>) => {
      const r = await j.alocar('l1q6', 50);
      j.b.travas = [];
      await j.colonia.cancelarReserva(r.id, { guardar: true }, CTX);
    }],
  ])('%s', async (_nome, faz) => {
    const j = janeiro2027();
    await faz(j);
    expect(j.b.travas.slice(0, 3)).toEqual(ORDEM);
  });
});

describe('na configuração: o que nasce guardado', () => {
  const unidade = (numero: number, guardada?: boolean) => ({
    numero, modoReserva: 'RESERVA_DIRETA', tipo: 'Quarto', nome: `Quarto ${numero}`, comodidades: TEM, ...(guardada ? { guardada } : {}),
  });
  const config = (extra: Linha = {}) => ({
    nome: 'Colônia de Julho 2027', slug: 'julho-2027',
    periodos: [
      { dataInicio: '2027-07-09T17:00:00Z', dataFim: '2027-07-11T15:00:00Z', sorteio: true },
      { dataInicio: '2027-07-12T17:00:00Z', dataFim: '2027-07-14T15:00:00Z' },
    ],
    unidades: de(1, 6).map((n) => unidade(n, n === 6)),
    ...extra,
  }) as any;

  it('temporada nova: o Quarto 6 nasce guardado em todos os lotes, no de sorteio e no direto', async () => {
    const j = janeiro2027();
    const { id } = await j.temporadas.criar(config(), CTX);
    const lotes = j.b.t.lotes.filter((l) => l.temporadaId === id).map((l) => l.id);
    const quartos = j.b.t.quartos.filter((q) => lotes.includes(q.loteId));
    expect(quartos).toHaveLength(12);
    expect(quartos.filter((q) => q.guardado).map((q) => q.numero)).toEqual([6, 6]);
    expect(quartos.filter((q) => q.guardado).every((q) => q.guardadoPor === 'u-diretoria')).toBe(true);
    expect(j.b.auditoria.at(-1)!.descricao).toContain('2 guardada(s) para a diretoria');
    expect((await j.temporadas.previa(id)).lotes.map((l) => l.quartos.length)).toEqual([5, 5]);
  });

  /** O que a tela de configurar manda de volta quando ninguém mexe em nada. */
  const comoEsta = async (j: ReturnType<typeof janeiro2027>, extra: Linha = {}) => {
    const c = await j.temporadas.configuracao('t');
    return {
      nome: c.temporada.nome, slug: c.temporada.slug,
      periodos: c.periodos.map((p) => ({ id: p.id, dataInicio: p.dataInicio.toISOString(), dataFim: p.dataFim.toISOString() })),
      unidades: c.unidades.map((u) => ({ ...unidade(u.numero, u.guardada), modoReserva: u.modoReserva })),
      ...extra,
    } as any;
  };

  it('a configuração diz em que lotes cada um está guardado, e qual é o quarto reserva da temporada', async () => {
    const j = janeiro2027();
    await j.guardar('l1q6', 'l3q6', 'l4q6', 'l5q6', 'l5q1');
    const c = await j.temporadas.configuracao('t');
    expect(c.unidades.map((u) => [u.numero, u.guardadaNos, u.guardada])).toEqual([
      [1, [5], false], [2, [], false], [3, [], false], [4, [], false], [5, [], false],
      // Guardado em todos menos no lote que esgotou: é a regra da temporada.
      [6, [1, 3, 4, 5], true],
    ]);
  });

  it('salvar a configuração sem mexer não guarda nem libera nada nos lotes que existem', async () => {
    const j = janeiro2027();
    await j.guardar('l1q6', 'l3q6', 'l4q6', 'l5q6');
    // A diretoria liberou um deles no painel: salvar outra coisa não o guarda de volta.
    await j.colonia.liberarQuarto('l3q6', CTX);
    const antes = structuredClone(j.b.t.quartos);
    await j.temporadas.atualizar('t', await comoEsta(j, { nome: 'Colônia de Janeiro 2027 — nova' }), CTX);
    expect(j.b.t.quartos).toEqual(antes);
  });

  it('lote novo com o link aberto: já nasce com o quarto reserva guardado', async () => {
    const j = janeiro2027();
    await j.guardar('l1q6', 'l3q6', 'l4q6', 'l5q6');
    const pedido = await comoEsta(j);
    pedido.periodos.push({ dataInicio: '2027-02-01T17:00:00.000Z', dataFim: '2027-02-03T15:00:00.000Z' });
    await j.temporadas.atualizar('t', pedido, CTX);
    const novo = await j.vitrine(6);
    expect(novo.quartos.map((q) => q.numero)).toEqual([1, 2, 3, 4, 5]);
    expect((await j.painel(6)).quartos.find((q) => q.numero === 6)!.guardado).toMatchObject({ por: 'Francisca' });
  });

  it('tirar da temporada um quarto guardado é recusado: levaria junto, calada, a vaga da diretoria', async () => {
    const j = janeiro2027();
    const { id } = await j.temporadas.criar(config(), CTX);
    await expect(
      j.temporadas.atualizar(id, config({ unidades: de(1, 5).map((n) => unidade(n)) }), CTX),
    ).rejects.toMatchObject({
      response: { message: expect.arrayContaining([expect.stringContaining('Quarto 6 está guardado para a diretoria (Lotes 1 e 2): libere no painel')]) },
    });
  });
});

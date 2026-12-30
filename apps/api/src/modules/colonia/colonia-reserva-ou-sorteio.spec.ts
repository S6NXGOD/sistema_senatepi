import { PessoaDaColonia, mesmaPessoa } from './colonia-regras';
import { EmFilaDeSorteio, JaTemReserva } from './colonia.service';
import { CTX, Linha, cpfDe, de, janeiro2027, pessoa } from './fixture-janeiro-2027';

/**
 * QUEM TEM RESERVA NÃO PARTICIPA DO SORTEIO (26/12/2026).
 *
 * "Quem reserva o quarto em um lote livre não pode participar do sorteio,
 * porque aí a pessoa só estaria segurando a vaga. Como essa regra só tá valendo
 * de agora, quero que o sistema me acuse se alguém já fez isso na produção."
 *
 * Por CPF a recusa já existia. O furo era o CPF não ser conferido: trocar um
 * número bastava para entrar.
 */

const JOANA: PessoaDaColonia = {
  cpf: cpfDe(900), nomeCompleto: 'Joana Maria da Silva', dataNascimento: new Date('1985-03-10T03:00:00Z'),
  telefone: '(86) 98888-1234', coren: '654321-TEC', formacao: 'TECNICO', email: 'joana@exemplo.com',
};
const outra = (m: Partial<PessoaDaColonia>): PessoaDaColonia => ({
  cpf: cpfDe(901), nomeCompleto: 'Rita Alves Costa', dataNascimento: new Date('1979-11-02T03:00:00Z'),
  telefone: '86977770000', coren: '111222-ENF', formacao: 'ENFERMEIRO', email: 'rita@exemplo.com', ...m,
});

describe('é a mesma pessoa?', () => {
  it.each<[string, Partial<PessoaDaColonia>, string[]]>([
    ['o mesmo CPF, com ou sem máscara', { cpf: JOANA.cpf.replace(/(\d{3})(\d{3})(\d{3})/, '$1.$2.$3-') }, ['cpf']],
    ['outro CPF, com o nome escrito de outro jeito e o mesmo nascimento', { nomeCompleto: 'JOANA MARIA SILVA', dataNascimento: JOANA.dataNascimento }, ['nome', 'nascimento']],
    ['outro CPF, mesmo nome e COREN — ainda que o nascimento tenha saído errado', { nomeCompleto: 'Joana María  da Silva', coren: '654.321', formacao: 'TECNICO' }, ['nome', 'coren']],
    ['mesmo nome e telefone, sem nascimento para desmentir', { nomeCompleto: JOANA.nomeCompleto, telefone: '558688881234', dataNascimento: null }, ['nome', 'telefone']],
    ['casou e mudou o nome: o COREN e o nascimento são os mesmos', { nomeCompleto: 'Joana Pereira', coren: '0654321-TEC', formacao: 'TECNICO', dataNascimento: JOANA.dataNascimento }, ['nascimento', 'coren']],
  ])('certeza: %s', (_c, m, sinais) => {
    expect(mesmaPessoa(JOANA, outra(m))).toEqual({ certeza: true, sinais });
  });

  it.each<[string, Partial<PessoaDaColonia>, string[]]>([
    ['o casal que divide telefone e e-mail', { telefone: JOANA.telefone, email: ' JOANA@exemplo.com ' }, ['telefone', 'email']],
    ['mãe e filha de mesmo nome e telefone, nascidas em dias diferentes', { nomeCompleto: JOANA.nomeCompleto, telefone: JOANA.telefone }, ['nome', 'telefone']],
    ['só o nome: homônimo existe', { nomeCompleto: JOANA.nomeCompleto }, ['nome']],
    ['só o COREN: alguém digitou o de outra pessoa', { coren: JOANA.coren, formacao: 'TECNICO' }, ['coren']],
  ])('dúvida, para a diretoria decidir: %s', (_c, m, sinais) => {
    expect(mesmaPessoa(JOANA, outra(m))).toEqual({ certeza: false, sinais });
  });

  it.each<[string, Partial<PessoaDaColonia>]>([
    ['nada em comum', {}],
    ['só o aniversário', { dataNascimento: JOANA.dataNascimento }],
    ['o mesmo número de COREN em outra categoria', { coren: '654321-ENF', formacao: 'ENFERMEIRO' }],
  ])('não aponta ninguém: %s', (_c, m) => {
    expect(mesmaPessoa(JOANA, outra(m))).toBeNull();
  });

  it('o que não foi preenchido, ou foi de qualquer jeito, não vira coincidência', () => {
    const vazia = { coren: null, email: null, telefone: '86999999999', dataNascimento: null, nomeCompleto: 'Joana' };
    expect(mesmaPessoa(outra(vazia), { ...outra(vazia), cpf: cpfDe(902) })).toBeNull();
    const zeros = { ...vazia, coren: '000000-ENF', email: ' ' };
    expect(mesmaPessoa(outra(zeros), { ...outra(zeros), cpf: cpfDe(902) })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// O serviço, em janeiro de 2027: 1, 4 e 5 são sorteio; o 2 esgotou; o 3 tem vaga
// ---------------------------------------------------------------------------

const inscricao = (loteId: string, dados: Linha) => ({ ...dados, slug: 'janeiro-2027', loteId }) as any;
/** Quem já entrou no sorteio antes da regra, direto no banco. */
function jaInscrita(j: ReturnType<typeof janeiro2027>, id: string, loteId: string, dados: Linha, extra: Linha = {}) {
  j.b.t.inscricoes.push({
    id, temporadaId: 't', loteId, status: 'INSCRITO', posicaoSuplente: null, reservaId: null, motivoSaida: null,
    respostas: null, createdAt: new Date(), ...dados, dataNascimento: new Date('1990-05-20'), ...extra,
  });
}
/** A pessoa da reserva r7 (Lote 3), que se inscreveu com um dígito do CPF trocado. */
const comCpfTrocado = (n: number) => ({ ...pessoa(n), cpf: cpfDe(n).slice(0, 10) + ((Number(cpfDe(n)[10]) + 1) % 10) });

describe('a porta do sorteio', () => {
  it('quem reservou no lote livre é recusado em qualquer sorteio, sabendo por quê', async () => {
    const j = janeiro2027();
    await j.reservar('l3q4', 1);
    for (const lote of ['l1', 'l4', 'l5']) await expect(j.inscrever(lote, 1)).rejects.toThrow(JaTemReserva);
    const erro: any = await j.inscrever('l1', 1).catch((e) => e);
    expect(erro.getStatus()).toBe(409);
    expect(erro.getResponse()).toMatchObject({ codigo: 'JA_TEM_RESERVA', message: expect.stringContaining('fale com a secretaria') });
    expect(j.b.t.inscricoes).toHaveLength(0);
    expect(j.b.auditoria.at(-1)!.descricao).toContain('Inscrição no sorteio NEGADA');
  });

  it('quem foi alocado pela diretoria também já tem a vaga', async () => {
    const j = janeiro2027();
    await j.guardar('l3q6');
    await j.alocar('l3q6', 50);
    await expect(j.inscrever('l1', 50)).rejects.toThrow(JaTemReserva);
  });

  it('trocar um número do CPF não abre a porta — nem para reservar, nem para concorrer', async () => {
    const j = janeiro2027();
    await j.reservar('l3q4', 1);
    await expect(j.colonia.entrarNoSorteio(inscricao('l1', comCpfTrocado(1)), CTX)).rejects.toThrow('Este CPF não parece certo');
    expect(j.b.auditoria.at(-1)!.descricao).toContain('NEGADA');
    const antes = j.vivas().length;
    await expect(
      j.colonia.criarReservaDireta({ ...comCpfTrocado(2), slug: 'janeiro-2027', loteId: 'l3', quartoId: 'l3q5' } as any, CTX),
    ).rejects.toThrow('Este CPF não parece certo');
    expect(j.vivas()).toHaveLength(antes);
  });

  it('nem usar o CPF válido de outra pessoa, com os próprios dados', async () => {
    const j = janeiro2027();
    await j.reservar('l3q4', 1);
    await expect(j.colonia.entrarNoSorteio(inscricao('l1', { ...pessoa(1), cpf: cpfDe(777) }), CTX)).rejects.toThrow(JaTemReserva);
  });

  it('o marido de quem reservou concorre: dividir o telefone não é ser a mesma pessoa', async () => {
    const j = janeiro2027();
    await j.reservar('l3q4', 1);
    await j.colonia.entrarNoSorteio(inscricao('l1', { ...pessoa(2), telefone: pessoa(1).telefone, dataNascimento: '1980-01-01' }), CTX);
    expect(j.fila('l1')).toHaveLength(1);
  });

  it('cancelada a reserva, a pessoa pode concorrer', async () => {
    const j = janeiro2027();
    const r = await j.reservar('l3q4', 1);
    await j.colonia.cancelarReserva(r.id, {}, CTX);
    await j.inscrever('l1', 1);
    expect(j.fila('l1')).toHaveLength(1);
  });
});

/**
 * "Quem tá participando do sorteio não pode participar da reserva direta: ou é
 * um ou é outro" (30/12/2026). Quem está no sorteio pode TROCAR — a tela
 * pergunta, e o sim o tira das filas. O furo: a pergunta era feita ao CPF, e
 * quem reservava com o CPF de um parente ficava com a vaga e no sorteio — ou
 * com duas vagas.
 */
describe('a porta da reserva direta', () => {
  const comOutroCpf = (n: number) => ({ ...pessoa(n), cpf: cpfDe(777) });
  const reservar = (j: ReturnType<typeof janeiro2027>, quartoId: string, dados: Linha) =>
    j.colonia.criarReservaDireta({ ...dados, slug: 'janeiro-2027', loteId: quartoId.slice(0, 2), quartoId } as any, CTX);

  it.each<[string, (n: number) => Linha]>([
    ['com o próprio CPF', pessoa],
    ['com o CPF de outra pessoa', comOutroCpf],
  ])('quem está no sorteio é perguntado antes, e nada muda até o sim — %s', async (_c, dados) => {
    const j = janeiro2027();
    await j.inscrever('l1', 1);
    await j.inscrever('l4', 1);
    const antes = j.vivas().length;
    const erro: any = await reservar(j, 'l3q4', dados(1)).catch((e) => e);
    expect(erro).toBeInstanceOf(EmFilaDeSorteio);
    expect(erro.getStatus()).toBe(409);
    expect(erro.getResponse()).toMatchObject({ codigo: 'EM_FILA_DE_SORTEIO', lotes: [1, 4] });
    expect(j.vivas()).toHaveLength(antes);
    expect([j.fila('l1').length, j.fila('l4').length]).toEqual([1, 1]);

    const r = await reservar(j, 'l3q4', { ...dados(1), sairDasFilas: true });
    expect(r).toMatchObject({ quartoId: 'l3q4', saiuDasFilas: [1, 4] });
    expect(j.b.t.inscricoes.map((i) => [i.status, i.motivoSaida])).toEqual([
      ['CANCELADO', 'Reservou direto no Lote 3'], ['CANCELADO', 'Reservou direto no Lote 3'],
    ]);
    // E não volta ao sorteio com nenhum dos dois CPFs.
    for (const d of [pessoa(1), comOutroCpf(1)])
      await expect(j.colonia.entrarNoSorteio(inscricao('l5', d), CTX)).rejects.toThrow(JaTemReserva);
  });

  it('o outro CPF fica na auditoria; a página pública não o recebe', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', 1);
    const r = await reservar(j, 'l3q4', { ...comOutroCpf(1), sairDasFilas: true });
    expect(j.b.auditoria.at(-1)!.metadata).toMatchObject({ cpf: cpfDe(777), estavaNaFilaComOutroCpf: [cpfDe(1)] });
    expect(JSON.stringify(r)).not.toContain(cpfDe(1));
  });

  it('duas vezes na mesma fila, com dois CPFs: o lote é dito uma vez, e as duas inscrições saem', async () => {
    const j = janeiro2027();
    jaInscrita(j, 'i1', 'l1', pessoa(1));
    jaInscrita(j, 'i2', 'l1', comOutroCpf(1));
    const erro: any = await j.reservar('l3q4', 1).catch((e) => e);
    expect(erro.getResponse()).toMatchObject({ lotes: [1], message: expect.stringContaining('do Lote 1.') });
    expect((await reservar(j, 'l3q4', { ...pessoa(1), sairDasFilas: true })).saiuDasFilas).toEqual([1]);
    expect(j.fila('l1')).toHaveLength(0);
  });

  it('o suplente que ainda espera também é perguntado', async () => {
    const j = janeiro2027();
    jaInscrita(j, 's1', 'l1', pessoa(1), { status: 'NAO_SORTEADO', posicaoSuplente: 1 });
    await expect(reservar(j, 'l3q4', comOutroCpf(1))).rejects.toThrow(EmFilaDeSorteio);
  });

  it.each<[string, (n: number) => Linha]>([
    ['com o próprio CPF', pessoa],
    ['com o CPF de outra pessoa', comOutroCpf],
  ])('uma vaga por pessoa: a segunda reserva é recusada, sabendo por quê — %s', async (_c, dados) => {
    const j = janeiro2027();
    await j.reservar('l3q4', 1);
    const antes = j.vivas().length;
    // Nem o "sim" da troca passa por cima.
    const erro: any = await reservar(j, 'l3q5', { ...dados(1), sairDasFilas: true }).catch((e) => e);
    expect(erro).toBeInstanceOf(JaTemReserva);
    expect(erro.getResponse()).toMatchObject({ codigo: 'JA_TEM_RESERVA', message: expect.stringContaining('fale com a secretaria') });
    expect(erro.getResponse().message).not.toContain('sorteio');
    expect(j.vivas()).toHaveLength(antes);
    expect(j.b.auditoria.at(-1)!.descricao).toContain('Reserva direta NEGADA: Você já tem uma reserva');
  });

  it('quem ganhou no sorteio, ou foi alocado pela diretoria, já tem a vaga', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', 1);
    await j.colonia.realizarSorteio('l1', CTX);
    await j.alocar('l4q1', 2);
    for (const n of [1, 2]) await expect(reservar(j, 'l3q4', comOutroCpf(n))).rejects.toThrow(JaTemReserva);
  });

  it('o casal que divide o telefone fica com as duas coisas: um no sorteio, o outro com a reserva', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', 1);
    const r = await reservar(j, 'l3q4', { ...pessoa(2), telefone: pessoa(1).telefone, dataNascimento: '1980-01-01' });
    expect(r.saiuDasFilas).toEqual([]);
    expect(j.fila('l1')).toHaveLength(1);
    // E dois quartos, um de cada.
    await reservar(j, 'l3q5', { ...pessoa(3), telefone: pessoa(1).telefone, dataNascimento: '1981-01-01' });
    expect(j.vivas('l3')).toHaveLength(5);
  });

  it('cancelada a reserva, a pessoa reserva de novo', async () => {
    const j = janeiro2027();
    const r = await j.reservar('l3q4', 1);
    await j.colonia.cancelarReserva(r.id, {}, CTX);
    expect(await reservar(j, 'l3q5', comOutroCpf(1))).toMatchObject({ quartoId: 'l3q5' });
  });

  it('sorteada no mesmo instante, com o outro CPF: a inscrição contemplada não vira cancelada', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', 1);
    const criar = j.b.prisma.coloniaReserva.create;
    j.b.prisma.coloniaReserva.create = async (a: Linha) => {
      j.b.t.inscricoes[0].status = 'SORTEADO';
      return criar(a);
    };
    await reservar(j, 'l3q4', { ...comOutroCpf(1), sairDasFilas: true });
    expect(j.b.t.inscricoes[0]).toMatchObject({ status: 'SORTEADO', motivoSaida: null });
  });
});

describe('o painel acusa quem já fez', () => {
  it('a mesma pessoa em dois sorteios, com outro CPF; e o casal, como dúvida', async () => {
    const j = janeiro2027();
    jaInscrita(j, 'i1', 'l1', comCpfTrocado(106));
    jaInscrita(j, 'i4', 'l4', comCpfTrocado(106));
    jaInscrita(j, 'i5', 'l5', { ...pessoa(2), telefone: pessoa(107).telefone });
    jaInscrita(j, 'i6', 'l5', pessoa(3));
    const p: Linha = await j.colonia.painelAdmin('t');
    expect(p.conferencia).toEqual([
      { reservaId: 'r7', inscricaoId: 'i1', certeza: true, sinais: ['nascimento', 'coren', 'telefone'] },
      { reservaId: 'r7', inscricaoId: 'i4', certeza: true, sinais: ['nascimento', 'coren', 'telefone'] },
      { reservaId: 'r8', inscricaoId: 'i5', certeza: false, sinais: ['nascimento', 'telefone'] },
    ]);
    // No cartão da campanha, PESSOAS (não inscrições), e só as certas.
    expect((await j.colonia.listarTemporadas())[0].comReservaNoSorteio).toBe(1);
  });

  it('ninguém nos dois: lista vazia, e não ausente (a tela diz que conferiu)', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', 1, 2);
    expect(((await j.colonia.painelAdmin('t')) as Linha).conferencia).toEqual([]);
    expect((await j.colonia.listarTemporadas())[0].comReservaNoSorteio).toBe(0);
  });

  it('suplente esperando conta; quem já saiu da fila, reserva cancelada e lote que terminou não', async () => {
    const j = janeiro2027();
    jaInscrita(j, 'suplente', 'l1', pessoa(106), { status: 'NAO_SORTEADO', posicaoSuplente: 1 });
    jaInscrita(j, 'saiu', 'l4', pessoa(106), { status: 'CANCELADO' });
    jaInscrita(j, 'outro', 'l4', pessoa(107));
    await j.colonia.cancelarReserva('r8', {}, CTX);
    const ids = async () => ((await j.colonia.painelAdmin('t')) as Linha).conferencia.map((c: Linha) => c.inscricaoId);
    expect(await ids()).toEqual(['suplente']);
    j.b.t.lotes.find((l) => l.id === 'l1')!.dataFim = new Date('2026-07-05T15:00:00Z');
    expect(await ids()).toEqual([]);
    expect((await j.colonia.listarTemporadas())[0].comReservaNoSorteio).toBe(0);
  });
});

describe('tirar do sorteio', () => {
  const comDuas = () => {
    const j = janeiro2027();
    jaInscrita(j, 'i1', 'l1', comCpfTrocado(106));
    jaInscrita(j, 'i4', 'l4', comCpfTrocado(106));
    jaInscrita(j, 'i5', 'l5', pessoa(3));
    return j;
  };

  it('sai de todos de uma vez; a reserva fica, a inscrição guarda o motivo e a auditoria registra', async () => {
    const j = comDuas();
    expect(await j.colonia.retirarDoSorteio({ reservaId: 'r7', inscricaoIds: ['i4', 'i1'] }, CTX)).toEqual({ nome: 'Pessoa 106', lotes: [1, 4] });
    expect(j.b.t.inscricoes.map((i) => [i.id, i.status, i.motivoSaida])).toEqual([
      ['i1', 'CANCELADO', 'Retirado(a) pela diretoria: já tinha reserva no Lote 3'],
      ['i4', 'CANCELADO', 'Retirado(a) pela diretoria: já tinha reserva no Lote 3'],
      ['i5', 'INSCRITO', null],
    ]);
    expect(j.vivas().map((r) => r.id)).toContain('r7');
    expect(j.b.auditoria.at(-1)).toMatchObject({
      userId: 'u-diretoria', descricao: 'Pessoa 106 saiu do sorteio (Lotes 1 e 4): já tinha reserva no Lote 3',
    });
    expect(j.b.travas[0]).toBe('colonia-sorteios:t');
    expect(((await j.colonia.painelAdmin('t')) as Linha).conferencia).toEqual([]);
  });

  it('não serve para tirar quem não tem nada a ver com a reserva', async () => {
    const j = comDuas();
    await expect(j.colonia.retirarDoSorteio({ reservaId: 'r7', inscricaoIds: ['i1', 'i5'] }, CTX)).rejects.toThrow('nada em comum');
    expect(j.b.t.inscricoes.every((i) => i.status === 'INSCRITO')).toBe(true);
  });

  it('com a tela velha: reserva já cancelada, ou a pessoa já fora do sorteio', async () => {
    const j = comDuas();
    await j.colonia.retirarDoSorteio({ reservaId: 'r7', inscricaoIds: ['i1'] }, CTX);
    await expect(j.colonia.retirarDoSorteio({ reservaId: 'r7', inscricaoIds: ['i1'] }, CTX)).rejects.toThrow('já não está no sorteio');
    await j.colonia.cancelarReserva('r7', {}, CTX);
    await expect(j.colonia.retirarDoSorteio({ reservaId: 'r7', inscricaoIds: ['i4'] }, CTX)).rejects.toThrow('foi cancelada');
    expect(j.fila('l4')).toHaveLength(1);
  });
});

describe('mesmo que ninguém tire antes, quem tem reserva não ganha outra vaga', () => {
  it('no sorteio fica de fora, com o motivo — e a vaga vai para quem concorria', async () => {
    const j = janeiro2027();
    jaInscrita(j, 'i1', 'l1', comCpfTrocado(106));
    await j.inscrever('l1', ...de(1, 6));
    const r = await j.colonia.realizarSorteio('l1', CTX);
    expect(r.vencedores.map((v) => v.nomeCompleto).sort()).toEqual(de(1, 6).map((n) => `Pessoa ${n}`));
    expect(r.suplentes).toEqual([]);
    expect(j.b.t.inscricoes.find((i) => i.id === 'i1')).toMatchObject({
      status: 'CANCELADO', motivoSaida: 'Não concorreu: já tinha reserva no Lote 3',
    });
    expect(j.b.auditoria.at(-1)!.metadata.naoConcorreramPorReserva).toEqual([{ cpf: comCpfTrocado(106).cpf, loteDaReserva: 3 }]);
  });

  it('a dúvida concorre: só a diretoria tira', async () => {
    const j = janeiro2027();
    jaInscrita(j, 'i1', 'l1', { ...pessoa(2), telefone: pessoa(106).telefone });
    expect((await j.colonia.realizarSorteio('l1', CTX)).vencedores).toHaveLength(1);
  });

  it('suplente com reserva feita em outro CPF não é chamado: vai o próximo', async () => {
    const j = janeiro2027();
    await j.inscrever('l1', ...de(1, 6));
    await j.colonia.realizarSorteio('l1', CTX);
    jaInscrita(j, 's1', 'l1', comCpfTrocado(106), { status: 'NAO_SORTEADO', posicaoSuplente: 1 });
    jaInscrita(j, 's2', 'l1', pessoa(20), { status: 'NAO_SORTEADO', posicaoSuplente: 2 });
    const r = await j.colonia.cancelarReserva(j.vivas('l1')[0].id, {}, CTX);
    expect(r.suplentePromovido).toMatchObject({ nomeCompleto: 'Pessoa 20', posicaoSuplente: 2 });
  });
});

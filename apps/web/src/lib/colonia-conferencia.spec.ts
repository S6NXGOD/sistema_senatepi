import type { CruzamentoDoSorteio, Disponibilidade, LotePainel } from './colonia';
import {
  avisoDeQuemReserva, cpfsDiferentes, foraDoSorteio, jaTemReservaNoErro, lotesDaPessoa, outrosNomes, pessoasParaConferir,
  sinaisPorExtenso,
} from './colonia-conferencia';

/**
 * Quem tem reserva não participa do sorteio (26/12/2026). Quem decide se é a
 * mesma pessoa é a API (`mesmaPessoa`); aqui, o que a tela mostra com isso.
 */

const CPF = '52998224725';
const CPF_TROCADO = '52998224724';

const dados = (nomeCompleto: string, cpf: string, telefone = '86988880000') => ({ nomeCompleto, cpf, telefone });
const lote = (numero: number, m: { ocupacao?: object[]; inscritos?: object[]; suplentes?: object[] }) =>
  ({ lote: { id: `l${numero}`, numero }, quartos: [], ocupacao: [], inscritos: [], suplentes: [], ...m }) as unknown as LotePainel;
const cruz = (reservaId: string, inscricaoId: string, certeza: boolean, ...sinais: CruzamentoDoSorteio['sinais']): CruzamentoDoSorteio =>
  ({ reservaId, inscricaoId, certeza, sinais });

const LOTES = [
  lote(1, { inscritos: [{ id: 'i1', ...dados('JOANA SILVA', CPF_TROCADO) }, { id: 'i2', ...dados('Pedro Alves', '11144477735') }] }),
  lote(2, { ocupacao: [{ reservaId: 'r1', ...dados('Joana Silva', CPF) }, { reservaId: 'r2', ...dados('Ana Alves', '39053344705') }] }),
  lote(4, { suplentes: [{ id: 'i4', posicao: 2, ...dados('Joana Silva', CPF) }] }),
];

describe('uma linha por pessoa', () => {
  it('as inscrições da mesma pessoa se juntam, em ordem de lote, com tudo o que se repetiu', () => {
    const { certas, duvidas } = pessoasParaConferir(LOTES, [
      cruz('r1', 'i4', true, 'cpf', 'nome'), cruz('r1', 'i1', true, 'nome', 'nascimento'), cruz('r2', 'i2', false, 'telefone'),
    ]);
    expect(certas).toHaveLength(1);
    expect(certas[0]).toMatchObject({ loteDaReserva: 2, reserva: { reservaId: 'r1' }, sinais: ['cpf', 'nome', 'nascimento'] });
    expect(certas[0].inscricoes.map((i) => [i.id, i.lote, i.posicao])).toEqual([['i1', 1, null], ['i4', 4, 2]]);
    expect(lotesDaPessoa(certas[0])).toEqual([1, 4]);
    expect(duvidas.map((p) => [p.reserva.nomeCompleto, p.inscricoes[0].nomeCompleto])).toEqual([['Ana Alves', 'Pedro Alves']]);
  });

  it('a inscrição que já é de uma pessoa certa não volta como dúvida de outra reserva', () => {
    const { certas, duvidas } = pessoasParaConferir(LOTES, [cruz('r1', 'i1', true, 'nome', 'coren'), cruz('r2', 'i1', false, 'telefone')]);
    expect([certas.length, duvidas.length]).toEqual([1, 0]);
  });

  it('o que não está no painel (tela no meio da troca) não quebra; a API anterior não manda nada', () => {
    expect(pessoasParaConferir(LOTES, [cruz('sumiu', 'i1', true, 'cpf')])).toEqual({ certas: [], duvidas: [] });
    expect(pessoasParaConferir(LOTES, undefined)).toEqual({ certas: [], duvidas: [] });
    expect(foraDoSorteio(undefined).size).toBe(0);
  });

  it('fora do sorteio só quem é a mesma pessoa: a dúvida concorre', () => {
    expect([...foraDoSorteio([cruz('r1', 'i1', true, 'cpf'), cruz('r2', 'i2', false, 'telefone')])]).toEqual(['i1']);
  });
});

describe('a prova', () => {
  const pessoa = (...c: CruzamentoDoSorteio[]) => pessoasParaConferir(LOTES, c).certas[0];

  it('o CPF que não bate aparece inteiro, e diz se não existe; o igual não aparece', () => {
    expect(cpfsDiferentes(pessoa(cruz('r1', 'i1', true, 'nome', 'coren'))))
      .toBe('CPF 529.982.247-25 na reserva e 529.982.247-24 (este CPF não existe) no sorteio');
    expect(cpfsDiferentes(pessoa(cruz('r1', 'i4', true, 'cpf')))).toBeNull();
  });

  it('o nome da inscrição só quando é outro — maiúscula não é outro nome', () => {
    expect(outrosNomes(pessoa(cruz('r1', 'i1', true, 'nome', 'coren')))).toEqual([]);
    expect(outrosNomes(pessoa(cruz('r1', 'i2', true, 'coren', 'nascimento')))).toEqual(['Pedro Alves']);
  });

  it('o que se repete, por extenso', () => {
    expect(sinaisPorExtenso(['telefone', 'nome', 'nascimento'])).toBe('nome, data de nascimento e telefone');
    expect(sinaisPorExtenso(['cpf'])).toBe('CPF');
  });
});

describe('o que quem reserva direto lê antes de confirmar', () => {
  const pagina = (...lotes: [numero: number, sorteioLivres: number][]) =>
    ({ lotes: lotes.map(([numero, sorteioLivres]) => ({ lote: { numero }, quartos: [], sorteioLivres })) }) as unknown as Disponibilidade;

  it('janeiro de 2027: diz de quais sorteios fica fora', () => {
    expect(avisoDeQuemReserva(pagina([1, 6], [2, 0], [3, 0], [4, 6], [5, 6])))
      .toBe('É uma vaga por pessoa: com esta reserva você não participa do sorteio dos Lotes 1, 4 e 5.');
    expect(avisoDeQuemReserva(pagina([1, 6], [2, 0]))).toContain('do sorteio do Lote 1.');
  });

  it('julho de 2026: há sorteio em todos os lotes', () => {
    expect(avisoDeQuemReserva(pagina([1, 1], [2, 1]))).toContain('não participa dos sorteios desta temporada.');
  });

  it('sem sorteio pela frente, não fala de sorteio', () => {
    expect(avisoDeQuemReserva(pagina([1, 0], [2, 0]))).toBeNull();
    expect(avisoDeQuemReserva(undefined)).toBeNull();
  });
});

describe('a recusa do servidor', () => {
  const erro = (status: number, data: unknown) => ({ response: { status, data } });

  it('só o 409 JA_TEM_RESERVA vira o aviso da tela, com a frase dele', () => {
    expect(jaTemReservaNoErro(erro(409, { codigo: 'JA_TEM_RESERVA', message: 'Você já tem…' }))).toBe('Você já tem…');
    expect(jaTemReservaNoErro(erro(409, { codigo: 'EM_FILA_DE_SORTEIO', message: 'x' }))).toBeNull();
    expect(jaTemReservaNoErro(erro(409, { message: 'Este CPF já está na fila' }))).toBeNull();
    expect(jaTemReservaNoErro(erro(400, { codigo: 'JA_TEM_RESERVA' }))).toBeNull();
    expect(jaTemReservaNoErro(new Error('rede'))).toBeNull();
  });
});

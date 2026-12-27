import { ForbiddenException } from '@nestjs/common';
import { ColoniaController } from './colonia.controller';
import { ColoniaService } from './colonia.service';
import { CTX, cpfDe } from './fixture-janeiro-2027';

/**
 * A FICHA DO FILIADO ABERTA PELA COLÔNIA (27/12/2026).
 *
 * Da auditoria "as funcionalidades foram atualizadas juntos com as roles?".
 * "Atualizar cadastro" leva os dados de uma reserva para a ficha — nome, CPF,
 * telefone, COREN — e a rota conferia só a Colônia: quem cuidava dela e não
 * tinha Filiados mudava a ficha, e a comparação mostrava a ficha de qualquer
 * pessoa. Aqui as rotas são CHAMADAS, com a matriz de cada um.
 */
type Matriz = Record<string, string>;
const quem = (permissoes: Matriz, role = 'COORDENACAO') =>
  ({ id: 'u1', nome: 'Francisca', email: 'f@exemplo.com', role, permissoes }) as never;

const SO_COLONIA = { colonia: 'EDITAR', filiados: 'SEM_ACESSO' };
const COLONIA_E_VER = { colonia: 'EDITAR', filiados: 'VISUALIZAR' };
const AS_DUAS = { colonia: 'EDITAR', filiados: 'EDITAR' };

function montar() {
  const servico = {
    candidatosPorNome: jest.fn(() => 'lista'),
    preverSincronizacao: jest.fn(() => 'comparacao'),
    sincronizarFiliado: jest.fn(() => 'feito'),
  };
  const req = { ip: '10.0.0.1', headers: { 'user-agent': 'teste' } } as never;
  const c = new ColoniaController(servico as never, {} as never);
  const dto = { campos: ['telefonePrincipal'] } as never;
  return {
    servico,
    leituras: {
      'candidatos da reserva': (u: never) => c.candidatosReserva('r1', u),
      'candidatos da inscrição': (u: never) => c.candidatosInscricao('i1', u),
      'comparar a reserva': (u: never) => c.compararReserva('r1', u, 'f1'),
      'comparar a inscrição': (u: never) => c.compararInscricao('i1', u, 'f1'),
    },
    escritas: {
      'atualizar pela reserva': (u: never) => c.sincronizarReserva('r1', dto, u, req),
      'atualizar pela inscrição': (u: never) => c.sincronizarInscricao('i1', dto, u, req),
    },
  };
}
const chamadas = (s: ReturnType<typeof montar>['servico']) =>
  s.candidatosPorNome.mock.calls.length + s.preverSincronizacao.mock.calls.length + s.sincronizarFiliado.mock.calls.length;

describe('ler a ficha pela Colônia pede enxergar Filiados', () => {
  it.each(Object.keys(montar().leituras))('%s', (rota) => {
    const m = montar();
    const ler = m.leituras[rota as keyof typeof m.leituras];
    expect(() => ler(quem(SO_COLONIA))).toThrow(ForbiddenException);
    expect(chamadas(m.servico)).toBe(0);
    ler(quem(COLONIA_E_VER));
    expect(chamadas(m.servico)).toBe(1);
  });
});

describe('mudar a ficha pela Colônia pede editar Filiados', () => {
  it.each(Object.keys(montar().escritas))('%s', (rota) => {
    const m = montar();
    const mudar = m.escritas[rota as keyof typeof m.escritas];
    for (const matriz of [SO_COLONIA, COLONIA_E_VER]) expect(() => mudar(quem(matriz))).toThrow(/editar Filiados/);
    expect(chamadas(m.servico)).toBe(0);
    mudar(quem(AS_DUAS));
    expect(chamadas(m.servico)).toBe(1);
  });

  it('nenhum perfil perde o que tinha: a Coordenação nasce com as duas', () => {
    const m = montar();
    m.escritas['atualizar pela reserva'](quem({}));
    m.escritas['atualizar pela reserva'](quem({}, 'ADMINISTRADOR'));
    expect(m.servico.sincronizarFiliado).toHaveBeenCalledTimes(2);
  });
});

describe('a Auditoria diz de quem foi a ficha e o que mudou', () => {
  it('uma linha com o "de → para", e não a frase genérica da rota', async () => {
    const reserva = {
      id: 'r1', cpf: cpfDe(7), nomeCompleto: 'Joana Maria da Silva', dataNascimento: null, telefone: '(86) 98888-1234',
      email: null, coren: null, formacao: 'ENFERMEIRO', localTrabalho1: '', localTrabalho2: null, cidade: 'Parnaíba', estado: 'PI',
      filiadoSincronizadoEm: null, filiadoSincronizadoId: null, filiadoSincronizacao: null,
    };
    const filiado = {
      id: 'f1', matricula: '0001', cpf: cpfDe(7), nomeCompleto: 'Joana Maria da Silva', dataNascimento: null, telefonePrincipal: '(86) 3322-0000',
      email: null, numeroCoren: null, formacao: null, cidade: 'Teresina', estado: 'PI', vinculos: [],
    };
    const tx = {
      filiado: { findFirst: jest.fn(async () => null), update: jest.fn() },
      vinculoProfissional: { update: jest.fn(), create: jest.fn() },
      filiadoHistorico: { create: jest.fn() },
      coloniaReserva: { update: jest.fn() },
    };
    const prisma = {
      coloniaReserva: { findUnique: jest.fn(async () => reserva) },
      filiado: { findUnique: jest.fn(async () => filiado) },
      $transaction: (fn: (t: unknown) => unknown) => fn(tx),
    };
    const registrar = jest.fn(async (_linha: Record<string, unknown>) => undefined);
    const servico = new ColoniaService(prisma as never, { registrar } as never, {} as never);

    await servico.sincronizarFiliado('reserva', 'r1', ['telefonePrincipal', 'cidade'], CTX, 'Francisca');

    expect(tx.filiado.update).toHaveBeenCalledWith({
      where: { id: 'f1' }, data: { telefonePrincipal: '(86) 98888-1234', cidade: 'Parnaíba' },
    });
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(registrar.mock.calls[0][0]).toMatchObject({
      userId: 'u-diretoria', acao: 'UPDATE', entidade: 'Filiado', entidadeId: 'f1',
      descricao: 'Cadastro de Joana Maria da Silva atualizado com os dados da reserva da Colônia de Férias — telefone e cidade',
      metadata: {
        origem: 'colonia', fonte: 'reserva', registroId: 'r1',
        alteracoes: [
          { campo: 'telefonePrincipal', label: 'Telefone', de: '(86) 3322-0000', para: '(86) 98888-1234' },
          { campo: 'cidade', label: 'Cidade', de: 'Teresina', para: 'Parnaíba' },
        ],
      },
    });
  });
});

import { ExecutionContext, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { AtendimentosController } from '../../modules/atendimentos/atendimentos.controller';
import { ColoniaController } from '../../modules/colonia/colonia.controller';
import { FormularioPublicoController } from '../../modules/formularios/formulario-publico.controller';
import { FormulariosController } from '../../modules/formularios/formularios.controller';
import { MODULO_TENANT_KEY } from '../tenant/modulo-tenant.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { PermissionsGuard } from './permissions.guard';
import { MODULO_KEYS, ModuloKey, NivelPermissao, PRESETS_PERFIL } from './permissoes.constants';

/**
 * QUEM PASSA EM CADA ROTA NOVA (auditoria de 27/12/2026).
 *
 * "Faça uma auditoria dessas últimas funcionalidades que criamos, se foram
 * atualizadas juntos com as roles." Os testes vizinhos conferem o que está
 * ESCRITO no controller; este põe a rota diante do guarda de verdade, com cada
 * nível da matriz, e anota quem entrou. Entram aqui a triagem de 28/11 a
 * 27/12, a colônia (temporadas, quarto da diretoria, sorteio) e os formulários.
 */
type Classe = new (...args: never[]) => unknown;
type Rota = { rota: string; metodo: string; handler: () => unknown };

const METODOS: Record<number, string> = {
  [RequestMethod.GET]: 'GET', [RequestMethod.POST]: 'POST', [RequestMethod.PATCH]: 'PATCH', [RequestMethod.PUT]: 'PUT', [RequestMethod.DELETE]: 'DELETE',
};

function rotasDe(classe: Classe): Rota[] {
  return Object.getOwnPropertyNames(classe.prototype)
    .map((nome) => (classe.prototype as Record<string, () => unknown>)[nome])
    .filter((f) => typeof f === 'function' && Reflect.hasMetadata(METHOD_METADATA, f))
    .map((handler) => {
      const metodo = METODOS[Reflect.getMetadata(METHOD_METADATA, handler) as number];
      return { metodo, rota: `${metodo} ${Reflect.getMetadata(PATH_METADATA, handler)}`, handler };
    });
}

const guarda = new PermissionsGuard(new Reflector());
function passa(classe: Classe, { handler, metodo }: Rota, user: object | undefined): boolean {
  const contexto = {
    getHandler: () => handler,
    getClass: () => classe,
    switchToHttp: () => ({ getRequest: () => ({ method: metodo, user }) }),
  } as unknown as ExecutionContext;
  try {
    return guarda.canActivate(contexto);
  } catch {
    return false;
  }
}

const SO = (modulo: ModuloKey, nivel: NivelPermissao) => ({
  id: 'u',
  role: UserRole.TRIAGEM,
  // Tudo o mais liberado: quem passa, passa pelo módulo certo, e não por outro.
  permissoes: { ...Object.fromEntries(MODULO_KEYS.map((k) => [k, 'EDITAR'])), [modulo]: nivel },
});
const ADMIN = { id: 'a', role: UserRole.ADMINISTRADOR };

/** Quem entra: `ver` (basta visualizar), `editar`, `admin` ou `todos` (página pública). */
function quemPassa(classe: Classe, modulo: ModuloKey, r: Rota): string {
  if (passa(classe, r, SO(modulo, 'SEM_ACESSO'))) return 'todos';
  if (passa(classe, r, SO(modulo, 'VISUALIZAR'))) return 'ver';
  if (passa(classe, r, SO(modulo, 'EDITAR'))) return 'editar';
  return passa(classe, r, ADMIN) ? 'admin' : 'ninguém';
}
const mapa = (classe: Classe, modulo: ModuloKey) => Object.fromEntries(rotasDe(classe).map((r) => [r.rota, quemPassa(classe, modulo, r)]));

describe('quem passa em cada rota nova', () => {
  it('formulários: ver, mexer e apagar são três coisas', () => {
    expect(mapa(FormulariosController, 'formularios')).toEqual({
      'GET /': 'ver',
      'GET :id': 'ver',
      'GET :id/previa': 'ver',
      'GET :id/respostas': 'ver',
      'GET :id/respostas.csv': 'ver',
      'POST /': 'editar',
      'POST imagens': 'editar',
      'POST :id/duplicar': 'editar',
      'PATCH :id': 'editar',
      'PATCH :id/status': 'editar',
      'PATCH :id/respostas/:respostaId/descartar': 'editar',
      'PATCH :id/respostas/:respostaId/restaurar': 'editar',
      'DELETE :id': 'admin',
    });
  });

  it('o link do formulário é de qualquer um — e só lê e responde', () => {
    expect(mapa(FormularioPublicoController, 'formularios')).toEqual({ 'GET :slug': 'todos', 'POST :slug/respostas': 'todos' });
  });

  it('colônia: três rotas públicas, e toda escrita pede a edição da Colônia', () => {
    const colonia = mapa(ColoniaController, 'colonia');
    const quem = (q: string) => Object.keys(colonia).filter((r) => colonia[r] === q);
    expect(quem('todos')).toEqual(['GET disponibilidade', 'POST reservas', 'POST sorteio/inscricao']);
    expect(quem('ver').every((r) => r.startsWith('GET admin/'))).toBe(true);
    expect(quem('editar').every((r) => /^(POST|PATCH) admin\//.test(r))).toBe(true);
    expect([...quem('admin'), ...quem('ninguém')]).toEqual([]);
    // As que nasceram em dezembro, pelo nome: sumir daqui é sinal de rota engolida.
    for (const r of [
      'POST admin/temporadas', 'PATCH admin/temporadas/:id', 'POST admin/temporadas/:id/foto', 'POST admin/sorteio/retirar',
      'POST admin/quartos/guardar', 'POST admin/quartos/:quartoId/liberar',
    ]) expect(`${r}: ${colonia[r]}`).toBe(`${r}: editar`);
    for (const r of ['GET admin/temporadas/:id/configuracao', 'GET admin/temporadas/:id/previa']) expect(`${r}: ${colonia[r]}`).toBe(`${r}: ver`);
  });

  it('atendimentos: contar é ver; mudar presencial ou remoto é editar', () => {
    const atendimentos = mapa(AtendimentosController, 'atendimentos');
    expect(atendimentos['GET contagem']).toBe('ver');
    expect(atendimentos['PATCH :id/modalidade']).toBe('editar');
    expect(Object.values(atendimentos)).not.toContain('todos');
  });

  it.each<[string, Classe, ModuloKey]>([
    ['formularios', FormulariosController, 'formularios'],
    ['formulario-publico', FormularioPublicoController, 'formularios'],
    ['colonia', ColoniaController, 'colonia'],
  ])('/%s some inteiro no cliente que não tem o módulo, e não tem segunda política', (_rota, classe, modulo) => {
    expect(Reflect.getMetadata(MODULO_TENANT_KEY, classe)).toBe(modulo);
    const comRoles = [classe, ...rotasDe(classe).map((r) => r.handler)].filter((x) => Reflect.hasMetadata(ROLES_KEY, x));
    expect(comRoles).toEqual([]);
  });
});

describe('o que cada perfil traz de fábrica', () => {
  it('formulários acompanha eventos: a Coordenação cuida, e o Administrador libera para quem mais precisar', () => {
    const niveis = (modulo: ModuloKey) => Object.fromEntries(Object.entries(PRESETS_PERFIL).map(([perfil, m]) => [perfil, m[modulo]]));
    expect(niveis('formularios')).toEqual({ ADMINISTRADOR: 'EDITAR', COORDENACAO: 'EDITAR', ADVOGADO: 'SEM_ACESSO', TRIAGEM: 'SEM_ACESSO' });
    expect(niveis('formularios')).toEqual(niveis('eventos'));
  });
});

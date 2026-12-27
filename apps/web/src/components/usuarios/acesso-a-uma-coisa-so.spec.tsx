import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { moduloDaRota, primeiraTela } from '@/components/nav-items';
import { MODULOS, PRESETS_PERFIL, type ModuloKey } from '@/lib/permissoes';
import { moduloAtivo } from '@/tenant.config';

/**
 * ACESSO A UMA COISA SÓ (27/12/2026). "E se eu quiser mandar um acesso para
 * alguém só para acompanhar as inscrições desses formulários?" A matriz já
 * permitia; a pessoa é que entrava e lia "você não tem acesso a esta área".
 */
const mockEu = { pathname: '/dashboard', user: { role: 'TRIAGEM', permissoes: {} as Record<string, string> } };
jest.mock('next/navigation', () => ({ usePathname: () => mockEu.pathname, useRouter: () => ({ replace: () => undefined }) }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: mockEu.user, carregando: false }) }));

// eslint-disable-next-line import/first
import { GateDePermissao } from '@/components/gate-de-permissao';
// eslint-disable-next-line import/first
import { semNenhumAcesso } from './usuario-form-modal';

const so = (modulo: ModuloKey) => ({ ...semNenhumAcesso(PRESETS_PERFIL.TRIAGEM, true), [modulo]: 'VISUALIZAR' });
const abrir = (pathname: string, permissoes: Record<string, string>) => {
  Object.assign(mockEu, { pathname, user: { role: 'TRIAGEM', permissoes } });
  return renderToStaticMarkup(createElement(GateDePermissao, null, 'A TELA'));
};
const NEGADO = 'Você não tem acesso a esta área';

describe('por onde a pessoa entra', () => {
  it('quem só acompanha formulários cai neles, e não numa recusa', () => {
    expect(primeiraTela('TRIAGEM', so('formularios'))).toBe('/formularios');
    expect(abrir('/dashboard', so('formularios'))).not.toContain(NEGADO);
    expect(abrir('/formularios', so('formularios'))).toBe('A TELA');
  });

  it('com qualquer módulo sozinho, a primeira tela é uma que a pessoa pode abrir', () => {
    const comTela = MODULOS.map((m) => m.key).filter((k) => moduloAtivo(k) && k !== 'duplicados');
    expect(comTela.length).toBeGreaterThan(10);
    for (const modulo of comTela) expect(`${modulo}: ${moduloDaRota(primeiraTela('TRIAGEM', so(modulo)))}`).toBe(`${modulo}: ${modulo}`);
  });

  it('quem tem o painel continua entrando por ele', () => {
    for (const perfil of ['ADMINISTRADOR', 'COORDENACAO', 'ADVOGADO', 'TRIAGEM']) expect(primeiraTela(perfil, null)).toBe('/dashboard');
    expect(abrir('/dashboard', {})).toBe('A TELA');
  });

  it('sem acesso a nada, cai no próprio perfil', () => {
    expect(primeiraTela('TRIAGEM', semNenhumAcesso(PRESETS_PERFIL.TRIAGEM, true))).toBe('/configuracoes');
  });

  it('nas outras telas, a recusa continua dizendo o motivo', () => {
    expect(abrir('/filiados', so('formularios'))).toContain(NEGADO);
  });
});

describe('"Tirar todos os acessos"', () => {
  it('fecha todos os módulos', () => {
    expect(new Set(Object.values(semNenhumAcesso(PRESETS_PERFIL.COORDENACAO, true)))).toEqual(new Set(['SEM_ACESSO']));
  });

  it('quem não é Administrador não mexe no que só ele concede', () => {
    const zerada = semNenhumAcesso({ ...PRESETS_PERFIL.COORDENACAO, duplicados: 'EDITAR' }, false);
    expect(zerada.duplicados).toBe('EDITAR');
    expect(zerada.filiados).toBe('SEM_ACESSO');
  });
});

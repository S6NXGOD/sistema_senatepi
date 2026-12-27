import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * QUEM SÓ VÊ A COLÔNIA NÃO ENCONTRA BOTÃO QUE A API RECUSA (27/12/2026).
 *
 * Da auditoria "as funcionalidades foram atualizadas juntos com as roles?". O
 * painel da temporada já sabia quem edita — e mesmo assim oferecia a chave do
 * link, a data do sorteio, "Alocar", "Cancelar", "Abrir Sorteio" e "Atualizar
 * cadastro" a quem só visualiza: o clique voltava 403.
 *
 * RENDERIZA A PÁGINA DE VERDADE, com a matriz de cada um: procurar a palavra no
 * fonte não provaria que o botão some.
 */
const mockEu: { user: { role: string; permissoes: Record<string, string> } } = { user: { role: 'COORDENACAO', permissoes: {} } };

const LOTE = { id: 'l1', numero: 1, dataInicio: '2027-01-22T17:00:00.000Z', dataFim: '2027-01-24T15:00:00.000Z', sorteio: true };
const quarto = (n: number, ocupado: boolean) => ({
  id: `q${n}`, numero: n, climatizacao: 'AR_CONDICIONADO', modoReserva: 'SORTEIO_OU_MANUAL', disponivel: !ocupado, ocupado,
  tipo: 'Quarto', nome: `Quarto ${n}`, comodidades: [], capacidade: null, camas: null, detalhe: null, guardado: null,
});
const pessoa = (id: string, extra: object) => ({
  nomeCompleto: `Pessoa ${id}`, cpf: '12345678909', coren: null, formacao: 'ENFERMEIRO', telefone: '86999990000', email: null,
  localTrabalho1: 'HGV', localTrabalho2: null, cidade: 'Teresina', estado: 'PI', createdAt: '2026-12-20T12:00:00.000Z', respostas: [],
  filiadoId: `f-${id}`, filiadoCandidatos: 1, sincronizadoEm: null, ...extra,
});
const mockPainel = {
  temporadas: [],
  temporada: {
    id: 't', nome: 'Temporada de teste', slug: 'teste', ano: 2027, status: 'ATIVA', dataSorteio: '2027-01-10T22:00:00.000Z',
    unidadeNome: 'Quarto', estrutura: [], avisos: [], local: null,
  },
  lotes: [{
    lote: LOTE,
    quartos: [quarto(1, true), quarto(2, true), quarto(3, false)],
    ocupacao: [
      pessoa('a', { reservaId: 'r1', quartoNumero: 1, climatizacao: 'AR_CONDICIONADO', origem: 'SORTEIO', alocacaoManual: false }),
      pessoa('b', { reservaId: 'r2', quartoNumero: 2, climatizacao: 'AR_CONDICIONADO', origem: 'SORTEIO', alocacaoManual: false, sincronizadoEm: '2026-12-21T12:00:00.000Z' }),
    ],
    inscritos: [pessoa('c', { id: 'i1' })],
    suplentes: [], saidas: [], sorteioHabilitado: true, esgotado: false, quarto6AlocadoManualmente: false,
  }],
  conferencia: [],
};

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 't' }) }));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, ...resto }: Record<string, unknown>) => require('react').createElement('a', resto, children),
}));
jest.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: mockPainel, isLoading: false, isError: false, refetch: () => undefined }),
  useMutation: () => ({ mutate: () => undefined, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: () => undefined }),
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: mockEu.user }) }));

// eslint-disable-next-line import/first
import PainelDaTemporada from '@/app/(dashboard)/colonia-admin/[id]/page';

function tela(permissoes: Record<string, string>): string {
  mockEu.user = { role: 'COORDENACAO', permissoes };
  return renderToStaticMarkup(createElement(PainelDaTemporada));
}

/** O que grava, e como se reconhece na tela. */
const GRAVA: [string, RegExp][] = [
  ['a chave do link público', /role="switch"/],
  ['a data do sorteio', /type="datetime-local"/],
  ['Configurar', /Configurar<\/button>/],
  ['Guardar quarto', /Guardar quarto/],
  ['Alocar Manualmente', /Alocar Manualmente/],
  ['Abrir Sorteio Auditável', /Abrir Sorteio Auditável/],
  ['Cancelar a reserva', /Cancelar<\/button>/],
];

describe('o painel da temporada', () => {
  it.each(GRAVA)('%s: só para quem edita a Colônia', (_oQue, marca) => {
    expect(tela({ colonia: 'EDITAR', filiados: 'EDITAR' })).toMatch(marca);
    expect(tela({ colonia: 'VISUALIZAR', filiados: 'EDITAR' })).not.toMatch(marca);
  });

  it('quem só vê continua vendo tudo o que é leitura', () => {
    const html = tela({ colonia: 'VISUALIZAR', filiados: 'VISUALIZAR' });
    for (const leitura of ['Link público ATIVO', 'Agendado para', 'Pessoa a', 'Pessoa c', 'Detalhes', 'Exportar', 'Prévia']) {
      expect(html).toContain(leitura);
    }
  });
});

describe('a ficha do filiado pela Colônia', () => {
  const ATUALIZAR = /Atualizar (o )?cadastro/;
  const consulta = /<button[^>]*title="Ver o que foi atualizado"/;

  it('atualizar pede as DUAS edições: Colônia e Filiados', () => {
    expect(tela({ colonia: 'EDITAR', filiados: 'EDITAR' })).toMatch(ATUALIZAR);
    expect(tela({ colonia: 'EDITAR', filiados: 'VISUALIZAR' })).not.toMatch(ATUALIZAR);
    expect(tela({ colonia: 'VISUALIZAR', filiados: 'EDITAR' })).not.toMatch(ATUALIZAR);
  });

  it('sem Filiados, "Atualizado" continua dizendo o fato e não abre a ficha', () => {
    expect(tela({ colonia: 'EDITAR', filiados: 'VISUALIZAR' })).toMatch(consulta);
    const sem = tela({ colonia: 'EDITAR', filiados: 'SEM_ACESSO' });
    expect(sem).toContain('Atualizado');
    expect(sem).not.toMatch(consulta);
  });
});

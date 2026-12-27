import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FormularioDaEquipe, FormularioResumo, RespostaDaEquipe } from '@/lib/formularios';
import { novaPergunta } from '@/lib/formularios-editor';

/**
 * QUEM SÓ VÊ OS FORMULÁRIOS NÃO ENCONTRA BOTÃO QUE A API RECUSA (27/12/2026).
 *
 * As TELAS DE VERDADE, com a matriz de cada um. Excluir é só do Administrador,
 * como em todo o sistema: a API nega o DELETE até a quem edita.
 */
const mockEu = { user: { role: 'COORDENACAO', permissoes: {} as Record<string, string> } };
const mockDados = { lista: [] as FormularioResumo[], formulario: null as FormularioDaEquipe | null, respostas: [] as RespostaDaEquipe[] };

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'f1' }), useRouter: () => ({ push: () => undefined, replace: () => undefined }) }));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, ...resto }: Record<string, unknown>) => require('react').createElement('a', resto, children),
}));
jest.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === 'formularios' ? mockDados.lista : queryKey[2] === 'respostas' ? mockDados.respostas : mockDados.formulario,
    isLoading: false, error: null, refetch: () => undefined,
  }),
  useMutation: () => ({ mutate: () => undefined, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: () => undefined }),
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: mockEu.user }) }));
// A gaveta só existe depois de montar; aqui interessa o que vai dentro dela.
jest.mock('@/components/ui/sheet', () => ({ Sheet: ({ children }: { children: unknown }) => children }));

// eslint-disable-next-line import/first
import Lista from '@/app/(dashboard)/formularios/page';
// eslint-disable-next-line import/first
import Detalhes from '@/app/(dashboard)/formularios/[id]/page';
// eslint-disable-next-line import/first
import { RespostaInteira } from './resposta-inteira';

const CONTA = { respostas: 1, confirmados: 1, naoVao: 0, pessoas: 2, ultimaEm: '2026-12-27T12:00:00.000Z' };
const formulario = (extra: Partial<FormularioDaEquipe> = {}): FormularioDaEquipe => ({
  ...CONTA, id: 'f1', slug: 'festa', titulo: 'Festa de teste', descricao: null, status: 'ABERTO', situacao: 'ABERTO', cor: null, arteKey: null,
  arte: null, miniaturaUrl: null, coresDaArte: [], inicio: null, fim: null, localNome: null, localEndereco: null, localMapaUrl: null,
  perguntas: [novaPergunta('nome', { id: 'nome', rotulo: 'Nome completo' }), novaPergunta('presenca', { id: 'vai', rotulo: 'Você vai?' })], imagens: {},
  encerraEm: null, limite: null, mensagemFinal: null, criadoPor: null, createdAt: '2026-12-27T12:00:00.000Z', updatedAt: '2026-12-27T12:00:00.000Z', descartadas: 0,
  ...extra,
});
const RESPOSTA: RespostaDaEquipe = {
  id: 'r1', createdAt: '2026-12-27T12:00:00.000Z', identificacao: 'Ana Lima Sousa', vai: true, pessoas: 2, descarte: null,
  respostas: [{ id: 'nome', tipo: 'nome', pergunta: 'Nome completo', texto: 'Ana Lima Sousa' }],
};
const naLista = (f: FormularioDaEquipe): FormularioResumo => ({ ...f, temPresenca: true });

function como(nivel: 'EDITAR' | 'VISUALIZAR', role = 'COORDENACAO') {
  mockEu.user = { role, permissoes: { formularios: nivel } };
}
function detalhes(f = formulario(), respostas = [RESPOSTA]): string {
  mockDados.formulario = f;
  mockDados.respostas = respostas;
  return renderToStaticMarkup(createElement(Detalhes));
}
function lista(l: FormularioResumo[]): string {
  mockDados.lista = l;
  return renderToStaticMarkup(createElement(Lista));
}
const gaveta = (pode: boolean, r = RESPOSTA) =>
  renderToStaticMarkup(createElement(RespostaInteira, { formularioId: 'f1', resposta: r, aviso: null, posicao: null, irPara: () => undefined, pode, onFechar: () => undefined }));

const RASCUNHO = formulario({ status: 'RASCUNHO', situacao: 'RASCUNHO', respostas: 0, confirmados: 0, pessoas: 0, ultimaEm: null });
const FECHADO = formulario({ status: 'ENCERRADO', situacao: 'ENCERRADO' });
const DESCARTADA: RespostaDaEquipe = { ...RESPOSTA, descarte: { em: '2026-12-27T13:00:00.000Z', por: 'Equipe', motivo: null } };

/** O que grava, onde aparece, e como se reconhece na tela. */
const GRAVA: [string, () => string, RegExp][] = [
  ['Novo formulário', () => lista([naLista(formulario())]), /href="\/formularios\/novo"/],
  ['os modelos, com a lista vazia', () => lista([]), /href="\/formularios\/novo\?modelo=/],
  ['Editar', () => detalhes(), /href="\/formularios\/f1\/editar"/],
  ['Duplicar', () => detalhes(), /Duplicar<\/button>/],
  ['Encerrar', () => detalhes(), /Encerrar<\/button>/],
  ['Reabrir', () => detalhes(FECHADO), /Reabrir o link<\/button>/],
  ['Abrir o link', () => detalhes(RASCUNHO, []), /Abrir o link<\/button>/],
];

describe('formulários: quem edita e quem só vê', () => {
  it.each(GRAVA)('%s: só para quem edita', (_oQue, desenhar, marca) => {
    como('EDITAR');
    expect(desenhar()).toMatch(marca);
    como('VISUALIZAR');
    expect(desenhar()).not.toMatch(marca);
  });

  it('Descartar e Voltar a valer: só para quem edita', () => {
    expect(gaveta(true)).toMatch(/Descartar/);
    expect(gaveta(false)).not.toMatch(/Descartar/);
    expect(gaveta(true, DESCARTADA)).toMatch(/Voltar a valer<\/button>/);
    expect(gaveta(false, DESCARTADA)).not.toMatch(/Voltar a valer/);
    expect(gaveta(false)).toContain('Ana Lima Sousa');
  });

  it('Excluir: só o Administrador — nem quem edita', () => {
    como('EDITAR');
    expect(detalhes()).not.toMatch(/Excluir<\/button>/);
    como('EDITAR', 'ADMINISTRADOR');
    expect(detalhes()).toMatch(/Excluir<\/button>/);
  });

  it('quem só vê continua vendo, compartilhando e baixando', () => {
    como('VISUALIZAR');
    const html = detalhes();
    for (const leitura of ['Festa de teste', 'Ana Lima Sousa', 'Copiar', 'WhatsApp', 'QR Code', 'Ver a página', 'Planilha', 'Lista de presença']) expect(html).toContain(leitura);
    expect(lista([naLista(formulario())])).toContain('href="/formularios/f1"');
    expect(lista([])).toContain('Ainda não há formulários.');
  });

  it('e o topo da lista não manda montar quem só vê', () => {
    como('EDITAR');
    expect(lista([naLista(formulario())])).toContain('monte, ponha a arte e mande o link');
    como('VISUALIZAR');
    expect(lista([naLista(formulario())])).not.toContain('monte, ponha a arte');
    expect(lista([naLista(formulario())])).toContain('ver quem respondeu');
  });
});

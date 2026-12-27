import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TIPOS_DE_PERGUNTA, VAI, type Pergunta, type TipoDePergunta } from '@/lib/formulario-regras';
import type { PaginaDoFormulario } from '@/lib/formularios';
import { novaOpcao, novaPergunta } from '@/lib/formularios-editor';
import { idDoCampo, lerDaTela } from './campo-da-pergunta';
import { lerRascunho, novoEnvio } from './formulario-em-tela';
import { PaginaPublica } from './pagina-publica';

/**
 * A PÁGINA QUE O LINK ABRE, como sai do servidor (27/12/2026).
 *
 * É o que a pessoa vê e toca antes de o JavaScript chegar — numa internet
 * lenta, dá tempo de preencher tudo. Achado ao responder a festa pelo celular:
 * o "Sim" ficava marcado na tela e a página não sabia dele.
 */
const PAGINA: PaginaDoFormulario = {
  slug: 'festa', titulo: 'Festa', descricao: null, situacao: 'ABERTO', cor: null, arte: null, inicio: null, fim: null,
  localNome: null, localEndereco: null, localMapaUrl: null, encerraEm: null, restam: null, perguntas: [], imagens: {},
};
const tela = (dados: Partial<PaginaDoFormulario>) =>
  renderToStaticMarkup(
    createElement(QueryClientProvider, { client: new QueryClient() }, createElement(PaginaPublica, { slug: 'festa', inicial: { ...PAGINA, ...dados } })),
  );
const pergunta = (tipo: TipoDePergunta, extra: Partial<Pergunta> = {}): Pergunta =>
  novaPergunta(tipo, {
    id: 'p1',
    rotulo: 'Texto da pergunta',
    ...(['escolha', 'varias', 'lista'].includes(tipo) ? { opcoes: [{ id: 'a', texto: 'Primeira' }, { id: 'b', texto: 'Segunda' }] } : {}),
    ...extra,
  });
const vezes = (html: string, trecho: string) => html.split(trecho).length - 1;
const DE_MARCAR = ['presenca', 'escolha', 'varias'];

describe('cada tipo de pergunta', () => {
  const comResposta = TIPOS_DE_PERGUNTA.filter((t) => t !== 'conteudo');

  it.each(comResposta.filter((t) => !DE_MARCAR.includes(t)))('%s: tocar no texto leva ao campo, e o leitor de tela diz a pergunta', (tipo) => {
    const html = tela({ perguntas: [pergunta(tipo)] });
    expect(html).toMatch(new RegExp(`<label for="${idDoCampo('p1')}"[^>]*><span[^>]*>Texto da pergunta</span>`));
    expect(html).toMatch(new RegExp(`<(input|textarea|select)[^>]* id="${idDoCampo('p1')}"`));
    expect(vezes(html, `id="${idDoCampo('p1')}"`)).toBe(1);
  });

  it.each(DE_MARCAR as TipoDePergunta[])('%s: as opções ficam num grupo com o nome da pergunta, e cada uma diz qual é', (tipo) => {
    const p = pergunta(tipo);
    const html = tela({ perguntas: [p] });
    expect(html).toMatch(/<fieldset[^>]*><legend[^>]*><span[^>]*>Texto da pergunta<\/span>/);
    expect(p.opcoes.length).toBeGreaterThan(1);
    for (const o of p.opcoes) expect(html).toMatch(new RegExp(`<input[^>]* name="${idDoCampo('p1')}"[^>]* value="${o.id}"`));
  });

  it('conteudo: texto sem campo nenhum', () => {
    const html = tela({ perguntas: [pergunta('conteudo', { ajuda: 'Traga *documento com foto*.' }), pergunta('texto', { id: 'p2' })] });
    expect(html).toMatch(/<strong[^>]*>documento com foto<\/strong>/);
    expect(html).not.toContain(`id="${idDoCampo('p1')}"`);
  });

  it('só a opcional diz que é opcional', () => {
    expect(tela({ perguntas: [pergunta('texto', { obrigatoria: false })] })).toContain('(opcional)');
    expect(tela({ perguntas: [pergunta('texto', { obrigatoria: true })] })).not.toContain('(opcional)');
  });

  it('a pergunta que depende de outra só aparece depois da resposta', () => {
    const html = tela({ perguntas: [pergunta('presenca'), pergunta('acompanhantes', { id: 'junto', rotulo: 'Quem vai com você', mostrarSe: { perguntaId: 'p1', opcoes: [VAI] } })] });
    expect(html).toContain('Texto da pergunta');
    expect(html).not.toContain('Quem vai com você');
  });
});

describe('antes de o JavaScript acordar', () => {
  it('"Enviar" não envia: recarregaria a página e perderia o que foi escrito', () => {
    const html = tela({ perguntas: [pergunta('texto')] });
    const botao = /<button[^>]*type="submit"[^>]*>/.exec(html)?.[0];
    expect(botao).toMatch(/ disabled=""/);
  });

  const campo = (value: string, tagName = 'INPUT') => ({ value, tagName });
  const marca = (value: string, checked: boolean) => ({ value, checked });
  const lidas = (p: Pergunta, porId: object | null, porNome: object[] = []) =>
    lerDaTela([p], { getElementById: (id: string) => (id === idDoCampo(p.id) ? porId : null), getElementsByName: () => porNome } as never);

  it('o que já foi escrito vale como resposta, com a máscara do campo', () => {
    expect(lidas(pergunta('nome'), campo('Ana Lima'))).toEqual({ p1: 'Ana Lima' });
    expect(lidas(pergunta('telefone'), campo('86999990000'))).toEqual({ p1: '(86) 99999-0000' });
    expect(lidas(pergunta('cpf'), campo('12345678909'))).toEqual({ p1: '123.456.789-09' });
    expect(lidas(pergunta('numero'), campo('2 pessoas'))).toEqual({ p1: '2' });
    expect(lidas(pergunta('acompanhantes'), campo('Beto Lima'))).toEqual({ p1: ['Beto Lima'] });
  });

  it('e o que já foi marcado também', () => {
    expect(lidas(pergunta('presenca'), null, [marca('sim', true), marca('nao', false)])).toEqual({ p1: 'sim' });
    expect(lidas(pergunta('varias'), null, [marca('a', true), marca('b', true)])).toEqual({ p1: ['a', 'b'] });
    expect(lidas(pergunta('lista'), campo('b', 'SELECT'))).toEqual({ p1: 'b' });
  });

  it('campo vazio não vira resposta; na lista com busca, a procura também não', () => {
    expect(lidas(pergunta('texto'), campo(''))).toEqual({});
    expect(lidas(pergunta('numero'), campo('nenhum'))).toEqual({});
    expect(lidas(pergunta('presenca'), null, [marca('sim', false)])).toEqual({});
    expect(lidas(pergunta('lista', { opcoes: Array.from({ length: 30 }, (_, i) => novaOpcao(`Cidade ${i}`)) }), campo('Cid'))).toEqual({});
    expect(lidas(pergunta('texto'), null)).toEqual({});
  });
});

/**
 * Achado no build de produção: quem digitava enquanto o JavaScript chegava
 * gravava o rascunho antes de o envio ter identificador. A aba guardava o vazio,
 * e a API recusava aquela pessoa para sempre — recarregar não resolvia.
 */
describe('o que já estava escrito nesta aba', () => {
  const ENVIO = '11111111-1111-4111-8111-111111111111';
  const guardado = (texto: string | null) => {
    (globalThis as { sessionStorage?: unknown }).sessionStorage = { getItem: () => texto };
    return lerRascunho('chave');
  };
  afterAll(() => { delete (globalThis as { sessionStorage?: unknown }).sessionStorage; });

  it('volta inteiro, e é o mesmo envio: tentar de novo não vira duas respostas', () => {
    expect(guardado(JSON.stringify({ envioId: ENVIO, respostas: { a: 'Ana' } }))).toEqual({ envioId: ENVIO, respostas: { a: 'Ana' } });
  });

  it.each(['', 'abc', null, 7])('identificador %p, que a API recusaria, vira um novo — sem perder as respostas', (envioId) => {
    const r = guardado(JSON.stringify({ envioId, respostas: { a: 'Ana' } }));
    expect(r?.respostas).toEqual({ a: 'Ana' });
    expect(r?.envioId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('nada guardado, ou guardado pela metade: começa em branco', () => {
    for (const texto of [null, 'null', '{', '[]', JSON.stringify({ envioId: ENVIO })]) expect(guardado(texto)).toBeNull();
  });

  it('celular antigo, sem `randomUUID`: o identificador sai no mesmo formato', () => {
    const { randomUUID } = crypto;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(novoEnvio()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(novoEnvio()).not.toBe(novoEnvio());
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: randomUUID, configurable: true });
    }
  });

  it('é lido ANTES da primeira tecla: um efeito comum roda depois dela', () => {
    const fonte = readFileSync(join(__dirname, 'formulario-em-tela.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(fonte.slice(0, fonte.indexOf('lerRascunho(rascunhoEm)'))).toMatch(/useEfeitoAntesDaPintura\(\(\) => \{\s*const r = $/);
    expect(fonte).toMatch(/useEfeitoAntesDaPintura = typeof window !== 'undefined' \? useLayoutEffect : useEffect/);
  });
});

describe('link fechado', () => {
  it.each([
    ['ENCERRADO', 'As respostas foram encerradas'],
    ['ESGOTADO', 'As vagas acabaram'],
  ] as const)('%s: diz o motivo e não oferece o envio', (situacao, frase) => {
    const html = tela({ situacao, perguntas: [pergunta('texto')] });
    expect(html).toContain(frase);
    expect(html).not.toContain('<form');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * O VÃO BRANCO — 30/11/2026.
 *
 * "Tem um vão branco enorme na área de triagem, corrija isso e veja se em
 * outros lugares acontecem o mesmo." — o dono, com o print da produção: a lista
 * acabava e a PÁGINA continuava, com uma segunda barra de rolagem.
 *
 * A causa foi minha, da entrega anterior: a linha "quem fez e quando" ganhou um
 * texto para leitor de tela (`sr-only`, que é `position: absolute`) em cada
 * linha. Sem ancestral posicionado, um elemento absoluto se posiciona pela
 * PÁGINA — escapa do <main> que rola e do `overflow-hidden` da casca, e a
 * página cresce até ele. Medido com doze linhas: 353 px no computador e
 * 1.704 px no celular. As outras 29 telas, varridas nas duas larguras, davam 0.
 *
 * DUAS TRAVAS: a célula é posicionada (o texto fica preso à linha), e a casca
 * também — e é ESTA que vale para qualquer tela futura: com a casca
 * posicionada, nenhum absoluto escapa dela, e o `overflow-hidden` o corta.
 * Medido: só com a trava da casca, a sobra é 0; sem as duas, volta a 1.704.
 */
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');

describe('a página do sistema nunca rola — só o <main>', () => {
  it('a casca é posicionada E corta o que passa dela', () => {
    expect(ler('components/dashboard-shell.tsx')).toContain(
      '<div className="relative flex h-screen overflow-hidden bg-cinza-claro dark:bg-background">',
    );
  });

  it('a linha de quem fez prende o texto de leitor de tela a ela mesma', () => {
    const lista = ler('app/(dashboard)/atendimentos/page.tsx');
    const i = lista.indexOf('const QuemFezCel = ({ a }: { a: AtendimentoLista }) => {');
    const celula = lista.slice(i, lista.indexOf('const EsperaCel', i));
    expect(celula).toContain('<span className="sr-only">{q.frase}</span>');
    expect(celula).toContain("const classe = 'relative inline-flex ");
  });
});

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { SeloModalidade, type FormaDoSelo } from './selo-modalidade';

/**
 * O SELO DIZ O QUE SE SABE — 28/11/2026.
 *
 * Na agenda, a forma ("Por vídeo", "Por telefone"); na triagem, antes de a
 * consulta existir, só "Remoto". Presencial e a distância nunca ganham âmbar
 * nem verde: não pedem ninguém, nem dizem que algo deu certo.
 */

const html = (forma: FormaDoSelo) => renderToStaticMarkup(createElement(SeloModalidade, { forma }));

describe('o selo de presencial ou a distância', () => {
  it.each<[FormaDoSelo, string, string]>([
    ['PRESENCIAL', 'Presencial', 'PRESENCIAL'],
    ['REMOTA', 'Remoto', 'REMOTA'],
    ['VIDEO', 'Por vídeo', 'REMOTA'],
    ['TELEFONE', 'Por telefone', 'REMOTA'],
  ])('%s → "%s"', (forma, texto, marca) => {
    const h = html(forma);
    expect(h).toContain(`>${texto}</span>`);
    expect(h).toContain(`data-modalidade="${marca}"`);
  });

  it('identidade, não alarme: nem âmbar, nem verde, nem vermelho', () => {
    for (const forma of ['PRESENCIAL', 'REMOTA', 'VIDEO', 'TELEFONE'] as const) {
      expect(html(forma)).not.toMatch(/amber|emerald|green|red-/);
    }
  });
});

/*
  ONDE O SELO TEM DE APARECER — o pedido do dono, superfície por superfície.

  Fonte CRU, de propósito: o removedor de comentários das outras specs engole
  trechos inteiros de JSX (um `//` dentro de uma URL abre "comentário" até o fim
  da linha) e a afirmação POSITIVA falharia por isso. Cada padrão aqui é JSX ou
  chamada, que comentário nenhum escreve assim.
*/
const RAIZ = path.resolve(__dirname, '../..');
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), 'utf8');

describe('a modalidade em cada tela que o dono pediu', () => {
  it('na lista da triagem: no celular e na tabela, pela modalidade gravada', () => {
    const fonte = ler('app/(dashboard)/atendimentos/page.tsx');
    expect(fonte.match(/\{a\.modalidade && <SeloModalidade forma=\{a\.modalidade\} \/>\}/g)).toHaveLength(2);
  });

  it('no cartão e na gaveta da agenda, pela forma da atividade', () => {
    expect(ler('components/agenda/compromisso-card.tsx')).toMatch(/const como = comoVaiSerAtividade\(c\);[\s\S]*\{como && <SeloModalidade forma=\{como\} \/>\}/);
    expect(ler('components/agenda/compromisso-drawer.tsx')).toMatch(/\{comoVaiSer && <SeloModalidade forma=\{comoVaiSer\} \/>\}/);
  });

  it('o Novo atendimento manda a modalidade escolhida — e a consulta nasce com a forma dela', () => {
    const fonte = ler('components/atendimentos/novo-atendimento-drawer.tsx');
    expect(fonte).toMatch(/criarAtendimento\(\{\s*filiadoId,\s*canal,\s*modalidade,/);
    // Presencial é na sede; remoto abre por telefone — a forma segue o "Presencial ou remoto?".
    expect(fonte).toContain("setFormaDaConsulta((f) => (modalidade === 'PRESENCIAL' ? 'SEDE' : f === 'SEDE' ? 'TELEFONE' : f));");
    expect(fonte).toContain("formas={modalidade === 'REMOTA' ? ['TELEFONE', 'VIDEO'] : []}");
    expect(ler('components/atendimentos/registrar-desfecho-modal.tsx'))
      .toContain('reiniciarConsulta(consultaPelaModalidade(atendimento?.modalidade))');
  });
});

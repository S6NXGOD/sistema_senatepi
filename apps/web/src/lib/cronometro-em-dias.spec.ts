import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { leituraDoCronometro } from './agenda';

/**
 * A AGENDA DA RODADA DE 28/11/2026 — dois defeitos achados ao comparar com os
 * prints de outro sistema.
 *
 * 1. O cronômetro contava HH:MM:SS sem teto. O print mostrava "99d 8h 34m 10s"
 *    correndo; o nosso mostraria "2383:34:10". Depois de um dia, a resposta é em
 *    dias, e o segundo que corre só faz barulho.
 *
 * 2. "Reabrir" procurava o cartão nos dados do QUADRO. Na lista "Todas", no dia
 *    escolhido do calendário e na gaveta aberta por link, o cartão vem de outra
 *    consulta: não era achado, e o PATCH saía direto — o desfecho sumia sem o
 *    diálogo que pergunta se era só para corrigir o rótulo.
 */

const RAIZ = path.resolve(__dirname, '..');
const semComentarios = (src: string) =>
  src
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const cru = (rel: string) => readFileSync(path.join(RAIZ, rel), 'utf8');
const ler = (rel: string) => semComentarios(cru(rel));

const H = 3_600_000;
const INICIO = '2026-11-20T12:00:00.000Z';
const t0 = new Date(INICIO).getTime();

describe('o cronômetro para de contar segundos', () => {
  it('na primeira volta do dia, o HH:MM:SS de sempre, ao vivo', () => {
    expect(leituraDoCronometro(INICIO, t0 + H + 2 * 60_000 + 3_000, false)).toEqual({ texto: '01:02:03', aoVivo: true });
  });

  it('passou de um dia: em dias, sem segundos', () => {
    expect(leituraDoCronometro(INICIO, t0 + 30 * H, false)).toEqual({ texto: 'em andamento há 1 dia', aoVivo: false });
    expect(leituraDoCronometro(INICIO, t0 + (99 * 24 + 8) * H, false))
      .toEqual({ texto: 'em andamento há 99 dias', aoVivo: false });
  });

  it('esquecido: diz desde quando começou, e não fica contando', () => {
    expect(leituraDoCronometro(INICIO, t0 + 7 * H, true)).toEqual({ texto: 'iniciada há 7 h', aoVivo: false });
    expect(leituraDoCronometro(INICIO, t0 + 50 * H, true)).toEqual({ texto: 'iniciada há 2 dias', aoVivo: false });
  });

  it('o componente desenha a leitura, e não o HH:MM:SS cru', () => {
    const cronometro = ler('components/agenda/cronometro.tsx');
    expect(cronometro).toContain('leituraDoCronometro(desde, agora, esquecido)');
    expect(cronometro).not.toContain('cronometroHMS(');
  });
});

describe('reabrir passa pelo diálogo em qualquer visão da agenda', () => {
  it('a ação recebe o cartão, e não o id para procurar nos dados do quadro', () => {
    /*
      O FONTE CRU, DE PROPÓSITO. Na página da Agenda, o `semComentarios` destes
      testes começa a casar num `{ /* comentário *\/ código }` lá em cima e só
      para no próximo `*\/}` — 23 mil caracteres adiante, engolindo o `onAcao`.
      Afirmação POSITIVA no fonte cru é segura (comentário não a faz passar
      sozinha neste texto exato); a armadilha do comentário é só da negativa.
    */
    const pagina = cru('app/(dashboard)/agenda/page.tsx');
    expect(pagina).toContain('const onAcao = (c: Compromisso, s: StatusCompromisso) => {');
    expect(pagina).toContain('if (estaFechado(c.status)) return onReabrir(c, s);');
    for (const f of ['compromisso-card', 'compromisso-drawer', 'kanban-view', 'lista-por-dia']) {
      const fonte = ler(`components/agenda/${f}.tsx`);
      expect([f, /onAcao\??: \(id: string/.test(fonte)]).toEqual([f, false]);
    }
  });
});

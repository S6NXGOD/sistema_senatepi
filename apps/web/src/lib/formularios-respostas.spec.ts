import type { RespostaDaEquipe } from './formularios';
import { conferirRespostas, type Pergunta, type Respostas } from './formulario-regras';
import { novaPergunta } from './formularios-editor';
import { combinaCom, contaDe, emUmaLinha, listaEmDia, listaParaImprimir, repeticoes, resumirRespostas } from './formularios-respostas';

/** A resposta como a API a grava: passa pelas MESMAS regras do envio. */
let n = 0;
function resposta(perguntas: Pergunta[], valores: Respostas, extra: Partial<RespostaDaEquipe> = {}): RespostaDaEquipe {
  const c = conferirRespostas(perguntas, valores);
  if (Object.keys(c.erros).length) throw new Error(JSON.stringify(c.erros));
  return { id: `r${++n}`, createdAt: '2026-12-27T12:00:00.000Z', identificacao: c.identificacao, vai: c.vai, pessoas: c.pessoas, respostas: c.gravadas, descarte: null, ...extra };
}
const descartada = { em: '2026-12-27T12:00:00.000Z', por: null, motivo: null };

const nome = novaPergunta('nome', { id: 'nome' });
const vai = novaPergunta('presenca', { id: 'vai' });
const junto = novaPergunta('acompanhantes', { id: 'junto', maximo: 2, mostrarSe: { perguntaId: 'vai', opcoes: ['sim'] } });
const cidade = novaPergunta('texto', { id: 'cidade', rotulo: 'Cidade de origem' });
const FESTA = [nome, vai, junto, cidade];
const confirma = (quem: string, onde: string, com: string[] = [], extra: Partial<RespostaDaEquipe> = {}) =>
  resposta(FESTA, { nome: quem, vai: 'sim', junto: com, cidade: onde }, extra);

const tamanho = novaPergunta('escolha', {
  id: 'tam', rotulo: 'Tamanho', outro: true, opcoes: ['P', 'M', 'G'].map((texto) => ({ id: texto.toLowerCase(), texto })),
});
const pega = (r: ReturnType<typeof resumirRespostas>, id: string) => {
  const achada = r.find((x) => x.id === id);
  if (!achada) throw new Error(`sem ${id}`);
  return achada;
};
const linhas = (r: ReturnType<typeof pega>) => ('linhas' in r ? r.linhas.map((l) => `${l.texto}: ${l.n}`) : []);

describe('os números e a linha de cada um', () => {
  it('a conta é a da API: acompanhante soma, quem não vai não, e a descartada some', () => {
    const naoVai = resposta(FESTA, { nome: 'Caio Reis', vai: 'nao', cidade: 'Picos' }, { createdAt: '2026-12-28T12:00:00.000Z' });
    expect(contaDe([naoVai, confirma('Ana Lima', 'Picos', ['Beto Lima', 'Rui Sá']), confirma('Bia Sá', 'Picos'), confirma('Teste Um', 'x', ['Teste Dois'], { descarte: descartada, createdAt: '2026-12-29T12:00:00.000Z' })]))
      .toEqual({ respostas: 3, confirmados: 2, naoVao: 1, pessoas: 4, ultimaEm: '2026-12-28T12:00:00.000Z' });
    expect(contaDe([])).toEqual({ respostas: 0, confirmados: 0, naoVao: 0, pessoas: 0, ultimaEm: null });
  });

  it('a lista só é baixada de novo quando chega, sai ou volta uma resposta', () => {
    const lista = [confirma('Ana Lima', 'Picos'), confirma('Bia Sá', 'Picos', [], { descarte: descartada })];
    const f = { respostas: 1, descartadas: 1, ultimaEm: '2026-12-27T12:00:00.000Z' };
    expect(listaEmDia(f, lista)).toBe(true);
    expect(listaEmDia({ ...f, respostas: 2, ultimaEm: '2026-12-27T12:30:00.000Z' }, lista)).toBe(false);
    expect(listaEmDia({ ...f, respostas: 0, descartadas: 2, ultimaEm: null }, lista)).toBe(false);
    expect(listaEmDia({ respostas: 0, descartadas: 0, ultimaEm: null }, [])).toBe(true);
  });

  it('embaixo do nome: quem vai junto e o resto — sem repetir o nome nem o "vai"', () => {
    expect(emUmaLinha(confirma('Ana Lima', 'Picos', ['Beto Lima', 'Rui Sá']))).toBe('com Beto Lima e Rui Sá · Picos');
    expect(emUmaLinha(confirma('Ana Lima', 'Picos', ['Beto Lima']))).toBe('com Beto Lima · Picos');
    // Sem pergunta de nome, a primeira resposta é o título da linha: não aparece de novo.
    expect(emUmaLinha(resposta([cidade, tamanho], { cidade: 'Picos', tam: 'm' }))).toBe('M');
  });
});

describe('o resumo por pergunta', () => {
  it('junta a mesma cidade escrita de jeitos diferentes, e mostra a forma que mais aparece', () => {
    const r = resumirRespostas(FESTA, [
      confirma('Ana Lima', 'Parnaíba'), confirma('Bia Sá', 'parnaiba'), confirma('Caio Reis', 'Parnaíba - PI'), confirma('Davi Luz', 'Parnaíba'), confirma('Eva Melo', 'Teresina/PI'),
    ]);
    expect(linhas(pega(r, 'cidade'))).toEqual(['Parnaíba: 4', 'Teresina/PI: 1']);
  });

  it('respostas todas diferentes não viram conta: são textos para ler', () => {
    const r = pega(resumirRespostas(FESTA, [confirma('Ana Lima', 'Picos'), confirma('Bia Sá', 'Oeiras')]), 'cidade');
    expect(r.forma).toBe('textos');
    expect(r.forma === 'textos' && r.textos.map((t) => `${t.de}: ${t.texto}`)).toEqual(['Ana Lima: Picos', 'Bia Sá: Oeiras']);
  });

  it('as opções ficam na ordem da equipe, com a que ninguém escolheu', () => {
    const r = pega(resumirRespostas([nome, tamanho], [resposta([nome, tamanho], { nome: 'Ana Lima', tam: 'g' }), resposta([nome, tamanho], { nome: 'Bia Sá', tam: 'p' })]), 'tam');
    expect(linhas(r)).toEqual(['P: 1', 'M: 0', 'G: 1', 'Outro: 0']);
  });

  it('o que escreveram em "Outro" aparece por extenso', () => {
    const r = pega(resumirRespostas([tamanho], ['XGG', 'xgg', 'Infantil 10'].map((t) => resposta([tamanho], { tam: 'outro', 'tam:outro': t }))), 'tam');
    expect(linhas(r)).toEqual(['P: 0', 'M: 0', 'G: 0', 'Outro: 3']);
    expect(r.forma === 'barras' && r.outros.map((o) => `${o.texto}: ${o.n}`)).toEqual(['XGG: 2', 'Infantil 10: 1']);
  });

  it('várias opções: cada uma conta, e o "Outro" com vírgula não se parte', () => {
    const temas = { ...tamanho, tipo: 'varias' as const };
    const r = pega(resumirRespostas([temas], [resposta([temas], { tam: ['p', 'outro'], 'tam:outro': 'meia, cano longo' }), resposta([temas], { tam: ['p', 'm'] })]), 'tam');
    expect(linhas(r)).toEqual(['P: 2', 'M: 1', 'G: 0', 'Outro: 1']);
    expect(r.forma === 'barras' && r.outros[0].texto).toBe('meia, cano longo');
  });

  it('opção corrigida continua com as respostas dela; opção tirada conta com o texto do dia', () => {
    const dadas = [resposta([tamanho], { tam: 'm' }), resposta([tamanho], { tam: 'g' })];
    const agora = { ...tamanho, opcoes: [{ id: 'p', texto: 'P' }, { id: 'm', texto: 'Médio' }] };
    expect(linhas(pega(resumirRespostas([agora], dadas), 'tam'))).toEqual(['P: 0', 'Médio: 1', 'Outro: 0', 'G: 1']);
  });

  it('pergunta tirada do formulário continua no resumo, marcada', () => {
    const r = pega(resumirRespostas([nome], [confirma('Ana Lima', 'Picos')]), 'cidade');
    expect([r.pergunta, r.tirada, r.responderam]).toEqual(['Cidade de origem', true, 1]);
  });

  it('número: a soma é o que se quer saber', () => {
    const q = novaPergunta('numero', { id: 'q', rotulo: 'Quantas camisas?' });
    const r = pega(resumirRespostas([q], ['2', '1', '2', '1,5'].map((v) => resposta([q], { q: v }))), 'q');
    expect(r).toMatchObject({ forma: 'numero', soma: 6.5, menor: 1, maior: 2, responderam: 4 });
    expect(linhas(r)).toEqual(['1: 1', '1,5: 1', '2: 2']);
  });

  it('nome não vira gráfico; acompanhante diz quantas pessoas são', () => {
    const r = resumirRespostas(FESTA, [confirma('Ana Lima', 'Picos', ['Rui Lima', 'Léo Lima']), confirma('Bia Sá', 'Picos')]);
    expect(pega(r, 'nome')).toMatchObject({ forma: 'preenchidas', responderam: 2 });
    expect(pega(r, 'junto')).toMatchObject({ forma: 'preenchidas', responderam: 1, nomes: 2 });
  });

  it('a descartada não conta em nada', () => {
    const r = resumirRespostas(FESTA, [confirma('Ana Lima', 'Picos'), confirma('Ana Lima', 'Picos', [], { descarte: descartada })]);
    expect(pega(r, 'nome').responderam).toBe(1);
  });
});

describe('parece a mesma pessoa', () => {
  it('mesmo nome, sem ligar para acento e caixa — nas duas respostas', () => {
    const a = confirma('José Araújo', 'Picos');
    const b = confirma('JOSE ARAUJO', 'Oeiras');
    const c = confirma('Maria Luz', 'Picos');
    const r = repeticoes([a, b, c]);
    expect([r.get(a.id), r.get(b.id), r.get(c.id)]).toEqual(['Mesmo nome de outra resposta', 'Mesmo nome de outra resposta', undefined]);
  });

  it('descartada a repetida, o aviso some', () => {
    expect(repeticoes([confirma('José Araújo', 'Picos'), confirma('José Araújo', 'Picos', [], { descarte: descartada })]).size).toBe(0);
  });

  it('o casal que se confirmou duas vezes: cada um está como acompanhante do outro', () => {
    const ana = confirma('Ana Lima', 'Picos', ['Rui Lima']);
    const rui = confirma('Rui Lima', 'Picos', ['Ana Lima']);
    const r = repeticoes([ana, rui]);
    expect(r.get(rui.id)).toBe('Também está como acompanhante de Ana Lima');
    expect(r.get(ana.id)).toBe('Também está como acompanhante de Rui Lima');
  });

  it('só o primeiro nome não basta para dizer que é a mesma pessoa', () => {
    const p = [novaPergunta('texto', { id: 'nome', rotulo: 'Nome' }), vai, junto];
    const r = repeticoes([resposta(p, { nome: 'Rui', vai: 'sim' }), resposta(p, { nome: 'Ana', vai: 'sim', junto: ['Rui'] })]);
    expect(r.size).toBe(0);
  });

  it('CPF repetido fala mais alto que o nome', () => {
    const p = [nome, novaPergunta('cpf', { id: 'cpf' })];
    const a = resposta(p, { nome: 'Ana Lima', cpf: '529.982.247-25' });
    const b = resposta(p, { nome: 'Ana Lima', cpf: '52998224725' });
    expect(repeticoes([a, b]).get(a.id)).toBe('Mesmo CPF de outra resposta');
  });
});

describe('procurar', () => {
  const p = [nome, novaPergunta('telefone', { id: 'tel' })];
  const r = resposta(p, { nome: 'Antônia Araújo', tel: '(86) 99988-7766' });
  it.each([['antonia', true], ['ARAUJO', true], ['99887', true], ['9998-8', true], ['zé', false], ['887', true], ['87', false], ['', true]])('“%s” → %s', (termo, acha) => {
    expect(combinaCom(r, termo)).toBe(acha);
  });
});

describe('a lista para imprimir', () => {
  it('uma linha por pessoa que vai, em ordem, com o acompanhante embaixo de quem o leva', () => {
    const l = listaParaImprimir(FESTA, [
      confirma('Zélia Reis', 'Picos'),
      confirma('Ângela Melo', 'Parnaíba', ['Rui Melo']),
      resposta(FESTA, { nome: 'Bruno Dias', vai: 'nao', cidade: 'Picos' }),
      confirma('Carla Sousa', 'Oeiras', [], { descarte: descartada }),
    ]);
    expect(l.colunas).toEqual(['Nome', 'Cidade de origem']);
    expect(l.linhas.map((x) => [x.junto, ...x.celulas])).toEqual([[false, 'Ângela Melo', 'Parnaíba'], [true, 'Rui Melo', ''], [false, 'Zélia Reis', 'Picos']]);
    expect(l.conferencia).toBe('Presença');
  });

  it('sem pergunta de presença serve à entrega: o tamanho ao lado do nome', () => {
    const l = listaParaImprimir([nome, tamanho], [resposta([nome, tamanho], { nome: 'Ana Lima', tam: 'm' })]);
    expect([l.colunas, l.linhas[0].celulas, l.conferencia]).toEqual([['Nome', 'Tamanho'], ['Ana Lima', 'M'], 'Conferido']);
  });

  it('sem pergunta de nome, a primeira resposta escrita é a etiqueta — e não aparece duas vezes', () => {
    const l = listaParaImprimir([cidade, tamanho], [resposta([cidade, tamanho], { cidade: 'Picos', tam: 'm' })]);
    expect([l.colunas, l.linhas[0].celulas]).toEqual([['Cidade de origem', 'Tamanho'], ['Picos', 'M']]);
  });
});

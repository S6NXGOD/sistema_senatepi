import type { FormularioDaEquipe, RespostaDaEquipe } from './formularios';
import {
  OUTRO, colunasDasRespostas, opcoesParaCondicao, paraComparar, type Pergunta, type RespostaGravada, type TipoDePergunta,
} from './formulario-regras';

/**
 * O QUE AS RESPOSTAS DIZEM — contas e listas, sem tela.
 *
 * Só as válidas entram: a descartada continua guardada, mas não vai à festa nem
 * veste camisa.
 */

export const validas = (respostas: readonly RespostaDaEquipe[]) => respostas.filter((r) => !r.descarte);

/** Os números do alto da tela, feitos sobre a mesma lista que está embaixo: os dois nunca discordam. A regra é a da API. */
export function contaDe(respostas: readonly RespostaDaEquipe[]) {
  const contam = validas(respostas);
  return {
    respostas: contam.length,
    confirmados: contam.filter((r) => r.vai === true).length,
    naoVao: contam.filter((r) => r.vai === false).length,
    pessoas: contam.reduce((n, r) => n + r.pessoas, 0),
    ultimaEm: contam.reduce<string | null>((u, r) => (!u || r.createdAt > u ? r.createdAt : u), null),
  };
}

/** A lista na tela é a que o formulário conta agora? Se não, chegou (ou saiu) resposta: é hora de baixá-la de novo. */
export function listaEmDia(f: Pick<FormularioDaEquipe, 'respostas' | 'descartadas' | 'ultimaEm'>, respostas: readonly RespostaDaEquipe[]): boolean {
  const conta = contaDe(respostas);
  return conta.respostas === f.respostas && respostas.length === f.respostas + f.descartadas && conta.ultimaEm === f.ultimaEm;
}

const JA_DITO: readonly TipoDePergunta[] = ['nome', 'presenca', 'acompanhantes'];

/** O que a lista mostra embaixo do nome: quem vai junto e o resto da resposta, numa linha só. */
export function emUmaLinha(r: RespostaDaEquipe): string {
  const junto = r.respostas.flatMap((x) => x.nomes ?? []);
  return [
    ...(junto.length ? [`com ${junto.length > 1 ? `${junto.slice(0, -1).join(', ')} e ${junto[junto.length - 1]}` : junto[0]}`] : []),
    ...r.respostas.filter((x) => !JA_DITO.includes(x.tipo) && x.texto !== r.identificacao).map((x) => x.texto.replace(/\s+/g, ' ')),
  ].join(' · ');
}

const respostaDe = (r: RespostaDaEquipe, tipo: TipoDePergunta) => r.respostas.find((x) => x.tipo === tipo)?.texto ?? null;
const digitos = (v: string) => v.replace(/\D/g, '');

// ---------------------------------------------------------------------------
// Resumo, pergunta por pergunta
// ---------------------------------------------------------------------------

export interface LinhaDoResumo {
  chave: string;
  texto: string;
  n: number;
}

interface PerguntaResumida {
  id: string;
  pergunta: string;
  tipo: TipoDePergunta;
  /** Quantas respostas válidas a preencheram. */
  responderam: number;
  /** A equipe já a tirou do formulário; o que foi respondido continua aqui. */
  tirada: boolean;
}

export type ResumoDaPergunta = PerguntaResumida & (
  /** Quantas escolheram (ou escreveram) cada coisa. `outros`: o que escreveram em "Outro". */
  | { forma: 'barras'; linhas: LinhaDoResumo[]; outros: LinhaDoResumo[] }
  | { forma: 'numero'; soma: number; menor: number; maior: number; linhas: LinhaDoResumo[] }
  /** Uma resposta diferente da outra: ler, e não contar. */
  | { forma: 'textos'; textos: { respostaId: string; de: string | null; texto: string }[] }
  /** Nome, CPF, telefone: aqui só interessa quantos preencheram. */
  | { forma: 'preenchidas'; nomes: number }
);

const UF = 'ac|al|am|ap|ba|ce|df|es|go|ma|mg|ms|mt|pa|pb|pe|pi|pr|rj|rn|ro|rr|rs|sc|se|sp|to';
const ESTADO_NO_FIM = new RegExp(`\\s*[-–/,(]\\s*(?:${UF})\\)?$`);

/** "Parnaíba", "parnaiba" e "Parnaíba - PI" são a mesma cidade. */
const semDetalhe = (texto: string) => paraComparar(texto).replace(/[.!;]+$/, '').replace(ESTADO_NO_FIM, '').trim() || paraComparar(texto);

/** Junta o que só difere na escrita; vale a forma que mais aparece. */
function agrupar(textos: readonly string[]): LinhaDoResumo[] {
  const grupos = new Map<string, Map<string, number>>();
  for (const t of textos) {
    const chave = semDetalhe(t);
    const formas = grupos.get(chave) ?? new Map<string, number>();
    formas.set(t, (formas.get(t) ?? 0) + 1);
    grupos.set(chave, formas);
  }
  return [...grupos].map(([chave, formas]) => {
    const [texto] = [...formas].reduce((a, b) => (b[1] > a[1] ? b : a));
    return { chave, texto, n: [...formas.values()].reduce((a, b) => a + b, 0) };
  });
}
const doMaior = (a: LinhaDoResumo, b: LinhaDoResumo) => b.n - a.n || a.texto.localeCompare(b.texto, 'pt-BR', { numeric: true });

/** O pedaço do texto que cabe a cada opção marcada: "P, M" → P e M. O "Outro" é sempre o último, e pode ter vírgula. */
function textoDaOpcao(r: RespostaGravada, i: number): string | null {
  const marcadas = r.opcoes ?? [];
  if (marcadas.length === 1) return r.texto;
  const partes = r.texto.split(', ');
  if (i === marcadas.length - 1 && marcadas[i] === OUTRO) return partes.slice(i).join(', ') || null;
  return partes.length === marcadas.length ? partes[i] : null;
}

/** Acima disto, opção que ninguém escolheu só alonga a lista (os 224 municípios). */
const MOSTRAR_ZERADAS = 12;

function resumirOpcoes(p: Pergunta | undefined, dadas: readonly RespostaGravada[]): { linhas: LinhaDoResumo[]; outros: LinhaDoResumo[] } {
  const atuais = p ? opcoesParaCondicao(p) : [];
  const linhas = new Map<string, LinhaDoResumo>(atuais.map((o) => [o.id, { chave: o.id, texto: o.texto, n: 0 }]));
  const outros: string[] = [];
  for (const r of dadas) {
    (r.opcoes ?? []).forEach((id, i) => {
      const texto = textoDaOpcao(r, i);
      if (id === OUTRO && texto) outros.push(texto);
      // A opção saiu do formulário depois: continua contando, com o texto do dia.
      const linha = linhas.get(id) ?? { chave: id, texto: id === OUTRO ? 'Outro' : (texto ?? 'Opção retirada'), n: 0 };
      linhas.set(id, { ...linha, n: linha.n + 1 });
    });
  }
  const todas = [...linhas.values()];
  // Poucas opções ficam na ordem da equipe (PP, P, M, G…): é uma escala. Muitas, da mais escolhida para a menos.
  return {
    linhas: atuais.length > MOSTRAR_ZERADAS ? todas.filter((l) => l.n > 0).sort(doMaior) : todas,
    outros: agrupar(outros).sort(doMaior),
  };
}

export function resumirRespostas(perguntas: readonly Pergunta[], respostas: readonly RespostaDaEquipe[]): ResumoDaPergunta[] {
  const contam = validas(respostas);
  return colunasDasRespostas(perguntas, contam.map((r) => r.respostas)).map((coluna) => {
    const p = perguntas.find((x) => x.id === coluna.id);
    const dadas = contam.flatMap((r) => {
      const dela = r.respostas.find((x) => x.id === coluna.id);
      return dela ? [{ r, dela }] : [];
    });
    const base: PerguntaResumida = { id: coluna.id, pergunta: coluna.titulo, tipo: coluna.tipo, responderam: dadas.length, tirada: !p };
    const textos = dadas.map((d) => d.dela.texto);

    switch (coluna.tipo) {
      case 'presenca': case 'escolha': case 'varias': case 'lista':
        // Já foi pergunta de texto: o que não tem opção marcada conta pelo que está escrito.
        if (dadas.length && dadas.every((d) => !d.dela.opcoes)) return { ...base, forma: 'barras', linhas: agrupar(textos).sort(doMaior), outros: [] };
        return { ...base, forma: 'barras', ...resumirOpcoes(p, dadas.map((d) => d.dela)) };
      case 'numero': {
        const numeros = textos.map((t) => Number(t.replace(',', '.'))).filter((n) => Number.isFinite(n));
        if (!numeros.length) return { ...base, forma: 'preenchidas', nomes: 0 };
        const porValor = [...new Set(numeros)].sort((a, b) => a - b);
        return {
          ...base,
          forma: 'numero',
          soma: Math.round(numeros.reduce((a, b) => a + b, 0) * 100) / 100,
          menor: porValor[0],
          maior: porValor[porValor.length - 1],
          linhas: porValor.length > MOSTRAR_ZERADAS ? [] : porValor.map((v) => ({ chave: String(v), texto: String(v).replace('.', ','), n: numeros.filter((n) => n === v).length })),
        };
      }
      case 'data': {
        const emOrdem = (l: LinhaDoResumo) => l.texto.split('/').reverse().join('');
        return { ...base, forma: 'barras', linhas: agrupar(textos).sort((a, b) => emOrdem(a).localeCompare(emOrdem(b))), outros: [] };
      }
      case 'texto': {
        const grupos = agrupar(textos);
        // Só vira conta quando há o que somar: cinco respostas diferentes são cinco frases para ler.
        if (grupos.length < textos.length || textos.length === 1) return { ...base, forma: 'barras', linhas: grupos.sort(doMaior), outros: [] };
        return { ...base, forma: 'textos', textos: dadas.map((d) => ({ respostaId: d.r.id, de: d.r.identificacao, texto: d.dela.texto })) };
      }
      case 'texto_longo':
        return { ...base, forma: 'textos', textos: dadas.map((d) => ({ respostaId: d.r.id, de: d.r.identificacao, texto: d.dela.texto })) };
      default:
        return { ...base, forma: 'preenchidas', nomes: dadas.reduce((n, d) => n + (d.dela.nomes?.length ?? 0), 0) };
    }
  });
}

// ---------------------------------------------------------------------------
// Parece a mesma pessoa
// ---------------------------------------------------------------------------

/**
 * O que se repete entre as respostas válidas — por resposta, a frase para a
 * tela. É AVISO, nunca veredito: há homônimos, e o telefone pode ser o da
 * família. Quem confere e descarta é a equipe.
 */
export function repeticoes(respostas: readonly RespostaDaEquipe[]): Map<string, string> {
  const contam = validas(respostas);
  const avisos = new Map<string, string>();
  const marcar = (id: string, frase: string) => { if (!avisos.has(id)) avisos.set(id, frase); };

  const sinais: [TipoDePergunta, string, (t: string) => string][] = [
    ['cpf', 'Mesmo CPF de outra resposta', digitos],
    ['nome', 'Mesmo nome de outra resposta', paraComparar],
    ['email', 'Mesmo e-mail de outra resposta', paraComparar],
    ['telefone', 'Mesmo telefone de outra resposta', digitos],
  ];
  for (const [tipo, frase, chaveDe] of sinais) {
    const porValor = new Map<string, string[]>();
    for (const r of contam) {
      const chave = chaveDe(respostaDe(r, tipo) ?? '');
      if (chave) porValor.set(chave, [...(porValor.get(chave) ?? []), r.id]);
    }
    for (const ids of porValor.values()) if (ids.length > 1) ids.forEach((id) => marcar(id, frase));
  }

  // O casal em que os dois são da categoria: cada um confirma o seu e põe o outro como acompanhante. São duas pessoas, contadas como quatro.
  const quemLeva = new Map<string, RespostaDaEquipe[]>();
  for (const r of contam) {
    if (r.vai === false) continue;
    for (const nome of r.respostas.flatMap((x) => x.nomes ?? [])) {
      const chave = paraComparar(nome);
      if (chave.includes(' ')) quemLeva.set(chave, [...(quemLeva.get(chave) ?? []), r]);
    }
  }
  for (const r of contam) {
    if (r.vai === false) continue;
    const outra = quemLeva.get(paraComparar(respostaDe(r, 'nome') ?? ''))?.find((x) => x.id !== r.id);
    if (outra) marcar(r.id, `Também está como acompanhante de ${outra.identificacao ?? 'outra pessoa'}`);
  }
  return avisos;
}

// ---------------------------------------------------------------------------
// Procurar
// ---------------------------------------------------------------------------

/** Acha pelo nome (com ou sem acento), por qualquer resposta e por pedaço de CPF ou telefone. */
export function combinaCom(r: RespostaDaEquipe, termo: string): boolean {
  const t = paraComparar(termo);
  if (!t) return true;
  if (r.respostas.some((x) => paraComparar(x.texto).includes(t))) return true;
  const n = digitos(termo);
  return n.length >= 3 && /^[\d\s().-]+$/.test(termo) && r.respostas.some((x) => digitos(x.texto).includes(n));
}

// ---------------------------------------------------------------------------
// A lista para imprimir
// ---------------------------------------------------------------------------

export interface ListaParaImprimir {
  colunas: string[];
  /** `junto`: linha de um acompanhante, logo abaixo de quem o leva. */
  linhas: { celulas: string[]; junto: boolean }[];
  /** O nome da última coluna, em branco no papel. */
  conferencia: string;
}

/** Cabe no papel e ajuda na porta (ou na entrega): resposta curta. */
const NO_PAPEL: readonly TipoDePergunta[] = ['texto', 'escolha', 'varias', 'lista', 'telefone', 'cpf', 'data', 'numero'];
const MAX_COLUNAS = 5;

/**
 * Uma linha por PESSOA, em ordem alfabética: quem respondeu e, logo abaixo, quem
 * vai junto. Com pergunta de presença, só quem vai. Serve à porta da festa, à
 * mesa da assembleia e à entrega das camisas.
 */
export function listaParaImprimir(perguntas: readonly Pergunta[], respostas: readonly RespostaDaEquipe[]): ListaParaImprimir {
  const comPresenca = perguntas.some((p) => p.tipo === 'presenca');
  const quem = validas(respostas).filter((r) => r.vai !== false);
  const nomeDe = (r: RespostaDaEquipe) => respostaDe(r, 'nome') ?? r.identificacao ?? 'Sem nome';
  const semNome = !quem.some((r) => respostaDe(r, 'nome'));
  // Sem pergunta de nome, a primeira resposta escrita já faz as vezes dele: não vai de novo numa coluna.
  const etiqueta = semNome ? perguntas.find((p) => p.tipo === 'texto') : undefined;
  const colunas = colunasDasRespostas(perguntas, quem.map((r) => r.respostas))
    .filter((c) => NO_PAPEL.includes(c.tipo) && c.id !== etiqueta?.id && quem.some((r) => r.respostas.some((x) => x.id === c.id)))
    .slice(0, MAX_COLUNAS);
  const linhas = [...quem]
    .sort((a, b) => nomeDe(a).localeCompare(nomeDe(b), 'pt-BR', { sensitivity: 'base' }))
    .flatMap((r) => [
      { junto: false, celulas: [nomeDe(r), ...colunas.map((c) => r.respostas.find((x) => x.id === c.id)?.texto ?? '')] },
      ...r.respostas.flatMap((x) => x.nomes ?? []).map((nome) => ({ junto: true, celulas: [nome, ...colunas.map(() => '')] })),
    ]);
  return { colunas: [etiqueta?.rotulo ?? 'Nome', ...colunas.map((c) => c.titulo)], linhas, conferencia: comPresenca ? 'Presença' : 'Conferido' };
}

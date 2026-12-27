/**
 * AS REGRAS DE UM FORMULÁRIO (27/12/2026) — o que é uma pergunta, quando ela
 * aparece e quando uma resposta serve.
 *
 * "Não quero fazer algo específico para isso, quero uma funcionalidade para
 * criar formulários personalizados (…). Confirmar presença em uma assembleia,
 * festa, para cadastrar tamanho de camisa para um evento etc." Por isso nada
 * aqui conhece festa nem camisa: conhece PERGUNTA.
 *
 * ESTE ARQUIVO EXISTE DUAS VEZES, IDÊNTICO:
 *   · `apps/api/src/modules/formularios/formulario-regras.ts` — quem decide;
 *   · `apps/web/src/lib/formulario-regras.ts` — quem avisa antes de enviar e
 *     desenha a prévia.
 * Uma regra em dois lugares diverge calada: `regras-iguais-nos-dois-lados.spec.ts`
 * compara os dois arquivos e reprova quem mudar um só. Por isso não há `import`.
 */

// ---------------------------------------------------------------------------
// O que é uma pergunta
// ---------------------------------------------------------------------------

export const TIPOS_DE_PERGUNTA = [
  'nome', 'presenca', 'acompanhantes', 'texto', 'texto_longo', 'escolha', 'varias', 'lista',
  'telefone', 'email', 'cpf', 'data', 'numero', 'conteudo',
] as const;
export type TipoDePergunta = (typeof TIPOS_DE_PERGUNTA)[number];

/** Os tipos em que a pessoa toca numa opção escrita pela equipe. */
export const TIPOS_COM_OPCOES: readonly TipoDePergunta[] = ['escolha', 'varias', 'lista'];
/** Os que identificam alguém: dá para recusar a segunda resposta com o mesmo valor. */
export const TIPOS_UNICOS: readonly TipoDePergunta[] = ['telefone', 'email', 'cpf'];

export interface OpcaoDaPergunta {
  /** Não muda quando o texto muda: é o que a resposta e a condição guardam. */
  id: string;
  texto: string;
}

/** "Só aparece se" uma pergunta ANTERIOR tiver uma destas opções marcada. */
export interface CondicaoDaPergunta {
  perguntaId: string;
  opcoes: string[];
}

export interface Pergunta {
  id: string;
  tipo: TipoDePergunta;
  /** O texto da pergunta. No bloco `conteudo`, o título dele (pode ficar vazio). */
  rotulo: string;
  /** A linha de ajuda. No bloco `conteudo`, o texto dele. */
  ajuda: string | null;
  obrigatoria: boolean;
  opcoes: OpcaoDaPergunta[];
  /** Aceita "Outro: ____". */
  outro: boolean;
  /** Só do tipo `numero`. */
  minimo: number | null;
  /** `numero`: o maior aceito. `varias`: quantas dá para marcar. `acompanhantes`: quantos nomes. */
  maximo: number | null;
  /** Não aceita duas respostas com o mesmo valor (telefone, e-mail, CPF). */
  unica: boolean;
  /** Só do bloco `conteudo`. */
  imagemKey: string | null;
  mostrarSe: CondicaoDaPergunta | null;
}

export const MAX_PERGUNTAS = 40;
export const MAX_OPCOES = 300;
/** Somando todas as perguntas: o corpo da requisição tem 100 KB. */
export const MAX_OPCOES_NO_TOTAL = 600;
export const MAX_ACOMPANHANTES = 10;
export const MAX_TITULO = 120;
export const MAX_DESCRICAO = 4000;
export const MAX_ROTULO = 200;
export const MAX_AJUDA = 300;
export const MAX_CONTEUDO = 2000;
export const MAX_TEXTO_DA_OPCAO = 120;
export const MAX_TEXTO_CURTO = 200;
export const MAX_TEXTO_LONGO = 2000;

/** A opção "Outro", em qualquer pergunta que a aceite. */
export const OUTRO = 'outro';
export const VAI = 'sim';
export const NAO_VAI = 'nao';

export const PRESENCA_PADRAO: readonly OpcaoDaPergunta[] = [
  { id: VAI, texto: 'Sim, confirmo minha presença.' },
  { id: NAO_VAI, texto: 'Não poderei ir.' },
];

/** As medidas vão no nome do arquivo: a página reserva o espaço antes de a imagem chegar. */
export const CHAVE_DA_IMAGEM = /^formularios\/[0-9a-f-]{36}\/(\d{1,5})x(\d{1,5})\.webp$/;

export function medidasDaImagem(key: string | null | undefined): { largura: number; altura: number } | null {
  const m = CHAVE_DA_IMAGEM.exec(key ?? '');
  if (!m) return null;
  const largura = Number(m[1]);
  const altura = Number(m[2]);
  return largura > 0 && altura > 0 ? { largura, altura } : null;
}

// ---------------------------------------------------------------------------
// Limpeza de texto
// ---------------------------------------------------------------------------

/** Sem o que o banco recusa: caractere de controle e meio emoji derrubam a gravação inteira. */
function limpar(v: unknown): string {
  if (typeof v !== 'string') return '';
  return Array.from(v.replace(/\r\n?/g, '\n'))
    .filter((c) => {
      const n = c.codePointAt(0) ?? 0;
      return n === 9 || n === 10 || (n >= 32 && n !== 127 && (n < 0xd800 || n > 0xdfff));
    })
    .join('');
}

/** Corta por LETRA, não por byte: um emoji nunca fica pela metade. */
const cortar = (v: string, max: number) => Array.from(v.trim()).slice(0, max).join('').trim();

/** Uma linha só, sem espaço dobrado. */
export function linhaUnica(v: unknown, max: number): string {
  return cortar(limpar(v).replace(/\s+/g, ' '), max);
}

/** Parágrafos: mantém as quebras, sem três seguidas. */
export function paragrafos(v: unknown, max: number): string {
  return cortar(limpar(v).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n'), max);
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Para comparar: sem acento, sem caixa, sem espaço sobrando. */
export function paraComparar(s: string): string {
  return semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

/** O fim do link público, a partir do título: "Festa de Janeiro" → "festa-de-janeiro". */
export function slugDoTitulo(titulo: string): string {
  const partes = paraComparar(titulo).split(/[^a-z0-9]+/).filter(Boolean);
  let slug = '';
  // Corta em palavra inteira: "…confirmacao-de-pr" não diz nada a quem recebe.
  for (const parte of partes) {
    const maior = slug ? `${slug}-${parte}` : parte;
    if (maior.length > 50) break;
    slug = maior;
  }
  return slug || (partes[0] ?? '').slice(0, 50);
}

/** `previa` é o endereço da prévia da equipe. */
const SLUGS_RESERVADOS = ['previa', 'novo', 'nova', 'editar', 'admin'];

export function slugValido(slug: string): boolean {
  return slug.length >= 3 && slug.length <= 60 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && !SLUGS_RESERVADOS.includes(slug);
}

/** Só http(s): o endereço vira link na página pública, e `javascript:` não passa. */
export function linkValido(url: string): boolean {
  try {
    const { protocol } = new URL(url.trim());
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Do que está gravado para a lista de perguntas
// ---------------------------------------------------------------------------

const ID_VALIDO = /^[a-z0-9-]{1,40}$/;
const idOuNulo = (v: unknown) => (typeof v === 'string' && ID_VALIDO.test(v) ? v : null);

function inteiroOuNulo(v: unknown, min: number, max: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.min(max, Math.max(min, Math.round(v)));
}

function opcoesDe(tipo: TipoDePergunta, bruto: unknown): OpcaoDaPergunta[] {
  const lista = Array.isArray(bruto) ? bruto : [];
  if (tipo === 'presenca') {
    return PRESENCA_PADRAO.map((padrao) => {
      const dela = lista.find((o) => o && typeof o === 'object' && (o as OpcaoDaPergunta).id === padrao.id);
      return { id: padrao.id, texto: linhaUnica((dela as OpcaoDaPergunta | undefined)?.texto, MAX_TEXTO_DA_OPCAO) || padrao.texto };
    });
  }
  if (!TIPOS_COM_OPCOES.includes(tipo)) return [];
  const saida: OpcaoDaPergunta[] = [];
  for (const o of lista) {
    if (!o || typeof o !== 'object') continue;
    const id = idOuNulo((o as OpcaoDaPergunta).id);
    if (!id || id === OUTRO || saida.some((x) => x.id === id)) continue;
    saida.push({ id, texto: linhaUnica((o as OpcaoDaPergunta).texto, MAX_TEXTO_DA_OPCAO) });
    if (saida.length === MAX_OPCOES) break;
  }
  return saida;
}

function maximoDe(tipo: TipoDePergunta, v: unknown): number | null {
  if (tipo === 'acompanhantes') return inteiroOuNulo(v, 1, MAX_ACOMPANHANTES) ?? 1;
  if (tipo === 'varias') return inteiroOuNulo(v, 1, MAX_OPCOES);
  if (tipo === 'numero') return inteiroOuNulo(v, -999_999_999, 999_999_999);
  return null;
}

function normalizarPergunta(bruta: unknown): Pergunta | null {
  if (!bruta || typeof bruta !== 'object') return null;
  const b = bruta as Record<string, unknown>;
  const id = idOuNulo(b.id);
  const tipo = TIPOS_DE_PERGUNTA.find((t) => t === b.tipo);
  if (!id || !tipo) return null;
  const bloco = tipo === 'conteudo';
  const c = b.mostrarSe as Partial<CondicaoDaPergunta> | null | undefined;
  const alvo = c && typeof c === 'object' ? idOuNulo(c.perguntaId) : null;
  return {
    id,
    tipo,
    rotulo: linhaUnica(b.rotulo, MAX_ROTULO),
    ajuda: (bloco ? paragrafos(b.ajuda, MAX_CONTEUDO) : linhaUnica(b.ajuda, MAX_AJUDA)) || null,
    // Quem vai precisa dizer se vai: sem a resposta não há o que contar.
    obrigatoria: tipo === 'presenca' || (!bloco && b.obrigatoria === true),
    opcoes: opcoesDe(tipo, b.opcoes),
    outro: TIPOS_COM_OPCOES.includes(tipo) && b.outro === true,
    minimo: tipo === 'numero' ? inteiroOuNulo(b.minimo, -999_999_999, 999_999_999) : null,
    maximo: maximoDe(tipo, b.maximo),
    unica: TIPOS_UNICOS.includes(tipo) && b.unica === true,
    imagemKey: bloco && typeof b.imagemKey === 'string' && CHAVE_DA_IMAGEM.test(b.imagemKey) ? b.imagemKey : null,
    mostrarSe: alvo && Array.isArray(c?.opcoes)
      ? { perguntaId: alvo, opcoes: c.opcoes.filter((o): o is string => typeof o === 'string' && (o === OUTRO || ID_VALIDO.test(o))) }
      : null,
  };
}

/** As opções que uma condição pode citar — "Outro" incluído, quando há. */
export function opcoesParaCondicao(p: Pergunta): OpcaoDaPergunta[] {
  return p.outro ? [...p.opcoes, { id: OUTRO, texto: 'Outro' }] : p.opcoes;
}

/**
 * A lista de perguntas a partir do que estiver gravado (ou digitado). Aceita
 * qualquer coisa e devolve só o que faz sentido: pergunta sem id, opção
 * repetida e condição que aponta para frente (ou para o nada) caem aqui, uma
 * vez, e nenhuma tela precisa se defender delas.
 */
export function perguntasDoFormulario(gravado: unknown): Pergunta[] {
  const saida: Pergunta[] = [];
  for (const bruta of Array.isArray(gravado) ? gravado : []) {
    const p = normalizarPergunta(bruta);
    if (!p || saida.some((x) => x.id === p.id)) continue;
    if (p.mostrarSe) {
      const de = saida.find((x) => x.id === p.mostrarSe!.perguntaId);
      const existem = new Set((de ? opcoesParaCondicao(de) : []).map((o) => o.id));
      const opcoes = p.mostrarSe.opcoes.filter((o) => existem.has(o));
      p.mostrarSe = de && existem.size ? { perguntaId: de.id, opcoes } : null;
    }
    saida.push(p);
    if (saida.length === MAX_PERGUNTAS) break;
  }
  return saida;
}

// ---------------------------------------------------------------------------
// O que falta para abrir
// ---------------------------------------------------------------------------

export interface Pendencia {
  /** A pergunta com problema — nula quando o problema é do formulário. */
  perguntaId: string | null;
  mensagem: string;
}

/**
 * O que impede o formulário de ir ao ar. Rascunho salva de qualquer jeito;
 * aberto, não: quem recebe o link não pode encontrar pergunta sem texto.
 */
export function pendenciasParaAbrir(f: {
  titulo: string;
  inicio?: Date | string | null;
  fim?: Date | string | null;
  perguntas: readonly Pergunta[];
}): Pendencia[] {
  const saida: Pendencia[] = [];
  const falta = (perguntaId: string | null, mensagem: string) => saida.push({ perguntaId, mensagem });
  if (linhaUnica(f.titulo, MAX_TITULO).length < 3) falta(null, 'Dê um título ao formulário.');
  if (f.fim && !f.inicio) falta(null, 'Informe quando começa, já que há um horário de término.');
  if (f.inicio && f.fim && new Date(f.fim).getTime() <= new Date(f.inicio).getTime())
    falta(null, 'O término precisa ser depois do começo.');
  if (!f.perguntas.some((p) => p.tipo !== 'conteudo')) falta(null, 'Acrescente ao menos uma pergunta.');

  f.perguntas.forEach((p, i) => {
    const qual = p.rotulo ? `"${p.rotulo}"` : `${i + 1}`;
    if (p.tipo === 'conteudo') {
      if (!p.rotulo && !p.ajuda && !p.imagemKey) falta(p.id, `O bloco ${i + 1} está vazio: escreva um texto ou ponha uma imagem.`);
    } else if (!p.rotulo) falta(p.id, `A pergunta ${i + 1} está sem texto.`);
    if (TIPOS_COM_OPCOES.includes(p.tipo)) {
      const textos = p.opcoes.map((o) => paraComparar(o.texto));
      if (textos.some((t) => !t)) falta(p.id, `A pergunta ${qual} tem uma opção em branco.`);
      else if (p.opcoes.length + (p.outro ? 1 : 0) < 2) falta(p.id, `A pergunta ${qual} precisa de ao menos 2 opções.`);
      else if (new Set(textos).size !== textos.length) falta(p.id, `A pergunta ${qual} tem duas opções iguais.`);
    }
    if (p.tipo === 'numero' && p.minimo !== null && p.maximo !== null && p.minimo > p.maximo)
      falta(p.id, `Na pergunta ${qual}, o mínimo passa do máximo.`);
    if (p.mostrarSe && p.mostrarSe.opcoes.length === 0)
      falta(p.id, `Diga com qual resposta a pergunta ${qual} aparece, ou deixe-a sempre à mostra.`);
  });

  for (const [tipo, nome] of [['presenca', 'de presença'], ['acompanhantes', 'de acompanhantes']] as const) {
    const dele = f.perguntas.filter((p) => p.tipo === tipo);
    if (dele.length > 1) falta(dele[1].id, `Só cabe uma pergunta ${nome}: é por ela que as pessoas são contadas.`);
  }
  if (f.perguntas.reduce((n, p) => n + p.opcoes.length, 0) > MAX_OPCOES_NO_TOTAL)
    falta(null, `As opções somadas passam de ${MAX_OPCOES_NO_TOTAL}. Troque alguma lista longa por uma pergunta de texto.`);
  return saida;
}

// ---------------------------------------------------------------------------
// Está recebendo respostas?
// ---------------------------------------------------------------------------

export type SituacaoDoFormulario = 'RASCUNHO' | 'ABERTO' | 'ENCERRADO' | 'ESGOTADO';

/**
 * `pessoas`: quantas já entraram na conta das vagas. O prazo e as vagas fecham
 * sozinhos — ninguém precisa lembrar de encerrar.
 */
export function situacaoDoFormulario(
  f: { status: string; encerraEm?: Date | string | null; limite?: number | null },
  pessoas: number,
  agora: Date,
): SituacaoDoFormulario {
  if (f.status === 'RASCUNHO') return 'RASCUNHO';
  if (f.status !== 'ABERTO') return 'ENCERRADO';
  if (f.encerraEm && new Date(f.encerraEm).getTime() <= agora.getTime()) return 'ENCERRADO';
  if (f.limite != null && pessoas >= f.limite) return 'ESGOTADO';
  return 'ABERTO';
}

// ---------------------------------------------------------------------------
// O que a pessoa responde
// ---------------------------------------------------------------------------

export type ValorDaResposta = string | string[];
/** Por id de pergunta; o texto do "Outro" vai em `chaveDoOutro(id)`. */
export type Respostas = Record<string, ValorDaResposta | undefined>;

export const chaveDoOutro = (perguntaId: string) => `${perguntaId}:outro`;

/** As opções marcadas numa pergunta — só as que existem. */
export function opcoesMarcadas(p: Pergunta, valor: ValorDaResposta | undefined): string[] {
  const lista = Array.isArray(valor) ? valor : typeof valor === 'string' && valor ? [valor] : [];
  const existem = new Set(opcoesParaCondicao(p).map((o) => o.id));
  return lista.filter((o, i) => existem.has(o) && lista.indexOf(o) === i);
}

/**
 * O que aparece, dadas as respostas até aqui. Quem não vai não precisa dizer o
 * nome do acompanhante — e pergunta escondida não é cobrada nem gravada.
 */
export function perguntasVisiveis(perguntas: readonly Pergunta[], respostas: Respostas): Pergunta[] {
  const saida: Pergunta[] = [];
  for (const p of perguntas) {
    const c = p.mostrarSe;
    if (c) {
      const de = saida.find((x) => x.id === c.perguntaId);
      if (!de || !opcoesMarcadas(de, respostas[de.id]).some((o) => c.opcoes.includes(o))) continue;
    }
    saida.push(p);
  }
  return saida;
}

/** Uma resposta gravada: com o TEXTO da pergunta do dia em que foi dada. */
export interface RespostaGravada {
  id: string;
  tipo: TipoDePergunta;
  pergunta: string;
  /** Como se lê: "Sim, confirmo minha presença.", "(86) 99999-9999", "P, M". */
  texto: string;
  /** Os ids das opções marcadas: a soma não se perde quando alguém corrige o texto. */
  opcoes?: string[];
  /** Os nomes, um a um. */
  nomes?: string[];
}

export interface Conferencia {
  /** Por id de pergunta: o que dizer embaixo dela. Vazio = pode enviar. */
  erros: Record<string, string>;
  gravadas: RespostaGravada[];
  /** Nulo quando o formulário não pergunta presença. */
  vai: boolean | null;
  /** Quantas pessoas esta resposta traz: quem respondeu e os acompanhantes; 0 se não vai. */
  pessoas: number;
  /** Como a lista chama quem respondeu. */
  identificacao: string | null;
  /** O que não pode se repetir no formulário. */
  unicas: { id: string; pergunta: string; texto: string }[];
}

const digitos = (v: string) => v.replace(/\D/g, '');

export function cpfConfere(v: string): boolean {
  const cpf = digitos(v);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const verificador = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return verificador(9) === Number(cpf[9]) && verificador(10) === Number(cpf[10]);
}

/** Máscara enquanto digita: "123.456.789-09". */
export function mascaraDeCpf(v: string): string {
  const d = digitos(v).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2');
}

/** Só o DDD e o número: tira o 0 da operadora e o 55 do país (com 11 dígitos, 55 é o DDD gaúcho). */
function digitosDoTelefone(v: string): string {
  const d = digitos(v).replace(/^0+/, '');
  return d.length > 11 && d.startsWith('55') ? d.slice(2) : d;
}

/** Máscara enquanto digita: "(86) 99999-9999", ou "(86) 3303-1426" no fixo. */
export function mascaraDeTelefone(v: string): string {
  const d = digitosDoTelefone(v).slice(0, 11);
  if (d.length < 3) return d;
  const fim = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, fim)}${d.length > fim ? `-${d.slice(fim)}` : ''}`;
}

function dataPorExtenso(v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  const existe = d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
  return existe && ano >= 1900 && ano <= 2100 ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

type Conferida = { erro: string } | { texto: string; opcoes?: string[]; nomes?: string[] } | null;

/** Uma resposta só: `null` = em branco (quem decide se pode é `conferirRespostas`). */
function conferirUma(p: Pergunta, valor: ValorDaResposta | undefined, outro: ValorDaResposta | undefined): Conferida {
  if (p.tipo === 'conteudo') return null;

  if (p.tipo === 'acompanhantes') {
    const nomes = (Array.isArray(valor) ? valor : [valor]).map((n) => linhaUnica(n, MAX_TEXTO_CURTO)).filter(Boolean);
    const max = p.maximo ?? 1;
    if (nomes.length > max) return { erro: max === 1 ? 'Aqui cabe só um acompanhante.' : `Aqui cabem no máximo ${max} acompanhantes.` };
    if (nomes.some((n) => n.length < 2)) return { erro: 'Escreva o nome do acompanhante.' };
    return nomes.length ? { texto: nomes.join(', '), nomes } : null;
  }

  if (p.tipo === 'presenca' || TIPOS_COM_OPCOES.includes(p.tipo)) {
    const pedidas = (Array.isArray(valor) ? valor : [valor]).filter((v): v is string => typeof v === 'string' && v !== '');
    if (pedidas.length === 0) return null;
    const marcadas = opcoesMarcadas(p, valor);
    // A equipe trocou as opções com a página aberta: escolher de novo é melhor que gravar o que não existe.
    if (marcadas.length < new Set(pedidas).size) return { erro: 'As opções mudaram. Escolha de novo.' };
    if (p.tipo !== 'varias' && marcadas.length > 1) return { erro: 'Escolha só uma opção.' };
    if (p.tipo === 'varias' && p.maximo !== null && marcadas.length > p.maximo)
      return { erro: p.maximo === 1 ? 'Marque só uma opção.' : `Marque no máximo ${p.maximo} opções.` };
    const doOutro = linhaUnica(outro, MAX_TEXTO_DA_OPCAO);
    if (marcadas.includes(OUTRO) && !doOutro) return { erro: 'Escreva qual é a outra opção.' };
    // Na ordem em que a equipe escreveu, e não na do toque: "P, M" e "M, P" são a mesma resposta.
    const emOrdem = [...p.opcoes.map((o) => o.id), OUTRO].filter((id) => marcadas.includes(id));
    const texto = emOrdem.map((id) => (id === OUTRO ? doOutro : p.opcoes.find((o) => o.id === id)!.texto)).join(', ');
    return { texto, opcoes: emOrdem };
  }

  const cru = Array.isArray(valor) ? valor[0] : valor;
  if (p.tipo === 'texto_longo') {
    const texto = paragrafos(cru, MAX_TEXTO_LONGO);
    return texto ? { texto } : null;
  }
  const texto = linhaUnica(cru, MAX_TEXTO_CURTO);
  if (!texto) return null;

  switch (p.tipo) {
    case 'nome':
      return texto.split(' ').filter((x) => x.length > 0).length >= 2 ? { texto } : { erro: 'Escreva o nome completo, com sobrenome.' };
    case 'cpf':
      return cpfConfere(texto) ? { texto: mascaraDeCpf(texto) } : { erro: 'Este CPF não parece certo. Confira os números.' };
    case 'telefone': {
      const d = digitosDoTelefone(texto);
      const certo = /^[1-9][1-9]\d{8}$/.test(d) || /^[1-9][1-9]9\d{8}$/.test(d);
      return certo ? { texto: mascaraDeTelefone(d) } : { erro: 'Confira o telefone: DDD e número.' };
    }
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(texto) ? { texto: texto.toLowerCase() } : { erro: 'Confira o e-mail.' };
    case 'data': {
      const data = dataPorExtenso(texto);
      return data ? { texto: data } : { erro: 'Confira a data.' };
    }
    case 'numero': {
      if (!/^-?\d{1,9}([.,]\d{1,2})?$/.test(texto)) return { erro: 'Use só números.' };
      const n = Number(texto.replace(',', '.'));
      if (p.minimo !== null && n < p.minimo) return { erro: `O menor número aceito é ${p.minimo}.` };
      if (p.maximo !== null && n > p.maximo) return { erro: `O maior número aceito é ${p.maximo}.` };
      return { texto: String(n).replace('.', ',') };
    }
    default:
      return { texto };
  }
}

function faltou(p: Pergunta): string {
  if (p.tipo === 'varias') return 'Marque ao menos uma opção.';
  if (p.tipo === 'presenca' || p.tipo === 'escolha' || p.tipo === 'lista') return 'Escolha uma opção.';
  if (p.tipo === 'acompanhantes') return 'Escreva o nome do acompanhante.';
  return 'Preencha este campo.';
}

/**
 * Confere TODAS as respostas de uma vez — quem corrige um campo por vez, a cada
 * envio, desiste no terceiro.
 */
export function conferirRespostas(perguntas: readonly Pergunta[], respostas: Respostas): Conferencia {
  const erros: Record<string, string> = {};
  const gravadas: RespostaGravada[] = [];
  const unicas: Conferencia['unicas'] = [];
  for (const p of perguntasVisiveis(perguntas, respostas)) {
    const r = conferirUma(p, respostas[p.id], respostas[chaveDoOutro(p.id)]);
    if (r === null) {
      if (p.obrigatoria) erros[p.id] = faltou(p);
    } else if ('erro' in r) {
      erros[p.id] = r.erro;
    } else {
      gravadas.push({ id: p.id, tipo: p.tipo, pergunta: p.rotulo, ...r });
      if (p.unica) unicas.push({ id: p.id, pergunta: p.rotulo, texto: r.texto });
    }
  }
  const presenca = gravadas.find((r) => r.tipo === 'presenca');
  const vai = presenca ? !!presenca.opcoes?.includes(VAI) : null;
  const junto = gravadas.filter((r) => r.tipo === 'acompanhantes').reduce((n, r) => n + (r.nomes?.length ?? 0), 0);
  return { erros, gravadas, vai, pessoas: vai === false ? 0 : 1 + junto, identificacao: identificacaoDe(gravadas), unicas };
}

/** O nome de quem respondeu; sem pergunta de nome, a primeira resposta escrita. CPF não vira etiqueta. */
export function identificacaoDe(gravadas: readonly RespostaGravada[]): string | null {
  for (const tipo of ['nome', 'texto', 'email', 'telefone'] as const) {
    const r = gravadas.find((x) => x.tipo === tipo);
    if (r) return r.texto;
  }
  return null;
}

/** As respostas gravadas no banco, conferidas: o que não tiver id e texto fica de fora. */
export function respostasGravadas(gravado: unknown): RespostaGravada[] {
  if (!Array.isArray(gravado)) return [];
  return gravado.filter(
    (r): r is RespostaGravada =>
      !!r && typeof r === 'object' && typeof (r as RespostaGravada).id === 'string' && typeof (r as RespostaGravada).texto === 'string',
  );
}

/**
 * As colunas da planilha e da lista: as perguntas de hoje, na ordem, e no fim
 * as que já foram tiradas mas têm resposta — tirar a pergunta não apaga o que
 * já responderam.
 */
export function colunasDasRespostas(
  perguntas: readonly Pergunta[],
  respostas: readonly (readonly RespostaGravada[])[],
): { id: string; titulo: string; tipo: TipoDePergunta }[] {
  const colunas = perguntas.filter((p) => p.tipo !== 'conteudo').map((p) => ({ id: p.id, titulo: p.rotulo, tipo: p.tipo }));
  const vistas = new Set(colunas.map((c) => c.id));
  for (const lista of respostas) {
    for (const r of lista) {
      if (vistas.has(r.id)) continue;
      vistas.add(r.id);
      colunas.push({ id: r.id, titulo: r.pergunta, tipo: r.tipo });
    }
  }
  return colunas;
}

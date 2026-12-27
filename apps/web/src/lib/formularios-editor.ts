import type { CorpoDoFormulario, FormularioDaEquipe, ImagemDoFormulario, PaginaDoFormulario } from './formularios';
import { FIM_DO_DIA, SEM_HORA, diaEHora, diaSeguinte, instanteDe } from './formularios-quando';
import {
  MAX_OPCOES, MAX_TEXTO_DA_OPCAO, PRESENCA_PADRAO, TIPOS_COM_OPCOES, TIPOS_UNICOS, VAI, chaveDoOutro, linhaUnica, linkValido, opcoesParaCondicao,
  paraComparar, pendenciasParaAbrir, perguntasDoFormulario, slugDoTitulo, slugValido,
  type OpcaoDaPergunta, type Pendencia, type Pergunta, type Respostas, type TipoDePergunta,
} from './formulario-regras';

/**
 * O EDITOR DE FORMULÁRIOS — tudo o que ele decide, sem tela.
 *
 * O estado guarda o que está NOS CAMPOS (dia e hora separados, a opção ainda em
 * branco); quem conhece o formato da API são `corpoDoFormulario` e
 * `estadoDoFormulario`, um o contrário do outro.
 */

export interface ArteDoEditor extends ImagemDoFormulario {
  key: string;
}

export interface EstadoDoEditor {
  titulo: string;
  descricao: string;
  cor: string | null;
  arte: ArteDoEditor | null;
  coresDaArte: string[];
  dia: string;
  hora: string;
  /** Só quando termina em outro dia; "20h às 2h" se resolve sozinho. */
  diaFim: string;
  horaFim: string;
  localNome: string;
  localEndereco: string;
  localMapaUrl: string;
  perguntas: Pergunta[];
  imagens: Record<string, ImagemDoFormulario>;
  prazoDia: string;
  prazoHora: string;
  limite: string;
  mensagemFinal: string;
  /** Vazio = o link sai do título. */
  slug: string;
}

export const ESTADO_VAZIO: EstadoDoEditor = {
  titulo: '', descricao: '', cor: null, arte: null, coresDaArte: [],
  dia: '', hora: '', diaFim: '', horaFim: '', localNome: '', localEndereco: '', localMapaUrl: '',
  perguntas: [], imagens: {}, prazoDia: '', prazoHora: '', limite: '', mensagemFinal: '', slug: '',
};

// ---------------------------------------------------------------------------
// Perguntas
// ---------------------------------------------------------------------------

/** Um id curto e único: é ele que a resposta guarda, e não o texto da pergunta. */
export function novoId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

export type GrupoDeTipos = 'Quem vai' | 'Texto' | 'Opções' | 'Dados' | 'Sem resposta';

export const TIPOS: Record<TipoDePergunta, { nome: string; dica: string; grupo: GrupoDeTipos; rotulo: string }> = {
  presenca: { nome: 'Presença', dica: 'Sim ou não. O sistema soma quem vai.', grupo: 'Quem vai', rotulo: 'Você vai comparecer?' },
  acompanhantes: { nome: 'Acompanhantes', dica: 'O nome de quem vai junto. Entra na conta.', grupo: 'Quem vai', rotulo: 'Nome completo do acompanhante' },
  nome: { nome: 'Nome completo', dica: 'Pede nome e sobrenome.', grupo: 'Texto', rotulo: 'Nome completo' },
  texto: { nome: 'Resposta curta', dica: 'Cidade, setor, local de trabalho.', grupo: 'Texto', rotulo: '' },
  texto_longo: { nome: 'Resposta longa', dica: 'Sugestão, comentário.', grupo: 'Texto', rotulo: '' },
  escolha: { nome: 'Uma opção', dica: 'Tamanho da camisa, turno.', grupo: 'Opções', rotulo: '' },
  varias: { nome: 'Várias opções', dica: 'Dá para marcar mais de uma.', grupo: 'Opções', rotulo: '' },
  lista: { nome: 'Lista', dica: 'Para muitas opções: cidades, hospitais.', grupo: 'Opções', rotulo: '' },
  telefone: { nome: 'Telefone', dica: 'Com DDD, já no formato.', grupo: 'Dados', rotulo: 'WhatsApp' },
  email: { nome: 'E-mail', dica: 'Confere se está escrito certo.', grupo: 'Dados', rotulo: 'E-mail' },
  cpf: { nome: 'CPF', dica: 'Confere os números.', grupo: 'Dados', rotulo: 'CPF' },
  data: { nome: 'Data', dica: 'Nascimento, dia preferido.', grupo: 'Dados', rotulo: '' },
  numero: { nome: 'Número', dica: 'Quantidade, idade.', grupo: 'Dados', rotulo: '' },
  conteudo: { nome: 'Texto ou imagem', dica: 'Um aviso, a tabela de medidas.', grupo: 'Sem resposta', rotulo: '' },
};
export const GRUPOS: readonly GrupoDeTipos[] = ['Quem vai', 'Texto', 'Opções', 'Dados', 'Sem resposta'];

const OPCIONAIS: readonly TipoDePergunta[] = ['acompanhantes', 'texto_longo', 'varias', 'email', 'conteudo'];

export function novaPergunta(tipo: TipoDePergunta, extra: Partial<Pergunta> = {}): Pergunta {
  return {
    id: novoId(),
    tipo,
    rotulo: TIPOS[tipo].rotulo,
    ajuda: null,
    obrigatoria: !OPCIONAIS.includes(tipo),
    opcoes: tipo === 'presenca' ? PRESENCA_PADRAO.map((o) => ({ ...o })) : TIPOS_COM_OPCOES.includes(tipo) ? [novaOpcao(), novaOpcao()] : [],
    outro: false,
    minimo: null,
    maximo: tipo === 'acompanhantes' ? 1 : null,
    unica: false,
    imagemKey: null,
    mostrarSe: null,
    ...extra,
  };
}

export const novaOpcao = (texto = ''): OpcaoDaPergunta => ({ id: novoId(), texto });

/**
 * Acrescenta no fim. O nome do acompanhante só interessa a quem vai: havendo a
 * pergunta de presença, a de acompanhantes já nasce presa ao "sim".
 */
export function acrescentar(perguntas: readonly Pergunta[], tipo: TipoDePergunta): Pergunta[] {
  const presenca = tipo === 'acompanhantes' ? perguntas.find((p) => p.tipo === 'presenca') : undefined;
  return [...perguntas, novaPergunta(tipo, presenca ? { mostrarSe: { perguntaId: presenca.id, opcoes: [VAI] } } : {})];
}

/** Só cabe uma de cada: é por elas que as pessoas são contadas. */
export function podeAcrescentar(perguntas: readonly Pergunta[], tipo: TipoDePergunta): boolean {
  return (tipo !== 'presenca' && tipo !== 'acompanhantes') || !perguntas.some((p) => p.tipo === tipo);
}

/**
 * Troca de lugar com a vizinha. Recusa — e diz por quê — quando a pergunta
 * passaria na frente daquela de que depende: ninguém pode mostrar o
 * acompanhante "se for" antes de perguntar se vai.
 */
export function mover(perguntas: readonly Pergunta[], id: string, passo: -1 | 1): { perguntas: Pergunta[] } | { motivo: string } {
  const i = perguntas.findIndex((p) => p.id === id);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= perguntas.length) return { perguntas: [...perguntas] };
  const [primeira, segunda] = passo === 1 ? [perguntas[i], perguntas[j]] : [perguntas[j], perguntas[i]];
  if (segunda.mostrarSe?.perguntaId === primeira.id)
    return { motivo: `“${nomeDaPergunta(segunda)}” só aparece conforme a resposta de “${nomeDaPergunta(primeira)}”, então precisa vir depois dela.` };
  const nova = [...perguntas];
  [nova[i], nova[j]] = [nova[j], nova[i]];
  return { perguntas: nova };
}

/** Tira a pergunta. As que dependiam dela passam a aparecer sempre — e a tela avisa quais. */
export function tirar(perguntas: readonly Pergunta[], id: string): { perguntas: Pergunta[]; soltas: Pergunta[] } {
  const soltas = perguntas.filter((p) => p.mostrarSe?.perguntaId === id);
  return {
    soltas,
    perguntas: perguntas.filter((p) => p.id !== id).map((p) => (p.mostrarSe?.perguntaId === id ? { ...p, mostrarSe: null } : p)),
  };
}

/** O "Desfazer" de tirar: põe a pergunta (e o que dependia dela) de volta, sem desfazer o que se mexeu depois. */
export function devolver(agora: readonly Pergunta[], antes: readonly Pergunta[], id: string): Pergunta[] {
  const i = antes.findIndex((p) => p.id === id);
  if (i < 0 || agora.some((p) => p.id === id)) return [...agora];
  const vizinha = antes.slice(0, i).reverse().find((v) => agora.some((p) => p.id === v.id));
  const lugar = vizinha ? agora.findIndex((p) => p.id === vizinha.id) + 1 : 0;
  return [...agora.slice(0, lugar), antes[i], ...agora.slice(lugar)].map((p) => {
    const era = antes.find((x) => x.id === p.id)?.mostrarSe;
    return !p.mostrarSe && era?.perguntaId === id ? { ...p, mostrarSe: era } : p;
  });
}

export function duplicarPergunta(perguntas: readonly Pergunta[], id: string): Pergunta[] {
  const i = perguntas.findIndex((p) => p.id === id);
  if (i < 0) return [...perguntas];
  const p = perguntas[i];
  const copia: Pergunta = { ...p, id: novoId(), opcoes: p.opcoes.map((o) => ({ ...o, id: novoId() })) };
  return [...perguntas.slice(0, i + 1), copia, ...perguntas.slice(i + 1)];
}

/** Os tipos entre os quais dá para trocar sem jogar fora o que já foi escrito. */
const FAMILIAS: readonly (readonly TipoDePergunta[])[] = [
  ['escolha', 'varias', 'lista'],
  ['texto', 'texto_longo', 'nome', 'telefone', 'email', 'cpf', 'data', 'numero'],
];

export function tiposParecidos(tipo: TipoDePergunta): readonly TipoDePergunta[] {
  return FAMILIAS.find((f) => f.includes(tipo)) ?? [tipo];
}

/** Troca o tipo e mantém o id, as opções e a condição. O texto que veio pronto acompanha o tipo; o que a equipe escreveu fica. */
export function trocarTipo(p: Pergunta, tipo: TipoDePergunta): Pergunta {
  return {
    ...p,
    tipo,
    rotulo: p.rotulo.trim() === TIPOS[p.tipo].rotulo ? TIPOS[tipo].rotulo : p.rotulo,
    minimo: null,
    maximo: null,
    unica: p.unica && TIPOS_UNICOS.includes(tipo),
  };
}

/** As perguntas de opções que vêm antes: só delas uma condição pode depender. */
export function candidatasACondicao(perguntas: readonly Pergunta[], id: string): Pergunta[] {
  const i = perguntas.findIndex((p) => p.id === id);
  return perguntas.slice(0, Math.max(0, i)).filter((p) => opcoesParaCondicao(p).some((o) => o.texto.trim()));
}

export function nomeDaPergunta(p: Pergunta): string {
  return p.rotulo.trim() || (p.tipo === 'conteudo' ? linhaUnica(p.ajuda, 40) || 'Bloco de texto ou imagem' : 'Pergunta sem texto');
}

/** "Só aparece para quem responder “Sim, confirmo…” em “Você vai comparecer?”". */
export function fraseDaCondicao(p: Pergunta, perguntas: readonly Pergunta[]): string | null {
  const de = perguntas.find((x) => x.id === p.mostrarSe?.perguntaId);
  if (!p.mostrarSe || !de) return null;
  const textos = opcoesParaCondicao(de).filter((o) => p.mostrarSe!.opcoes.includes(o.id)).map((o) => `“${o.texto || 'opção em branco'}”`);
  return textos.length ? `Só aparece para quem responder ${textos.join(' ou ')} em “${nomeDaPergunta(de)}”.` : null;
}

/**
 * Uma lista colada vira opções: uma por linha (tira o marcador do Word e a
 * numeração), ou tudo numa linha só, separado por vírgula ou ponto e vírgula.
 */
export function opcoesDoTexto(texto: string): string[] {
  const linhas = texto.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-–•·*▪]|\d{1,3}[.)])\s+/, ''));
  const cheias = linhas.map((l) => linhaUnica(l, MAX_TEXTO_DA_OPCAO)).filter(Boolean);
  const partes = cheias.length === 1 && /[;,]/.test(cheias[0]) ? cheias[0].split(cheias[0].includes(';') ? ';' : ',') : cheias;
  const vistas = new Set<string>();
  return partes
    .map((t) => linhaUnica(t, MAX_TEXTO_DA_OPCAO))
    .filter((t) => t && !vistas.has(paraComparar(t)) && !!vistas.add(paraComparar(t)))
    .slice(0, MAX_OPCOES);
}

/**
 * As opções a partir da lista de textos, aproveitando o id de quem já existia
 * com o mesmo texto: reescrever a lista não pode soltar as respostas já dadas.
 * Uma só diferente, no mesmo lugar, é a mesma opção com o texto corrigido; uma
 * lista inteira trocada são opções novas.
 */
export function opcoesComTextos(atuais: readonly OpcaoDaPergunta[], textos: readonly string[]): OpcaoDaPergunta[] {
  const livres = [...atuais];
  const saida = textos.map((texto) => {
    const i = livres.findIndex((o) => paraComparar(o.texto) === paraComparar(texto));
    return i < 0 ? null : { id: livres.splice(i, 1)[0].id, texto };
  });
  const nova = saida.indexOf(null);
  if (livres.length === 1 && textos.length === atuais.length && atuais[nova]?.id === livres[0].id) saida[nova] = { id: livres[0].id, texto: textos[nova] };
  return saida.map((o, i) => o ?? novaOpcao(textos[i]));
}

/** Para não digitar o que todo mundo digita. */
export const LISTAS_PRONTAS: readonly { nome: string; textos: readonly string[] }[] = [
  { nome: 'Tamanhos de camisa', textos: ['PP', 'P', 'M', 'G', 'GG', 'XG'] },
  { nome: 'Sim ou não', textos: ['Sim', 'Não'] },
  { nome: 'De ótimo a ruim', textos: ['Ótimo', 'Bom', 'Regular', 'Ruim'] },
  { nome: 'Turnos', textos: ['Manhã', 'Tarde', 'Noite'] },
];

// ---------------------------------------------------------------------------
// A arte e a cor
// ---------------------------------------------------------------------------

/** A cor da página acompanha a arte até alguém escolher uma: é o que faz o botão combinar com o cartaz. */
const corVeioDaArte = (e: EstadoDoEditor) => (e.arte ? !!e.cor && e.coresDaArte.includes(e.cor) : e.cor === null);

export function comArte(e: EstadoDoEditor, i: ArteDoEditor & { cores: string[] }, escolheuCor = false): EstadoDoEditor {
  const { key, url, largura, altura, cores } = i;
  return { ...e, arte: { key, url, largura, altura }, coresDaArte: cores, cor: !escolheuCor && corVeioDaArte(e) ? (cores[0] ?? null) : e.cor };
}

export function semArte(e: EstadoDoEditor, escolheuCor = false): EstadoDoEditor {
  return { ...e, arte: null, coresDaArte: [], cor: !escolheuCor && corVeioDaArte(e) ? null : e.cor };
}

// ---------------------------------------------------------------------------
// Dos campos para a API, e de volta
// ---------------------------------------------------------------------------

function inicioDe(e: EstadoDoEditor): string | null {
  return instanteDe(e.dia, e.hora || SEM_HORA);
}

/** Terminar "às 2h" uma festa das 20h é no dia seguinte: ninguém precisa dizer. */
export function terminaNoDiaSeguinte(e: EstadoDoEditor): boolean {
  return !e.diaFim && !!e.horaFim && !!e.hora && e.horaFim <= e.hora;
}

function fimDe(e: EstadoDoEditor): string | null {
  if (!e.dia) return null;
  if (e.diaFim) return instanteDe(e.diaFim, e.horaFim || FIM_DO_DIA);
  return e.horaFim ? instanteDe(terminaNoDiaSeguinte(e) ? diaSeguinte(e.dia) : e.dia, e.horaFim) : null;
}

/** Opção em branco sobrando não vai: quem apertou "acrescentar" a mais não precisa voltar para apagar. */
const semOpcaoVazia = (perguntas: readonly Pergunta[]): Pergunta[] =>
  perguntasDoFormulario(perguntas.map((p) => ({ ...p, opcoes: p.opcoes.filter((o) => p.tipo === 'presenca' || o.texto.trim()) })));

export function corpoDoFormulario(e: EstadoDoEditor): CorpoDoFormulario {
  const texto = (v: string) => v.trim() || null;
  const limite = Number(e.limite);
  return {
    titulo: e.titulo.trim(),
    slug: texto(e.slug),
    descricao: texto(e.descricao),
    cor: e.cor,
    arteKey: e.arte?.key ?? null,
    inicio: inicioDe(e),
    fim: fimDe(e),
    localNome: texto(e.localNome),
    localEndereco: texto(e.localEndereco),
    localMapaUrl: texto(e.localMapaUrl),
    perguntas: semOpcaoVazia(e.perguntas),
    encerraEm: e.prazoDia ? instanteDe(e.prazoDia, e.prazoHora || FIM_DO_DIA) : null,
    limite: e.limite.trim() && Number.isInteger(limite) && limite > 0 ? limite : null,
    mensagemFinal: texto(e.mensagemFinal),
  };
}

export function estadoDoFormulario(f: FormularioDaEquipe): EstadoDoEditor {
  const de = diaEHora(f.inicio);
  const ate = diaEHora(f.fim);
  const prazo = diaEHora(f.encerraEm);
  const hora = de.hora === SEM_HORA ? '' : de.hora;
  const estado: EstadoDoEditor = {
    titulo: f.titulo,
    descricao: f.descricao ?? '',
    cor: f.cor,
    arte: f.arteKey && f.arte ? { key: f.arteKey, ...f.arte } : null,
    coresDaArte: f.coresDaArte,
    dia: de.dia,
    hora,
    diaFim: '',
    horaFim: ate.hora,
    localNome: f.localNome ?? '',
    localEndereco: f.localEndereco ?? '',
    localMapaUrl: f.localMapaUrl ?? '',
    perguntas: f.perguntas,
    imagens: f.imagens,
    prazoDia: prazo.dia,
    prazoHora: prazo.hora === FIM_DO_DIA ? '' : prazo.hora,
    limite: f.limite === null ? '' : String(f.limite),
    mensagemFinal: f.mensagemFinal ?? '',
    slug: f.slug,
  };
  // O dia do término só aparece no campo quando a regra das horas não o acharia sozinha.
  if (f.fim && new Date(fimDe(estado) ?? 0).getTime() !== new Date(f.fim).getTime()) {
    estado.diaFim = ate.dia;
    if (ate.hora === FIM_DO_DIA) estado.horaFim = '';
  }
  return estado;
}

/** Há o que salvar? Compara o que iria para a API, e não cada tecla. */
export function mudou(a: EstadoDoEditor, b: EstadoDoEditor): boolean {
  return JSON.stringify(corpoDoFormulario(a)) !== JSON.stringify(corpoDoFormulario(b));
}

// ---------------------------------------------------------------------------
// O que ficou sem salvar
// ---------------------------------------------------------------------------

export interface RascunhoGuardado {
  estado: EstadoDoEditor;
  /** Quando foi guardado neste aparelho. */
  em: string;
  /** A versão do formulário sobre a qual se estava mexendo; nula num novo. */
  versao: string | null;
}

/** O que estava no navegador, conferido: pode ser de uma versão antiga da tela. */
export function lerRascunhoGuardado(texto: string | null): RascunhoGuardado | null {
  try {
    const r = JSON.parse(texto ?? 'null') as Partial<RascunhoGuardado> | null;
    if (!r?.estado || typeof r.estado !== 'object' || typeof r.em !== 'string' || Number.isNaN(Date.parse(r.em))) return null;
    const estado = Object.fromEntries(
      (Object.keys(ESTADO_VAZIO) as (keyof EstadoDoEditor)[]).map((k) => {
        const v = r.estado![k];
        return [k, typeof ESTADO_VAZIO[k] === 'string' && typeof v !== 'string' ? ESTADO_VAZIO[k] : (v ?? ESTADO_VAZIO[k])];
      }),
    ) as unknown as EstadoDoEditor;
    estado.perguntas = perguntasDoFormulario(estado.perguntas);
    return { estado, em: r.em, versao: typeof r.versao === 'string' ? r.versao : null };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// O que falta
// ---------------------------------------------------------------------------

/** O que impede de salvar, mesmo em rascunho. */
export function problemasParaSalvar(e: EstadoDoEditor): string[] {
  const saida: string[] = [];
  if (!e.titulo.trim()) saida.push('Dê um título ao formulário.');
  if (e.slug.trim() && !slugValido(e.slug.trim())) saida.push('O link usa de 3 a 60 letras sem acento, números e hífens.');
  if (e.localMapaUrl.trim() && !linkValido(e.localMapaUrl)) saida.push('O link do mapa precisa começar com https:// (copie do Google Maps).');
  if ((e.hora || e.horaFim || e.diaFim) && !e.dia) saida.push('Escolha o dia, já que há um horário.');
  if (e.prazoHora && !e.prazoDia) saida.push('Escolha o dia do prazo para responder.');
  if (e.limite.trim() && !/^[1-9]\d{0,4}$/.test(e.limite.trim())) saida.push('As vagas são um número de pessoas. Sem limite, deixe em branco.');
  return saida;
}

/** O que impede de abrir o link, na ordem da tela. */
export function pendenciasDoEditor(e: EstadoDoEditor, agora: Date = new Date()): Pendencia[] {
  const corpo = corpoDoFormulario(e);
  const doFormulario = (mensagem: string) => ({ perguntaId: null, mensagem });
  const saida = [
    // O título vazio já é dito por `pendenciasParaAbrir`.
    ...problemasParaSalvar(e).filter((m) => m !== 'Dê um título ao formulário.').map(doFormulario),
    ...pendenciasParaAbrir({ titulo: corpo.titulo, inicio: corpo.inicio, fim: corpo.fim, perguntas: corpo.perguntas }),
  ];
  if (corpo.encerraEm && new Date(corpo.encerraEm).getTime() <= agora.getTime()) saida.push(doFormulario('O prazo para responder já passou.'));
  return saida;
}

// ---------------------------------------------------------------------------
// A prévia
// ---------------------------------------------------------------------------

/** O que a página pública receberia se fosse salvo agora. */
export function paginaDoEstado(e: EstadoDoEditor): PaginaDoFormulario {
  const c = corpoDoFormulario(e);
  return {
    slug: c.slug ?? slugDoTitulo(e.titulo),
    titulo: e.titulo.trim(),
    descricao: c.descricao,
    situacao: 'ABERTO',
    cor: c.cor,
    arte: e.arte ? { url: e.arte.url, largura: e.arte.largura, altura: e.arte.altura } : null,
    inicio: c.inicio,
    fim: c.fim,
    localNome: c.localNome,
    localEndereco: c.localEndereco,
    localMapaUrl: c.localMapaUrl && linkValido(c.localMapaUrl) ? c.localMapaUrl : null,
    encerraEm: c.encerraEm,
    restam: c.limite,
    // As opções em branco aparecem na prévia: é o que a pessoa está escrevendo.
    perguntas: perguntasDoFormulario(e.perguntas),
    imagens: e.imagens,
  };
}

/** Uma resposta inventada, para mostrar a tela de "depois de enviar". */
export function respostasDeExemplo(perguntas: readonly Pergunta[]): Respostas {
  const r: Respostas = {};
  for (const p of perguntas) {
    const primeira = p.opcoes[0]?.id;
    switch (p.tipo) {
      case 'nome': r[p.id] = 'Maria da Silva'; break;
      case 'presenca': r[p.id] = VAI; break;
      case 'acompanhantes': r[p.id] = ['João Pereira']; break;
      case 'texto': r[p.id] = 'Resposta de exemplo'; break;
      case 'texto_longo': r[p.id] = 'Um comentário de exemplo.'; break;
      case 'escolha': case 'lista': if (primeira) r[p.id] = primeira; break;
      case 'varias': if (primeira) r[p.id] = [primeira]; break;
      case 'telefone': r[p.id] = '(86) 99999-9999'; break;
      case 'email': r[p.id] = 'maria@exemplo.com'; break;
      case 'cpf': r[p.id] = '529.982.247-25'; break;
      case 'data': r[p.id] = '1990-05-20'; break;
      case 'numero': r[p.id] = String(p.minimo ?? 1); break;
    }
    if (p.outro && !primeira) { r[p.id] = 'outro'; r[chaveDoOutro(p.id)] = 'Outra'; }
  }
  return r;
}

// ---------------------------------------------------------------------------
// Modelos
// ---------------------------------------------------------------------------

export interface ModeloDeFormulario {
  id: string;
  nome: string;
  para: string;
  exemploDeTitulo: string;
  /** Tem dia e lugar: a parte "Quando e onde" já abre. */
  deEvento?: boolean;
  montar: () => Partial<EstadoDoEditor>;
}

/** Ponto de partida, nunca regra: tudo se troca no editor. */
export const MODELOS: ModeloDeFormulario[] = [
  {
    id: 'presenca',
    nome: 'Confirmação de presença',
    para: 'Festa, assembleia, reunião: quem vai e com quem.',
    exemploDeTitulo: 'Festa de confraternização – Confirmação de presença',
    deEvento: true,
    montar: () => {
      const presenca = novaPergunta('presenca');
      return {
        perguntas: [
          novaPergunta('nome'),
          presenca,
          novaPergunta('acompanhantes', { mostrarSe: { perguntaId: presenca.id, opcoes: [VAI] } }),
          novaPergunta('texto', { rotulo: 'Cidade de origem' }),
        ],
      };
    },
  },
  {
    id: 'camisa',
    nome: 'Tamanho de camisa',
    para: 'Camisa do evento, uniforme, kit.',
    exemploDeTitulo: 'Camisa do evento – Escolha o seu tamanho',
    montar: () => ({
      perguntas: [
        novaPergunta('nome'),
        novaPergunta('escolha', { rotulo: 'Modelo da camisa', opcoes: ['Tradicional', 'Baby look'].map(novaOpcao) }),
        novaPergunta('escolha', { rotulo: 'Tamanho', opcoes: ['PP', 'P', 'M', 'G', 'GG', 'XG'].map(novaOpcao) }),
        novaPergunta('telefone'),
      ],
    }),
  },
  {
    id: 'inscricao',
    nome: 'Inscrição',
    para: 'Curso, palestra, torneio, excursão.',
    exemploDeTitulo: 'Curso de atualização – Inscrição',
    deEvento: true,
    montar: () => ({
      perguntas: [
        novaPergunta('nome'),
        novaPergunta('cpf', { unica: true }),
        novaPergunta('telefone'),
        novaPergunta('email'),
        novaPergunta('texto', { rotulo: 'Local de trabalho', obrigatoria: false }),
      ],
    }),
  },
  {
    id: 'pesquisa',
    nome: 'Pesquisa de opinião',
    para: 'Sem pedir o nome: quem responde fica à vontade.',
    exemploDeTitulo: 'O que você achou do evento?',
    montar: () => ({
      perguntas: [
        novaPergunta('escolha', { rotulo: 'Como você avalia?', opcoes: ['Ótimo', 'Bom', 'Regular', 'Ruim'].map(novaOpcao) }),
        novaPergunta('texto_longo', { rotulo: 'O que podemos melhorar?' }),
      ],
    }),
  },
  { id: 'branco', nome: 'Em branco', para: 'Comece do zero.', exemploDeTitulo: 'Título do formulário', montar: () => ({}) },
];

export function modeloPorId(id: string | null | undefined): ModeloDeFormulario {
  return MODELOS.find((m) => m.id === id) ?? MODELOS[0];
}

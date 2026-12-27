import { api } from './api';
import { pendenciasParaAbrir, type Pergunta, type RespostaGravada, type Respostas, type SituacaoDoFormulario } from './formulario-regras';
import { dataHoraCurta, prazoPorExtenso, quandoDoFormulario } from './formularios-quando';
import { contar } from './plural';

/**
 * FORMULÁRIOS PERSONALIZADOS (27/12/2026) — o que a API devolve e recebe.
 *
 * Confirmação de presença, tamanho de camisa, inscrição, pesquisa: a equipe
 * monta as perguntas, põe a arte e abre o link.
 */

export interface ImagemDoFormulario {
  url: string;
  largura: number;
  altura: number;
}

interface ContaDoFormulario {
  respostas: number;
  /** Respostas "sim"; os acompanhantes entram só em `pessoas`. */
  confirmados: number;
  naoVao: number;
  pessoas: number;
  ultimaEm: string | null;
}

export interface FormularioResumo extends ContaDoFormulario {
  id: string;
  slug: string;
  titulo: string;
  situacao: SituacaoDoFormulario;
  cor: string | null;
  miniaturaUrl: string | null;
  inicio: string | null;
  localNome: string | null;
  encerraEm: string | null;
  limite: number | null;
  temPresenca: boolean;
  createdAt: string;
}

export interface FormularioDaEquipe extends ContaDoFormulario {
  id: string;
  slug: string;
  titulo: string;
  descricao: string | null;
  status: 'RASCUNHO' | 'ABERTO' | 'ENCERRADO';
  situacao: SituacaoDoFormulario;
  cor: string | null;
  arteKey: string | null;
  arte: ImagemDoFormulario | null;
  miniaturaUrl: string | null;
  coresDaArte: string[];
  inicio: string | null;
  fim: string | null;
  localNome: string | null;
  localEndereco: string | null;
  localMapaUrl: string | null;
  perguntas: Pergunta[];
  imagens: Record<string, ImagemDoFormulario>;
  encerraEm: string | null;
  limite: number | null;
  mensagemFinal: string | null;
  criadoPor: string | null;
  createdAt: string;
  updatedAt: string;
  descartadas: number;
}

export interface RespostaDaEquipe {
  id: string;
  createdAt: string;
  identificacao: string | null;
  vai: boolean | null;
  pessoas: number;
  respostas: RespostaGravada[];
  descarte: { em: string; por: string | null; motivo: string | null } | null;
}

/** O que a página pública recebe. As perguntas só vêm com o formulário aberto. */
export interface PaginaDoFormulario {
  slug: string;
  titulo: string;
  descricao: string | null;
  situacao: Exclude<SituacaoDoFormulario, 'RASCUNHO'>;
  cor: string | null;
  arte: ImagemDoFormulario | null;
  inicio: string | null;
  fim: string | null;
  localNome: string | null;
  localEndereco: string | null;
  localMapaUrl: string | null;
  encerraEm: string | null;
  /** Vagas que sobram; nulo quando não há limite. */
  restam: number | null;
  perguntas: Pergunta[];
  imagens: Record<string, ImagemDoFormulario>;
}

/** O que a pessoa vê depois de enviar. */
export interface ReciboDaResposta {
  vai: boolean | null;
  pessoas: number;
  mensagemFinal: string | null;
  respostas: RespostaGravada[];
}

/** O corpo de criar e de salvar — o mesmo nas duas rotas. */
export interface CorpoDoFormulario {
  titulo: string;
  /** Nulo = sai do título. */
  slug: string | null;
  descricao: string | null;
  cor: string | null;
  arteKey: string | null;
  inicio: string | null;
  fim: string | null;
  localNome: string | null;
  localEndereco: string | null;
  localMapaUrl: string | null;
  perguntas: Pergunta[];
  encerraEm: string | null;
  limite: number | null;
  mensagemFinal: string | null;
}

export interface ImagemEnviada extends ImagemDoFormulario {
  key: string;
  /** As cores dominantes da arte, da que mais aparece para a que menos. */
  cores: string[];
}

export interface FormularioSalvo {
  id: string;
  slug: string;
  updatedAt: string;
}

// ---- equipe ----

export const listarFormularios = async () => (await api.get<FormularioResumo[]>('/formularios')).data;
export const obterFormulario = async (id: string) => (await api.get<FormularioDaEquipe>(`/formularios/${id}`)).data;
export const obterRespostas = async (id: string) => (await api.get<RespostaDaEquipe[]>(`/formularios/${id}/respostas`)).data;
export const obterPreviaDoFormulario = async (id: string) =>
  (await api.get<PaginaDoFormulario & { mensagemFinal: string | null }>(`/formularios/${id}/previa`)).data;

export const criarFormulario = async (corpo: CorpoDoFormulario) => (await api.post<FormularioSalvo>('/formularios', corpo)).data;
export const salvarFormulario = async (id: string, versao: string, corpo: CorpoDoFormulario) =>
  (await api.patch<FormularioSalvo>(`/formularios/${id}`, { ...corpo, versao })).data;
export const mudarStatusDoFormulario = async (id: string, status: 'ABERTO' | 'ENCERRADO') =>
  (await api.patch<FormularioDaEquipe>(`/formularios/${id}/status`, { status })).data;
export const duplicarFormulario = async (id: string) => (await api.post<{ id: string; slug: string }>(`/formularios/${id}/duplicar`)).data;
/** `respostas`: quantas a pessoa viu que seriam apagadas junto. */
export const excluirFormulario = async (id: string, respostas: number) =>
  (await api.delete<{ ok: boolean }>(`/formularios/${id}`, { params: { respostas } })).data;
export const descartarResposta = async (id: string, respostaId: string, motivo?: string) =>
  (await api.patch<{ ok: boolean }>(`/formularios/${id}/respostas/${respostaId}/descartar`, motivo ? { motivo } : {})).data;
export const restaurarResposta = async (id: string, respostaId: string) =>
  (await api.patch<{ ok: boolean }>(`/formularios/${id}/respostas/${respostaId}/restaurar`)).data;

export async function enviarImagemDoFormulario(imagem: Blob): Promise<ImagemEnviada> {
  const corpo = new FormData();
  corpo.append('imagem', imagem, 'imagem.jpg');
  return (await api.post<ImagemEnviada>('/formularios/imagens', corpo, { timeout: 90_000 })).data;
}

// ---- página pública ----

export const abrirFormulario = async (slug: string) =>
  (await api.get<PaginaDoFormulario>(`/formulario-publico/${encodeURIComponent(slug)}`)).data;

/** Muita gente ao mesmo tempo, sinal que caiu, API trocando de versão: tentar de novo resolve. */
const PASSA_SOZINHO = [408, 429, 502, 503, 504];
const ESPERAS_MS = [1200, 3500, 8000];

/**
 * Envia e, se a falha é das que passam sozinhas, tenta de novo. O `envioId` é o
 * mesmo em todas as tentativas: a API reconhece e grava uma vez só.
 */
export async function enviarResposta(
  slug: string,
  corpo: { envioId: string; respostas: Respostas },
  esperar: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<ReciboDaResposta> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return (await api.post<ReciboDaResposta>(`/formulario-publico/${encodeURIComponent(slug)}/respostas`, corpo)).data;
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (tentativa >= ESPERAS_MS.length || (status !== undefined && !PASSA_SOZINHO.includes(status))) throw e;
      await esperar(ESPERAS_MS[tentativa]);
    }
  }
}

// ---- rótulos, link e convite ----

export const SITUACAO: Record<SituacaoDoFormulario, { rotulo: string; frase: string; classe: string }> = {
  RASCUNHO: {
    rotulo: 'Rascunho',
    frase: 'O link ainda não abre: só a equipe vê.',
    classe: 'bg-muted text-muted-foreground',
  },
  ABERTO: {
    rotulo: 'Aberto',
    frase: 'O link está recebendo respostas.',
    classe: 'bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-400',
  },
  ENCERRADO: {
    rotulo: 'Encerrado',
    frase: 'O link avisa que as respostas terminaram.',
    classe: 'bg-muted text-foreground',
  },
  ESGOTADO: {
    rotulo: 'Vagas esgotadas',
    frase: 'O link avisa que as vagas acabaram.',
    classe: 'bg-muted text-foreground',
  },
};

/** O próximo passo do link, que é o que o botão ao lado da frase faz. */
export type AcaoDoLink = 'abrir' | 'reabrir' | 'encerrar' | 'completar' | 'mudar-prazo' | 'mudar-vagas';

/** O link está no ar? Se não está, por quê — e o que falta para ele voltar. */
export function estadoDoLink(
  f: Pick<FormularioDaEquipe, 'titulo' | 'status' | 'situacao' | 'inicio' | 'fim' | 'perguntas' | 'encerraEm' | 'limite'>,
  pessoas: number,
  agora: Date = new Date(),
): { frase: string; acao: AcaoDoLink } {
  if (f.situacao === 'ABERTO') {
    const restam = f.limite === null ? null : Math.max(0, f.limite - pessoas);
    return {
      acao: 'encerrar',
      frase: `Recebendo respostas${f.encerraEm ? ` até ${prazoPorExtenso(f.encerraEm)}` : ', sem prazo para terminar'}.${restam === null ? '' : restam === 1 ? ' Resta 1 vaga.' : ` Restam ${restam} vagas.`}`,
    };
  }
  if (f.situacao === 'ESGOTADO')
    return { acao: 'mudar-vagas', frase: `${f.limite === 1 ? 'A única vaga foi preenchida' : `As ${f.limite} vagas foram preenchidas`}: quem abre o link lê que não há mais lugar.` };

  const rascunho = f.status === 'RASCUNHO';
  const falta = pendenciasParaAbrir(f);
  if (falta.length)
    return { acao: 'completar', frase: `${rascunho ? 'O link ainda não abre' : 'O link está fechado'}. ${falta[0].mensagem}${falta.length > 1 ? ` E mais ${contar(falta.length - 1, 'acerto', 'acertos')}.` : ''}` };
  if (f.encerraEm && new Date(f.encerraEm).getTime() <= agora.getTime())
    return { acao: 'mudar-prazo', frase: `O prazo ${rascunho ? 'marcado já passou' : 'terminou'} (${dataHoraCurta(f.encerraEm)}): ${rascunho ? 'mude-o para abrir o link' : 'quem abre o link lê que as respostas terminaram'}.` };
  return rascunho
    ? { acao: 'abrir', frase: 'O link ainda não abre: só a equipe vê este formulário.' }
    : { acao: 'reabrir', frase: 'Encerrado pela equipe: quem abre o link lê que as respostas terminaram.' };
}

export const caminhoDoFormulario = (slug: string) => `/formulario/${slug}`;
export const linkDoFormulario = (slug: string) =>
  `${typeof window === 'undefined' ? '' : window.location.origin}${caminhoDoFormulario(slug)}`;

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** A mensagem pronta para o grupo: o que é, quando, onde e o link — no fim, para a prévia aparecer. */
export function conviteDoFormulario(
  f: { titulo: string; inicio: string | null; fim: string | null; localNome: string | null; encerraEm: string | null },
  link: string,
): string {
  const quando = quandoDoFormulario(f.inicio, f.fim);
  return [
    `*${f.titulo}*`,
    '',
    ...(quando ? [`Quando: ${[quando.data, quando.hora].filter((x): x is string => !!x).map(minuscula).join(', ')}`] : []),
    ...(f.localNome ? [`Onde: ${f.localNome}`] : []),
    ...(f.encerraEm ? [`Responda até ${prazoPorExtenso(f.encerraEm)}`] : []),
    ...(quando || f.localNome || f.encerraEm ? [''] : []),
    link,
  ].join('\n');
}

/** Abre o WhatsApp para a pessoa escolher o grupo ou o contato. */
export const compartilharNoWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

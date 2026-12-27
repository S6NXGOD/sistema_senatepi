import { api } from './api';
import { tenant } from '@/tenant.config';
import { V } from '@/lib/vocabulario';
import {
  FUSO_COLONIA, acomodacaoDe, contar, palavrasDaTemporada, tituloDoSorteio, vagasDeSorteio,
  type DescricaoDaUnidade, type PeriodoConfig, type UnidadeConfig,
} from './colonia-temporada';
import type { FormularioDaTemporada, RespostaGravada } from './colonia-formulario';

export type Climatizacao = 'AR_CONDICIONADO' | 'VENTILADOR';
export type ModoReserva = 'RESERVA_DIRETA' | 'SORTEIO_OU_MANUAL';
export type FormacaoColonia = 'ENFERMEIRO' | 'TECNICO' | 'AUXILIAR';

/**
 * Uma acomodação de um lote. Desde 24/12/2026 a API manda também o que ela é
 * (tipo, nome, o que tem, lotação, camas) — opcional porque a API anterior não
 * manda, e a tela resolve com `acomodacaoDe`.
 */
export interface QuartoDisp extends Partial<DescricaoDaUnidade> {
  id: string;
  numero: number;
  climatizacao: Climatizacao;
  modoReserva: ModoReserva;
  disponivel: boolean;
}

/**
 * O lote como as telas o leem. `sorteio`: lote só de sorteio — "no fim de
 * semana a modalidade é sorteio" (24/12/2026); ausente na API anterior.
 */
export interface LoteInfo {
  id: string;
  numero: number;
  dataInicio: string;
  dataFim: string;
  sorteio?: boolean;
}

export interface LoteDisp {
  lote: LoteInfo;
  quartos: QuartoDisp[];
  arDisponivel: boolean;
  ventiladorDiretoDisponivel: boolean;
  sorteioHabilitado: boolean;
  esgotado: boolean;
  /** Vagas de sorteio do lote (desde 23/12/2026; ausente na API anterior). */
  sorteioTotal?: number;
  sorteioLivres?: number;
  quarto6AlocadoManualmente: boolean;
}

/**
 * O lugar da temporada — antes escrito no código da página (Luís Correia, a
 * foto, as praias). Opcional: a API anterior não manda, e a tela não pode
 * quebrar na janela de troca do deploy.
 */
export interface LocalTemporada {
  nome: string;
  cidade: string | null;
  destaques: string[];
  mapaUrl: string | null;
  fotoUrl: string | null;
}

/** O que a página pública e o painel mostram da temporada. */
export interface ApresentacaoTemporada {
  id: string;
  nome: string;
  ano: number;
  slug: string;
  status?: StatusTemporada;
  dataSorteio?: string | null;
  /** "Quarto", "Chalé" ou "Apartamento". */
  unidadeNome?: string;
  /** O que tem em cada acomodação. */
  estrutura?: string | null;
  local?: LocalTemporada;
  /** "Bom saber antes de ir", um por item (desde 24/12/2026; ausente na API anterior). */
  avisos?: string[];
  /** O formulário da reserva da temporada (ausente na API anterior = o padrão). */
  formulario?: FormularioDaTemporada;
}

export interface Disponibilidade {
  temporada: ApresentacaoTemporada;
  lotes: LoteDisp[];
}

/**
 * Como o comprovante diz a vaga de quem entra na fila: "Quarto 6
 * (Ventilador)" quando é uma só; "um dos 2 chalés do sorteio" quando são várias.
 * No lote só de sorteio (24/12/2026), as acomodações DELE: "um dos 4 chalés do
 * Lote 1". Sem lote, só as vagas de sorteio dos lotes de sempre (julho: o quarto 6).
 */
export function vagaDoSorteioDe(data: Disponibilidade | undefined, loteId?: string): string | null {
  const temporada = data?.temporada;
  const doLote = loteId ? data?.lotes.find((l) => l.lote.id === loteId) : undefined;
  const loteDeSorteio = doLote?.lote.sorteio ? doLote : undefined;
  const quartos = loteDeSorteio ? loteDeSorteio.quartos : (data?.lotes ?? []).filter((l) => !l.lote.sorteio).flatMap((l) => l.quartos);
  const vagas = vagasDeSorteio(quartos, (q) => acomodacaoDe(q, temporada));
  if (!tituloDoSorteio(vagas)) return null;
  if (vagas.length === 1)
    return `${vagas[0].nome}${vagas[0].comodidades.length ? ` (${vagas[0].comodidades.slice(0, 2).join(', ')})` : ''}`;
  const p = palavrasDaTemporada(vagas.map((v) => v.tipo));
  return `${p.um} d${p.os} ${contar(vagas.length, p)} ${loteDeSorteio ? `do Lote ${loteDeSorteio.lote.numero}` : 'do sorteio'}`;
}

/**
 * As acomodações que a página descreve no alto: TODAS as que algum lote
 * oferece, cada uma uma vez.
 *
 * Antes bastava olhar um lote, porque todos eram iguais. Com o quarto reserva
 * da diretoria (26/12/2026) um lote oferece 5 e outro, 6 — e o que tem menos
 * poderia esconder uma acomodação inteira, ou o que tem mais prometer "6
 * quartos em cada lote" onde há 5.
 */
export function acomodacoesDaTemporada(lotes: readonly LoteDisp[]): QuartoDisp[] {
  const porNumero = new Map<number, QuartoDisp>();
  for (const q of lotes.flatMap((l) => l.quartos)) if (!porNumero.has(q.numero)) porNumero.set(q.numero, q);
  return [...porNumero.values()].sort((a, b) => a.numero - b.numero);
}

/**
 * "6 quartos em cada lote, 1 por sorteio" — ou, quando os lotes não têm todos a
 * mesma quantidade, "até 6 quartos por lote".
 *
 * O "por sorteio" é o dos lotes de sempre (julho: o quarto 6): no lote só de
 * sorteio todas são sorteadas, e quem conta isso é o cartão dele. Sem essa
 * separação, o quarto guardado nos outros lotes e oferecido só num de sorteio
 * virava "1 por sorteio" na temporada inteira. Só há lotes de sorteio? Valem eles.
 */
export function quantosPorLote(
  lotes: readonly LoteDisp[], unidades: readonly { numero: number }[], palavras: { singular: string; plural: string },
): string {
  const daOpcao = new Set(unidades.map((u) => u.numero));
  const porLote = lotes.map((l) => l.quartos.filter((q) => daOpcao.has(q.numero)).length);
  const maior = Math.max(0, ...porLote);
  const deSempre = lotes.filter((l) => !l.lote.sorteio);
  const sorteadas = new Set(
    (deSempre.length ? deSempre : lotes).flatMap((l) => l.quartos)
      .filter((q) => daOpcao.has(q.numero) && q.modoReserva === 'SORTEIO_OU_MANUAL').map((q) => q.numero),
  ).size;
  return (porLote.every((n) => n === maior) ? `${contar(maior, palavras)} em cada lote` : `até ${contar(maior, palavras)} por lote`)
    + (sorteadas === 0 ? '' : sorteadas === daOpcao.size ? ', por sorteio' : `, ${sorteadas} por sorteio`);
}

/** Em quantos lotes há sorteio — com mais de um, a pessoa pode concorrer em vários. */
export function lotesComSorteio(data: Disponibilidade | undefined): number {
  return (data?.lotes ?? []).filter((l) => l.quartos.some((q) => q.modoReserva === 'SORTEIO_OU_MANUAL')).length;
}

/**
 * O que a reserva manda. Desde 24/12/2026 a temporada decide o que pedir: o
 * que ela não pergunta não vai (a API anterior exigia tudo — mas só a nova
 * deixa a diretoria esconder um campo, então as duas nunca se encontram).
 */
export interface CheckoutPayload {
  nomeCompleto: string;
  cpf: string;
  /** Data de nascimento (ISO AAAA-MM-DD). */
  dataNascimento?: string;
  telefone: string;
  coren?: string; // formato <número>-<ENF|TE|AE>, conforme a formação
  email?: string;
  formacao: FormacaoColonia;
  localTrabalho1?: string;
  localTrabalho2?: string;
  cidade?: string;
  estado?: string;
  aceiteTermoNoShow: boolean;
  consentimentoLgpd: boolean;
  /** Respostas às perguntas da temporada — só vai quando há pergunta (a API anterior recusaria o campo). */
  respostas?: Record<string, string | number | boolean>;
}

export const FORMACAO_OPCOES: { value: FormacaoColonia; label: string }[] = [
  { value: 'ENFERMEIRO', label: 'Enfermeiro(a)' },
  { value: 'TECNICO', label: 'Técnico(a) de Enfermagem' },
  { value: 'AUXILIAR', label: 'Auxiliar de Enfermagem' },
];

// Aviso do prazo de cancelamento (Termo de No-Show) — exibido em TODAS as reservas.
export const AVISO_NOSHOW_24H =
  'Você tem no máximo 24h após a reserva para cancelá-la. Após esse prazo, as ' +
  'penalidades do Termo de No-Show serão aplicadas.';

/** Calcula o prazo-limite de cancelamento (createdAt + 24h) e se já expirou. */
export function prazoCancelamento24h(createdAtIso: string) {
  const limite = new Date(new Date(createdAtIso).getTime() + 24 * 60 * 60 * 1000);
  return {
    limite,
    expirado: Date.now() > limite.getTime(),
    texto: limite.toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    }),
  };
}

// Aviso legal obrigatório no comprovante e na tela de sucesso.
export const AVISO_LEGAL_RESERVA =
  `ATENÇÃO: Esta reserva poderá ser cancelada caso seja constatado que o titular não é ${V.filiado} ` +
  `ativo ao ${tenant.sigla}. Neste caso, a vaga voltará a ficar disponível no sistema e o CPF ficará ` +
  'bloqueado para novas reservas até a regularização da situação junto à secretaria. ' +
  '(Conforme regras administrativas internas amparadas pelo Código Civil - Lei nº 10.406, de 10 de ' +
  'janeiro de 2002. Fonte: Diário Oficial da União)';

// Dados de contato da secretaria (gatekeeper e comprovante).
export const SECRETARIA = {
  telefone: '(86) 3303-1426',
  telefoneHref: 'tel:+558633031426',
  whatsappNumero: '558633031426',
  endereco: 'R. Lucídio Freitas, 1070 - Centro (Norte), Teresina - PI, 64000-440',
  horario: 'Horário de atendimento: 7:30h às 13:30h',
};

// COREN: o sufixo é definido pela formação selecionada (espelha o back-end).
export const SUFIXO_COREN: Record<FormacaoColonia, 'ENF' | 'TE' | 'AE'> = {
  ENFERMEIRO: 'ENF',
  TECNICO: 'TE',
  AUXILIAR: 'AE',
};

/** Monta o COREN completo (ex.: "123456" + ENFERMEIRO → "123456-ENF"). */
export function montarCoren(numero: string, formacao: FormacaoColonia): string {
  const n = soDigitos(numero).slice(0, 6);
  return n ? `${n}-${SUFIXO_COREN[formacao]}` : '';
}

/** A frase que o servidor mandou (as do DTO e as das travas já são humanas). */
export function mensagemDaApi(e: unknown, padrao: string): string {
  const msg = (e as { response?: { data?: { message?: string | string[] } } } | null)?.response?.data?.message;
  return (Array.isArray(msg) ? msg[0] : msg) || padrao;
}

export async function getDisponibilidade(slug?: string): Promise<Disponibilidade> {
  return (await api.get('/colonia/disponibilidade', { params: slug ? { slug } : undefined })).data;
}

/**
 * `sairDasFilas` só vai na SEGUNDA tentativa, depois do 409
 * EM_FILA_DE_SORTEIO e do "sim" da pessoa — a API anterior nunca o recebe.
 * A resposta diz de quais filas ela saiu (`saiuDasFilas`, números de lote).
 */
export async function postReservaDireta(
  payload: CheckoutPayload & { slug: string; loteId: string; quartoId: string; sairDasFilas?: boolean },
) {
  return (await api.post('/colonia/reservas', payload)).data;
}

/** A resposta diz em que outras filas ela também concorre (`outrasFilas`, números de lote). */
export async function postSorteio(payload: CheckoutPayload & { slug: string; loteId: string }) {
  return (await api.post('/colonia/sorteio/inscricao', payload)).data;
}

/**
 * A reserva direta de quem espera um sorteio: o servidor responde 409 com
 * `codigo: 'EM_FILA_DE_SORTEIO'` e os lotes das filas. Devolve os lotes, ou
 * null se o erro for outro.
 */
export function lotesDaFilaNoErro(e: unknown): number[] | null {
  const dados = (e as { response?: { status?: number; data?: { codigo?: unknown; lotes?: unknown } } })?.response;
  if (dados?.status !== 409 || dados.data?.codigo !== 'EM_FILA_DE_SORTEIO') return null;
  const lotes = Array.isArray(dados.data.lotes) ? dados.data.lotes.filter((n): n is number => typeof n === 'number') : [];
  return lotes;
}

/** [1] → "do Lote 1"; [1, 5] → "dos Lotes 1 e 5". */
export function lotesPorExtenso(lotes: readonly number[]): string {
  if (lotes.length === 0) return '';
  if (lotes.length === 1) return `do Lote ${lotes[0]}`;
  return `dos Lotes ${lotes.slice(0, -1).join(', ')} e ${lotes[lotes.length - 1]}`;
}

// ---- Busca no cadastro legado de Filiados (autocomplete administrativo) ----
export interface FiliadoBusca {
  id: string;
  nome: string;
  cpf: string;
  cpfMascarado: string;
  /**
   * O DESEMPATE DE ÚLTIMO RECURSO (22/09/2026).
   *
   * 145 grupos de nome idêntico na produção, e a matrícula é o único campo
   * preenchido em 100% das fichas e distinto em todas. Só aparece na tela
   * quando o nome se repete na lista — ver `lib/distinguir-filiado.ts`.
   */
  matricula: string | null;
  dataFiliacao: string | null;
  coren: string | null;
  corenNumero: string | null;
  formacao: FormacaoColonia | null;
  email: string | null;
  telefone: string | null;
  cidade: string | null;
  estado: string | null;
  localTrabalho1: string | null;
  localTrabalho2: string | null;
  vinculos: { empresa: string; cargo: string | null }[];
}

export async function buscarFiliados(q: string): Promise<FiliadoBusca[]> {
  const termo = q.trim();
  if (termo.length < 2) return [];
  return (await api.get('/admin/filiados/buscar', { params: { q: termo } })).data;
}

// ---- Admin ----
export type StatusTemporada = 'ATIVA' | 'INATIVA';

export interface TemporadaResumo extends ApresentacaoTemporada {
  status: StatusTemporada;
}

/** Resumo de campanha para o dashboard mestre (lista de campanhas/links). */
export interface CampanhaResumo {
  id: string;
  nome: string;
  slug: string;
  ano: number;
  status: StatusTemporada;
  createdAt: string;
  totalLotes: number;
  totalVagas: number;
  ocupadas: number;
  /** Quartos guardados para a diretoria e ainda sem ninguém (desde 26/12/2026). */
  guardadas?: number;
  /** Pessoas com reserva que estão num sorteio (desde 26/12/2026). */
  comReservaNoSorteio?: number;
  /** Primeiro check-in e último check-out (desde 23/12/2026). */
  inicio?: string | null;
  fim?: string | null;
  localCidade?: string | null;
  unidadeNome?: string;
}

export async function listarCampanhas(): Promise<CampanhaResumo[]> {
  return (await api.get('/colonia/admin/temporadas')).data;
}

// ---- Configuração da temporada pela tela (23/12/2026) ----

export interface ConfiguracaoTemporada {
  temporada: {
    id: string;
    nome: string;
    slug: string;
    ano: number;
    status: StatusTemporada;
    dataSorteio: string | null;
    localNome: string | null;
    localCidade: string | null;
    localDestaques: string | null;
    localMapaUrl: string | null;
    fotoUrl: string | null;
    unidadeNome: string;
    estruturaUnidade: string | null;
    /** Desde 24/12/2026 (ausentes na API anterior). */
    avisos?: string | null;
    formulario?: FormularioDaTemporada;
  };
  /** `sorteio`: lote só de sorteio (desde 24/12/2026; ausente na API anterior). */
  periodos: (Required<Pick<PeriodoConfig, 'id' | 'dataInicio' | 'dataFim'>> & { numero: number; travado: boolean; sorteio?: boolean })[];
  /** Desde 24/12/2026 com o que cada uma é; a API anterior manda só o ar/ventilador. */
  unidades: ({
    numero: number;
    climatizacao?: Climatizacao;
    modoReserva: ModoReserva;
    travada: boolean;
    /** Os lotes em que está guardada para a diretoria (desde 26/12/2026). */
    guardadaNos?: number[];
    /** É o quarto reserva da temporada: o lote novo já nasce com ela guardada. */
    guardada?: boolean;
  } & Partial<DescricaoDaUnidade>)[];
  totais: { reservas: number; inscricoes: number; filaDoSorteio: number };
  slugTravado: boolean;
}

export interface TemporadaPayload {
  nome: string;
  slug: string;
  localNome: string | null;
  localCidade: string | null;
  localDestaques: string | null;
  localMapaUrl: string | null;
  unidadeNome: string;
  estruturaUnidade: string | null;
  /**
   * "Bom saber antes de ir" (um por linha); null apaga. AUSENTE = fica como
   * está — e é assim que vai quando não há o que dizer: a API anterior (na
   * janela de troca do deploy) recusa campo que não conhece.
   */
  avisos?: string | null;
  /** O formulário da reserva; null = volta ao padrão; ausente = fica como está (mesma razão). */
  formulario?: FormularioDaTemporada | null;
  /**
   * `sorteio` só vai quando é verdade ou quando precisa desfazer um que era —
   * ausente = fica como está (a API anterior recusa campo que não conhece).
   */
  periodos: { id?: string; dataInicio: string; dataFim: string; sorteio?: boolean }[];
  unidades: (Pick<UnidadeConfig, 'numero' | 'nome' | 'tipo' | 'comodidades' | 'capacidade' | 'modoReserva'> & {
    camas: string | null;
    /** Só vai preenchido: ausente = sem detalhe (a API anterior não conhece o campo). */
    detalhe?: string;
    /** Nasce guardada para a diretoria. Só vai quando é verdade, pela mesma razão. */
    guardada?: true;
  })[];
}

export async function getConfiguracao(id: string): Promise<ConfiguracaoTemporada> {
  return (await api.get(`/colonia/admin/temporadas/${id}/configuracao`)).data;
}

export async function criarTemporada(payload: TemporadaPayload & { copiarFotoDe?: string }): Promise<{ id: string; slug: string }> {
  return (await api.post('/colonia/admin/temporadas', payload)).data;
}

export async function atualizarTemporada(id: string, payload: TemporadaPayload & { removerFoto?: boolean }): Promise<{ id: string; slug: string }> {
  return (await api.patch(`/colonia/admin/temporadas/${id}`, payload)).data;
}

export async function enviarFotoTemporada(id: string, arquivo: File | Blob): Promise<{ fotoUrl: string | null }> {
  const form = new FormData();
  form.append('foto', arquivo, arquivo instanceof File ? arquivo.name : 'foto.jpg');
  return (await api.post(`/colonia/admin/temporadas/${id}/foto`, form)).data;
}

/** A página pública desta temporada como o filiado verá — mesmo com o link fechado. */
export async function getPrevia(id: string): Promise<Disponibilidade> {
  return (await api.get(`/colonia/admin/temporadas/${id}/previa`)).data;
}

export interface Ocupante {
  reservaId: string;
  quartoNumero: number;
  climatizacao: Climatizacao;
  /** O que a reserva ocupa ("Chalé 2 — Ar-condicionado, TV"), desde 24/12/2026. */
  acomodacao?: DescricaoDaUnidade;
  origem: 'RESERVA_DIRETA' | 'SORTEIO' | 'ALOCACAO_MANUAL';
  alocacaoManual: boolean;
  nomeCompleto: string;
  cpf: string;
  coren: string | null;
  formacao: FormacaoColonia;
  telefone: string;
  email: string | null;
  localTrabalho1: string;
  localTrabalho2: string | null;
  cidade: string;
  estado: string;
  createdAt: string;
  /** As respostas às perguntas da temporada (desde 24/12/2026). */
  respostas?: RespostaGravada[];
  /** Cadastro de filiado correspondente (por CPF), se existir. */
  filiadoId: string | null;
  /** Quantos filiados têm exatamente este nome (usado quando não há match por CPF). */
  filiadoCandidatos: number;
  /** Quando este registro já foi sincronizado com o cadastro (trava re-atualização). */
  sincronizadoEm: string | null;
}

/**
 * O que a reserva ocupa. A API de 24/12/2026 em diante manda resolvido; a
 * anterior (janela de troca do deploy) só o número e o ar/ventilador — o resto
 * sai da temporada, como em julho.
 */
export function acomodacaoDoOcupante(
  o: Pick<Ocupante, 'quartoNumero' | 'climatizacao' | 'acomodacao'>,
  t?: Pick<ApresentacaoTemporada, 'unidadeNome' | 'estrutura'> | null,
): DescricaoDaUnidade {
  return o.acomodacao ?? acomodacaoDe({ numero: o.quartoNumero, climatizacao: o.climatizacao }, t);
}

export interface InscritoSorteio {
  id: string;
  nomeCompleto: string;
  cpf: string;
  coren: string | null;
  formacao: FormacaoColonia;
  telefone: string;
  email: string | null;
  localTrabalho1: string;
  localTrabalho2: string | null;
  cidade: string;
  estado: string;
  createdAt: string;
  respostas?: RespostaGravada[];
  filiadoId: string | null;
  filiadoCandidatos: number;
  sincronizadoEm: string | null;
}

/** Suplente da fila de sorteio (ordem de promoção). */
export interface Suplente {
  id: string;
  posicao: number | null;
  nomeCompleto: string;
  cpf: string;
  coren: string | null;
  formacao: FormacaoColonia;
  telefone: string;
  email: string | null;
  localTrabalho1: string;
  localTrabalho2: string | null;
  cidade: string;
  estado: string;
  createdAt: string;
  respostas?: RespostaGravada[];
  filiadoId: string | null;
  filiadoCandidatos: number;
  sincronizadoEm: string | null;
}

/** Saiu desta fila: ganhou vaga em outro lote (desde 24/12/2026) ou já tinha reserva (26/12/2026). */
export interface SaidaDaFila {
  id: string;
  nomeCompleto: string;
  cpf: string;
  /** "Sorteado(a) no Lote 1". */
  motivo: string | null;
  /** A posição de suplente que tinha, se já tinha passado pelo sorteio. */
  posicao: number | null;
}

/**
 * O quarto reserva da diretoria (26/12/2026): fora do link e do sorteio até
 * alguém liberar. Só o painel sabe dele — a página pública nem o recebe.
 */
export interface QuartoGuardado {
  /** Para quem ou por quê. */
  motivo: string | null;
  em: string | null;
  /** Quem guardou. */
  por: string | null;
}

/** A acomodação de um lote como o painel a vê. */
export interface QuartoPainel extends QuartoDisp {
  ocupado: boolean;
  /** null = não está guardado; AUSENTE = a API anterior, que não sabe guardar. */
  guardado?: QuartoGuardado | null;
}

export interface LotePainel {
  lote: LoteInfo;
  quartos: QuartoPainel[];
  ocupacao: Ocupante[];
  inscritos: InscritoSorteio[];
  suplentes: Suplente[];
  /** Ausente na API anterior. */
  saidas?: SaidaDaFila[];
  sorteioHabilitado: boolean;
  esgotado: boolean;
  sorteioTotal?: number;
  sorteioLivres?: number;
  quarto6AlocadoManualmente: boolean;
}

/** O que se repete entre a reserva e a inscrição. */
export type SinalDePessoa = 'cpf' | 'nome' | 'nascimento' | 'coren' | 'telefone' | 'email';

/** Uma reserva e uma inscrição que parecem da mesma pessoa (26/12/2026). */
export interface CruzamentoDoSorteio {
  reservaId: string;
  inscricaoId: string;
  /** É a mesma pessoa: não concorre. `false` = só algo em comum, a diretoria decide. */
  certeza: boolean;
  sinais: SinalDePessoa[];
}

export interface PainelAdmin {
  temporadas: TemporadaResumo[];
  temporada: TemporadaResumo | null;
  lotes: LotePainel[];
  /** Quem tem reserva e está no sorteio; vazio = conferido, ninguém. Ausente na API anterior. */
  conferencia?: CruzamentoDoSorteio[];
}

export interface Contemplado {
  nomeCompleto: string;
  cpf: string;
  coren: string | null;
  formacao: FormacaoColonia;
  reservaId: string;
  /** A acomodação que coube a ele (desde 23/12/2026). */
  quartoNumero?: number;
  /** O nome dela ("Chalé 2"), desde 24/12/2026. */
  quartoNome?: string;
}

export interface ResultadoSorteio {
  vencedor: Contemplado;
  /** Todos os contemplados, um por vaga de sorteio livre (desde 23/12/2026). */
  vencedores?: Contemplado[];
  suplentes: { posicao: number; nomeCompleto: string; cpf: string; coren: string | null; formacao: FormacaoColonia }[];
  /** Contemplados que estavam em outras filas e saíram delas (desde 24/12/2026). */
  saidas?: { nomeCompleto: string; cpf: string; lotes: number[] }[];
}

export async function getPainelAdmin(temporadaId?: string): Promise<PainelAdmin> {
  return (await api.get('/colonia/admin/painel', { params: { temporadaId } })).data;
}

export async function setStatusTemporada(id: string, status: StatusTemporada): Promise<{ fechadas?: string[] }> {
  return (await api.patch(`/colonia/admin/temporadas/${id}/status`, { status })).data;
}

/** Define/limpa a data-hora do sorteio público da temporada (ISO ou null). */
export async function definirDataSorteio(id: string, dataSorteio: string | null) {
  return (await api.patch(`/colonia/admin/temporadas/${id}/sorteio`, { dataSorteio })).data;
}

export interface SyncFiliadoResposta {
  filiadoId: string;
  nome: string;
  alterados: string[];
}

/** Campo da comparação antes/depois (valor atual do cadastro × valor da Colônia). */
export interface CampoDiff {
  campo: string;
  label: string;
  atual: string | null;
  novo: string | null;
  diferente: boolean;
}

/** Snapshot do que foi atualizado (para consulta após sincronizar). */
export interface SyncSnapshotItem {
  campo: string;
  label: string;
  de: string | null;
  para: string | null;
}

export interface ComparacaoFiliado {
  filiadoId: string | null;
  filiadoNome: string | null;
  matricula: string | null;
  cpf: string;
  /** Preenchido quando este registro JÁ foi sincronizado (então é só consulta). */
  sincronizadoEm: string | null;
  sincronizacao: SyncSnapshotItem[] | null;
  campos: CampoDiff[];
}

/** Candidato (filiado com nome exatamente igual) para escolher na comparação. */
export interface CandidatoFiliado {
  id: string;
  nome: string;
  cpfMascarado: string | null;
  matricula: string;
  cidade: string | null;
  estado: string | null;
}

type FonteSync = 'reserva' | 'inscricao';
const rotaSync = (fonte: FonteSync, id: string) =>
  fonte === 'reserva' ? `/colonia/admin/reservas/${id}` : `/colonia/admin/inscricoes/${id}`;

/** Filiados com nome exatamente igual (para escolher quando há vários). */
export async function getCandidatosFiliado(fonte: FonteSync, id: string): Promise<CandidatoFiliado[]> {
  return (await api.get(`${rotaSync(fonte, id)}/candidatos-filiado`)).data;
}

/** Prévia (antes/depois). `filiadoId` opcional (candidato escolhido). */
export async function compararFiliado(fonte: FonteSync, id: string, filiadoId?: string): Promise<ComparacaoFiliado> {
  return (await api.get(`${rotaSync(fonte, id)}/comparar-filiado`, { params: filiadoId ? { filiadoId } : undefined })).data;
}

/** Aplica no cadastro do filiado apenas os campos escolhidos. */
export async function sincronizarFiliado(
  fonte: FonteSync,
  id: string,
  campos: string[],
  filiadoId?: string,
): Promise<SyncFiliadoResposta> {
  return (await api.patch(`${rotaSync(fonte, id)}/sincronizar-filiado`, { campos, filiadoId })).data;
}

/** Quem entrou no lugar: o próximo da fila de suplentes. */
export interface SuplentePromovido {
  nomeCompleto: string;
  posicaoSuplente: number | null;
  /** As outras filas de sorteio de que saiu (números de lote). */
  saiuDasFilas?: number[];
}

/**
 * `guardar`: a vaga que abre fica com a diretoria, em vez de voltar ao link ou
 * ir ao suplente (26/12/2026). Os campos só vão quando ela marca — a API
 * anterior recusa campo que não conhece.
 */
export async function cancelarReserva(
  id: string, motivo?: string, guardar?: { motivo?: string } | null,
): Promise<{ suplentePromovido?: SuplentePromovido | null; quartoGuardado?: boolean }> {
  const porque = guardar?.motivo?.trim();
  return (await api.patch(`/colonia/admin/reservas/${id}/cancelar`, {
    motivo,
    ...(guardar ? { guardar: true, ...(porque ? { motivoGuardado: porque } : {}) } : {}),
  })).data;
}

/** Quem tem reserva não participa do sorteio: tira todas as inscrições da pessoa de uma vez. */
export async function retirarDoSorteio(reservaId: string, inscricaoIds: string[]): Promise<{ nome: string; lotes: number[] }> {
  return (await api.post('/colonia/admin/sorteio/retirar', { reservaId, inscricaoIds })).data;
}

// ---- O quarto reserva da diretoria (26/12/2026) ----

export interface ResultadoDeGuardar {
  guardados: { quartoId: string; nome: string; lote: number }[];
  /** Os que não deu — alguém reservou no meio do caminho — com o motivo, que já diz o quarto e o lote. */
  recusados: { quartoId: string; motivo: string }[];
}

export async function guardarQuartos(quartoIds: string[], motivo?: string): Promise<ResultadoDeGuardar> {
  const porque = motivo?.trim();
  return (await api.post('/colonia/admin/quartos/guardar', { quartoIds, ...(porque ? { motivo: porque } : {}) })).data;
}

export async function liberarQuarto(
  quartoId: string,
): Promise<{ quartoId: string; nome: string; lote: number; suplentePromovido: SuplentePromovido | null }> {
  return (await api.post(`/colonia/admin/quartos/${quartoId}/liberar`, {})).data;
}

export async function alocarManual(payload: CheckoutPayload & { loteId: string; quartoId?: string }) {
  return (await api.post('/colonia/admin/alocacao-manual', payload)).data;
}

export async function executarSorteio(loteId: string): Promise<ResultadoSorteio> {
  return (await api.post(`/colonia/admin/lotes/${loteId}/sorteio/realizar`, {})).data;
}

export const FORMACAO_LABEL: Record<FormacaoColonia, string> = {
  ENFERMEIRO: 'Enfermeiro(a)',
  TECNICO: 'Técnico(a)',
  AUXILIAR: 'Auxiliar',
};

// ---- Máscaras de input (só dígitos internamente) ----
export function soDigitos(v: string): string {
  return (v ?? '').replace(/\D/g, '');
}

export function mascaraCpf(v: string): string {
  const d = soDigitos(v).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
}

export function mascaraTelefone(v: string): string {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 10) {
    return d
      .replace(/^(\d{2})(\d)/, '($1) $2')
      .replace(/^\((\d{2})\)\s(\d{4})(\d)/, '($1) $2-$3');
  }
  return d
    .replace(/^(\d{2})(\d)/, '($1) $2')
    .replace(/^\((\d{2})\)\s(\d{5})(\d)/, '($1) $2-$3');
}

// ===========================================================================
// Mascaramento LGPD (Lei 13.709/2018) — para o "Modo Apresentação" do sorteio.
// ===========================================================================

/** Nome: primeiro nome + meio ofuscado + último (ex.: "João *** Silva"). */
export function mascararNomeLgpd(nome: string): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '—';
  if (partes.length === 1) return partes[0];
  return `${partes[0]} *** ${partes[partes.length - 1]}`;
}

/** CPF: mostra apenas os 3 dígitos do meio (ex.: "***.456.***-**"). */
export function mascararCpfLgpd(cpf: string): string {
  const d = soDigitos(cpf);
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3, 6)}.***-**`;
}

/** COREN: mostra o final + sufixo da formação (ex.: "***456-ENF"). */
export function mascararCorenLgpd(coren: string | null | undefined): string {
  if (!coren) return '—';
  const [num, sufixo] = coren.split('-');
  const fim = (num ?? '').replace(/\D/g, '').slice(-3);
  return `***${fim}${sufixo ? `-${sufixo}` : ''}`;
}

export function formatarPeriodoLote(inicio: string, fim: string): string {
  const fmt = (s: string) =>
    new Date(s).toLocaleString('pt-BR', { timeZone: FUSO_COLONIA, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `${fmt(inicio)} → ${fmt(fim)}`;
}

/** Formato completo por extenso: "10/07 (Quarta) às 10:00h". */
export function formatarDataHoraLote(iso: string): string {
  const d = new Date(iso);
  const data = d.toLocaleDateString('pt-BR', { timeZone: FUSO_COLONIA, day: '2-digit', month: '2-digit' });
  const semana = d.toLocaleDateString('pt-BR', { timeZone: FUSO_COLONIA, weekday: 'long' });
  const cap = semana.charAt(0).toUpperCase() + semana.slice(1);
  const hora = d.toLocaleTimeString('pt-BR', { timeZone: FUSO_COLONIA, hour: '2-digit', minute: '2-digit' });
  return `${data} (${cap}) às ${hora}h`;
}

/** Quebra uma data ISO em partes para exibição em destaque (dia, mês, hora, dia da semana). */
export function partesData(iso: string) {
  const d = new Date(iso);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const tz = { timeZone: FUSO_COLONIA } as const;
  return {
    dia: d.toLocaleDateString('pt-BR', { ...tz, day: '2-digit' }),
    mes: cap(d.toLocaleDateString('pt-BR', { ...tz, month: 'short' }).replace('.', '')),
    hora: d.toLocaleTimeString('pt-BR', { ...tz, hour: '2-digit', minute: '2-digit' }),
    diaSemana: cap(d.toLocaleDateString('pt-BR', { ...tz, weekday: 'long' })),
  };
}

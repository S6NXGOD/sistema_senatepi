import { api } from './api';
import { tenant } from '@/tenant.config';
import { celularParaWhatsApp, linkWhatsApp as linkWhatsAppDoCelular } from '@/lib/whatsapp';

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type TipoCobranca =
  | 'MENSALIDADE'
  | 'ANUIDADE'
  | 'ACORDO'
  | 'TAXA'
  | 'CONTRIBUICAO'
  | 'OUTRO';

export type StatusParcela = 'PENDENTE' | 'PAGO' | 'VENCIDO' | 'CANCELADO';

/** Valor pode chegar como string (Prisma.Decimal) ou number. */
export type Dinheiro = number | string;

export interface FiliadoResumo {
  id: string;
  nomeCompleto: string;
  matricula: string;
  telefonePrincipal?: string | null;
  telefoneSecundario?: string | null;
}

export interface Parcela {
  id: string;
  numero: number;
  valor: Dinheiro;
  dataCompetencia: string;
  dataVencimento: string;
  status: StatusParcela;
  dataPagamento: string | null;
  cobrancaId: string;
  tipo: TipoCobranca;
  filiado: FiliadoResumo;
}

/** Parcela simulada (ainda não persistida) devolvida por /simular. */
export interface ParcelaSimulada {
  numero: number;
  dataCompetencia: string; // YYYY-MM-DD
  dataVencimento: string; // YYYY-MM-DD
  valor: number;
  status: StatusParcela;
}

export interface Simulacao {
  tipo: TipoCobranca;
  quantidadeParcelas: number;
  valorTotal: number;
  parcelas: ParcelaSimulada[];
}

export interface ResumoFinanceiro {
  qtdParcelas: number;
  qtdPago: number;
  qtdPendente: number;
  qtdVencido: number;
  qtdCancelado: number;
  totalPago: number;
  totalEmAberto: number;
  totalVencido: number;
}

export interface CobrancaHistorico {
  id: string;
  tipo: TipoCobranca;
  descricao: string | null;
  valorTotal: Dinheiro;
  createdAt: string;
  parcelas: {
    id: string;
    numero: number;
    dataCompetencia: string;
    dataVencimento: string;
    valor: Dinheiro;
    status: StatusParcela;
    dataPagamento: string | null;
    /** O que ENTROU de fato (juros ou desconto); o recibo diz este número. */
    valorPago: Dinheiro | null;
    /**
     * O RECIBO JÁ EMITIDO desta parcela, quando existe.
     *
     * Serve para o menu dizer "imprimir recibo 007/2026" em vez de oferecer
     * emitir outro e levar a recusa da API. `canceladoEm` vem porque recibo
     * cancelado LIBERA a reemissão — o número velho fica queimado, e o novo
     * pagamento ganha um número novo.
     */
    recibo: { id: string; numero: number; exercicio: number; canceladoEm: string | null } | null;
    /**
     * O comprovante que o PRÓPRIO filiado mandou pelo portal.
     *
     * Não é um status: a baixa continua sendo da secretaria, olhando o extrato.
     * O que muda é que ela tem o papel na mão ANTES de procurar. A `url` é
     * assinada na leitura e expira em uma hora.
     */
    comprovante: { nome: string | null; enviadoEm: string; url: string | null } | null;
  }[];
}

export interface HistoricoFiliado {
  filiado: { id: string; nomeCompleto: string; matricula: string };
  cobrancas: CobrancaHistorico[];
  resumo: ResumoFinanceiro;
}

export interface PixParcela {
  parcelaId: string;
  numero: number;
  valor: number;
  identificador: string;
  copiaECola: string;
  qrDataUrl: string;
}

export interface ConfiguracaoSindicato {
  id?: string;
  logoUrl?: string | null;
  assinaturaPresidenteUrl?: string | null;
  textoRodapeCarne?: string | null;
  pixChave?: string | null;
  pixNomeRecebedor?: string | null;
  pixCidade?: string | null;
}

// ---------------------------------------------------------------------------
// Rótulos e cores
// ---------------------------------------------------------------------------

export const TIPO_LABEL: Record<TipoCobranca, string> = {
  MENSALIDADE: 'Mensalidade',
  ANUIDADE: 'Anuidade',
  ACORDO: 'Acordo',
  TAXA: 'Taxa',
  CONTRIBUICAO: 'Contribuição',
  OUTRO: 'Outro',
};
export const TIPOS = Object.keys(TIPO_LABEL) as TipoCobranca[];

export const STATUS_LABEL: Record<StatusParcela, string> = {
  PENDENTE: 'A vencer',
  PAGO: 'Pago',
  VENCIDO: 'Vencida',
  CANCELADO: 'Cancelada',
};

export const STATUS_COR: Record<StatusParcela, string> = {
  PENDENTE: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  PAGO: 'bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-400',
  VENCIDO: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELADO: 'bg-muted text-muted-foreground',
};

// ---------------------------------------------------------------------------
// Helpers de formatação / negócio
// ---------------------------------------------------------------------------

export function formatBRL(v: Dinheiro): string {
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * DINHEIRO SE CONTA EM CENTAVOS — 14/12/2026.
 *
 * "Está dando esse erro quando vamos emitir boleto." A tela multiplicava em
 * ponto flutuante: 12 × 35,90 virava 430.79999999999995, e a API recusa mais de
 * duas casas. Em centavos a conta é de inteiros e sai exata.
 */
export function totalDaCobranca(valor: number, parcelas: number, modo: 'PARCELA' | 'TOTAL'): number {
  const centavos = Math.round(valor * 100);
  return (modo === 'PARCELA' ? centavos * parcelas : centavos) / 100;
}

/**
 * O que impede um valor digitado de ser cobrado, ou nulo. Terceira casa é
 * RECUSADA e não arredondada: mudaria a cobrança sem avisar quem digitou.
 */
export function erroDoValorEmReais(texto: string): string | null {
  const v = Number(texto);
  if (!texto.trim() || !Number.isFinite(v) || !(v > 0)) return 'Informe um valor válido.';
  const centavos = v * 100;
  if (Math.abs(centavos - Math.round(centavos)) > 1e-4) return 'Use no máximo 2 casas depois da vírgula no valor.';
  if (Math.round(centavos) < 1) return 'Informe um valor válido.';
  return null;
}

/** "2026-08-10" | ISO → "10/08/2026" (sem deslocar por fuso). */
export function formatData(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Situação para exibição: deriva "VENCIDA" quando a parcela está pendente e o
 * vencimento já passou (o back guarda PENDENTE; a virada é só visual/relatório).
 */
export function statusExibicao(p: { status: StatusParcela; dataVencimento: string }): StatusParcela {
  if (p.status === 'PENDENTE') {
    const hoje = new Date().toISOString().slice(0, 10);
    if (p.dataVencimento.slice(0, 10) < hoje) return 'VENCIDO';
  }
  return p.status;
}

/**
 * URL wa.me com a mensagem já codificada, ou `null` quando nenhum dos telefones
 * é um celular.
 *
 * Delega a `lib/whatsapp.ts`, a regra única do sistema. A montagem antiga
 * aceitava qualquer número de 10 dígitos (fixo abria conversa com quem não tem
 * WhatsApp) e tratava o DDD 55 como se fosse o DDI. `secundario` é opcional: a
 * importação grava o celular ali.
 */
export function linkWhatsApp(
  telefone: string | null | undefined,
  mensagem: string,
  secundario?: string | null,
): string | null {
  const celular = celularParaWhatsApp(telefone, secundario);
  return celular ? linkWhatsAppDoCelular(celular, mensagem) : null;
}

/** Mensagem amigável de cobrança (com PIX Copia e Cola, quando disponível). */
export function mensagemCobranca(p: {
  nome: string;
  vencimento: string;
  valor: Dinheiro;
  copiaECola?: string;
}): string {
  const primeiroNome = p.nome.trim().split(/\s+/)[0] || p.nome;
  let msg =
    `Olá, ${primeiroNome}!\n\n` +
    `Aqui é do *${tenant.sigla}*. Passando para lembrar da sua parcela com vencimento em ` +
    `*${formatData(p.vencimento)}*, no valor de *${formatBRL(p.valor)}*.`;
  if (p.copiaECola) {
    msg +=
      `\n\nVocê pode pagar agora pelo *PIX Copia e Cola* abaixo:\n\n` +
      `${p.copiaECola}`;
  }
  msg += `\n\nQualquer dúvida, estamos à disposição. Obrigado!`;
  return msg;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export async function getConfig(): Promise<ConfiguracaoSindicato | null> {
  return (await api.get('/cobrancas/config')).data;
}

export async function salvarConfig(dto: ConfiguracaoSindicato): Promise<ConfiguracaoSindicato> {
  return (await api.put('/cobrancas/config', dto)).data;
}

export interface SimularInput {
  valorTotal: number;
  quantidadeParcelas: number;
  dataCompetenciaInicial: string;
  dataVencimentoInicial: string;
  tipo?: TipoCobranca;
}
export async function simularCobranca(input: SimularInput): Promise<Simulacao> {
  return (await api.post('/cobrancas/simular', input)).data;
}

export interface GravarInput {
  filiadoId: string;
  tipo?: TipoCobranca;
  descricao?: string;
  parcelas: { numero?: number; dataCompetencia: string; dataVencimento: string; valor: number }[];
}
export async function gravarCobranca(input: GravarInput) {
  return (await api.post('/cobrancas/gravar', input)).data;
}

export interface FiltroParcelas {
  status?: StatusParcela;
  mes?: string; // YYYY-MM
  busca?: string;
}
export async function listarParcelas(filtro: FiltroParcelas = {}): Promise<Parcela[]> {
  const params: Record<string, string> = {};
  if (filtro.status) params.status = filtro.status;
  if (filtro.mes) params.mes = filtro.mes;
  if (filtro.busca) params.busca = filtro.busca;
  return (await api.get('/cobrancas/parcelas', { params })).data;
}

export async function historicoFiliado(filiadoId: string): Promise<HistoricoFiliado> {
  return (await api.get(`/cobrancas/filiado/${filiadoId}`)).data;
}

export async function pixParcela(parcelaId: string): Promise<PixParcela> {
  return (await api.get(`/cobrancas/parcela/${parcelaId}/pix`)).data;
}

export async function baixarParcela(
  parcelaId: string,
  dados: { valorPago: number; contaBancariaId: string },
) {
  return (await api.patch(`/cobrancas/parcela/${parcelaId}/baixar`, dados)).data;
}

export interface FiliadoResumoFin {
  filiadoId: string;
  nomeCompleto: string;
  matricula: string;
  telefonePrincipal: string | null;
  /** Opcional só pela janela de troca do deploy (13/09/2026). */
  telefoneSecundario?: string | null;
  qtdParcelas: number;
  qtdVencidas: number;
  totalEmAberto: number;
  totalVencido: number;
  totalPago: number;
  proximoVencimento: string | null;
}

export interface PaginaPorFiliado {
  items: FiliadoResumoFin[];
  total: number;
  page: number;
  pageSize: number;
  totalPaginas: number;
}

export interface FiltroPorFiliado {
  busca?: string;
  inadimplentes?: boolean;
  page?: number;
  pageSize?: number;
}

export async function listarPorFiliado(filtro: FiltroPorFiliado = {}): Promise<PaginaPorFiliado> {
  const params: Record<string, string> = {};
  if (filtro.busca) params.busca = filtro.busca;
  if (filtro.inadimplentes) params.inadimplentes = 'true';
  if (filtro.page) params.page = String(filtro.page);
  if (filtro.pageSize) params.pageSize = String(filtro.pageSize);
  return (await api.get('/cobrancas/por-filiado', { params })).data;
}

/** Exclui uma cobrança inteira (400 se houver parcela paga). */
export async function excluirCobranca(cobrancaId: string, force = false) {
  return (await api.delete(`/cobrancas/${cobrancaId}`, { params: force ? { force: 'true' } : {} })).data;
}

export interface DashboardCobrancas {
  mes: string;
  receitaPrevista: number;
  receitaRealizada: number;
  totalVencido: number;
  qtdVencido: number;
  qtdMes: number;
  taxaInadimplencia: number;
}
export async function getDashboard(): Promise<DashboardCobrancas> {
  return (await api.get('/cobrancas/dashboard')).data;
}

export async function excluirParcela(parcelaId: string, force = false) {
  return (await api.delete(`/cobrancas/parcela/${parcelaId}`, { params: force ? { force: 'true' } : {} })).data;
}

// ---------------------------------------------------------------------------
// Dados agregados para impressão do carnê
// ---------------------------------------------------------------------------

export interface CarneData {
  config: {
    logoUrl: string | null;
    assinaturaPresidenteUrl: string | null;
    textoRodapeCarne: string | null;
    pixNomeRecebedor: string | null;
    pixChave: string | null;
  } | null;
  filiado: { nomeCompleto: string; cpf: string | null; matricula: string };
  cobranca: { id: string; tipo: TipoCobranca; descricao: string | null; totalParcelas: number };
  parcelas: {
    id: string;
    numero: number;
    valor: number;
    dataCompetencia: string;
    dataVencimento: string;
    status: StatusParcela;
    copiaECola: string | null;
  }[];
}

export async function getCarne(cobrancaId: string): Promise<CarneData> {
  return (await api.get(`/cobrancas/${cobrancaId}/carne`)).data;
}

/** CPF em "000.000.000-00" (documento do próprio filiado no carnê). */
export function formatCpf(cpf: string | null | undefined): string {
  const d = (cpf ?? '').replace(/\D/g, '');
  if (d.length !== 11) return cpf ?? '—';
  return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

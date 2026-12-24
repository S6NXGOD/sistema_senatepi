import {
  Climatizacao,
  AVISO_LEGAL_RESERVA,
  SECRETARIA,
  fraseDaEstrutura,
  formatarDataHoraLote,
  mascaraCpf,
} from './colonia';
import { nomeDaAcomodacao, rotuloClimatizacao } from './colonia-temporada';
import {
  VERDE, CINZA, AMBAR_BG, AMBAR_BORDA, AMBAR_TXT, MARGEM, desenharCabecalho,
} from './pdf-institucional';
import { tenant } from '@/tenant.config';

/** Aviso de destaque exibido também na tela de sucesso. */
export const AVISO_APRESENTAR =
  'IMPORTANTE: Baixe e guarde este comprovante. Apresente-o (impresso ou no celular) na ' +
  'recepção da Colônia de Férias no dia do check-in.';

export interface ComprovanteInfo {
  protocolo: string;
  tipo: 'AR' | 'VENTILADOR' | 'SORTEIO';
  campanha: string;
  nome: string;
  cpf: string; // apenas dígitos
  loteNumero: number;
  dataInicio: string; // ISO
  dataFim: string; // ISO
  quartoNumero?: number;
  climatizacao?: Climatizacao;
  /**
   * Da TEMPORADA desde 23/12/2026 — o comprovante de julho dizia "Quarto" e a
   * estrutura fixa; uma temporada de chalés em outro lugar não pode sair igual.
   * Ausentes (API anterior), valem os textos de julho.
   */
  unidadeNome?: string;
  estrutura?: string | null;
  /** "Chalé 6 (Ventilador)" — a vaga de sorteio; várias: "um dos 2 chalés do sorteio". */
  vagaDoSorteio?: string | null;
  local?: { nome: string; cidade: string | null; mapaUrl: string | null } | null;
}

/** "Chalé 3 — Ar-condicionado". */
function acomodacaoDoTitular(info: ComprovanteInfo): string | null {
  if (info.tipo === 'SORTEIO') return `${info.vagaDoSorteio ?? 'Vaga do sorteio'} — a definir por sorteio`;
  if (!info.quartoNumero || !info.climatizacao) return null;
  return `${nomeDaAcomodacao(info.unidadeNome, info.quartoNumero)} — ${rotuloClimatizacao(info.climatizacao)}`;
}

function estruturaDe(info: ComprovanteInfo): string | null {
  return fraseDaEstrutura({ unidadeNome: info.unidadeNome, estrutura: info.estrutura });
}

function localDe(info: ComprovanteInfo): string | null {
  if (!info.local) return null;
  return [info.local.nome, info.local.cidade].filter(Boolean).join(' — ');
}

/** Texto pronto para compartilhar no WhatsApp (usado pelo botão da tela de sucesso). */
export function montarTextoCompartilhamento(info: ComprovanteInfo, linkPublico?: string): string {
  const sorteio = info.tipo === 'SORTEIO';
  const linhas = [
    sorteio
      ? `✅ Inscrição no sorteio da Colônia de Férias ${tenant.sigla} confirmada!`
      : `✅ Reserva confirmada na Colônia de Férias ${tenant.sigla}!`,
    '',
    `📌 ${info.campanha} — Lote ${info.loteNumero}`,
    `🟢 Check-in: ${formatarDataHoraLote(info.dataInicio)}`,
    `🔴 Check-out: ${formatarDataHoraLote(info.dataFim)}`,
  ];
  const acomodacao = acomodacaoDoTitular(info);
  if (acomodacao) linhas.push(`${sorteio ? '🎟️' : '🛏️'} ${acomodacao}`);
  const estrutura = estruturaDe(info);
  if (estrutura) linhas.push(estrutura);
  const local = localDe(info);
  if (local) linhas.push(`📍 ${local}`);
  if (info.local?.mapaUrl) linhas.push(`🗺️ ${info.local.mapaUrl}`);
  linhas.push(`🔖 Protocolo: ${info.protocolo}`);
  if (linkPublico) linhas.push('', linkPublico);
  return linhas.join('\n');
}

/** Gera e baixa o comprovante em PDF (A4) da reserva/inscrição.
 *  jsPDF é carregado dinamicamente (só no clique) para não ser avaliado no SSR. */
export async function gerarComprovantePdf(info: ComprovanteInfo): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const M = MARGEM;
  const contentW = pageW - M * 2;

  // ---- Cabeçalho institucional (logo da instalação) ----
  let y = await desenharCabecalho(doc, 'Comprovante de Reserva');

  // ---- Protocolo / emissão ----
  doc.setTextColor(...CINZA);
  doc.setFontSize(9);
  doc.text(`Protocolo: ${info.protocolo}`, M, y);
  const emissao = new Date().toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  doc.text(`Emitido em ${emissao}`, pageW - M, y, { align: 'right' });
  y += 6;
  doc.setDrawColor(220, 224, 228);
  doc.line(M, y, pageW - M, y);
  y += 10;

  const secao = (titulo: string) => {
    doc.setTextColor(...VERDE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(titulo, M, y);
    y += 6;
    doc.setTextColor(30, 35, 40);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
  };
  const linha = (rotulo: string, valor: string) => {
    doc.setTextColor(...CINZA);
    doc.text(rotulo, M, y);
    doc.setTextColor(30, 35, 40);
    doc.text(valor, M + 42, y);
    y += 6;
  };

  // ---- Titular ----
  secao('Dados do titular');
  linha('Nome:', info.nome);
  linha('CPF:', mascaraCpf(info.cpf));
  y += 4;

  // ---- Reserva ----
  secao(info.tipo === 'SORTEIO' ? 'Inscrição no sorteio' : 'Detalhes da reserva');
  linha('Campanha:', info.campanha);
  linha('Lote:', `Lote ${info.loteNumero}`);
  linha('Check-in:', formatarDataHoraLote(info.dataInicio));
  linha('Check-out:', formatarDataHoraLote(info.dataFim));
  const acomodacao = acomodacaoDoTitular(info);
  if (acomodacao) linha(`${info.unidadeNome || 'Quarto'}:`, acomodacao);
  const local = localDe(info);
  if (local) {
    // O nome do lugar pode ser longo: quebra dentro da coluna do valor.
    doc.setTextColor(...CINZA);
    doc.text('Local:', M, y);
    doc.setTextColor(30, 35, 40);
    (doc.splitTextToSize(local, contentW - 42) as string[]).forEach((l) => { doc.text(l, M + 42, y); y += 6; });
  }
  y += 2;

  // ---- Destaque: apresentar na chegada ----
  {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const linhas = doc.splitTextToSize(AVISO_APRESENTAR, contentW - 10) as string[];
    const h = linhas.length * 4.6 + 8;
    doc.setFillColor(241, 248, 233); // brand-50
    doc.setDrawColor(...VERDE);
    doc.setLineWidth(0.4);
    doc.roundedRect(M, y, contentW, h, 2, 2, 'FD');
    doc.setTextColor(...VERDE);
    let ny = y + 6;
    linhas.forEach((l) => { doc.text(l, M + 5, ny); ny += 4.6; });
    y += h + 8;
  }

  // ---- Estrutura da acomodação ----
  const estrutura = estruturaDe(info);
  if (estrutura) {
    doc.setTextColor(...CINZA);
    doc.setFontSize(9);
    doc.splitTextToSize(estrutura, contentW).forEach((l: string) => {
      doc.text(l, M, y);
      y += 5;
    });
    y += 6;
  }

  // ---- Aviso legal (destaque) ----
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const avisoLinhas = doc.splitTextToSize(AVISO_LEGAL_RESERVA, contentW - 10) as string[];
  const boxH = avisoLinhas.length * 4.6 + 12;
  doc.setFillColor(...AMBAR_BG);
  doc.setDrawColor(...AMBAR_BORDA);
  doc.setLineWidth(0.5);
  doc.roundedRect(M, y, contentW, boxH, 2, 2, 'FD');
  doc.setTextColor(...AMBAR_TXT);
  doc.text('AVISO IMPORTANTE', M + 5, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  let ay = y + 12;
  avisoLinhas.forEach((l) => {
    doc.text(l, M + 5, ay);
    ay += 4.6;
  });
  y += boxH + 12;

  // ---- Rodapé: secretaria ----
  doc.setDrawColor(220, 224, 228);
  doc.line(M, y, pageW - M, y);
  y += 7;
  doc.setTextColor(...CINZA);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Secretaria ${tenant.sigla}`, M, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  [SECRETARIA.endereco, `Telefone: ${SECRETARIA.telefone}`, SECRETARIA.horario].forEach((t) => {
    doc.splitTextToSize(t, contentW).forEach((l: string) => {
      doc.text(l, M, y);
      y += 4.6;
    });
  });

  doc.save(`comprovante-colonia-lote-${info.loteNumero}.pdf`);
}

import {
  AVISO_LEGAL_RESERVA,
  SECRETARIA,
  formatarDataHoraLote,
  mascaraCpf,
  partesData,
} from './colonia';
import { FUSO_COLONIA, noitesEntre, normalizarTexto, rotuloCapacidade, rotuloNoites, type DescricaoDaUnidade } from './colonia-temporada';
import { paraAFontePadrao } from './pdf-graficos';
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
  tipo: 'RESERVA' | 'SORTEIO';
  campanha: string;
  nome: string;
  cpf: string; // apenas dígitos
  loteNumero: number;
  dataInicio: string; // ISO
  dataFim: string; // ISO
  /**
   * A acomodação reservada e o que ela é (24/12/2026): o nome que a recepção
   * usa, o que tem dentro, as camas e a lotação. Julho de 2026 sai como saía:
   * "Quarto 3 — Ar-condicionado".
   */
  acomodacao?: DescricaoDaUnidade | null;
  /** "Quarto 6 (Ventilador)" — a vaga de sorteio; várias: "um dos 2 chalés do sorteio". */
  vagaDoSorteio?: string | null;
  local?: { nome: string; cidade: string | null; mapaUrl: string | null } | null;
  /** Quando a reserva foi feita: o prazo de 24h para cancelar conta daqui (24/12/2026). */
  criadoEm?: string | null;
  /** As respostas às perguntas da temporada. */
  respostas?: readonly { pergunta: string; resposta: string }[];
  /** O "Bom saber antes de ir" da temporada. */
  avisos?: readonly string[];
  /** Prévia da diretoria: dados de mentira, marcado como EXEMPLO. */
  exemplo?: boolean;
}

/**
 * "a1b2c3d4-…" → "A1B2-C3D4". O protocolo inteiro (36 letras) é impossível de
 * ditar ao telefone; o curto identifica com folga as reservas de uma
 * temporada. O inteiro continua no rodapé do PDF, para a auditoria.
 */
export function protocoloCurto(id: string): string {
  const hex = id.replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(hex)) return id;
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`.toUpperCase();
}

/** "25/12 às 14h30" no relógio de Teresina. */
function quando(d: Date): string {
  const dia = d.toLocaleDateString('pt-BR', { timeZone: FUSO_COLONIA, day: '2-digit', month: '2-digit' });
  const hora = d.toLocaleTimeString('pt-BR', { timeZone: FUSO_COLONIA, hour: '2-digit', minute: '2-digit' });
  return `${dia} às ${hora.endsWith(':00') ? `${hora.slice(0, 2)}h` : hora.replace(':', 'h')}`;
}

export interface PlanoDoComprovante {
  titulo: string;
  exemplo: boolean;
  /** "Reserva confirmada" / "Inscrição no sorteio confirmada". */
  status: string;
  protocolo: string;
  protocoloCompleto: string;
  emitidoEm: string;
  campanha: string;
  lote: string;
  checkin: ReturnType<typeof partesData> & { texto: string };
  checkout: ReturnType<typeof partesData> & { texto: string };
  noites: string;
  /** A acomodação; na inscrição do sorteio, a vaga ("Quarto 6 (Ventilador) — por sorteio"). */
  acomodacao: {
    titulo: string;
    tipo: string | null;
    itens: string[];
    camas: string | null;
    lotacao: string | null;
    detalhe: string | null;
  } | null;
  titular: { rotulo: string; valor: string }[];
  local: { nome: string; cidade: string | null; mapaUrl: string | null } | null;
  respostas: { pergunta: string; resposta: string }[];
  avisos: string[];
  /** Só na reserva: até quando cancelar sem penalidade. */
  prazo: string | null;
  avisoApresentar: string;
  avisoLegal: string;
  secretaria: { titulo: string; linhas: string[] };
}

/**
 * O COMPROVANTE COMO PLANO (24/12/2026): o que vai nele e em que ordem, sem
 * desenhar nada. O PDF, a prévia da diretoria e a tela de sucesso leem ESTE
 * plano — o que a diretoria confere na prévia é o que o filiado leva.
 */
export function planoDoComprovante(info: ComprovanteInfo, agora: Date = new Date()): PlanoDoComprovante {
  const sorteio = info.tipo === 'SORTEIO';
  const a = sorteio ? null : info.acomodacao ?? null;
  const criado = info.criadoEm ? new Date(info.criadoEm) : null;
  return {
    titulo: sorteio ? 'Comprovante de Inscrição no Sorteio' : 'Comprovante de Reserva',
    exemplo: !!info.exemplo,
    status: sorteio ? 'Inscrição no sorteio confirmada' : 'Reserva confirmada',
    protocolo: protocoloCurto(info.protocolo),
    protocoloCompleto: info.protocolo,
    emitidoEm: agora.toLocaleString('pt-BR', {
      timeZone: FUSO_COLONIA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }).replace(',', ' às'),
    campanha: info.campanha,
    lote: `Lote ${info.loteNumero}`,
    checkin: { ...partesData(info.dataInicio), texto: formatarDataHoraLote(info.dataInicio) },
    checkout: { ...partesData(info.dataFim), texto: formatarDataHoraLote(info.dataFim) },
    noites: rotuloNoites(noitesEntre(info.dataInicio, info.dataFim)),
    acomodacao: sorteio
      ? { titulo: `${info.vagaDoSorteio ?? 'Vaga do sorteio'} — por sorteio`, tipo: null, itens: [], camas: null, lotacao: null, detalhe: null }
      : a
        ? {
          titulo: a.nome,
          tipo: a.tipo,
          itens: a.comodidades,
          camas: a.camas,
          lotacao: rotuloCapacidade(a.capacidade),
          detalhe: a.detalhe ?? null,
        }
        : null,
    titular: [
      { rotulo: 'Nome', valor: info.nome },
      { rotulo: 'CPF', valor: mascaraCpf(info.cpf) },
    ],
    local: info.local ?? null,
    respostas: (info.respostas ?? []).filter((r) => r.pergunta && r.resposta).map((r) => ({ pergunta: r.pergunta, resposta: r.resposta })),
    avisos: [...(info.avisos ?? [])],
    prazo: sorteio || !criado || Number.isNaN(criado.getTime())
      ? null
      : `Você pode cancelar sem penalidade até ${quando(new Date(criado.getTime() + 24 * 3600 * 1000))} (24 horas depois da reserva). Depois disso, valem as penalidades do Termo de No-Show.`,
    avisoApresentar: AVISO_APRESENTAR,
    avisoLegal: AVISO_LEGAL_RESERVA,
    secretaria: {
      titulo: `Secretaria ${tenant.sigla}`,
      linhas: [SECRETARIA.endereco, `Telefone: ${SECRETARIA.telefone}`, SECRETARIA.horario],
    },
  };
}

/**
 * "Apartamento · Ar-condicionado, TV" — o que a acomodação é, numa linha. O
 * tipo só aparece quando o nome não o diz: "Apto 101" ganha "Apartamento";
 * "Quarto 1" e "Chalé Azul" não repetem "Quarto"/"Chalé".
 */
export function linhaDaAcomodacao(a: NonNullable<PlanoDoComprovante['acomodacao']>): string | null {
  const nomeDiz = !!a.tipo && normalizarTexto(a.titulo).startsWith(normalizarTexto(a.tipo));
  const partes = [a.tipo && !nomeDiz ? a.tipo : null, a.itens.length ? a.itens.join(', ') : null].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

/** Texto pronto para compartilhar no WhatsApp (usado pelo botão da tela de sucesso). */
export function montarTextoCompartilhamento(info: ComprovanteInfo, linkPublico?: string): string {
  const plano = planoDoComprovante(info);
  const sorteio = info.tipo === 'SORTEIO';
  const linhas = [
    sorteio
      ? `✅ Inscrição no sorteio da Colônia de Férias ${tenant.sigla} confirmada!`
      : `✅ Reserva confirmada na Colônia de Férias ${tenant.sigla}!`,
    '',
    `📌 ${info.campanha} — Lote ${info.loteNumero}`,
    `🟢 Check-in: ${plano.checkin.texto}`,
    `🔴 Check-out: ${plano.checkout.texto}`,
  ];
  const a = plano.acomodacao;
  if (a) {
    const itens = a.itens.length ? ` — ${a.itens.join(', ')}` : '';
    linhas.push(`${sorteio ? '🎟️' : '🛏️'} ${a.titulo}${sorteio ? '' : itens}`);
    const camas = [a.camas && `Camas: ${a.camas}`, a.lotacao].filter(Boolean).join(' · ');
    if (camas) linhas.push(camas);
    if (a.detalhe) linhas.push(a.detalhe);
  }
  if (plano.local) linhas.push(`📍 ${[plano.local.nome, plano.local.cidade].filter(Boolean).join(' — ')}`);
  if (plano.local?.mapaUrl) linhas.push(`🗺️ ${plano.local.mapaUrl}`);
  linhas.push(`🔖 Protocolo: ${plano.protocolo}`);
  if (linkPublico) linhas.push('', linkPublico);
  return linhas.join('\n');
}

/**
 * Gera e baixa o comprovante em PDF (A4). jsPDF é carregado só no clique
 * (não é avaliado no SSR). Desenha o PLANO — o mesmo que a prévia mostra.
 */
export async function gerarComprovantePdf(info: ComprovanteInfo): Promise<void> {
  const plano = planoDoComprovante(info);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = MARGEM;
  const W = pageW - M * 2;
  const ESCURO: [number, number, number] = [30, 35, 40];
  // O que a diretoria escreve (nomes, o que tem, avisos, respostas) passa
  // pelo filtro da fonte do PDF: um emoji embaralharia a linha inteira, calado.
  const t = (s: string) => paraAFontePadrao(s);

  let y = await desenharCabecalho(doc, plano.titulo);

  if (plano.exemplo) {
    doc.setTextColor(236, 238, 240);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(90);
    doc.text('EXEMPLO', pageW / 2, pageH / 2 + 20, { align: 'center', angle: 35 });
  }

  /** Página nova quando não cabe (respostas e avisos longos). */
  const caber = (h: number) => {
    if (y + h <= pageH - 16) return;
    doc.addPage();
    y = 20;
  };

  // ---- Status + protocolo ----
  doc.setTextColor(...VERDE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(t(plano.status), M, y + 2);
  doc.setFontSize(11);
  doc.setTextColor(...ESCURO);
  doc.text(`Protocolo ${plano.protocolo}`, pageW - M, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...CINZA);
  doc.text(`Emitido em ${plano.emitidoEm}`, pageW - M, y + 5, { align: 'right' });
  y += 11;

  // ---- O resumo: lote, check-in → check-out e a acomodação ----
  {
    const a = plano.acomodacao;
    const linhasA: string[] = [];
    const sub = a ? linhaDaAcomodacao(a) : null;
    doc.setFontSize(9.5);
    if (sub) linhasA.push(...(doc.splitTextToSize(t(sub), W - 12) as string[]));
    const camas = a ? [a.camas && `Camas: ${a.camas}`, a.lotacao].filter(Boolean).join(' · ') : '';
    if (camas) linhasA.push(...(doc.splitTextToSize(t(camas), W - 12) as string[]));
    const detalhe = a?.detalhe ? (doc.splitTextToSize(t(a.detalhe), W - 12) as string[]) : [];
    const hAcomodacao = a ? 9 + linhasA.length * 4.6 + detalhe.length * 4.6 + 3 : 0;
    const h = 8 + 34 + hAcomodacao;
    caber(h);
    doc.setFillColor(241, 248, 233);
    doc.setDrawColor(...VERDE);
    doc.setLineWidth(0.4);
    doc.roundedRect(M, y, W, h, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...VERDE);
    doc.text(t(`${plano.lote.toUpperCase()}  ·  ${plano.campanha}`), M + 6, y + 7);

    const col = (x: number, rotulo: string, p: PlanoDoComprovante['checkin']) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...CINZA);
      doc.text(rotulo, x, y + 15, { align: 'center' });
      doc.setFontSize(26);
      doc.setTextColor(...ESCURO);
      doc.text(p.dia, x, y + 26, { align: 'center' });
      doc.setFontSize(10);
      doc.setTextColor(...VERDE);
      doc.text(t(p.mes.toUpperCase()), x, y + 31.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...ESCURO);
      doc.text(t(`${p.diaSemana} · ${p.hora}`), x, y + 37, { align: 'center' });
    };
    col(M + W * 0.22, 'CHECK-IN', plano.checkin);
    col(M + W * 0.78, 'CHECK-OUT', plano.checkout);
    doc.setDrawColor(...CINZA);
    doc.setLineWidth(0.3);
    const meio = M + W / 2;
    doc.line(meio - 14, y + 24, meio + 14, y + 24);
    doc.line(meio + 14, y + 24, meio + 11, y + 22.5);
    doc.line(meio + 14, y + 24, meio + 11, y + 25.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...CINZA);
    doc.text(plano.noites.toUpperCase(), meio, y + 30, { align: 'center' });

    if (a) {
      let ay = y + 42;
      doc.setDrawColor(200, 220, 190);
      doc.setLineWidth(0.2);
      doc.line(M + 6, ay, M + W - 6, ay);
      ay += 6.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...ESCURO);
      doc.text(t(a.titulo), M + 6, ay);
      ay += 5.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...CINZA);
      linhasA.forEach((l) => { doc.text(l, M + 6, ay); ay += 4.6; });
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(...ESCURO);
      detalhe.forEach((l) => { doc.text(l, M + 6, ay); ay += 4.6; });
    }
    y += h + 8;
  }

  const secao = (titulo: string) => {
    caber(14);
    doc.setTextColor(...VERDE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(titulo, M, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
  };
  /** Rótulo cinza + valor que quebra dentro da coluna do valor. */
  const linha = (rotulo: string, valor: string, largRotulo = 42) => {
    const partes = doc.splitTextToSize(t(valor), W - largRotulo) as string[];
    caber(partes.length * 5.5);
    doc.setTextColor(...CINZA);
    doc.text(t(rotulo), M, y);
    doc.setTextColor(...ESCURO);
    partes.forEach((l) => { doc.text(l, M + largRotulo, y); y += 5.5; });
  };

  // ---- Titular ----
  secao('Titular');
  plano.titular.forEach((l) => linha(`${l.rotulo}:`, l.valor));
  y += 3;

  // ---- Onde ----
  if (plano.local) {
    secao('Onde fica');
    linha('Local:', [plano.local.nome, plano.local.cidade].filter(Boolean).join(' — '));
    if (plano.local.mapaUrl) {
      caber(6);
      doc.setTextColor(...CINZA);
      doc.text('Mapa:', M, y);
      doc.setTextColor(...VERDE);
      doc.textWithLink('Abrir no mapa', M + 42, y, { url: plano.local.mapaUrl });
      y += 5.5;
    }
    y += 3;
  }

  // ---- Respostas ----
  if (plano.respostas.length) {
    secao('Suas respostas');
    doc.setFontSize(9.5);
    plano.respostas.forEach((r) => {
      const p = doc.splitTextToSize(t(r.pergunta), W) as string[];
      const v = doc.splitTextToSize(t(r.resposta), W - 4) as string[];
      caber((p.length + v.length) * 4.8 + 2);
      doc.setTextColor(...CINZA);
      p.forEach((l) => { doc.text(l, M, y); y += 4.8; });
      doc.setTextColor(...ESCURO);
      doc.setFont('helvetica', 'bold');
      v.forEach((l) => { doc.text(l, M + 4, y); y += 4.8; });
      doc.setFont('helvetica', 'normal');
      y += 1.5;
    });
    y += 2;
  }

  // ---- Bom saber ----
  if (plano.avisos.length) {
    secao('Bom saber antes de ir');
    doc.setFontSize(9.5);
    doc.setTextColor(...ESCURO);
    plano.avisos.forEach((av) => {
      const l = doc.splitTextToSize(t(av), W - 6) as string[];
      caber(l.length * 4.8 + 1);
      doc.setFillColor(...VERDE);
      doc.circle(M + 1.2, y - 1.2, 0.8, 'F');
      l.forEach((x) => { doc.text(x, M + 5, y); y += 4.8; });
      y += 1;
    });
    y += 3;
  }

  // ---- Apresentar na chegada ----
  {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const linhas = doc.splitTextToSize(plano.avisoApresentar, W - 10) as string[];
    const h = linhas.length * 4.6 + 8;
    caber(h);
    doc.setFillColor(241, 248, 233);
    doc.setDrawColor(...VERDE);
    doc.setLineWidth(0.4);
    doc.roundedRect(M, y, W, h, 2, 2, 'FD');
    doc.setTextColor(...VERDE);
    let ny = y + 6;
    linhas.forEach((l) => { doc.text(l, M + 5, ny); ny += 4.6; });
    y += h + 6;
  }

  // ---- Prazo + aviso legal ----
  {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const prazo = plano.prazo ? (doc.splitTextToSize(plano.prazo, W - 10) as string[]) : [];
    const legal = doc.splitTextToSize(plano.avisoLegal, W - 10) as string[];
    const h = 12 + (prazo.length ? prazo.length * 4.4 + 2 : 0) + legal.length * 4.4;
    caber(h);
    doc.setFillColor(...AMBAR_BG);
    doc.setDrawColor(...AMBAR_BORDA);
    doc.setLineWidth(0.5);
    doc.roundedRect(M, y, W, h, 2, 2, 'FD');
    doc.setTextColor(...AMBAR_TXT);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('AVISO IMPORTANTE', M + 5, y + 7);
    let ay = y + 12;
    doc.setFontSize(8.5);
    prazo.forEach((l) => { doc.text(l, M + 5, ay); ay += 4.4; });
    if (prazo.length) ay += 2;
    doc.setFont('helvetica', 'normal');
    legal.forEach((l) => { doc.text(l, M + 5, ay); ay += 4.4; });
    y += h + 8;
  }

  // ---- Rodapé: secretaria ----
  caber(28);
  doc.setDrawColor(220, 224, 228);
  doc.setLineWidth(0.2);
  doc.line(M, y, pageW - M, y);
  y += 6;
  doc.setTextColor(...CINZA);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(plano.secretaria.titulo, M, y);
  y += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  plano.secretaria.linhas.forEach((tx) => {
    (doc.splitTextToSize(tx, W) as string[]).forEach((l) => { doc.text(l, M, y); y += 4.4; });
  });
  doc.setFontSize(7);
  doc.text(`Identificador completo: ${plano.protocoloCompleto}`, M, Math.max(y + 3, pageH - 8));

  doc.save(`comprovante-colonia-lote-${info.loteNumero}${plano.exemplo ? '-exemplo' : ''}.pdf`);
}

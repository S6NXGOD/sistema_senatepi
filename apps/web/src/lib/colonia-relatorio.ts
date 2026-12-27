import {
  FORMACAO_LABEL, acomodacaoDoOcupante, formatarDataHoraLote, mascaraCpf,
  type ApresentacaoTemporada, type LotePainel, type Ocupante, type QuartoPainel,
} from './colonia';
import { guardadosLivres } from './colonia-guardados';
import { acomodacaoDe, type DescricaoDaUnidade } from './colonia-temporada';
import {
  VERDE, CINZA, MARGEM, carregarLogo, desenharCabecalhoSync, desenharRodapeGeracao,
} from './pdf-institucional';
import { paraAFontePadrao } from './pdf-graficos';

const slug = (s: string) => s.replace(/\s+/g, '-').replace(/[^\w-]/g, '').toLowerCase();

function origemLabel(o: Ocupante): string {
  return o.alocacaoManual ? 'Manual' : o.origem === 'SORTEIO' ? 'Sorteio' : 'Direta';
}
type TemporadaDoRelatorio = Pick<ApresentacaoTemporada, 'unidadeNome' | 'estrutura'> | null | undefined;
type LoteDoRelatorio = Pick<LotePainel, 'ocupacao'> & { quartos: readonly QuartoPainel[] };

/**
 * "Chalé 3 · Ar-condicionado, TV" — o nome e o que tem (julho: "Quarto 6 ·
 * Ventilador"). Dois itens bastam para a recepção saber qual é qual.
 */
export function quartoLabel(o: Ocupante, temporada: TemporadaDoRelatorio): string {
  return comOQueTem(acomodacaoDoOcupante(o, temporada));
}

function comOQueTem(d: DescricaoDaUnidade): string {
  return d.comodidades.length ? `${d.nome} · ${d.comodidades.slice(0, 2).join(', ')}` : d.nome;
}

interface OpcoesRelatorio {
  titulo: string;
  subtitulo: string;
  totalLabel: string;
  head: string[];
  body: any[];
  arquivo: string;
}

/** Monta um relatório A4 paisagem: logo em todas as páginas + tabela + rodapé de geração. */
async function construir(opts: OpcoesRelatorio): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const logo = await carregarLogo('branco');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const pageW = doc.internal.pageSize.getWidth();
  const colPresenca = opts.head.length - 1;

  autoTable(doc, {
    startY: 52,
    margin: { top: 40, left: MARGEM, right: MARGEM, bottom: 18 },
    head: [opts.head],
    // Nomes e o que tem são escritos pela diretoria: o que a fonte do PDF não
    // desenha (seta, emoji) embaralharia a célula inteira.
    body: opts.body.length
      ? opts.body.map((linha: any[]) => linha.map((c) => (typeof c === 'string' ? paraAFontePadrao(c) : c)))
      : [[{ content: 'Nenhum hóspede registrado.', colSpan: opts.head.length, styles: { halign: 'center', textColor: CINZA } }]],
    theme: 'grid',
    headStyles: { fillColor: VERDE, textColor: 255, fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 35, 40], cellPadding: 1.6 },
    alternateRowStyles: { fillColor: [246, 248, 250] },
    columnStyles: { [String(colPresenca)]: { cellWidth: 24 } }, // coluna "Presença" (marcação manual)
    // Cabeçalho institucional (logo) redesenhado em CADA página.
    didDrawPage: () => { desenharCabecalhoSync(doc, opts.titulo, logo); },
  });

  // Resumo na página 1, abaixo da faixa do cabeçalho.
  doc.setPage(1);
  doc.setTextColor(...CINZA);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(paraAFontePadrao(opts.subtitulo), MARGEM, 44, { maxWidth: pageW - MARGEM * 2 - 60 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(opts.totalLabel, pageW - MARGEM, 44, { align: 'right' });

  desenharRodapeGeracao(doc);
  doc.save(opts.arquivo);
}

/** Relatório completo: todos os hóspedes de todos os lotes da campanha. */
export async function gerarRelatorioCompletoPdf(campanha: string, lotes: LotePainel[], temporada?: TemporadaDoRelatorio): Promise<void> {
  await construir({
    titulo: 'Relatório de Hóspedes',
    subtitulo: campanha,
    totalLabel: `Total de hóspedes: ${lotes.reduce((n, l) => n + l.ocupacao.length, 0)}`,
    head: ['Lote', 'Acomodação', 'Nome', 'CPF', 'COREN', 'Profissão', 'Telefone', 'Origem', 'Presença'],
    body: linhasDaTemporada(lotes, temporada),
    arquivo: `relatorio-colonia-${slug(campanha)}.pdf`,
  });
}

/** "Colônia de Julho 2026 — Lote 2 · Check-in … · Check-out …" — só com letras que a fonte do PDF desenha. */
export function subtituloDoLote(campanha: string, lote: Pick<LotePainel, 'lote'>): string {
  // Sem "→": a fonte do PDF não tem a seta, e a linha inteira saía embaralhada.
  return `${campanha} — Lote ${lote.lote.numero} · Check-in ${formatarDataHoraLote(lote.lote.dataInicio)} · Check-out ${formatarDataHoraLote(lote.lote.dataFim)}`;
}

/**
 * As linhas da lista de conferência, na ordem dos quartos (e não da reserva):
 * os hóspedes e o quarto GUARDADO para a diretoria (26/12/2026). Sem a linha, a
 * recepção o veria como vago e o daria a outra pessoa. Para quem é não vai: o
 * papel circula, e a observação é só do painel.
 */
export function linhasDoLote(lote: LoteDoRelatorio, temporada?: TemporadaDoRelatorio): string[][] {
  const hospedes = lote.ocupacao.map((o) => ({
    numero: o.quartoNumero,
    linha: [
      quartoLabel(o, temporada), o.nomeCompleto, mascaraCpf(o.cpf), o.coren ?? '—', FORMACAO_LABEL[o.formacao], o.telefone, origemLabel(o), '',
    ],
  }));
  const guardados = guardadosLivres(lote.quartos).map((q) => ({
    numero: q.numero,
    linha: [comOQueTem(acomodacaoDe(q, temporada)), 'Guardado para a diretoria', '—', '—', '—', '—', '—', ''],
  }));
  return [...hospedes, ...guardados].sort((a, b) => a.numero - b.numero).map((x) => x.linha);
}

/** O relatório completo é a mesma lista, lote a lote, com o número do lote na frente. */
export function linhasDaTemporada(lotes: readonly (LoteDoRelatorio & Pick<LotePainel, 'lote'>)[], temporada?: TemporadaDoRelatorio): string[][] {
  return lotes.flatMap((l) => linhasDoLote(l, temporada).map((linha) => [String(l.lote.numero), ...linha]));
}

/** Relatório de um lote específico (ideal para a conferência física no check-in). */
export async function gerarRelatorioLotePdf(campanha: string, lote: LotePainel, temporada?: TemporadaDoRelatorio): Promise<void> {
  const body = linhasDoLote(lote, temporada);
  await construir({
    titulo: `Relatório do Lote ${lote.lote.numero}`,
    subtitulo: subtituloDoLote(campanha, lote),
    totalLabel: `Hóspedes no lote: ${lote.ocupacao.length}`,
    head: ['Acomodação', 'Nome', 'CPF', 'COREN', 'Profissão', 'Telefone', 'Origem', 'Presença'],
    body,
    arquivo: `relatorio-colonia-lote-${lote.lote.numero}.pdf`,
  });
}

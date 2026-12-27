import type { ListaParaImprimir } from './formularios-respostas';
import { quandoDoFormulario } from './formularios-quando';
import { CINZA, MARGEM, VERDE, carregarLogo, desenharCabecalhoSync, desenharRodapeGeracao } from './pdf-institucional';
import { paraAFontePadrao } from './pdf-graficos';

/** Mais colunas que isto não se leem num A4 em pé. */
const COLUNAS_EM_PE = 3;

/** A lista da porta (ou da entrega), com o quadrinho para marcar à caneta. */
export async function baixarListaPdf(
  f: { titulo: string; slug: string; inicio: string | null; fim: string | null; localNome: string | null },
  lista: ListaParaImprimir,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const logo = await carregarLogo('branco');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: lista.colunas.length > COLUNAS_EM_PE ? 'landscape' : 'portrait' });
  const largura = doc.internal.pageSize.getWidth();
  const quando = quandoDoFormulario(f.inicio, f.fim);
  const ultima = lista.colunas.length + 1;
  // O texto é da equipe e de quem respondeu: emoji fora da fonte do PDF embaralharia a célula.
  const limpo = (t: string) => paraAFontePadrao(t);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  const titulo = doc.splitTextToSize(limpo(f.titulo), largura - MARGEM * 2) as string[];
  const detalhe = [quando?.data, quando?.hora, f.localNome].filter((x): x is string => !!x).map(limpo).join(' · ');
  const alto = 40 + titulo.length * 5.2 + (detalhe ? 5 : 0);

  autoTable(doc, {
    startY: alto + 5,
    margin: { top: 38, left: MARGEM, right: MARGEM, bottom: 18 },
    head: [['Nº', ...lista.colunas.map(limpo), lista.conferencia]],
    body: lista.linhas.length
      ? lista.linhas.map((l, i) => [
        String(i + 1),
        l.junto ? { content: `+ ${limpo(l.celulas[0])} (acompanhante)`, styles: { fontStyle: 'italic' as const, cellPadding: { top: 2, bottom: 2, right: 2, left: 6 } } } : limpo(l.celulas[0]),
        ...l.celulas.slice(1).map(limpo),
        '',
      ])
      : [[{ content: 'Ninguém na lista ainda.', colSpan: ultima + 1, styles: { halign: 'center' as const, textColor: CINZA } }]],
    theme: 'grid',
    headStyles: { fillColor: VERDE, textColor: 255, fontStyle: 'bold', fontSize: 9 },
    bodyStyles: { fontSize: 9.5, textColor: [30, 35, 40], cellPadding: 2 },
    alternateRowStyles: { fillColor: [246, 248, 250] },
    columnStyles: { 0: { cellWidth: 11, halign: 'right' }, [String(ultima)]: { cellWidth: 24 } },
    didDrawPage: () => { desenharCabecalhoSync(doc, lista.conferencia === 'Presença' ? 'Lista de presença' : 'Lista de respostas', logo); },
  });

  doc.setPage(1);
  doc.setTextColor(30, 35, 40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(titulo, MARGEM, 40);
  doc.setTextColor(...CINZA);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  if (detalhe) doc.text(detalhe, MARGEM, 40 + titulo.length * 5.2);
  doc.text(`${lista.linhas.length} ${lista.linhas.length === 1 ? 'pessoa' : 'pessoas'}`, MARGEM, alto + 1);

  desenharRodapeGeracao(doc);
  doc.save(`lista-${f.slug}.pdf`);
}

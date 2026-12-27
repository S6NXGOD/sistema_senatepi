/**
 * TEXTO COM *NEGRITO*, _ITÁLICO_ E LINKS — a mesma escrita do WhatsApp, que é a
 * que a equipe já usa.
 *
 * Devolve PEDAÇOS, e não HTML: quem desenha é o React, que escapa tudo. O texto
 * vem do banco e aparece numa página pública.
 *
 * Sem "lookbehind" nas expressões: no Safari de antes do iOS 16.4 ele é erro de
 * sintaxe, e a página inteira deixaria de abrir.
 */

export interface PedacoDeTexto {
  texto: string;
  negrito?: boolean;
  italico?: boolean;
  /** Endereço completo, só http(s). */
  link?: string;
}

const MARCAS = { '*': 'negrito', _: 'italico' } as const;

const ehPalavra = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
const ehEspaco = (c: string | undefined) => !c || /\s/.test(c);

/** Onde a marca aberta em `i` fecha — na mesma linha, encostada na palavra. */
function fechamento(texto: string, i: number): number {
  const marca = texto[i];
  if (ehPalavra(texto[i - 1]) || ehEspaco(texto[i + 1]) || texto[i + 1] === marca) return -1;
  for (let j = i + 2; j < texto.length && texto[j] !== '\n'; j++) {
    if (texto[j] === marca && !ehEspaco(texto[j - 1]) && !ehPalavra(texto[j + 1])) return j;
  }
  return -1;
}

function linkEm(texto: string, i: number): string | null {
  if (ehPalavra(texto[i - 1])) return null;
  const m = /^(?:https?:\/\/|www\.)[^\s<>"]+/i.exec(texto.slice(i, i + 600));
  // A pontuação do fim é da frase, não do endereço: "veja em https://x.com/a."
  const endereco = m?.[0].replace(/[.,;:!?)\]}'*_]+$/, '');
  return endereco && endereco.replace(/^(?:https?:\/\/|www\.)/i, '').includes('.') ? endereco : null;
}

export function pedacosDoTexto(texto: string, estilo: Omit<PedacoDeTexto, 'texto' | 'link'> = {}): PedacoDeTexto[] {
  const saida: PedacoDeTexto[] = [];
  let solto = '';
  const soltar = () => {
    if (solto) saida.push({ ...estilo, texto: solto });
    solto = '';
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '*' || c === '_') {
      const f = fechamento(texto, i);
      if (f > 0) {
        soltar();
        saida.push(...pedacosDoTexto(texto.slice(i + 1, f), { ...estilo, [MARCAS[c]]: true }));
        i = f;
        continue;
      }
    }
    const link = c === 'h' || c === 'H' || c === 'w' || c === 'W' ? linkEm(texto, i) : null;
    if (link) {
      soltar();
      saida.push({ ...estilo, texto: link, link: /^www\./i.test(link) ? `https://${link}` : link });
      i += link.length - 1;
      continue;
    }
    solto += c;
  }
  soltar();
  return saida;
}

/** O texto sem as marcas — para o cartão do WhatsApp, a planilha, o PDF. */
export function textoSemMarcas(texto: string | null | undefined): string {
  return pedacosDoTexto(texto ?? '').map((p) => p.texto).join('');
}

/**
 * O botão "N" do editor: marca o que está selecionado — ou desmarca, se já
 * estava. Linha por linha, porque a marca só vale dentro de uma; sem seleção,
 * abre o par e deixa o cursor no meio. Devolve o texto e a nova seleção.
 */
export function marcarTexto(texto: string, inicio: number, fim: number, marca: '*' | '_'): { texto: string; inicio: number; fim: number } {
  if (inicio === fim) {
    return { texto: texto.slice(0, inicio) + marca + marca + texto.slice(inicio), inicio: inicio + 1, fim: inicio + 1 };
  }
  const linhas = texto.slice(inicio, fim).split('\n').map((l) => /^(\s*)([\s\S]*?)(\s*)$/.exec(l)!.slice(1, 4));
  const marcada = (miolo: string) => miolo.length > 2 && miolo.startsWith(marca) && miolo.endsWith(marca);
  const cheias = linhas.filter(([, miolo]) => miolo);
  const tirar = cheias.length > 0 && cheias.every(([, miolo]) => marcada(miolo));
  const novo = linhas
    .map(([antes, miolo, depois]) => antes + (!miolo ? '' : tirar ? miolo.slice(1, -1) : marcada(miolo) ? miolo : marca + miolo + marca) + depois)
    .join('\n');
  return { texto: texto.slice(0, inicio) + novo + texto.slice(fim), inicio, fim: inicio + novo.length };
}

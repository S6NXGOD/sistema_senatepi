import type { ImagemDoFormulario, PaginaDoFormulario } from './formularios';
import { quandoDoFormulario } from './formularios-quando';
import { hashCurto } from './hash-curto';
import { textoSemMarcas } from './texto-rico';

/**
 * O CARTÃO DO LINK DE UM FORMULÁRIO NO WHATSAPP — o título, a linha cinza e a
 * imagem saem todos daqui.
 *
 * Só entra o que não envelhece: o WhatsApp guarda a prévia dentro da mensagem.
 * "Restam 12 vagas" ou "aberto" estariam errados no dia seguinte, no grupo, para
 * sempre.
 */

export interface CartaoDoFormulario {
  /** O título da página e do cartão: "Festa … · SENATEPI". */
  titulo: string;
  /** O que a imagem escreve. */
  nome: string;
  quando: string | null;
  hora: string | null;
  onde: string | null;
  descricao: string;
  alt: string;
  arte: ImagemDoFormulario | null;
  cor: string | null;
  /** Muda com o conteúdo: é o que faz o WhatsApp buscar a imagem nova. */
  versao: string;
}

/** A fonte da imagem não tem emoji: sem isto sairia um quadrado no lugar. */
export function semEmoji(texto: string): string {
  return texto
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0e\ufe0f\u20e3]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function encurtar(texto: string, max: number): string {
  const letras = Array.from(texto);
  if (letras.length <= max) return texto;
  const corte = letras.slice(0, max - 1).join('');
  // Em palavra inteira, a não ser que a palavra seja o texto todo.
  const espaco = /\s/.test(letras[max - 1]) ? -1 : corte.lastIndexOf(' ');
  return `${(espaco > max / 2 ? corte.slice(0, espaco) : corte).replace(/[\s,;:.–-]+$/, '')}…`;
}

export function cartaoDoFormulario(p: PaginaDoFormulario | null, sindicato: { sigla: string; descricao: string }): CartaoDoFormulario {
  if (!p) {
    const descricao = `Formulário do ${sindicato.descricao}.`;
    return { titulo: `Formulário · ${sindicato.sigla}`, nome: 'Formulário', quando: null, hora: null, onde: null, descricao, alt: descricao, arte: null, cor: null, versao: hashCurto(descricao) };
  }
  const temSigla = p.titulo.toLocaleLowerCase('pt-BR').includes(sindicato.sigla.toLocaleLowerCase('pt-BR'));
  const quando = quandoDoFormulario(p.inicio, p.fim);
  const evento = [[quando?.data, quando?.hora].filter(Boolean).join(' · '), p.localNome].filter(Boolean).join(' — ');
  const apresentacao = encurtar(textoSemMarcas(p.descricao).replace(/\s+/g, ' ').trim(), 160);
  const cartao = {
    titulo: temSigla ? p.titulo : `${p.titulo} · ${sindicato.sigla}`,
    nome: encurtar(semEmoji(p.titulo) || 'Formulário', 110),
    quando: quando?.data ?? null,
    hora: quando?.hora ?? null,
    onde: p.localNome ? encurtar(semEmoji(p.localNome), 60) || null : null,
    descricao: evento || apresentacao || 'Abra o link para responder.',
    alt: [p.titulo, quando?.data, p.localNome].filter(Boolean).join(' — '),
    cor: p.cor,
  };
  // A assinatura do endereço da arte muda a cada visita: fica de fora da versão.
  return { ...cartao, arte: p.arte, versao: hashCurto(JSON.stringify([cartao, p.arte?.url.split('?')[0] ?? null])) };
}

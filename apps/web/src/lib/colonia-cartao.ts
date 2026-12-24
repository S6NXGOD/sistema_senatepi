import { FUSO_COLONIA } from './colonia-temporada';
import type { Disponibilidade } from './colonia';

/**
 * O CARTÃO DO LINK DA COLÔNIA — o que aparece quando o link é colado no
 * WhatsApp (24/12/2026: "esse preview não tá bom pra ser compartilhado").
 *
 * Antes, a página pública herdava o título do sistema ("SENATEPI — Gestão
 * Sindical") e, sem imagem própria, o WhatsApp punha o ÍCONE redondo no lugar.
 * Quem recebia o link não via onde, quando nem como se reserva.
 *
 * Esta função é a regra ÚNICA: o título e a descrição (metadados da página) e
 * a imagem do cartão leem daqui. Texto de um lado e imagem do outro, cada um
 * com a sua conta, desencontram na primeira mudança.
 *
 * Só entra o que NÃO envelhece: o WhatsApp guarda a prévia dentro da mensagem
 * enviada. "12 vagas livres" estaria errado no dia seguinte, num grupo, para
 * sempre — por isso não há contagem de vagas aqui.
 */

export type TomDoSelo = 'aberto' | 'sorteio' | 'neutro';

export interface SeloDoCartao {
  texto: string;
  tom: TomDoSelo;
}

export interface ResumoDoLink {
  /** Título da página e do cartão no WhatsApp: "Colônia de Janeiro 2027 · SENATEPI". */
  titulo: string;
  /** O nome em destaque na imagem: "Colônia de Janeiro 2027". */
  nome: string;
  /** "Luís Correia · PI". */
  lugar: string | null;
  /** "22 de janeiro a 1º de fevereiro". */
  periodo: string | null;
  /** O primeiro "destaque" do lugar, curto o bastante para caber num selo. */
  destaque: string | null;
  selos: SeloDoCartao[];
  /** A linha cinza do WhatsApp, embaixo do título. */
  descricao: string;
  /** Texto alternativo da imagem. */
  alt: string;
  fotoUrl: string | null;
  /**
   * Muda quando muda o que o cartão mostra — vai na URL da imagem para quem
   * guarda a imagem antiga (o WhatsApp, o navegador) buscar a nova. A
   * assinatura da foto (?exp=&sig=, renovada a cada visita) fica de fora: se
   * entrasse, a versão mudaria a cada pedido e nenhum cache serviria.
   */
  versao: string;
}

export interface SindicatoDoCartao {
  sigla: string;
  descricao: string;
}

/**
 * Cabe no selo da imagem, na mesma linha do logo, sem encostar nele: o logo
 * horizontal ocupa ~390 px dos 1072 úteis, e 40 caracteres a 24 px dão ~590.
 */
export const DESTAQUE_MAX = 40;

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Dia, mês e ano no fuso da colônia — o contêiner roda em UTC. */
function partes(iso: string): { dia: number; mes: number; ano: number } {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: FUSO_COLONIA, day: 'numeric', month: 'numeric', year: 'numeric',
  }).formatToParts(new Date(iso));
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { dia: n('day'), mes: n('month') - 1, ano: n('year') };
}

/** "1º" no primeiro dia do mês, como se escreve em português. */
const diaPorExtenso = (dia: number) => (dia === 1 ? '1º' : String(dia));

/**
 * Do primeiro check-in ao último check-out, por extenso: "10 a 20 de julho",
 * "22 de janeiro a 1º de fevereiro", "28 de dezembro de 2026 a 3 de janeiro de
 * 2027" (o ano só aparece quando muda — o nome da temporada já o diz).
 */
export function periodoPorExtenso(inicioIso: string, fimIso: string): string {
  const a = partes(inicioIso);
  const b = partes(fimIso);
  if (a.ano !== b.ano)
    return `${diaPorExtenso(a.dia)} de ${MESES[a.mes]} de ${a.ano} a ${diaPorExtenso(b.dia)} de ${MESES[b.mes]} de ${b.ano}`;
  if (a.mes !== b.mes) return `${diaPorExtenso(a.dia)} de ${MESES[a.mes]} a ${diaPorExtenso(b.dia)} de ${MESES[b.mes]}`;
  if (a.dia === b.dia) return `${diaPorExtenso(a.dia)} de ${MESES[a.mes]}`;
  return `${diaPorExtenso(a.dia)} a ${diaPorExtenso(b.dia)} de ${MESES[a.mes]}`;
}

/** "1", "1 e 4", "1, 4 e 5". */
function emSerie(nums: readonly number[]): string {
  if (nums.length <= 1) return nums.join('');
  return `${nums.slice(0, -1).join(', ')} e ${nums[nums.length - 1]}`;
}

const lotes = (nums: readonly number[]) => `${nums.length === 1 ? 'lote' : 'lotes'} ${emSerie(nums)}`;

/** Hash curto e estável (FNV-1a de 32 bits) — só para versionar a URL. */
function hashCurto(texto: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** A foto sem a assinatura (?exp=&sig=), que muda a cada visita. */
const fotoSemAssinatura = (url: string | null) => (url ? url.split('?')[0] : null);

/**
 * O cartão do link. `vitrine` nula = a API não mostrou a temporada (link
 * fechado, endereço errado ou API fora do ar): sai um cartão genérico da
 * colônia, que não promete nada que possa estar errado.
 */
export function resumoDoLink(vitrine: Disponibilidade | null | undefined, sindicato: SindicatoDoCartao): ResumoDoLink {
  if (!vitrine?.temporada) {
    const nome = 'Colônia de Férias';
    const titulo = `${nome} · ${sindicato.sigla}`;
    const descricao = `Reservas e sorteios da colônia de férias do ${sindicato.descricao}.`;
    return {
      titulo, nome, lugar: null, periodo: null, destaque: null, selos: [], descricao,
      alt: `${nome} do ${sindicato.descricao}`, fotoUrl: null,
      versao: hashCurto(JSON.stringify([titulo, descricao])),
    };
  }

  const t = vitrine.temporada;
  const nome = t.nome.trim();
  const titulo = nome.toLocaleLowerCase('pt-BR').includes(sindicato.sigla.toLocaleLowerCase('pt-BR'))
    ? nome
    : `${nome} · ${sindicato.sigla}`;
  const lugar = t.local?.cidade?.trim() || t.local?.nome?.trim() || null;

  const ls = [...vitrine.lotes].sort((x, y) => x.lote.numero - y.lote.numero);
  const periodo = ls.length
    ? periodoPorExtenso(
      ls.reduce((m, l) => (l.lote.dataInicio < m ? l.lote.dataInicio : m), ls[0].lote.dataInicio),
      ls.reduce((m, l) => (l.lote.dataFim > m ? l.lote.dataFim : m), ls[0].lote.dataFim),
    )
    : null;

  const primeiro = t.local?.destaques?.find((d) => d.trim())?.trim().replace(/\.$/, '') ?? null;
  const destaque = primeiro && primeiro.length <= DESTAQUE_MAX ? primeiro : null;

  // Lote só de sorteio (24/12/2026): o filiado precisa saber, antes de abrir
  // o link, que naquele lote não adianta correr — concorre quem se inscrever.
  const deSorteio = ls.filter((l) => l.lote.sorteio).map((l) => l.lote.numero);
  const diretos = ls.filter((l) => !l.lote.sorteio).map((l) => l.lote.numero);
  const todosDeSorteio = ls.length > 0 && diretos.length === 0;
  const esgotou = ls.length > 0 && ls.every((l) => l.esgotado);

  // Só de sorteio ninguém "reserva": inscreve-se.
  const selos: SeloDoCartao[] = [
    esgotou
      ? { texto: 'Vagas preenchidas', tom: 'neutro' }
      : { texto: todosDeSorteio ? 'Inscrições abertas' : 'Reservas abertas', tom: 'aberto' },
  ];
  if (todosDeSorteio) selos.push({ texto: 'Vagas por sorteio', tom: 'sorteio' });
  else if (deSorteio.length)
    selos.push({ texto: `Sorteio ${deSorteio.length === 1 ? 'no' : 'nos'} ${lotes(deSorteio)}`, tom: 'sorteio' });

  const quando = [periodo && `De ${periodo}`, lugar && `em ${lugar}`].filter(Boolean).join(', ');
  const como = todosDeSorteio
    ? 'Todas as vagas são por sorteio: inscreva-se pelo link.'
    : deSorteio.length
      ? `${lotes(diretos).replace(/^l/, 'L')} com reserva direta; ${lotes(deSorteio)} por sorteio.`
      : 'Reserve pelo link.';
  const descricao = [quando && `${quando}.`, como].filter(Boolean).join(' ');

  const fotoUrl = t.local?.fotoUrl ?? null;
  return {
    titulo, nome, lugar, periodo, destaque, selos, descricao,
    alt: [nome, lugar, periodo].filter(Boolean).join(' — '),
    fotoUrl,
    versao: hashCurto(JSON.stringify([titulo, nome, lugar, periodo, destaque, selos, descricao, fotoSemAssinatura(fotoUrl)])),
  };
}

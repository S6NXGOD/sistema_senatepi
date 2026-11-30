import { diasDeAtraso } from './agenda';
import {
  DIAS_PARA_A_TRIAGEM_PARADA, diaBR, estadoDoTempoNaListagem, filaDe, rotuloDoDia, tempoDoAtendimento,
  type AtendimentoLista,
} from './atendimentos';
import { HREF_ATENDIMENTOS_COMIGO_COM_A_TRIAGEM } from './dashboard';
import { PENDENCIA, destinoCerto, soConhecidas, type Pendencia } from './pendencias';
import { contar } from './plural';

/**
 * O LEMBRETE SONORO DO QUE ESTÁ PARADO — 29/11/2026.
 *
 * "Queria que o sistema emitisse um sinal sonoro, tipo notificação, para
 * usuários que têm tarefas ou triagens relacionadas a ele paradas. O sinal
 * sonoro apareceria assim que ele entrar no sistema, mas só se repetiria de 10
 * em 10 minutos até que de fato ele feche a atividade. E poderia vir com uma
 * notificação de push APENAS DENTRO DO SISTEMA. O som é do sistema também,
 * nada fora dele." — o dono.
 *
 * ESTADO, NÃO EVENTO — a mesma decisão da faixa. O som não guarda "o que já
 * avisou": a cada 10 minutos ele pergunta de novo o que está parado AGORA. Se a
 * resposta é nada, ele não toca; resolveu o último item, ele para sozinho. Não
 * há botão de silenciar, a pedido: o que o cala é resolver.
 *
 * O QUE SOA — e por que só isso:
 *
 *  · ATRASADA ............ atividade sua cujo dia virou (a régua da faixa);
 *  · PRECISA_DA_EQUIPE ... atividade do caso em que você é reserva, e ninguém
 *                          está cuidando (a régua da faixa);
 *  · TRIAGEM ............. atendimento que VOCÊ registrou, com a triagem, há
 *                          `DIAS_PARA_A_TRIAGEM_PARADA` dias ou mais — o mesmo
 *                          ponto em que a lista pinta o "há N dias" de âmbar.
 *
 * A publicação sem tarefa e o ato do tribunal sem ninguém decidir continuam na
 * faixa, mas NÃO soam: não são tarefa nem triagem, que é o que foi pedido. Um
 * advogado com 14 atos esperando olho ouviria o sinal o dia inteiro por uma
 * fila que se trabalha com calma, e aprenderia a ignorar o sinal que importa.
 *
 * NENHUMA RÉGUA NOVA. As tarefas vêm de `/minhas-pendencias`, a mesma rota e a
 * mesma chave da faixa; a triagem, das mesmas funções que pintam a lista. O som
 * nunca toca por uma coisa que a tela não marca.
 */

/** De quanto em quanto tempo o aviso volta, enquanto houver algo parado. */
export const INTERVALO_DO_AVISO_MS = 10 * 60_000;

/**
 * FOLGA DO RELÓGIO. A aba confere a cada 30 s; sem folga, um carimbo de 9min59s
 * esperaria mais uma volta inteira. Cinco segundos não mudam a promessa.
 */
const FOLGA_MS = 5_000;

/** Os grupos da faixa que SOAM — os que são tarefa. */
export const PENDENCIAS_QUE_SOAM = ['ATRASADA', 'PRECISA_DA_EQUIPE'] as const;
type PendenciaQueSoa = (typeof PENDENCIAS_QUE_SOAM)[number];

export type TipoDoParado = PendenciaQueSoa | 'TRIAGEM';

export interface ItemParado {
  chave: string;
  tipo: TipoDoParado;
  /** O nome da coisa: o título da atividade, ou o filiado da triagem. */
  titulo: string;
  /** O porquê, em poucas palavras: "ficou para trás · seg, 23/11". */
  detalhe: string;
  /** O ITEM, e não a tela onde ele mora. */
  href: string;
}

export interface Parados {
  /** Os que o aviso nomeia, na ordem em que se resolve. */
  itens: ItemParado[];
  /** Quantos são DE VERDADE — a API manda até três exemplos por grupo. */
  total: number;
  porTipo: Record<TipoDoParado, number>;
}

/** Quantas linhas o aviso nomeia; o resto vira "Ver na agenda" / "Ver na triagem". */
export const MAX_NO_AVISO = 4;

/**
 * A triagem está parada? Devolve há quantos dias, e desde o quê — ou `null`.
 *
 * Só a fila da TRIAGEM: com a consulta marcada, a bola é do advogado, e a
 * consulta dele já aparece como atividade na agenda dele quando fica para trás.
 * A conta é a da lista (`tempoDoAtendimento` + `estadoDoTempoNaListagem`): a
 * consulta que ficou sem registro conta desde ela, não desde o balcão.
 */
export function triagemParada(
  a: Pick<AtendimentoLista, 'status' | 'createdAt' | 'fila' | 'encaminhamento'>,
  agora: Date,
): { dias: number; desdeAConsulta: boolean } | null {
  if (a.status !== 'PENDENTE' || filaDe(a)?.fila !== 'TRIAGEM') return null;
  const t = tempoDoAtendimento(a);
  const e = estadoDoTempoNaListagem(t, t.tipo === 'ESPERA' ? diasDeAtraso(t.desde, agora) : 0);
  if (e.tipo !== 'ESPERA' || e.dias < DIAS_PARA_A_TRIAGEM_PARADA) return null;
  return { dias: e.dias, desdeAConsulta: e.desdeA === 'CONSULTA' };
}

const diaDoItem = (quando: string | null) => (quando ? rotuloDoDia(diaBR(quando)) : null);

export function oQueEstaParado(
  pendencias: Pendencia[] | null | undefined,
  triagens: AtendimentoLista[] | null | undefined,
  agora: Date,
): Parados {
  const porTipo: Record<TipoDoParado, number> = { ATRASADA: 0, PRECISA_DA_EQUIPE: 0, TRIAGEM: 0 };
  const itens: ItemParado[] = [];

  for (const tipo of PENDENCIAS_QUE_SOAM) {
    const grupo = soConhecidas(pendencias ?? []).find((p) => p.tipo === tipo);
    if (!grupo || grupo.total <= 0) continue;
    porTipo[tipo] = grupo.total;
    for (const ex of grupo.exemplos ?? []) {
      const dia = diaDoItem(ex.quando);
      itens.push({
        chave: `${tipo}:${ex.id}`,
        tipo,
        titulo: ex.titulo,
        detalhe:
          tipo === 'ATRASADA'
            ? `ficou para trás${dia ? ` · ${dia}` : ''}`
            // O porquê já vem escrito pela API ("de Dr. Tiago · ficou para trás").
            : `sem ninguém cuidando${ex.detalhe ? ` · ${ex.detalhe}` : ''}`,
        href: destinoCerto(ex.href, PENDENCIA[tipo].href),
      });
    }
  }

  // Da mais antiga para a mais nova: a que espera há mais tempo vem primeiro.
  const paradas = (triagens ?? [])
    .flatMap((a) => {
      const p = triagemParada(a, agora);
      return p ? [{ a, ...p }] : [];
    })
    .sort((x, y) => y.dias - x.dias);
  porTipo.TRIAGEM = paradas.length;
  for (const { a, dias, desdeAConsulta } of paradas) {
    itens.push({
      chave: `TRIAGEM:${a.id}`,
      tipo: 'TRIAGEM',
      titulo: a.filiado.nomeCompleto,
      detalhe: desdeAConsulta ? `consulta sem registro há ${dias} dias` : `com a triagem há ${dias} dias`,
      href: `/atendimentos?atendimento=${a.id}`,
    });
  }

  return {
    // A ordem da faixa é a ordem em que se resolve: suas, da equipe, triagem.
    itens: itens.slice(0, MAX_NO_AVISO),
    total: porTipo.ATRASADA + porTipo.PRECISA_DA_EQUIPE + porTipo.TRIAGEM,
    porTipo,
  };
}

/**
 * "2 atividades e 1 triagem paradas esperando você". Atividade e triagem são
 * femininas, então o particípio concorda com as duas; o plural vem do total.
 */
export function tituloDoLembrete(p: Parados): string {
  const atividades = p.porTipo.ATRASADA + p.porTipo.PRECISA_DA_EQUIPE;
  const partes = [
    atividades > 0 ? contar(atividades, 'atividade', 'atividades') : null,
    p.porTipo.TRIAGEM > 0 ? contar(p.porTipo.TRIAGEM, 'triagem', 'triagens') : null,
  ].filter(Boolean);
  return `${partes.join(' e ')} ${p.total === 1 ? 'parada' : 'paradas'} esperando você`;
}

/** Onde ver o resto, quando o aviso não nomeia todos. */
export function ondeVerOResto(p: Parados): { rotulo: string; href: string }[] {
  const nomeados = (tipo: TipoDoParado) => p.itens.filter((i) => i.tipo === tipo).length;
  const links: { rotulo: string; href: string }[] = [];
  if (p.porTipo.ATRASADA > nomeados('ATRASADA')) links.push({ rotulo: 'Ver na agenda', href: PENDENCIA.ATRASADA.href });
  if (p.porTipo.PRECISA_DA_EQUIPE > nomeados('PRECISA_DA_EQUIPE')) {
    links.push({ rotulo: 'Ver as da equipe', href: PENDENCIA.PRECISA_DA_EQUIPE.href });
  }
  if (p.porTipo.TRIAGEM > nomeados('TRIAGEM')) {
    links.push({ rotulo: 'Ver na triagem', href: HREF_ATENDIMENTOS_COMIGO_COM_A_TRIAGEM });
  }
  return links;
}

/**
 * É HORA DE AVISAR DE NOVO? Nunca avisou, ou o último aviso tem 10 minutos.
 *
 * Carimbo no FUTURO (relógio da máquina mudou) não pode calar o aviso para
 * sempre: mais de um minuto à frente vale como "nunca avisou".
 */
export function estaNaHoraDoAviso(ultimo: number | null, agora: number): boolean {
  if (ultimo === null || !Number.isFinite(ultimo)) return true;
  if (ultimo - agora > 60_000) return true;
  return agora - ultimo >= INTERVALO_DO_AVISO_MS - FOLGA_MS;
}

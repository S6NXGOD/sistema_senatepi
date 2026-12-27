import type { LotePainel, QuartoPainel, ResultadoDeGuardar } from './colonia';
import { contar, type ModoReserva, type PalavrasDaUnidade } from './colonia-temporada';

/**
 * O QUARTO RESERVA DA DIRETORIA (26/12/2026) — "queria poder deixar no sistema
 * 1 quarto reserva, que ele não entra no sorteio e nem fica disponível para
 * reservar no lote".
 *
 * As contas do painel: o que o lote ainda oferece, quais quartos dá para
 * guardar (e por que os outros não), o que muda para quem já se inscreveu e
 * para onde o quarto vai quando a diretoria o libera. Quem decide de verdade é
 * o servidor, dentro das travas; aqui é para a tela não oferecer o que ele
 * recusaria, e para dizer ANTES o que vai acontecer.
 */

/** Só o que estas contas precisam de um quarto do painel. */
type Quarto = Pick<QuartoPainel, 'id' | 'numero' | 'modoReserva' | 'ocupado' | 'guardado'>;
type Lote = Pick<LotePainel, 'lote' | 'inscritos' | 'suplentes'> & { quartos: readonly QuartoPainel[] };
type NomeDe = (q: QuartoPainel) => string;

const deSorteio = (q: { modoReserva: ModoReserva | string }) => q.modoReserva === 'SORTEIO_OU_MANUAL';

/** O que o lote oferece a quem reserva ou concorre: tudo menos o guardado. */
export function oferecidos<T extends { guardado?: unknown }>(quartos: readonly T[]): T[] {
  return quartos.filter((q) => !q.guardado);
}

/** Guardados e ainda sem ninguém: os que a diretoria pode dar a alguém ou devolver. */
export function guardadosLivres<T extends { guardado?: unknown; ocupado: boolean }>(quartos: readonly T[]): T[] {
  return quartos.filter((q) => q.guardado && !q.ocupado);
}

/** A API sabe guardar? A anterior a 26/12/2026 não manda o campo — e a tela não oferece o que ela não faz. */
export function sabeGuardar(lotes: readonly { quartos: readonly { guardado?: unknown }[] }[]): boolean {
  return lotes.some((l) => l.quartos.some((q) => q.guardado !== undefined));
}

// ---- Palavras ----

/** [1] → "Lote 1"; [1, 3, 4] → "Lotes 1, 3 e 4" (o gêmeo da API). */
export function emLotes(numeros: readonly number[]): string {
  const n = [...numeros].sort((a, b) => a - b);
  if (n.length === 1) return `Lote ${n[0]}`;
  return `Lotes ${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}`;
}

/** "no Lote 1" / "nos Lotes 1, 3 e 4". */
export function nosLotes(numeros: readonly number[]): string {
  return `${numeros.length === 1 ? 'no' : 'nos'} ${emLotes(numeros)}`;
}

/** Junta "Quarto 6 nos Lotes 1, 3 e 4" de uma lista de quartos em lotes; vários: separados por ponto e vírgula. */
export function quartosNosLotes(itens: readonly { nome: string; lote: number }[]): string {
  const porNome = new Map<string, Set<number>>();
  for (const i of itens) porNome.set(i.nome, (porNome.get(i.nome) ?? new Set()).add(i.lote));
  return [...porNome].map(([nome, lotes]) => `${nome} ${nosLotes([...lotes])}`).join('; ');
}

/** Na tela de configurar: o que já está guardado, lote a lote ("Quarto 6 nos Lotes 1, 3, 4 e 5"); null = nada. */
export function guardadosDaConfiguracao(unidades: readonly { nome: string; guardadaNos?: readonly number[] }[]): string | null {
  return quartosNosLotes(unidades.flatMap((u) => (u.guardadaNos ?? []).map((lote) => ({ nome: u.nome.trim(), lote })))) || null;
}

// ---- O que está guardado ----

export interface ResumoDosGuardados {
  /** "Quarto 6 nos Lotes 1, 3, 4 e 5"; null = nenhum. */
  frase: string | null;
  /** Lotes sem nenhum quarto guardado, quando outros têm. */
  sem: { numero: number; cheio: boolean }[];
}

/** O retrato da temporada: que quartos estão guardados, em que lotes — e quais lotes ficaram sem. */
export function resumoDosGuardados(lotes: readonly Lote[], nomeDe: NomeDe): ResumoDosGuardados {
  const itens = lotes
    .flatMap((l) => l.quartos.filter((q) => q.guardado).map((q) => ({ numero: q.numero, nome: nomeDe(q), lote: l.lote.numero })))
    .sort((a, b) => a.numero - b.numero || a.lote - b.lote);
  if (itens.length === 0) return { frase: null, sem: [] };
  return {
    frase: quartosNosLotes(itens),
    sem: lotes
      .filter((l) => !l.quartos.some((q) => q.guardado))
      .map((l) => ({ numero: l.lote.numero, cheio: l.quartos.every((q) => q.ocupado) })),
  };
}

// ---- Guardar ----

/**
 * Por que ESTE quarto não pode ser guardado agora (null = pode). O MESMO texto
 * e a mesma conta do servidor (`motivoParaNaoGuardar` em colonia-regras.ts;
 * teste gêmeo): ninguém sai da vaga, e o sorteio que já tem gente inscrita não
 * fica sem quarto nenhum.
 */
export function motivoParaNaoGuardar(q: {
  nome: string;
  lote: number;
  ocupado: boolean;
  modoReserva: ModoReserva | string;
  /** Vagas de sorteio livres e não guardadas do lote, CONTANDO esta. */
  sorteioLivres: number;
  naFila: number;
}): string | null {
  if (q.ocupado) return `${q.nome} do Lote ${q.lote} já tem reserva: ninguém sai da vaga.`;
  if (deSorteio(q) && q.naFila > 0 && q.sorteioLivres <= 1)
    return `${q.nome} é o último do sorteio do Lote ${q.lote}, que já tem ${q.naFila} ${q.naFila === 1 ? 'pessoa inscrita' : 'pessoas inscritas'}.`;
  return null;
}

export interface OpcaoDeGuardar {
  quarto: QuartoPainel;
  nome: string;
  marcado: boolean;
  jaGuardado: boolean;
  /** Por que não dá (só dos que não estão marcados); null = pode tocar. */
  motivo: string | null;
}

/**
 * Os quartos de um lote para a tela de guardar. A conta já desconta os
 * marcados: com 12 inscritos e 2 quartos no sorteio, marcar um trava o outro.
 */
export function opcoesDeGuardar(l: Lote, marcados: ReadonlySet<string>, nomeDe: NomeDe): OpcaoDeGuardar[] {
  const sobram = oferecidos(l.quartos).filter((q) => deSorteio(q) && !q.ocupado && !marcados.has(q.id)).length;
  return [...l.quartos]
    .sort((a, b) => a.numero - b.numero)
    .map((quarto) => {
      const nome = nomeDe(quarto);
      const jaGuardado = !!quarto.guardado;
      const marcado = !jaGuardado && !quarto.ocupado && marcados.has(quarto.id);
      const motivo = jaGuardado
        ? `${nome} do Lote ${l.lote.numero} já está guardado.`
        : marcado
          ? null
          : motivoParaNaoGuardar({
            nome, lote: l.lote.numero, ocupado: quarto.ocupado, modoReserva: quarto.modoReserva,
            sorteioLivres: sobram, naFila: l.inscritos.length,
          });
      return { quarto, nome, marcado, jaGuardado, motivo };
    });
}

/**
 * O que já vem marcado: UM quarto em cada lote que ainda não tem nenhum
 * guardado, de preferência o MESMO em todos — "o Quarto 6 é o da diretoria" se
 * explica numa frase. A ordem da escolha:
 *
 * 1. o número que já está guardado nos outros lotes;
 * 2. o que cabe em mais lotes; empate, o de número maior (o 6 de julho);
 * 3. num lote direto, um de reserva direta antes de tirar a vaga do sorteio.
 */
export function sugestaoDeGuardar(lotes: readonly Lote[], todos: readonly Lote[] = lotes): Set<string> {
  const jaGuardados = new Set(todos.flatMap((l) => l.quartos.filter((q) => q.guardado).map((q) => q.numero)));
  const cabem = lotes
    .filter((l) => !l.quartos.some((q) => q.guardado))
    .map((l) => opcoesDeGuardar(l, new Set(), () => '').filter((o) => !o.motivo).map((o) => o.quarto))
    // Num lote com os dois jeitos, tirar a vaga do sorteio é a última opção.
    .map((qs) => (qs.some((q) => !deSorteio(q)) ? qs.filter((q) => !deSorteio(q)) : qs));

  const emQuantos = new Map<number, number>();
  for (const qs of cabem) for (const q of qs) emQuantos.set(q.numero, (emQuantos.get(q.numero) ?? 0) + 1);
  const melhor = (a: Quarto, b: Quarto) =>
    Number(jaGuardados.has(b.numero)) - Number(jaGuardados.has(a.numero))
    || (emQuantos.get(b.numero) ?? 0) - (emQuantos.get(a.numero) ?? 0)
    || b.numero - a.numero;

  return new Set(cabem.flatMap((qs) => (qs.length ? [[...qs].sort(melhor)[0].id] : [])));
}

/**
 * O que muda no lote com o que está marcado — dito ANTES, porque quem se
 * inscreveu leu "um dos 6 quartos". Sem nada marcado, como o lote está.
 */
export function efeitoDeGuardar(
  l: Lote, marcados: ReadonlySet<string>, palavras: Pick<PalavrasDaUnidade, 'singular' | 'plural'>,
): string {
  const livres = oferecidos(l.quartos).filter((q) => !q.ocupado);
  if (livres.length === 0) return 'Sem vaga: ninguém sai para guardar.';
  const conta = (lista: QuartoPainel[]) => ({ antes: lista.length, tira: lista.filter((q) => marcados.has(q.id)).length });
  const link = conta(livres.filter((q) => !deSorteio(q)));
  const sorteio = conta(livres.filter(deSorteio));
  const partes: string[] = [];

  if (link.antes > 0) {
    const ficam = link.antes - link.tira;
    if (link.tira === 0) partes.push(`${contar(link.antes, palavras)} para reservar no link`);
    else if (ficam === 0) partes.push(`o link fica sem ${palavras.singular} para reservar`);
    else partes.push(`${ficam === 1 ? 'fica' : 'ficam'} ${contar(ficam, palavras)} para reservar no link`);
  }
  if (sorteio.antes > 0) {
    const ficam = sorteio.antes - sorteio.tira;
    const fila = l.inscritos.length;
    const gente = fila > 0 ? ` · ${fila} ${fila === 1 ? 'inscrito' : 'inscritos'}` : '';
    if (sorteio.tira === 0) partes.push(`${contar(sorteio.antes, palavras)} no sorteio${gente}`);
    else if (ficam === 0) partes.push('o lote fica sem sorteio');
    else partes.push(`o sorteio passa de ${sorteio.antes} para ${contar(ficam, palavras)}${gente}`);
  }
  const frase = partes.join(' · ');
  return `${frase.charAt(0).toUpperCase()}${frase.slice(1)}.`;
}

/** Depois de salvar: o que ficou guardado e, se algo não deu, por quê. */
export function relatoDeGuardar(r: ResultadoDeGuardar): { sucesso: string | null; aviso: string | null } {
  const n = r.guardados.length;
  return {
    sucesso: n ? `Guardado para a diretoria: ${quartosNosLotes(r.guardados)}.` : null,
    aviso: r.recusados.length ? `Não deu para guardar: ${r.recusados.map((x) => x.motivo).join(' ')}` : null,
  };
}

// ---- Liberar e cancelar: para onde vai o quarto ----

export type DestinoDaVaga =
  | { tipo: 'link' }
  | { tipo: 'sorteio'; inscritos: number }
  | { tipo: 'suplente'; nome: string; posicao: number | null }
  | { tipo: 'diretoria' };

/**
 * Para onde vai a vaga que abre — a mesma regra do servidor: a de reserva
 * direta volta ao link; a de sorteio é do próximo suplente, se o sorteio já
 * aconteceu, ou volta a ser sorteada; a guardada continua com a diretoria.
 */
export function destinoDaVaga(
  l: Pick<LotePainel, 'inscritos' | 'suplentes'>,
  q: { modoReserva: ModoReserva | string; guardado?: unknown },
  /** Ao liberar, o quarto deixa de ser da diretoria: vai para onde iria sem ela. */
  liberando = false,
): DestinoDaVaga {
  if (q.guardado && !liberando) return { tipo: 'diretoria' };
  if (!deSorteio(q)) return { tipo: 'link' };
  const proximo = l.suplentes[0];
  return proximo
    ? { tipo: 'suplente', nome: proximo.nomeCompleto, posicao: proximo.posicao }
    : { tipo: 'sorteio', inscritos: l.inscritos.length };
}

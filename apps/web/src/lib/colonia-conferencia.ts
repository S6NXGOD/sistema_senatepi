import type { CruzamentoDoSorteio, Disponibilidade, LotePainel, Ocupante, SinalDePessoa } from './colonia';
import { lotesPorExtenso, mascaraCpf } from './colonia';
import { cpfValido } from './cpf';

/**
 * QUEM TEM RESERVA NÃO PARTICIPA DO SORTEIO (26/12/2026) — "aí a pessoa só
 * estaria segurando a vaga (…) quero que o sistema me acuse se alguém já fez
 * isso".
 *
 * Quem compara as pessoas é a API (`mesmaPessoa`): é a mesma resposta que
 * recusa a inscrição e que deixa a pessoa de fora na hora do sorteio. Aqui só
 * se junta, por pessoa, o que ela mandou — e se escreve a prova, para a
 * diretoria decidir olhando.
 */

export interface InscricaoNaConferencia {
  id: string;
  nomeCompleto: string;
  cpf: string;
  telefone: string;
  lote: number;
  /** Suplente de um sorteio já feito: a posição. Inscrito esperando: null. */
  posicao: number | null;
}

export interface PessoaNaConferencia {
  chave: string;
  reserva: Ocupante;
  loteDaReserva: number;
  inscricoes: InscricaoNaConferencia[];
  sinais: SinalDePessoa[];
}

/**
 * Uma linha por PESSOA, com todas as inscrições dela: quem entrou em três
 * sorteios sai dos três com um toque. `certas` = a mesma pessoa; `duvidas` =
 * algo em comum (um casal divide o telefone) — nunca misturadas.
 */
export function pessoasParaConferir(
  lotes: readonly LotePainel[],
  cruzamentos: readonly CruzamentoDoSorteio[] | undefined,
): { certas: PessoaNaConferencia[]; duvidas: PessoaNaConferencia[] } {
  const reservas = new Map(lotes.flatMap((l) => l.ocupacao.map((o) => [o.reservaId, { o, lote: l.lote.numero }] as const)));
  const inscricoes = new Map<string, InscricaoNaConferencia>(
    lotes.flatMap((l) => [
      ...l.inscritos.map((i) => ({ i, posicao: null as number | null })),
      ...l.suplentes.map((i) => ({ i, posicao: i.posicao })),
    ].map(({ i, posicao }) => [
      i.id, { id: i.id, nomeCompleto: i.nomeCompleto, cpf: i.cpf, telefone: i.telefone, lote: l.lote.numero, posicao },
    ] as const)),
  );
  const resolvidas = foraDoSorteio(cruzamentos);
  const montar = (certeza: boolean) => {
    const porReserva = new Map<string, PessoaNaConferencia>();
    for (const c of cruzamentos ?? []) {
      const r = reservas.get(c.reservaId);
      const i = inscricoes.get(c.inscricaoId);
      // A inscrição que já tem dono certo não aparece de novo como dúvida de outra reserva.
      if (!r || !i || c.certeza !== certeza || (!certeza && resolvidas.has(c.inscricaoId))) continue;
      const p = porReserva.get(c.reservaId)
        ?? { chave: `${c.reservaId}:${certeza}`, reserva: r.o, loteDaReserva: r.lote, inscricoes: [], sinais: [] };
      p.inscricoes.push(i);
      p.sinais.push(...c.sinais.filter((s) => !p.sinais.includes(s)));
      porReserva.set(c.reservaId, p);
    }
    const pessoas = [...porReserva.values()];
    for (const p of pessoas) p.inscricoes.sort((a, b) => a.lote - b.lote);
    return pessoas.sort((a, b) => a.reserva.nomeCompleto.localeCompare(b.reserva.nomeCompleto, 'pt-BR'));
  };
  return { certas: montar(true), duvidas: montar(false) };
}

/** As inscrições que não concorrem (a mesma pessoa tem reserva): o servidor as tira na hora de sortear. */
export function foraDoSorteio(cruzamentos: readonly CruzamentoDoSorteio[] | undefined): Set<string> {
  return new Set((cruzamentos ?? []).filter((c) => c.certeza).map((c) => c.inscricaoId));
}

// ---- As palavras ----

const NOME_DO_SINAL: Record<SinalDePessoa, string> = {
  cpf: 'CPF',
  nome: 'nome',
  nascimento: 'data de nascimento',
  coren: 'COREN',
  telefone: 'telefone',
  email: 'e-mail',
};

/** ['nome', 'coren'] → "nome e COREN", na ordem do mais forte ao mais fraco. */
export function sinaisPorExtenso(sinais: readonly SinalDePessoa[]): string {
  const nomes = (Object.keys(NOME_DO_SINAL) as SinalDePessoa[]).filter((s) => sinais.includes(s)).map((s) => NOME_DO_SINAL[s]);
  return nomes.length < 2 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

/** Os números dos lotes em que a pessoa está no sorteio, sem repetir. */
export function lotesDaPessoa(p: Pick<PessoaNaConferencia, 'inscricoes'>): number[] {
  return [...new Set(p.inscricoes.map((i) => i.lote))];
}

/**
 * O CPF que não bate, escrito por inteiro: a diferença costuma ser de um
 * dígito, e é ela que se quer ver. null = o CPF é o mesmo.
 */
export function cpfsDiferentes(p: PessoaNaConferencia): string | null {
  const outros = [...new Set(p.inscricoes.map((i) => i.cpf))].filter((c) => c !== p.reserva.cpf);
  if (outros.length === 0) return null;
  const escrever = (c: string) => `${mascaraCpf(c)}${cpfValido(c) ? '' : ' (este CPF não existe)'}`;
  return `CPF ${escrever(p.reserva.cpf)} na reserva e ${outros.map(escrever).join(' e ')} no sorteio`;
}

/** Os nomes das inscrições que não são o da reserva ("M. Silva"), para a diretoria ver quem é quem. */
export function outrosNomes(p: PessoaNaConferencia): string[] {
  const simples = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');
  return [...new Map(
    p.inscricoes.filter((i) => simples(i.nomeCompleto) !== simples(p.reserva.nomeCompleto)).map((i) => [simples(i.nomeCompleto), i.nomeCompleto.trim()]),
  ).values()];
}

// ---- A página pública ----

/** Os lotes em que ainda há vaga a sortear. */
export function lotesQueVaoSortear(data: Disponibilidade | undefined): number[] {
  return (data?.lotes ?? [])
    .filter((l) => (l.sorteioLivres ?? l.quartos.filter((q) => q.modoReserva === 'SORTEIO_OU_MANUAL').length) > 0)
    .map((l) => l.lote.numero);
}

/**
 * O que quem reserva direto precisa saber ANTES de confirmar: a reserva o tira
 * dos sorteios, e só a secretaria a desfaz. null = não há sorteio pela frente.
 */
export function avisoDeQuemReserva(data: Disponibilidade | undefined): string | null {
  const lotes = lotesQueVaoSortear(data);
  if (lotes.length === 0) return null;
  const quais = lotes.length > 1 && lotes.length === data!.lotes.length ? 'dos sorteios desta temporada' : `do sorteio ${lotesPorExtenso(lotes)}`;
  return `É uma vaga por pessoa: com esta reserva você não participa ${quais}.`;
}

/** O servidor recusou a inscrição ou a reserva porque a pessoa já tem uma: a frase dele. null = o erro é outro. */
export function jaTemReservaNoErro(e: unknown): string | null {
  const r = (e as { response?: { status?: number; data?: { codigo?: unknown; message?: unknown } } } | null)?.response;
  if (r?.status !== 409 || r.data?.codigo !== 'JA_TEM_RESERVA') return null;
  return typeof r.data.message === 'string' ? r.data.message : 'Você já tem uma reserva nesta temporada.';
}

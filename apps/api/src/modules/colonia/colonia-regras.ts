import { randomInt } from 'node:crypto';

/**
 * AS REGRAS DA COLÔNIA QUE NÃO PRECISAM DE BANCO (23/12/2026).
 *
 * Até aqui a temporada era UMA — julho de 2026, criada por código com 5 lotes ×
 * 6 quartos — e a regra do sorteio dizia "quarto 6" em cinco lugares do
 * serviço. A próxima temporada (outro lugar, chalés, outras datas) teria de
 * sair com programador. Agora a diretoria configura períodos e acomodações na
 * tela, e a vaga de sorteio é a acomodação marcada como SORTEIO_OU_MANUAL,
 * seja qual for o número dela.
 *
 * Funções puras: a vitrine pública, o painel e a checagem dentro da transação
 * leem a MESMA `estadoDoLote` — quando a tela e a transação discordam, o
 * filiado vê o botão do sorteio e recebe "o sorteio ainda não abriu".
 */

export type Climatizacao = 'AR_CONDICIONADO' | 'VENTILADOR';
export type ModoReserva = 'RESERVA_DIRETA' | 'SORTEIO_OU_MANUAL';

/** Como a temporada chama a acomodação. Todas masculinas: os textos dizem "o". */
export const NOMES_DE_UNIDADE = ['Quarto', 'Chalé', 'Apartamento'] as const;
export type NomeDeUnidade = (typeof NOMES_DE_UNIDADE)[number];

export const FUSO_DA_COLONIA = 'America/Fortaleza';

// ---------------------------------------------------------------------------
// Estado de um lote (período)
// ---------------------------------------------------------------------------

export interface UnidadeDoLote {
  id: string;
  modoReserva: ModoReserva | string;
}

export interface EstadoDoLote {
  diretasTotal: number;
  diretasDisponiveis: number;
  sorteioTotal: number;
  sorteioLivres: number;
  /** A fila do sorteio aceita inscrição: diretas esgotadas e vaga de sorteio livre. */
  sorteioHabilitado: boolean;
  /** Nada mais a oferecer: diretas esgotadas e nenhuma vaga de sorteio livre. */
  esgotado: boolean;
}

/**
 * O sorteio abre quando as vagas de reserva direta ACABAM e ainda há vaga de
 * sorteio livre — a mesma regra de julho de 2026 ("os 5 diretos esgotam e o
 * quarto 6 está livre"), sem o número. Período sem vaga de sorteio nunca abre
 * fila: esgota quando as diretas acabam. Período só de sorteio abre a fila de
 * saída (não há direta para esgotar).
 */
export function estadoDoLote(unidades: UnidadeDoLote[], ocupadas: ReadonlySet<string>): EstadoDoLote {
  const diretas = unidades.filter((u) => u.modoReserva === 'RESERVA_DIRETA');
  const sorteio = unidades.filter((u) => u.modoReserva === 'SORTEIO_OU_MANUAL');
  const diretasDisponiveis = diretas.filter((u) => !ocupadas.has(u.id)).length;
  const sorteioLivres = sorteio.filter((u) => !ocupadas.has(u.id)).length;
  return {
    diretasTotal: diretas.length,
    diretasDisponiveis,
    sorteioTotal: sorteio.length,
    sorteioLivres,
    sorteioHabilitado: sorteio.length > 0 && diretasDisponiveis === 0 && sorteioLivres > 0,
    esgotado: diretasDisponiveis === 0 && sorteioLivres === 0,
  };
}

// ---------------------------------------------------------------------------
// Sorteio
// ---------------------------------------------------------------------------

/**
 * Embaralhamento de Fisher–Yates com sorteio criptográfico.
 *
 * O anterior era `sort(() => Math.random() - 0.5)`, que NÃO é uniforme: a
 * ordem de suplentes saía enviesada pela posição de inscrição. Num sorteio que
 * se diz auditável, cada ordem tem de ter a mesma chance.
 */
export function embaralhar<T>(itens: readonly T[], aleatorio: (n: number) => number = randomInt): T[] {
  const copia = [...itens];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

// ---------------------------------------------------------------------------
// Textos e validações da configuração
// ---------------------------------------------------------------------------

/** "A 200 m da praia\n\nDá para ir a pé" → ["A 200 m da praia", "Dá para ir a pé"]. */
export function destaquesDoTexto(texto: string | null | undefined): string[] {
  return (texto ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*·]+/, '').trim())
    .filter(Boolean);
}

/** Só http(s): o link vira `href` na página pública — `javascript:` não passa. */
export function urlDeMapaValida(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

const SLUGS_RESERVADOS = new Set(['previa', 'nova', 'admin', 'novo']);

/** O link público: minúsculas, números e hífen (ex.: "janeiro-2027"). */
export function slugValido(slug: string): boolean {
  return (
    slug.length >= 3 &&
    slug.length <= 60 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    !SLUGS_RESERVADOS.has(slug)
  );
}

/** O ano da temporada é o do PRIMEIRO check-in, no fuso de Teresina. */
export function anoDaTemporada(periodos: { dataInicio: Date }[]): number | null {
  if (periodos.length === 0) return null;
  const primeiro = periodos.reduce((a, b) => (a.dataInicio <= b.dataInicio ? a : b));
  return anoEmTeresina(primeiro.dataInicio);
}

/**
 * O ano no relógio de Teresina — nunca `getFullYear()`: o contêiner roda em
 * UTC e vira o ano às 21h de 31/12 (a trava de fuso-do-servidor.spec cobra).
 */
export function anoEmTeresina(d: Date): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DA_COLONIA, year: 'numeric' }).format(d));
}

/** "sex 10/07 14h" — para as mensagens de erro dizerem QUAL período. */
export function momentoCurto(d: Date): string {
  const dia = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO_DA_COLONIA, weekday: 'short', day: '2-digit', month: '2-digit',
  }).format(d).replace('.', '').replace(',', '');
  const hora = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO_DA_COLONIA, hour: '2-digit', minute: '2-digit',
  }).format(d);
  return `${dia} ${hora.endsWith(':00') ? `${hora.slice(0, 2)}h` : hora.replace(':', 'h')}`;
}

export interface PeriodoPedido {
  /** Lote que já existe (edição); ausente = período novo. */
  id?: string;
  dataInicio: Date;
  dataFim: Date;
}

export interface UnidadePedida {
  numero: number;
  climatizacao: Climatizacao;
  modoReserva: ModoReserva;
}

const UM_DIA = 24 * 3600 * 1000;

/** Erros de forma dos períodos (nenhum banco envolvido). Vazio = válido. */
export function errosDosPeriodos(periodos: PeriodoPedido[]): string[] {
  const erros: string[] = [];
  if (periodos.length === 0) return ['Informe ao menos um lote.'];
  if (periodos.length > 30) return ['No máximo 30 lotes por temporada.'];
  for (const p of periodos) {
    if (Number.isNaN(p.dataInicio.getTime()) || Number.isNaN(p.dataFim.getTime())) {
      erros.push('Há um lote com data inválida.');
      continue;
    }
    if (p.dataFim <= p.dataInicio)
      erros.push(`O lote que começa ${momentoCurto(p.dataInicio)} termina antes de começar.`);
    else if (p.dataFim.getTime() - p.dataInicio.getTime() > 31 * UM_DIA)
      erros.push(`O lote que começa ${momentoCurto(p.dataInicio)} passa de 31 dias.`);
  }
  if (erros.length) return erros;
  const ordenados = [...periodos].sort((a, b) => a.dataInicio.getTime() - b.dataInicio.getTime());
  for (let i = 1; i < ordenados.length; i++) {
    const antes = ordenados[i - 1];
    const agora = ordenados[i];
    // Dois grupos no mesmo quarto ao mesmo tempo não existem: o próximo
    // check-in é no MÍNIMO o check-out anterior (julho: 12h sai, 14h entra).
    if (agora.dataInicio < antes.dataFim)
      erros.push(
        `O lote de ${momentoCurto(agora.dataInicio)} começa antes do anterior terminar (${momentoCurto(antes.dataFim)}).`,
      );
  }
  return erros;
}

/** Erros de forma das acomodações. Vazio = válido. */
export function errosDasUnidades(unidades: UnidadePedida[]): string[] {
  if (unidades.length === 0) return ['Informe ao menos uma acomodação.'];
  if (unidades.length > 60) return ['No máximo 60 acomodações por temporada.'];
  const vistos = new Set<number>();
  for (const u of unidades) {
    if (!Number.isInteger(u.numero) || u.numero < 1 || u.numero > 999) return ['Número de acomodação inválido.'];
    if (vistos.has(u.numero)) return [`O número ${u.numero} aparece duas vezes nas acomodações.`];
    vistos.add(u.numero);
  }
  return [];
}

// ---------------------------------------------------------------------------
// O plano de mudança da estrutura — e as travas que guardam o que existe
// ---------------------------------------------------------------------------

export interface LoteAtual {
  id: string;
  numero: number;
  dataInicio: Date;
  dataFim: Date;
  /** Reservas (QUALQUER status) + inscrições no sorteio deste lote. */
  historico: number;
}

export interface UnidadeAtual extends UnidadePedida {
  /** Reservas (QUALQUER status) nesta acomodação, somando todos os lotes. */
  historico: number;
}

export interface EstruturaAtual {
  lotes: LoteAtual[];
  unidades: UnidadeAtual[];
  /** Inscritos aguardando o sorteio + suplentes na fila, na temporada inteira. */
  filaDoSorteio: number;
}

export interface PlanoDeEstrutura {
  lotesRemover: string[];
  lotesAtualizar: { id: string; dataInicio: Date; dataFim: Date }[];
  lotesCriar: { dataInicio: Date; dataFim: Date }[];
  unidadesRemover: number[];
  unidadesAtualizar: UnidadePedida[];
  /** Criadas em TODOS os lotes (os que ficam e os novos). */
  unidadesCriar: UnidadePedida[];
  /** Numeração final dos lotes: id existente ou índice em `lotesCriar` → número. */
  numeracao: { ref: { id: string } | { novo: number }; numero: number }[];
}

/**
 * Compara o que existe com o que a tela pediu e devolve o plano — ou os
 * motivos de recusa.
 *
 * A REGRA QUE NÃO SE NEGOCIA: período ou acomodação com histórico (reserva em
 * qualquer status, inscrição no sorteio) não muda nem some. Apagar um lote
 * apaga EM CASCATA as reservas dele (`onDelete: Cascade` no schema) — sem esta
 * trava, uma edição de datas levaria embora reservas da temporada de julho.
 * Acrescentar é sempre permitido.
 */
export function planejarEstrutura(
  atual: EstruturaAtual,
  pedido: { periodos: PeriodoPedido[]; unidades: UnidadePedida[] },
): { plano: PlanoDeEstrutura; erros: [] } | { plano: null; erros: string[] } {
  const erros = [...errosDosPeriodos(pedido.periodos), ...errosDasUnidades(pedido.unidades)];
  if (erros.length) return { plano: null, erros };

  const lotesPorId = new Map(atual.lotes.map((l) => [l.id, l]));
  const idsPedidos = new Set<string>();
  for (const p of pedido.periodos) {
    if (!p.id) continue;
    if (!lotesPorId.has(p.id)) erros.push('Um dos lotes não pertence a esta temporada — recarregue a página.');
    else if (idsPedidos.has(p.id)) erros.push('O mesmo lote apareceu duas vezes — recarregue a página.');
    idsPedidos.add(p.id);
  }
  if (erros.length) return { plano: null, erros };

  const rotuloLote = (l: LoteAtual) =>
    `O lote ${l.numero} (${momentoCurto(l.dataInicio)} → ${momentoCurto(l.dataFim)})`;

  const lotesRemover: string[] = [];
  for (const l of atual.lotes) {
    if (idsPedidos.has(l.id)) continue;
    if (l.historico > 0) erros.push(`${rotuloLote(l)} já tem reservas registradas e não pode ser apagado.`);
    else lotesRemover.push(l.id);
  }

  const lotesAtualizar: PlanoDeEstrutura['lotesAtualizar'] = [];
  const lotesCriar: PlanoDeEstrutura['lotesCriar'] = [];
  for (const p of pedido.periodos) {
    if (!p.id) {
      lotesCriar.push({ dataInicio: p.dataInicio, dataFim: p.dataFim });
      continue;
    }
    const l = lotesPorId.get(p.id)!;
    const mudou =
      l.dataInicio.getTime() !== p.dataInicio.getTime() || l.dataFim.getTime() !== p.dataFim.getTime();
    if (!mudou) continue;
    if (l.historico > 0) erros.push(`${rotuloLote(l)} já tem reservas registradas: as datas dele ficam como estão.`);
    else lotesAtualizar.push({ id: l.id, dataInicio: p.dataInicio, dataFim: p.dataFim });
  }

  const atuaisPorNumero = new Map(atual.unidades.map((u) => [u.numero, u]));
  const pedidasPorNumero = new Map(pedido.unidades.map((u) => [u.numero, u]));
  const ehSorteio = (u: UnidadePedida) => u.modoReserva === 'SORTEIO_OU_MANUAL';

  const unidadesRemover: number[] = [];
  const unidadesAtualizar: UnidadePedida[] = [];
  const unidadesCriar: UnidadePedida[] = [];
  for (const u of atual.unidades) {
    const pedida = pedidasPorNumero.get(u.numero);
    if (!pedida) {
      if (u.historico > 0) erros.push(`A acomodação ${u.numero} já tem reservas registradas e não pode ser apagada.`);
      else if (ehSorteio(u) && atual.filaDoSorteio > 0)
        erros.push(`A acomodação ${u.numero} é de sorteio e há gente na fila do sorteio: ela fica.`);
      else unidadesRemover.push(u.numero);
      continue;
    }
    const mudou = pedida.climatizacao !== u.climatizacao || pedida.modoReserva !== u.modoReserva;
    if (!mudou) continue;
    if (u.historico > 0)
      erros.push(`A acomodação ${u.numero} já tem reservas registradas: o tipo dela fica como está.`);
    else if (ehSorteio(u) && !ehSorteio(pedida) && atual.filaDoSorteio > 0)
      erros.push(`A acomodação ${u.numero} é de sorteio e há gente na fila do sorteio: ela continua de sorteio.`);
    else unidadesAtualizar.push(pedida);
  }
  for (const u of pedido.unidades) if (!atuaisPorNumero.has(u.numero)) unidadesCriar.push(u);

  if (erros.length) return { plano: null, erros };

  // Numeração dos lotes: em ordem de data quando nenhum lote tem histórico
  // (ainda é rascunho); com histórico, os números que já saíram em comprovante
  // ficam, e os novos entram depois do maior.
  const ficam = atual.lotes.filter((l) => !lotesRemover.includes(l.id));
  const datasFinais = new Map<string, Date>();
  for (const l of ficam) datasFinais.set(l.id, l.dataInicio);
  for (const a of lotesAtualizar) datasFinais.set(a.id, a.dataInicio);
  type Item = { ref: { id: string } | { novo: number }; inicio: Date };
  const itens: Item[] = [
    ...ficam.map((l) => ({ ref: { id: l.id }, inicio: datasFinais.get(l.id)! })),
    ...lotesCriar.map((c, i) => ({ ref: { novo: i }, inicio: c.dataInicio })),
  ];
  const algumComHistorico = ficam.some((l) => l.historico > 0);
  let numeracao: PlanoDeEstrutura['numeracao'];
  if (!algumComHistorico) {
    numeracao = [...itens]
      .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())
      .map((it, i) => ({ ref: it.ref, numero: i + 1 }));
  } else {
    const maior = Math.max(0, ...ficam.map((l) => l.numero));
    const novos = itens
      .filter((it) => 'novo' in it.ref)
      .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())
      .map((it, i) => ({ ref: it.ref, numero: maior + i + 1 }));
    numeracao = [...ficam.map((l) => ({ ref: { id: l.id } as Item['ref'], numero: l.numero })), ...novos];
  }

  return {
    plano: { lotesRemover, lotesAtualizar, lotesCriar, unidadesRemover, unidadesAtualizar, unidadesCriar, numeracao },
    erros: [],
  };
}

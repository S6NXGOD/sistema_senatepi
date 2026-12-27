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

/**
 * Os tipos de acomodação. Desde 24/12/2026 o tipo é de CADA acomodação — uma
 * temporada pode ter quartos, apartamentos e chalés juntos. Todos masculinos:
 * os textos dizem "o"/"do" sem medo.
 */
export const TIPOS_DE_ACOMODACAO = ['Quarto', 'Apartamento', 'Chalé'] as const;
export type TipoDeAcomodacao = (typeof TIPOS_DE_ACOMODACAO)[number];
/** O campo da temporada (`unidadeNome`) aceita os mesmos — é o que vale para julho de 2026. */
export const NOMES_DE_UNIDADE = TIPOS_DE_ACOMODACAO;
export type NomeDeUnidade = TipoDeAcomodacao;

export const FUSO_DA_COLONIA = 'America/Fortaleza';

// ---------------------------------------------------------------------------
// O que cada acomodação é (24/12/2026)
// ---------------------------------------------------------------------------

/** "Ar-Condicionado " → "ar condicionado": para comparar o que alguém escreveu. */
export function normalizarTexto(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** O "o que tem" sem item vazio, sem espaço sobrando e sem repetir ("TV" = "tv"). */
export function limparComodidades(lista: readonly (string | null | undefined)[] | null | undefined): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const bruto of lista ?? []) {
    const item = String(bruto ?? '').replace(/\s+/g, ' ').trim();
    const chave = normalizarTexto(item);
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(item);
  }
  return saida;
}

export function temArCondicionado(comodidades: readonly string[]): boolean {
  return comodidades.some((c) => ['ar condicionado', 'ar'].includes(normalizarTexto(c)));
}

/**
 * A coluna antiga `climatizacao` continua gravada — o contêiner anterior a
 * lê na janela de troca do deploy. Sai do "o que tem": com ar, AR; sem, VENTILADOR.
 */
export function climatizacaoDe(comodidades: readonly string[]): Climatizacao {
  return temArCondicionado(comodidades) ? 'AR_CONDICIONADO' : 'VENTILADOR';
}

export function rotuloDaClimatizacao(c: Climatizacao | string): string {
  return c === 'AR_CONDICIONADO' ? 'Ar-condicionado' : 'Ventilador';
}

export interface DescricaoDaUnidade {
  tipo: string;
  /** Como a recepção chama: "Chalé 2", "Apto 101". */
  nome: string;
  comodidades: string[];
  capacidade: number | null;
  camas: string | null;
  /** Uma linha do que só ela tem ("de frente para o mar"), desde 24/12/2026. */
  detalhe: string | null;
}

/** A acomodação como está no banco (qualquer subconjunto dos campos novos). */
export interface UnidadeGravada {
  numero: number;
  climatizacao: Climatizacao | string;
  tipo?: string | null;
  nome?: string | null;
  comodidades?: readonly string[] | null;
  capacidade?: number | null;
  camas?: string | null;
  detalhe?: string | null;
}

/**
 * O que a acomodação É, para qualquer tela, comprovante ou planilha. Sem
 * `tipo` gravado ela é de antes de 24/12/2026 (julho de 2026): o tipo e as
 * camas vêm da temporada e o "o que tem" é o ar ou o ventilador — "Quarto 6 —
 * Ventilador", como sempre foi.
 */
export function descricaoDaUnidade(
  q: UnidadeGravada,
  t: { unidadeNome?: string | null; estruturaUnidade?: string | null },
): DescricaoDaUnidade {
  if (!q.tipo) {
    const tipo = t.unidadeNome || 'Quarto';
    return {
      tipo,
      nome: q.nome || `${tipo} ${q.numero}`,
      comodidades: [rotuloDaClimatizacao(q.climatizacao)],
      capacidade: q.capacidade ?? null,
      camas: t.estruturaUnidade || null,
      detalhe: q.detalhe || null,
    };
  }
  return {
    tipo: q.tipo,
    nome: q.nome || `${q.tipo} ${q.numero}`,
    comodidades: limparComodidades(q.comodidades),
    capacidade: q.capacidade ?? null,
    camas: q.camas || null,
    detalhe: q.detalhe || null,
  };
}

/**
 * Duas acomodações são a MESMA OPÇÃO para quem reserva quando têm o mesmo
 * tipo, o mesmo "o que tem" (em qualquer ordem), a mesma lotação, as mesmas
 * camas e o mesmo detalhe. O nome e o jeito de reservar não entram: o filiado
 * escolhe "Chalé com ar", não o "Chalé 2". A página pública agrupa por esta
 * chave e a reserva troca para outra igual quando a escolhida acaba de ser
 * tomada — nunca o chalé "de frente para o mar" por um que não é.
 */
export function chaveDaCategoria(
  d: Pick<DescricaoDaUnidade, 'tipo' | 'comodidades' | 'capacidade' | 'camas'> & { detalhe?: string | null },
): string {
  return JSON.stringify([
    normalizarTexto(d.tipo),
    d.comodidades.map(normalizarTexto).sort(),
    d.capacidade ?? null,
    normalizarTexto(d.camas),
    normalizarTexto(d.detalhe),
  ]);
}

/**
 * A reserva pediu uma acomodação que outra pessoa acabou de tomar: qual OUTRA
 * da mesma opção, no mesmo lote, ainda está livre? Só reserva direta, nunca a
 * já tentada nem a guardada pela diretoria. Na abertura das reservas muita
 * gente toca o mesmo botão no mesmo segundo — e todos estavam pedindo a
 * primeira livre da mesma opção.
 */
export function outraDaMesmaOpcao<
  T extends UnidadeGravada & { id: string; modoReserva: ModoReserva | string; guardado?: boolean | null },
>(
  unidades: readonly T[],
  pedidaId: string,
  ocupadas: ReadonlySet<string>,
  tentadas: ReadonlySet<string>,
  temporada: { unidadeNome?: string | null; estruturaUnidade?: string | null },
): T | null {
  const pedida = unidades.find((u) => u.id === pedidaId);
  if (!pedida) return null;
  const chave = chaveDaCategoria(descricaoDaUnidade(pedida, temporada));
  return (
    [...unidades]
      .sort((a, b) => a.numero - b.numero)
      .find(
        (u) =>
          u.modoReserva === 'RESERVA_DIRETA' &&
          !u.guardado &&
          !ocupadas.has(u.id) &&
          !tentadas.has(u.id) &&
          chaveDaCategoria(descricaoDaUnidade(u, temporada)) === chave,
      ) ?? null
  );
}

// ---------------------------------------------------------------------------
// Estado de um lote (período)
// ---------------------------------------------------------------------------

export interface UnidadeDoLote {
  id: string;
  modoReserva: ModoReserva | string;
  /** O quarto reserva da diretoria (26/12/2026): fora do link e do sorteio. */
  guardado?: boolean | null;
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
 *
 * O quarto guardado pela diretoria não conta em nada disto (26/12/2026): não é
 * vaga direta nem de sorteio, livre ou com alguém alocado nele. Um lote de 6
 * com 1 guardado é, para quem reserva ou concorre, um lote de 5.
 */
export function estadoDoLote(unidades: UnidadeDoLote[], ocupadas: ReadonlySet<string>): EstadoDoLote {
  const oferecidas = unidades.filter((u) => !u.guardado);
  const diretas = oferecidas.filter((u) => u.modoReserva === 'RESERVA_DIRETA');
  const sorteio = oferecidas.filter((u) => u.modoReserva === 'SORTEIO_OU_MANUAL');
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
// O quarto reserva da diretoria (26/12/2026)
// ---------------------------------------------------------------------------

/**
 * Por que ESTE quarto não pode ser guardado agora (null = pode).
 *
 * NINGUÉM SAI DA VAGA: quarto com reserva não se guarda — "decidimos não tirar
 * ninguém". E o sorteio que já tem gente inscrita não fica sem quarto nenhum:
 * guardar encolhe o sorteio, não o cancela por baixo de quem se inscreveu.
 *
 * A tela faz a mesma pergunta antes de oferecer o quarto (lib/colonia-guardados
 * .ts, teste gêmeo); esta é a resposta que vale, dada dentro das travas.
 */
export function motivoParaNaoGuardar(q: {
  /** "Quarto 6" — como a tela e o comprovante o chamam. */
  nome: string;
  lote: number;
  ocupado: boolean;
  modoReserva: ModoReserva | string;
  /** Vagas de sorteio livres e não guardadas do lote, CONTANDO esta. */
  sorteioLivres: number;
  /** Inscritos esperando o sorteio deste lote. */
  naFila: number;
}): string | null {
  if (q.ocupado) return `${q.nome} do Lote ${q.lote} já tem reserva: ninguém sai da vaga.`;
  if (q.modoReserva === 'SORTEIO_OU_MANUAL' && q.naFila > 0 && q.sorteioLivres <= 1)
    return `${q.nome} é o último do sorteio do Lote ${q.lote}, que já tem ${q.naFila} ${q.naFila === 1 ? 'pessoa inscrita' : 'pessoas inscritas'}.`;
  return null;
}

/**
 * Esta acomodação é O quarto reserva da temporada? Sim quando está guardada em
 * algum lote e, nos outros, só não está onde já tem gente. É o que um lote
 * NOVO copia, e a temporada seguinte: com o Quarto 6 guardado em todos menos
 * no lote que esgotou, o próximo também nasce com ele guardado. Um lote que a
 * diretoria guardou inteiro é exceção daquela data, não a regra da temporada.
 */
export function guardadaNaTemporada(porLote: readonly { guardado: boolean; ocupado: boolean }[]): boolean {
  return porLote.some((q) => q.guardado) && porLote.every((q) => q.guardado || q.ocupado);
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
  /**
   * Lote só de sorteio — o fim de semana (24/12/2026). Ausente = fica como
   * está (a tela anterior, na janela de troca, não sabe dele); num lote novo,
   * ausente é o lote de sempre.
   */
  sorteio?: boolean;
}

/**
 * O jeito de reservar de uma acomodação NUM lote: no lote só de sorteio,
 * todas são sorteadas; nos outros, cada uma tem o seu.
 */
export function modoNoLote(loteSoSorteio: boolean, modoDaUnidade: ModoReserva): ModoReserva {
  return loteSoSorteio ? 'SORTEIO_OU_MANUAL' : modoDaUnidade;
}

export interface UnidadePedida {
  numero: number;
  climatizacao: Climatizacao;
  modoReserva: ModoReserva;
  /**
   * O que ela é (desde 24/12/2026). Ausente = a tela anterior, que só sabe
   * "ar ou ventilador" e o modo — vale na janela de troca do deploy.
   */
  descricao?: DescricaoDaUnidade;
  /**
   * Nasce guardada para a diretoria (26/12/2026): vale para os quartos que este
   * salvamento CRIAR — temporada nova, lote novo, acomodação nova —, que assim
   * nunca passam pelo link abertos. Nos que já existem não mexe: guardar e
   * liberar é no painel, um a um e com quem está na fila à vista.
   */
  guardada?: boolean;
}

/** [1] → "Lote 1"; [1, 3, 4] → "Lotes 1, 3 e 4". */
export function emLotes(numeros: readonly number[]): string {
  const n = [...numeros].sort((a, b) => a - b);
  if (n.length === 1) return `Lote ${n[0]}`;
  return `Lotes ${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}`;
}

const MAX_COMODIDADES = 15;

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
  const nomes = new Map<string, string>();
  for (const u of unidades) {
    if (!Number.isInteger(u.numero) || u.numero < 1 || u.numero > 999) return ['Número de acomodação inválido.'];
    if (vistos.has(u.numero)) return [`O número ${u.numero} aparece duas vezes nas acomodações.`];
    vistos.add(u.numero);
    if (!u.descricao) continue;
    const d = u.descricao;
    if (!(TIPOS_DE_ACOMODACAO as readonly string[]).includes(d.tipo))
      return [`Tipo de acomodação desconhecido: ${d.tipo}. Use Quarto, Apartamento ou Chalé.`];
    if (!d.nome.trim()) return ['Toda acomodação precisa de um nome (ex.: Chalé 2).'];
    // Dois "Chalé 2" no comprovante e a recepção não sabe para qual mandar.
    const chave = normalizarTexto(d.nome);
    if (nomes.has(chave)) return [`O nome ${d.nome.trim()} aparece duas vezes nas acomodações. Cada uma precisa de um nome só dela.`];
    nomes.set(chave, d.nome);
    if (d.comodidades.length > MAX_COMODIDADES) return [`${d.nome}: no máximo ${MAX_COMODIDADES} itens no que tem.`];
    if (d.capacidade !== null && (!Number.isInteger(d.capacidade) || d.capacidade < 1 || d.capacidade > 30))
      return [`${d.nome}: a lotação vai de 1 a 30 pessoas.`];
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
  /** Lote só de sorteio. Ausente = o lote de sempre. */
  sorteio?: boolean;
}

export interface UnidadeAtual {
  numero: number;
  climatizacao: Climatizacao;
  modoReserva: ModoReserva;
  /** O que ela é hoje — já resolvido para as de julho de 2026 (`descricaoDaUnidade`). */
  descricao: DescricaoDaUnidade;
  /** Reservas (QUALQUER status) nesta acomodação, somando todos os lotes. */
  historico: number;
  /** Os lotes em que ela está guardada para a diretoria (números). */
  guardadaNos?: number[];
  /** É o quarto reserva da temporada (ver `guardadaNaTemporada`): o lote novo nasce com ela guardada. */
  guardada?: boolean;
}

export interface EstruturaAtual {
  lotes: LoteAtual[];
  unidades: UnidadeAtual[];
  /** Inscritos aguardando o sorteio + suplentes na fila, na temporada inteira. */
  filaDoSorteio: number;
}

export interface PlanoDeEstrutura {
  lotesRemover: string[];
  lotesAtualizar: { id: string; dataInicio: Date; dataFim: Date; sorteio: boolean }[];
  lotesCriar: { dataInicio: Date; dataFim: Date; sorteio: boolean }[];
  /** Lotes que mudaram de jeito (direto ⇄ só sorteio): as acomodações deles se refazem. */
  lotesRemodelar: string[];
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
  const lotesRemodelar: string[] = [];
  for (const p of pedido.periodos) {
    if (!p.id) {
      lotesCriar.push({ dataInicio: p.dataInicio, dataFim: p.dataFim, sorteio: p.sorteio === true });
      continue;
    }
    const l = lotesPorId.get(p.id)!;
    const eraSorteio = l.sorteio === true;
    const sorteio = p.sorteio ?? eraSorteio;
    const mudouData =
      l.dataInicio.getTime() !== p.dataInicio.getTime() || l.dataFim.getTime() !== p.dataFim.getTime();
    const mudouJeito = sorteio !== eraSorteio;
    if (!mudouData && !mudouJeito) continue;
    if (l.historico > 0) {
      // Quem reservou direto num lote não vira sorteio por baixo dele, e a
      // fila de um lote de sorteio não é descartada por uma troca na tela.
      if (mudouData) erros.push(`${rotuloLote(l)} já tem reservas registradas: as datas dele ficam como estão.`);
      if (mudouJeito)
        erros.push(
          `${rotuloLote(l)} já tem ${eraSorteio ? 'inscritos no sorteio' : 'reservas registradas'}: continua ${eraSorteio ? 'só de sorteio' : 'com reserva direta'}.`,
        );
      continue;
    }
    lotesAtualizar.push({ id: l.id, dataInicio: p.dataInicio, dataFim: p.dataFim, sorteio });
    if (mudouJeito) lotesRemodelar.push(l.id);
  }

  const atuaisPorNumero = new Map(atual.unidades.map((u) => [u.numero, u]));
  const pedidasPorNumero = new Map(pedido.unidades.map((u) => [u.numero, u]));
  const ehSorteio = (u: { modoReserva: string }) => u.modoReserva === 'SORTEIO_OU_MANUAL';

  // Num lote só de sorteio TODA acomodação é vaga do sorteio: quem já se
  // inscreveu contou com elas, então nenhuma sai da temporada.
  const loteDeSorteioUsado = atual.lotes.find((l) => l.sorteio && l.historico > 0);

  const unidadesRemover: number[] = [];
  const unidadesAtualizar: UnidadePedida[] = [];
  const unidadesCriar: UnidadePedida[] = [];
  for (const u of atual.unidades) {
    // As mensagens dizem o NOME ("Chalé 2"), que é o que está no comprovante.
    const nome = u.descricao.nome;
    const pedida = pedidasPorNumero.get(u.numero);
    if (!pedida) {
      if (u.historico > 0) erros.push(`${nome} já tem reservas registradas e não pode sair da temporada.`);
      else if (ehSorteio(u) && atual.filaDoSorteio > 0)
        erros.push(`${nome} é de sorteio e há gente na fila do sorteio: fica na temporada.`);
      else if (loteDeSorteioUsado)
        erros.push(`${nome} é uma das vagas do lote ${loteDeSorteioUsado.numero}, que é só de sorteio e já tem gente nele: fica na temporada.`);
      else if (u.guardadaNos?.length)
        // Tirá-la levaria junto, calada, a vaga que a diretoria separou.
        erros.push(`${nome} está guardado para a diretoria (${emLotes(u.guardadaNos)}): libere no painel antes de tirar da temporada.`);
      else unidadesRemover.push(u.numero);
      continue;
    }
    const sorteioComFila = ehSorteio(u) && !ehSorteio(pedida) && atual.filaDoSorteio > 0;
    if (!pedida.descricao) {
      // A tela anterior: só ar/ventilador e o modo, com as regras de antes.
      const mudou = pedida.climatizacao !== u.climatizacao || pedida.modoReserva !== u.modoReserva;
      if (!mudou) continue;
      if (u.historico > 0) erros.push(`${nome} já tem reservas registradas: o tipo dele fica como está.`);
      else if (sorteioComFila) erros.push(`${nome} é de sorteio e há gente na fila do sorteio: continua de sorteio.`);
      else unidadesAtualizar.push(pedida);
      continue;
    }
    const d = pedida.descricao;
    const a = u.descricao;
    const mudou =
      pedida.modoReserva !== u.modoReserva ||
      d.tipo !== a.tipo ||
      d.nome !== a.nome ||
      JSON.stringify(d.comodidades) !== JSON.stringify(a.comodidades) ||
      d.capacidade !== a.capacidade ||
      (d.camas ?? '') !== (a.camas ?? '') ||
      (d.detalhe ?? '') !== (a.detalhe ?? '');
    if (!mudou) continue;
    if (u.historico > 0) {
      // O que o filiado viu ao reservar não muda por baixo dele: o tipo, o
      // nome (está no comprovante) e o jeito de reservar ficam; o que tem
      // dentro só cresce. Camas, lotação e detalhe são texto: corrigir é permitido.
      const identidade =
        pedida.modoReserva !== u.modoReserva ||
        normalizarTexto(d.tipo) !== normalizarTexto(a.tipo) ||
        normalizarTexto(d.nome) !== normalizarTexto(a.nome);
      const tiradas = a.comodidades.filter(
        (c) => !d.comodidades.some((x) => normalizarTexto(x) === normalizarTexto(c)),
      );
      if (identidade) {
        erros.push(`${nome} já tem reservas registradas: o tipo, o nome e o jeito de reservar ficam como estão.`);
        continue;
      }
      if (tiradas.length) {
        erros.push(`${nome} já tem reservas registradas: dá para acrescentar ao que tem nele, não tirar (${tiradas.join(', ')}).`);
        continue;
      }
    }
    if (sorteioComFila) erros.push(`${nome} é de sorteio e há gente na fila do sorteio: continua de sorteio.`);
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
    plano: {
      lotesRemover, lotesAtualizar, lotesCriar, lotesRemodelar, unidadesRemover, unidadesAtualizar, unidadesCriar, numeracao,
    },
    erros: [],
  };
}

// ---------------------------------------------------------------------------
// O formulário da reserva (24/12/2026) — "obviamente vir um padrão, mas que a
// gente possa personalizar e estruturar"
// ---------------------------------------------------------------------------
//
// O padrão é o formulário de julho de 2026. A diretoria pode deixar alguns
// campos OPCIONAIS ou nem perguntar, e acrescentar perguntas da temporada.
// Nome, CPF, telefone e formação ficam sempre: o CPF é a trava de uma reserva
// por pessoa, o telefone é como a secretaria acha alguém, e a formação diz o
// sufixo do COREN (e é coluna obrigatória no banco — não se inventa uma).
//
// A MESMA normalização da tela (lib/colonia-formulario.ts): a página monta o
// formulário com ela e o servidor confere a reserva com ela. Teste gêmeo nos
// dois lados.

export type ModoDoCampo = 'obrigatorio' | 'opcional' | 'oculto';
export const MODOS_DO_CAMPO: readonly ModoDoCampo[] = ['obrigatorio', 'opcional', 'oculto'];

/** Os campos do padrão que a diretoria pode ajustar. */
export const CAMPOS_AJUSTAVEIS = ['dataNascimento', 'coren', 'email', 'localTrabalho', 'cidade'] as const;
export type CampoAjustavel = (typeof CAMPOS_AJUSTAVEIS)[number];

export const TIPOS_DE_PERGUNTA = ['texto', 'sim_nao', 'escolha', 'numero'] as const;
export type TipoDePergunta = (typeof TIPOS_DE_PERGUNTA)[number];

export interface PerguntaDoFormulario {
  /** Estável: a resposta casa com a pergunta mesmo que o texto dela mude. */
  id: string;
  tipo: TipoDePergunta;
  rotulo: string;
  ajuda: string | null;
  obrigatoria: boolean;
  /** Só na de escolha: 2 a 12 opções. */
  opcoes: string[];
}

export interface FormularioDaTemporada {
  campos: Record<CampoAjustavel, ModoDoCampo>;
  perguntas: PerguntaDoFormulario[];
}

/** O formulário de julho de 2026 — o que vale quando a temporada não diz nada. */
export const FORMULARIO_PADRAO: FormularioDaTemporada = {
  campos: { dataNascimento: 'obrigatorio', coren: 'obrigatorio', email: 'opcional', localTrabalho: 'obrigatorio', cidade: 'obrigatorio' },
  perguntas: [],
};

export const MAX_PERGUNTAS = 10;
export const MAX_OPCOES = 12;
const MAX_RESPOSTA_TEXTO = 500;

const textoLimpo = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * O formulário gravado (JSON solto) → o formulário que vale. Nada gravado é o
 * padrão; modo desconhecido vira o do padrão; pergunta sem texto, de tipo
 * desconhecido, repetida ou de escolha com menos de 2 opções é descartada.
 */
export function formularioDaTemporada(gravado: unknown): FormularioDaTemporada {
  const bruto = (gravado && typeof gravado === 'object' ? gravado : {}) as { campos?: unknown; perguntas?: unknown };
  const camposBrutos = (bruto.campos && typeof bruto.campos === 'object' ? bruto.campos : {}) as Record<string, unknown>;
  const campos = { ...FORMULARIO_PADRAO.campos };
  for (const c of CAMPOS_AJUSTAVEIS) {
    const modo = camposBrutos[c];
    if (typeof modo === 'string' && (MODOS_DO_CAMPO as readonly string[]).includes(modo)) campos[c] = modo as ModoDoCampo;
  }
  const perguntas: PerguntaDoFormulario[] = [];
  const ids = new Set<string>();
  const rotulos = new Set<string>();
  for (const p of Array.isArray(bruto.perguntas) ? bruto.perguntas : []) {
    if (perguntas.length >= MAX_PERGUNTAS) break;
    if (!p || typeof p !== 'object') continue;
    const q = p as Record<string, unknown>;
    const id = textoLimpo(q.id, 40);
    const tipo = q.tipo as TipoDePergunta;
    const rotulo = textoLimpo(q.rotulo, 120);
    if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) continue;
    if (!(TIPOS_DE_PERGUNTA as readonly string[]).includes(tipo)) continue;
    if (!rotulo || rotulos.has(normalizarTexto(rotulo))) continue;
    const opcoes = tipo === 'escolha'
      ? limparComodidades((Array.isArray(q.opcoes) ? q.opcoes : []).map((o) => textoLimpo(o, 60))).slice(0, MAX_OPCOES)
      : [];
    if (tipo === 'escolha' && opcoes.length < 2) continue;
    ids.add(id);
    rotulos.add(normalizarTexto(rotulo));
    perguntas.push({ id, tipo, rotulo, ajuda: textoLimpo(q.ajuda, 200) || null, obrigatoria: q.obrigatoria === true, opcoes });
  }
  return { campos, perguntas };
}

/** O formulário é o padrão? Então a coluna fica vazia (vazio = o de sempre). */
export function ehFormularioPadrao(f: FormularioDaTemporada): boolean {
  return f.perguntas.length === 0 && CAMPOS_AJUSTAVEIS.every((c) => f.campos[c] === FORMULARIO_PADRAO.campos[c]);
}

/**
 * O que a diretoria mandou salvar, conferido. Diferente de `formularioDaTemporada`
 * (que descarta calado o que não presta, para ler o gravado), aqui a recusa
 * DIZ o que está errado — quem monta o formulário precisa saber.
 */
export function errosDoFormulario(
  pedido: { perguntas?: readonly { id?: string; tipo?: string; rotulo?: string; opcoes?: readonly string[] | null }[] | null } | null | undefined,
): string[] {
  const perguntas = pedido?.perguntas ?? [];
  if (perguntas.length > MAX_PERGUNTAS) return [`No máximo ${MAX_PERGUNTAS} perguntas no formulário.`];
  const ids = new Set<string>();
  const rotulos = new Set<string>();
  for (const p of perguntas) {
    const rotulo = textoLimpo(p.rotulo, 120);
    if (!rotulo) return ['Toda pergunta do formulário precisa de um texto.'];
    if (rotulos.has(normalizarTexto(rotulo))) return [`A pergunta "${rotulo}" aparece duas vezes no formulário.`];
    rotulos.add(normalizarTexto(rotulo));
    const id = textoLimpo(p.id, 40);
    if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) return ['Há uma pergunta do formulário sem identificação — recarregue a página.'];
    ids.add(id);
    if (p.tipo === 'escolha') {
      const opcoes = limparComodidades((p.opcoes ?? []).map((o) => textoLimpo(o, 60)));
      if (opcoes.length < 2) return [`"${rotulo}": dê ao menos 2 opções para escolher.`];
      if (opcoes.length > MAX_OPCOES) return [`"${rotulo}": no máximo ${MAX_OPCOES} opções.`];
    }
  }
  return [];
}

/** Os dados do padrão como chegam na reserva (todos opcionais no DTO desde 24/12/2026). */
export interface DadosDoCheckout {
  dataNascimento?: string | null;
  coren?: string | null;
  email?: string | null;
  localTrabalho1?: string | null;
  localTrabalho2?: string | null;
  cidade?: string | null;
  estado?: string | null;
}

const vazio = (v: string | null | undefined) => !(v ?? '').trim();

/**
 * O que falta no checkout PÚBLICO pelo formulário da temporada (null = nada).
 * O DTO deixou estes campos opcionais para a temporada poder não pedi-los: a
 * obrigação agora mora aqui — e no padrão eles continuam obrigatórios.
 */
export function faltaNoCheckout(f: FormularioDaTemporada, d: DadosDoCheckout): string | null {
  const exige = (c: CampoAjustavel) => f.campos[c] === 'obrigatorio';
  if (exige('dataNascimento') && vazio(d.dataNascimento)) return 'Informe a data de nascimento.';
  if (exige('coren') && vazio(d.coren)) return 'Informe o número do COREN.';
  if (exige('email') && vazio(d.email)) return 'Informe o e-mail.';
  if (exige('localTrabalho') && vazio(d.localTrabalho1)) return 'Informe o local de trabalho.';
  if (exige('cidade') && (vazio(d.cidade) || vazio(d.estado))) return 'Informe a cidade e a UF.';
  return null;
}

/**
 * Os valores que vão para as colunas. O que a temporada NÃO pergunta não é
 * gravado nem se vier (o formulário da tela não o mostrou: seria dado que a
 * pessoa não sabe que deu). Coluna obrigatória no banco recebe '' — e a
 * comparação com o cadastro do filiado ignora valor vazio, então nunca propõe
 * apagar o que o cadastro tem.
 */
export function valoresDoCheckout(f: FormularioDaTemporada | null, d: DadosDoCheckout) {
  const pede = (c: CampoAjustavel) => !f || f.campos[c] !== 'oculto';
  const texto = (v: string | null | undefined) => (v ?? '').trim();
  return {
    dataNascimento: pede('dataNascimento') ? d.dataNascimento || null : null,
    coren: pede('coren') ? texto(d.coren) || null : null,
    email: pede('email') ? texto(d.email) || null : null,
    localTrabalho1: pede('localTrabalho') ? texto(d.localTrabalho1) : '',
    localTrabalho2: pede('localTrabalho') ? texto(d.localTrabalho2) || null : null,
    cidade: pede('cidade') ? texto(d.cidade) : '',
    estado: pede('cidade') ? texto(d.estado).toUpperCase() : '',
  };
}

/** Uma resposta gravada: com o texto da pergunta do dia. */
export interface RespostaGravada {
  id: string;
  pergunta: string;
  resposta: string;
}

/**
 * As respostas às perguntas da temporada, conferidas e prontas para gravar.
 * Pergunta obrigatória sem resposta, escolha fora das opções ou número que
 * não é número → a frase do erro. Resposta a pergunta que não existe é
 * ignorada; opcional em branco não entra.
 */
export function respostasDoCheckout(
  f: FormularioDaTemporada,
  bruto: Record<string, unknown> | null | undefined,
): { respostas: RespostaGravada[]; erro: null } | { respostas: null; erro: string } {
  const respostas: RespostaGravada[] = [];
  for (const p of f.perguntas) {
    const v = bruto?.[p.id];
    let resposta = '';
    if (p.tipo === 'texto') {
      if (v != null && typeof v !== 'string') return { respostas: null, erro: `Resposta inválida em "${p.rotulo}".` };
      const t = (v ?? '').trim();
      if (t.length > MAX_RESPOSTA_TEXTO) return { respostas: null, erro: `"${p.rotulo}": no máximo ${MAX_RESPOSTA_TEXTO} letras.` };
      resposta = t;
    } else if (p.tipo === 'sim_nao') {
      const n = typeof v === 'boolean' ? (v ? 'sim' : 'nao') : normalizarTexto(typeof v === 'string' ? v : '');
      if (n && n !== 'sim' && n !== 'nao') return { respostas: null, erro: `Responda "${p.rotulo}" com sim ou não.` };
      resposta = n === 'sim' ? 'Sim' : n === 'nao' ? 'Não' : '';
    } else if (p.tipo === 'escolha') {
      const n = normalizarTexto(typeof v === 'string' ? v : '');
      const opcao = p.opcoes.find((o) => normalizarTexto(o) === n);
      if (n && !opcao) return { respostas: null, erro: `"${p.rotulo}": escolha uma das opções.` };
      resposta = opcao ?? '';
    } else {
      const t = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
      if (t && !/^\d{1,3}$/.test(t)) return { respostas: null, erro: `"${p.rotulo}": informe um número de 0 a 999.` };
      resposta = t ? String(Number(t)) : '';
    }
    if (!resposta) {
      if (p.obrigatoria) return { respostas: null, erro: `Responda: ${p.rotulo}` };
      continue;
    }
    respostas.push({ id: p.id, pergunta: p.rotulo, resposta });
  }
  return { respostas, erro: null };
}

/** As respostas gravadas (JSON solto) → a lista; o que não tiver a forma certa fica de fora. */
export function respostasGravadas(gravado: unknown): RespostaGravada[] {
  if (!Array.isArray(gravado)) return [];
  return gravado
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
    .map((r) => ({ id: String(r.id ?? ''), pergunta: String(r.pergunta ?? ''), resposta: String(r.resposta ?? '') }))
    .filter((r) => r.pergunta && r.resposta);
}

/**
 * As colunas das perguntas na planilha: as do formulário de hoje, na ordem
 * dele, e depois as que só existem em respostas antigas (pergunta removida) —
 * com o texto do dia em que foram respondidas.
 */
export function colunasDasPerguntas(f: FormularioDaTemporada, respostas: readonly RespostaGravada[][]): { id: string; titulo: string }[] {
  const colunas = f.perguntas.map((p) => ({ id: p.id, titulo: p.rotulo }));
  const vistos = new Set(colunas.map((c) => c.id));
  for (const lista of respostas)
    for (const r of lista)
      if (!vistos.has(r.id)) {
        vistos.add(r.id);
        colunas.push({ id: r.id, titulo: r.pergunta });
      }
  return colunas;
}

// ---------------------------------------------------------------------------
// Quem tem reserva não participa do sorteio (26/12/2026)
// ---------------------------------------------------------------------------
//
// "Quem reserva o quarto em um lote livre não pode participar do sorteio,
// porque aí a pessoa só estaria segurando a vaga." Pelo CPF a trava já
// existia; o que faltava é que ninguém conferia se o CPF digitado EXISTE —
// recusada, a pessoa trocava um número e entrava. Então a pergunta deixou de
// ser "é o mesmo CPF?" e virou "é a mesma pessoa?", e a resposta é UMA só
// para a inscrição, o sorteio, a chamada do suplente e o painel.

/** O que se repete entre uma reserva e uma inscrição, do mais forte ao mais fraco. */
export const SINAIS_DE_PESSOA = ['cpf', 'nome', 'nascimento', 'coren', 'telefone', 'email'] as const;
export type SinalDePessoa = (typeof SINAIS_DE_PESSOA)[number];

export interface PessoaDaColonia {
  cpf: string;
  nomeCompleto: string;
  dataNascimento: Date | null;
  telefone: string;
  coren: string | null;
  formacao: string;
  email: string | null;
}

export interface Semelhanca {
  /** É a mesma pessoa. `false` = só algo em comum (casal, mãe e filha): quem decide é a diretoria. */
  certeza: boolean;
  sinais: SinalDePessoa[];
}

const PARTICULAS_DO_NOME = new Set(['da', 'das', 'de', 'do', 'dos', 'e']);
const soNumeros = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');
const tudoIgual = (d: string) => /^(\d)\1*$/.test(d);

/** Cada dado do jeito que se compara; '' = não serve para comparar. */
function fichaDaPessoa(p: PessoaDaColonia): Record<SinalDePessoa, string> {
  const nome = normalizarTexto(p.nomeCompleto).replace(/[^a-z ]/g, '').split(' ').filter((x) => x && !PARTICULAS_DO_NOME.has(x));
  const fone = soNumeros(p.telefone).replace(/^55(?=\d{10,11}$)/, '');
  const coren = soNumeros(p.coren).replace(/^0+/, '');
  return {
    cpf: soNumeros(p.cpf),
    // "Maria" sozinha não é nome completo.
    nome: nome.length > 1 ? nome.join(' ') : '',
    nascimento: p.dataNascimento ? p.dataNascimento.toISOString().slice(0, 10) : '',
    // O número é por categoria: 123456-ENF e 123456-TEC são pessoas diferentes.
    coren: coren && !tudoIgual(coren) ? `${coren}-${p.formacao}` : '',
    // DDD + os 8 finais: com ou sem o nono dígito é o mesmo aparelho.
    telefone: fone.length >= 10 && !tudoIgual(fone.slice(2)) ? fone.slice(0, 2) + fone.slice(-8) : '',
    email: (p.email ?? '').trim().toLowerCase(),
  };
}

function compararFichas(a: Record<SinalDePessoa, string>, b: Record<SinalDePessoa, string>): Semelhanca | null {
  const sinais = SINAIS_DE_PESSOA.filter((s) => a[s] !== '' && a[s] === b[s]);
  // Nascer no mesmo dia, sozinho, é coincidência.
  if (!sinais.some((s) => s !== 'nascimento')) return null;
  const tem = (s: SinalDePessoa) => sinais.includes(s);
  const nasceuEmOutroDia = a.nascimento !== '' && b.nascimento !== '' && !tem('nascimento');
  return {
    certeza:
      tem('cpf') ||
      (tem('nome') && (tem('nascimento') || tem('coren'))) ||
      // Mãe e filha de mesmo nome dividem o telefone, não o aniversário.
      (tem('nome') && !nasceuEmOutroDia && (tem('telefone') || tem('email'))) ||
      // O nome mudou (casou, abreviou), o registro e o nascimento não.
      (tem('coren') && tem('nascimento')),
    sinais,
  };
}

/** O que a reserva e a inscrição têm em comum; null = nada que identifique. */
export function mesmaPessoa(a: PessoaDaColonia, b: PessoaDaColonia): Semelhanca | null {
  return compararFichas(fichaDaPessoa(a), fichaDaPessoa(b));
}

export interface Cruzamento extends Semelhanca {
  reservaId: string;
  inscricaoId: string;
}

/** Toda reserva de pé contra toda inscrição que ainda espera um sorteio. */
export function cruzarComOSorteio(
  reservas: readonly (PessoaDaColonia & { id: string })[],
  inscricoes: readonly (PessoaDaColonia & { id: string })[],
): Cruzamento[] {
  const fichas = reservas.map((r) => ({ id: r.id, ficha: fichaDaPessoa(r) }));
  return inscricoes.flatMap((i) => {
    const ficha = fichaDaPessoa(i);
    return fichas.flatMap((r) => {
      const s = compararFichas(r.ficha, ficha);
      return s ? [{ reservaId: r.id, inscricaoId: i.id, ...s }] : [];
    });
  });
}

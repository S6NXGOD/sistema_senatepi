/**
 * A TEMPORADA DA COLÔNIA CONFIGURADA PELA TELA (23/12/2026) — as contas puras.
 *
 * Julho de 2026 foi criado por código (5 períodos de 2 noites × 6 quartos, o
 * quarto 6 de sorteio, Luís Correia escrito na página). A próxima temporada a
 * diretoria monta aqui: escolhe o primeiro check-in e o resto sai sozinho do
 * que valeu na temporada anterior.
 *
 * Tudo em horário de TERESINA, explicitamente: o contêiner roda em UTC e um
 * navegador fora do Piauí também não pode empurrar o check-in uma hora.
 */

export const FUSO_COLONIA = 'America/Fortaleza';
const OFFSET = '-03:00'; // Teresina não tem horário de verão

export const NOMES_DE_UNIDADE = ['Quarto', 'Chalé', 'Apartamento'] as const;
export type NomeDeUnidade = (typeof NOMES_DE_UNIDADE)[number];

export type Climatizacao = 'AR_CONDICIONADO' | 'VENTILADOR';
export type ModoReserva = 'RESERVA_DIRETA' | 'SORTEIO_OU_MANUAL';

export interface UnidadeConfig {
  numero: number;
  climatizacao: Climatizacao;
  modoReserva: ModoReserva;
  /** Tem reserva (ou é de sorteio com fila): não muda nem some. */
  travada?: boolean;
}

export interface PeriodoConfig {
  /** Lote que já existe; ausente = período novo. */
  id?: string;
  /** O número gravado (o do painel e do comprovante); ausente = período novo. */
  numero?: number;
  dataInicio: string; // ISO
  dataFim: string; // ISO
  travado?: boolean;
}

/**
 * Como a tela chama cada período. Sem reserva em lugar nenhum, o servidor
 * renumera tudo pela data — vale a posição. Com reserva, os números já saíram
 * em comprovante e ficam: o existente mostra o SEU número e o novo ganha o
 * próximo livre só ao salvar ("Período novo").
 */
export function rotuloDoPeriodo(p: PeriodoConfig, indice: number, algumTravado: boolean): string {
  if (!algumTravado) return `Lote ${indice + 1}`;
  return p.id && p.numero ? `Lote ${p.numero}` : 'Lote novo';
}

// ---------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------

/** "2027-01-08" + "14:00" → "2027-01-08T14:00:00-03:00". */
export function isoTeresina(data: string, hora: string): string {
  return `${data}T${hora.length === 5 ? hora : hora.slice(0, 5)}:00${OFFSET}`;
}

/** ISO → { data: "2027-01-08", hora: "14:00" } no relógio de Teresina (para os inputs). */
export function partesTeresina(iso: string): { data: string; hora: string } {
  const d = new Date(iso);
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO_COLONIA, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const p = (t: string) => f.find((x) => x.type === t)?.value ?? '';
  return { data: `${p('year')}-${p('month')}-${p('day')}`, hora: `${p('hour')}:${p('minute')}` };
}

/** Soma dias a uma data de calendário ("2027-01-08" + 2 → "2027-01-10"). */
export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split('-').map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + dias));
  return t.toISOString().slice(0, 10);
}

/** Noites entre check-in e check-out: dias de CALENDÁRIO em Teresina (10/07 → 12/07 = 2). */
export function noitesEntre(inicioIso: string, fimIso: string): number {
  const a = partesTeresina(inicioIso).data;
  const b = partesTeresina(fimIso).data;
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

export function rotuloNoites(n: number): string {
  return n === 1 ? '1 noite' : `${n} noites`;
}

export interface RegraDePeriodos {
  primeiroCheckin: string; // "2027-01-08"
  quantidade: number;
  noites: number;
  horaCheckin: string; // "14:00"
  horaCheckout: string; // "12:00"
}

/**
 * Os períodos em sequência, como em julho: cada grupo sai no dia em que o
 * próximo entra (sai 12h, entra 14h). Mudou uma hora num período só? A lista
 * deixa ajustar um a um depois.
 */
export function gerarPeriodos(r: RegraDePeriodos): PeriodoConfig[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.primeiroCheckin)) return [];
  const qtd = Math.max(0, Math.min(30, Math.floor(r.quantidade)));
  const noites = Math.max(1, Math.min(31, Math.floor(r.noites)));
  const lista: PeriodoConfig[] = [];
  for (let i = 0; i < qtd; i++) {
    const entra = somarDias(r.primeiroCheckin, i * noites);
    const sai = somarDias(entra, noites);
    lista.push({ dataInicio: isoTeresina(entra, r.horaCheckin), dataFim: isoTeresina(sai, r.horaCheckout) });
  }
  return lista;
}

/** O que mais se repete numa lista (empate: o primeiro que apareceu). */
function maisFrequente<T>(itens: T[], fallback: T): T {
  if (itens.length === 0) return fallback;
  const conta = new Map<T, number>();
  for (const i of itens) conta.set(i, (conta.get(i) ?? 0) + 1);
  let melhor = itens[0];
  for (const i of itens) if ((conta.get(i) ?? 0) > (conta.get(melhor) ?? 0)) melhor = i;
  return melhor;
}

/**
 * A regra que a temporada anterior seguiu — para a nova começar igual.
 * Julho de 2026: 5 períodos, 2 noites, entra 14h (o 1º entrou 10h — exceção,
 * a moda ignora), sai 12h.
 */
export function regraDaAnterior(periodos: { dataInicio: string; dataFim: string }[]): Omit<RegraDePeriodos, 'primeiroCheckin'> {
  return {
    quantidade: periodos.length || 5,
    noites: maisFrequente(periodos.map((p) => noitesEntre(p.dataInicio, p.dataFim)), 2),
    horaCheckin: maisFrequente(periodos.map((p) => partesTeresina(p.dataInicio).hora), '14:00'),
    horaCheckout: maisFrequente(periodos.map((p) => partesTeresina(p.dataFim).hora), '12:00'),
  };
}

/** Problemas dos períodos para mostrar AO LADO de cada um (índice → frase). */
export function problemasDosPeriodos(periodos: PeriodoConfig[]): Map<number, string> {
  const r = new Map<number, string>();
  periodos.forEach((p, i) => {
    const a = Date.parse(p.dataInicio);
    const b = Date.parse(p.dataFim);
    if (Number.isNaN(a) || Number.isNaN(b)) r.set(i, 'Preencha as duas datas.');
    else if (b <= a) r.set(i, 'O check-out está antes do check-in.');
    else if (b - a > 31 * 86_400_000) r.set(i, 'Passa de 31 dias.');
  });
  const ordem = periodos
    .map((p, i) => ({ i, a: Date.parse(p.dataInicio), b: Date.parse(p.dataFim) }))
    .filter((x) => !Number.isNaN(x.a) && !Number.isNaN(x.b))
    .sort((x, y) => x.a - y.a);
  for (let k = 1; k < ordem.length; k++)
    if (ordem[k].a < ordem[k - 1].b && !r.has(ordem[k].i))
      r.set(ordem[k].i, 'Começa antes do lote anterior terminar.');
  return r;
}

// ---------------------------------------------------------------------------
// Nome e link
// ---------------------------------------------------------------------------

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** "2027-01-08" → "Colônia de Janeiro 2027" (o padrão de "Colônia de Julho 2026"). */
export function nomeSugerido(primeiroCheckin: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(primeiroCheckin);
  if (!m) return '';
  return `Colônia de ${MESES[Number(m[2]) - 1]} ${m[1]}`;
}

/** "Colônia de Janeiro 2027" → "janeiro-2027" (o padrão de "julho-2026"). */
export function slugDoNome(nome: string): string {
  return nome
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^colonia-(de-ferias-)?(de-|do-|da-)?/, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

export function slugValido(slug: string): boolean {
  return slug.length >= 3 && slug.length <= 60 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    && !['previa', 'nova', 'novo', 'admin'].includes(slug);
}

// ---------------------------------------------------------------------------
// Acomodações
// ---------------------------------------------------------------------------

export function plural(unidade: string, n: number): string {
  const u = unidade.toLowerCase();
  return n === 1 ? u : `${u}s`;
}

/**
 * Números das acomodações: em sequência enquanto nada tem reserva (é
 * rascunho); com reserva, os números que já saíram em comprovante ficam e as
 * novas entram depois do maior.
 */
export function renumerar(unidades: UnidadeConfig[]): UnidadeConfig[] {
  if (!unidades.some((u) => u.travada)) return unidades.map((u, i) => ({ ...u, numero: i + 1 }));
  const usados = new Set<number>();
  const fixas = unidades.filter((u) => u.travada || u.numero > 0);
  let maior = Math.max(0, ...fixas.map((u) => u.numero));
  return unidades.map((u) => {
    if (u.numero > 0 && !usados.has(u.numero)) {
      usados.add(u.numero);
      return u;
    }
    maior += 1;
    usados.add(maior);
    return { ...u, numero: maior };
  });
}

/** O desenho de julho: 3 com ar + 2 com ventilador diretos, 1 de sorteio. */
export const DESENHO_JULHO: UnidadeConfig[] = [
  { numero: 1, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' },
  { numero: 2, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' },
  { numero: 3, climatizacao: 'AR_CONDICIONADO', modoReserva: 'RESERVA_DIRETA' },
  { numero: 4, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA' },
  { numero: 5, climatizacao: 'VENTILADOR', modoReserva: 'RESERVA_DIRETA' },
  { numero: 6, climatizacao: 'VENTILADOR', modoReserva: 'SORTEIO_OU_MANUAL' },
];

/** "6 chalés em cada lote: 3 com ar e 2 com ventilador para reserva direta, e 1 por sorteio." */
export function resumoDasUnidades(unidades: UnidadeConfig[], unidade: string): string {
  if (unidades.length === 0) return `Nenhum ${unidade.toLowerCase()} ainda.`;
  const diretas = unidades.filter((u) => u.modoReserva === 'RESERVA_DIRETA');
  const ar = diretas.filter((u) => u.climatizacao === 'AR_CONDICIONADO').length;
  const vent = diretas.length - ar;
  const sorteio = unidades.length - diretas.length;
  const partesDiretas = [ar && `${ar} com ar`, vent && `${vent} com ventilador`].filter(Boolean).join(' e ');
  const total = `${unidades.length} ${plural(unidade, unidades.length)} em cada lote`;
  if (!diretas.length) return `${total}, todos por sorteio.`;
  return `${total}: ${partesDiretas} para reserva direta${sorteio ? `, e ${sorteio} por sorteio` : ''}.`;
}

/** Como as telas dizem a acomodação: "Chalé 3", "Quarto 6". */
export function nomeDaAcomodacao(unidade: string | null | undefined, numero: number | null | undefined): string {
  return `${unidade || 'Quarto'}${numero ? ` ${numero}` : ''}`;
}

export function rotuloClimatizacao(c: Climatizacao): string {
  return c === 'AR_CONDICIONADO' ? 'Ar-condicionado' : 'Ventilador';
}

/**
 * O título do sorteio. Uma vaga (julho: "Sorteio do Quarto 6 (Ventilador)");
 * várias ("Sorteio de 2 chalés"); nenhuma → null (a temporada não tem sorteio).
 */
export function tituloDoSorteio(
  vagas: { numero: number; climatizacao: Climatizacao }[],
  unidade: string | null | undefined,
): string | null {
  const u = unidade || 'Quarto';
  if (vagas.length === 0) return null;
  if (vagas.length === 1) return `Sorteio do ${u} ${vagas[0].numero} (${rotuloClimatizacao(vagas[0].climatizacao)})`;
  return `Sorteio de ${vagas.length} ${plural(u, vagas.length)}`;
}

/** As vagas de sorteio de uma lista de acomodações, por número, sem repetir. */
export function vagasDeSorteio<T extends { numero: number; climatizacao: Climatizacao; modoReserva: ModoReserva | string }>(
  lista: T[],
): { numero: number; climatizacao: Climatizacao }[] {
  const vistas = new Map<number, Climatizacao>();
  for (const q of lista) if (q.modoReserva === 'SORTEIO_OU_MANUAL' && !vistas.has(q.numero)) vistas.set(q.numero, q.climatizacao);
  return [...vistas.entries()].sort((a, b) => a[0] - b[0]).map(([numero, climatizacao]) => ({ numero, climatizacao }));
}

// ---------------------------------------------------------------------------
// Exibição de datas (sempre Teresina)
// ---------------------------------------------------------------------------

/** "sex, 08/01 · 14h" */
export function momentoCurto(iso: string): string {
  const d = new Date(iso);
  const dia = d.toLocaleDateString('pt-BR', { timeZone: FUSO_COLONIA, weekday: 'short', day: '2-digit', month: '2-digit' })
    .replace('.', '');
  const hora = d.toLocaleTimeString('pt-BR', { timeZone: FUSO_COLONIA, hour: '2-digit', minute: '2-digit' });
  return `${dia} · ${hora.endsWith(':00') ? `${hora.slice(0, 2)}h` : hora.replace(':', 'h')}`;
}

/** "08/01 a 18/01/2027" — a temporada inteira num card. */
export function intervaloDaTemporada(inicio: string | null | undefined, fim: string | null | undefined): string | null {
  if (!inicio || !fim) return null;
  const f = (iso: string, ano: boolean) => new Date(iso).toLocaleDateString('pt-BR', {
    timeZone: FUSO_COLONIA, day: '2-digit', month: '2-digit', ...(ano ? { year: 'numeric' } : {}),
  });
  return `${f(inicio, false)} a ${f(fim, true)}`;
}

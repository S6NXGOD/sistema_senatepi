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

/**
 * Os tipos de acomodação. Desde 24/12/2026 o tipo é de CADA acomodação: uma
 * temporada pode ter quartos, apartamentos e chalés juntos. Todos masculinos —
 * os textos dizem "o"/"do" sem medo.
 */
export const TIPOS_DE_ACOMODACAO = ['Quarto', 'Apartamento', 'Chalé'] as const;
export type TipoDeAcomodacao = (typeof TIPOS_DE_ACOMODACAO)[number];

export type Climatizacao = 'AR_CONDICIONADO' | 'VENTILADOR';
export type ModoReserva = 'RESERVA_DIRETA' | 'SORTEIO_OU_MANUAL';

/** Uma acomodação como a tela de configuração a edita. */
export interface UnidadeConfig {
  /** Interno: identifica a acomodação em todos os lotes. A tela mostra o `nome`. */
  numero: number;
  /** Como a recepção chama: "Chalé 2", "Apto 101". */
  nome: string;
  tipo: string;
  /** O que tem dentro: "Ar-condicionado", "TV"… */
  comodidades: string[];
  /** Até quantas pessoas; null = não informado. */
  capacidade: number | null;
  camas: string;
  /** Uma linha do que só ela tem ("de frente para o mar"); '' = nada. */
  detalhe?: string;
  modoReserva: ModoReserva;
  /** Tem reserva (ou é de sorteio com fila): o tipo e o nome ficam e ela não sai. */
  travada?: boolean;
  /** Só da tela: o cartão em que ela aparece (não vai ao servidor). */
  grupo?: string;
  /** Só da tela: o nome foi escrito à mão — a numeração automática não o troca. */
  nomeProprio?: boolean;
  /**
   * Só da tela: com reserva, o que ela tinha quando o formulário abriu — o
   * mínimo (quem reservou não perde nada). O que entrou agora pode sair de
   * novo: o cadeado é do que estava GRAVADO, não do que está na tela.
   */
  comodidadesGravadas?: string[];
  /**
   * O quarto reserva da diretoria (26/12/2026): nasce guardado — fora do link e
   * do sorteio — nos lotes que este salvamento CRIAR. Nos que já existem,
   * guardar e liberar é no painel, com quem está na fila à vista.
   */
  guardada?: boolean;
  /** Os lotes (números) em que JÁ está guardada; AUSENTE = acomodação nova, ainda não gravada. */
  guardadaNos?: number[];
}

/** O que a acomodação é, como a API manda (a de julho de 2026 vem resolvida). */
export interface DescricaoDaUnidade {
  tipo: string;
  nome: string;
  comodidades: string[];
  capacidade: number | null;
  camas: string | null;
  /** Desde 24/12/2026 ("de frente para o mar"); a API anterior não manda. */
  detalhe?: string | null;
}

export interface PeriodoConfig {
  /** Lote que já existe; ausente = período novo. */
  id?: string;
  /** O número gravado (o do painel e do comprovante); ausente = período novo. */
  numero?: number;
  dataInicio: string; // ISO
  dataFim: string; // ISO
  travado?: boolean;
  /**
   * Lote só de sorteio — "quem quiser ir entre segunda e sexta pode ir
   * preenchendo no formulário direto, mas pra ir no fim de semana a
   * modalidade é sorteio" (24/12/2026). A diretoria marca lote a lote.
   */
  sorteio?: boolean;
}

/**
 * Os lotes como vão ao servidor. `sorteio` só vai quando é verdade ou quando
 * desfaz um lote que era de sorteio: ausente = fica como está — e a API
 * anterior (na janela de troca do deploy) recusa campo que não conhece, então
 * quem nunca marcou sorteio salva como sempre salvou.
 */
export function periodosParaSalvar(
  periodos: readonly PeriodoConfig[],
  iniciais: readonly PeriodoConfig[],
): { id?: string; dataInicio: string; dataFim: string; sorteio?: boolean }[] {
  const eraSorteio = new Set(iniciais.filter((p) => p.sorteio && p.id).map((p) => p.id!));
  return periodos.map((p) => ({
    ...(p.id ? { id: p.id } : {}),
    dataInicio: p.dataInicio,
    dataFim: p.dataFim,
    ...(p.sorteio || (p.id && eraSorteio.has(p.id)) ? { sorteio: !!p.sorteio } : {}),
  }));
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

// ---------------------------------------------------------------------------
// Os lotes como a diretoria pensa (24/12/2026)
// ---------------------------------------------------------------------------
//
// "Está confuso": o gerador de 23/12 tinha cinco campos soltos (1º check-in,
// lotes, noites, entrada, saída) e uma lista que se DESCOLAVA deles — bastava
// mexer num lote à mão e os campos continuavam dizendo "5 lotes de 2 noites"
// ao lado de UM lote de 10 noites. Agora a LISTA é a verdade e o padrão é LIDO
// dela: cada controle transforma a lista (mover, refazer em sequência, a mesma
// hora para todos) e a frase descreve o que está lá — nunca o que esteve.

/** Os lotes de julho de 2026 sem dado nenhum de onde copiar (banco novo). */
export function lotesPadrao(): PeriodoConfig[] {
  return gerarPeriodos({ primeiroCheckin: '2026-07-10', quantidade: 5, noites: 2, horaCheckin: '14:00', horaCheckout: '12:00' });
}

/**
 * Data que um input pode mandar no meio da digitação: "0002-12-28" é o
 * caminho do ano 2027 sendo digitado. Fora de 2000–2100 é ignorada — além de
 * absurda, o fuso de 1902 tem minutos quebrados e entortaria os horários.
 */
export function dataPlausivel(data: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  return !!m && Number(m[1]) >= 2000 && Number(m[1]) <= 2100;
}

/** Dias de calendário de `a` até `b` ("2026-12-28" → "2027-01-01" = 4). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function valido(iso: string): boolean {
  return !!iso && !Number.isNaN(Date.parse(iso));
}

interface LoteLido {
  indice: number;
  a: number;
  b: number;
  ini: { data: string; hora: string };
  fim: { data: string; hora: string };
}

/** Os lotes com as duas datas em ordem, do primeiro check-in ao último. */
function lotesLidos(periodos: PeriodoConfig[]): LoteLido[] {
  return periodos
    .map((p, indice) => ({ p, indice, a: Date.parse(p.dataInicio), b: Date.parse(p.dataFim) }))
    .filter((x) => !Number.isNaN(x.a) && !Number.isNaN(x.b) && x.b > x.a)
    .sort((x, y) => x.a - y.a)
    .map((x) => ({ indice: x.indice, a: x.a, b: x.b, ini: partesTeresina(x.p.dataInicio), fim: partesTeresina(x.p.dataFim) }));
}

/** O dia do primeiro check-in (Teresina), ou '' se nenhum lote tem data. */
export function primeiroCheckin(periodos: PeriodoConfig[]): string {
  const t = periodos.map((p) => Date.parse(p.dataInicio)).filter((x) => !Number.isNaN(x));
  return t.length ? partesTeresina(new Date(Math.min(...t)).toISOString()).data : '';
}

export interface PadraoDosLotes {
  quantidade: number;
  /** As noites mais comuns. */
  noites: number;
  noitesMin: number;
  noitesMax: number;
  /** Dias livres entre a saída de um lote e a entrada do próximo; 0 = emendado. */
  folga: number;
  horaCheckin: string;
  horaCheckout: string;
  noitesIguais: boolean;
  folgaIgual: boolean;
  /** Quem foge do horário comum (posição na ordem das datas: 0 = o 1º lote). */
  foraDoHorario: { posicao: number; campo: 'inicio' | 'fim'; hora: string }[];
}

/**
 * O padrão LIDO da lista. Julho de 2026: 5 lotes de 2 noites, emendados,
 * entra 14h e sai 12h — com o 1º entrando às 10h, que vira exceção dita.
 */
export function padraoDosLotes(periodos: PeriodoConfig[]): PadraoDosLotes {
  const v = lotesLidos(periodos);
  const noites = v.map((l) => diasEntre(l.ini.data, l.fim.data));
  const folgas = v.slice(1).map((l, k) => diasEntre(v[k].fim.data, l.ini.data));
  const horaCheckin = maisFrequente(v.map((l) => l.ini.hora), '14:00');
  const horaCheckout = maisFrequente(v.map((l) => l.fim.hora), '12:00');
  return {
    quantidade: periodos.length,
    noites: maisFrequente(noites, 2),
    noitesMin: noites.length ? Math.min(...noites) : 0,
    noitesMax: noites.length ? Math.max(...noites) : 0,
    folga: maisFrequente(folgas.filter((f) => f >= 0), 0),
    horaCheckin,
    horaCheckout,
    noitesIguais: new Set(noites).size <= 1,
    folgaIgual: new Set(folgas).size <= 1 && folgas.every((f) => f >= 0),
    foraDoHorario: [
      ...v.map((l, posicao) => ({ posicao, campo: 'inicio' as const, hora: l.ini.hora })).filter((x) => x.hora !== horaCheckin),
      ...v.map((l, posicao) => ({ posicao, campo: 'fim' as const, hora: l.fim.hora })).filter((x) => x.hora !== horaCheckout),
    ],
  };
}

/** "14:00" → "14h"; "09:30" → "9h30". */
export function horaFalada(hora: string): string {
  const [h, m] = hora.split(':');
  if (!h || !m) return hora;
  return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

export interface PartesDaFrase {
  lotes: string; // "5 lotes de 2 noites"
  encaixe: string | null; // "um emendado no outro: …"
  checkin: string; // "14h"
  checkout: string; // "12h"
  excecoes: string | null; // "o 1º lote entra às 10h"
}

/** O padrão em palavras — a tela põe o negrito, o teste confere o texto. */
export function partesDaFrase(p: PadraoDosLotes): PartesDaFrase | null {
  if (p.quantidade === 0 || p.noitesMax === 0) return null;
  const noites = p.noitesIguais ? rotuloNoites(p.noites) : `${p.noitesMin} a ${p.noitesMax} noites`;
  let encaixe: string | null = null;
  if (p.quantidade > 1 && p.folgaIgual)
    encaixe = p.folga === 0
      ? 'um emendado no outro: no dia em que um sai, o próximo entra'
      : `com ${p.folga === 1 ? '1 dia livre' : `${p.folga} dias livres`} entre um e outro`;
  const dita = (x: PadraoDosLotes['foraDoHorario'][number]) =>
    `o ${x.posicao + 1}º lote ${x.campo === 'inicio' ? 'entra' : 'sai'} às ${horaFalada(x.hora)}`;
  const fora = p.foraDoHorario;
  return {
    lotes: `${p.quantidade === 1 ? '1 lote' : `${p.quantidade} lotes`} de ${noites}`,
    encaixe,
    checkin: horaFalada(p.horaCheckin),
    checkout: horaFalada(p.horaCheckout),
    excecoes: fora.length === 0 ? null : fora.length <= 2 ? fora.map(dita).join(' e ') : 'alguns lotes têm outro horário',
  };
}

export function fraseDosLotes(p: PadraoDosLotes): string | null {
  const f = partesDaFrase(p);
  if (!f) return null;
  return `${f.lotes}${f.encaixe ? `, ${f.encaixe}` : ''}. Check-in às ${f.checkin} e check-out às ${f.checkout}${f.excecoes ? ` — ${f.excecoes}` : ''}.`;
}

function mudarDia(iso: string, dias: number): string {
  const { data, hora } = partesTeresina(iso);
  return isoTeresina(somarDias(data, dias), hora);
}

/**
 * O 1º check-in mudou de dia: TODOS os lotes andam juntos — noites, folgas e
 * horários intactos. É assim que a nova temporada fica "igual à outra vez".
 */
export function moverLotes(periodos: PeriodoConfig[], novaData: string): PeriodoConfig[] {
  const atual = primeiroCheckin(periodos);
  if (!dataPlausivel(novaData) || !atual) return periodos;
  const delta = diasEntre(atual, novaData);
  if (delta === 0) return periodos;
  return periodos.map((p) => ({
    ...p,
    dataInicio: valido(p.dataInicio) ? mudarDia(p.dataInicio, delta) : p.dataInicio,
    dataFim: valido(p.dataFim) ? mudarDia(p.dataFim, delta) : p.dataFim,
  }));
}

/**
 * Um atrás do outro a partir do 1º check-in: `noites` em cada, `folga` dias
 * livres entre a saída de um e a entrada do próximo. Cada lote fica com os
 * SEUS horários (o 1º de julho entrou às 10h e continua entrando).
 */
export function refazerEmSequencia(
  periodos: PeriodoConfig[],
  noites: number,
  folga: number,
  horas: { horaCheckin: string; horaCheckout: string },
): PeriodoConfig[] {
  let entra = primeiroCheckin(periodos);
  if (!entra) return periodos;
  const n = Math.max(1, Math.min(31, Math.floor(noites)));
  const f = Math.max(0, Math.min(30, Math.floor(folga)));
  const ordem = [...periodos].sort((x, y) => {
    const a = Date.parse(x.dataInicio);
    const b = Date.parse(y.dataInicio);
    return (Number.isNaN(a) ? Infinity : a) - (Number.isNaN(b) ? Infinity : b);
  });
  return ordem.map((p) => {
    const hIn = valido(p.dataInicio) ? partesTeresina(p.dataInicio).hora : horas.horaCheckin;
    const hOut = valido(p.dataFim) ? partesTeresina(p.dataFim).hora : horas.horaCheckout;
    const sai = somarDias(entra, n);
    const novo = { ...p, dataInicio: isoTeresina(entra, hIn), dataFim: isoTeresina(sai, hOut) };
    entra = somarDias(sai, f);
    return novo;
  });
}

/** A mesma hora em todos: o check-in (ou o check-out) de cada lote vira `hora`. */
export function comHora(periodos: PeriodoConfig[], campo: 'inicio' | 'fim', hora: string): PeriodoConfig[] {
  if (!/^\d{2}:\d{2}$/.test(hora)) return periodos;
  return periodos.map((p) => {
    const iso = campo === 'inicio' ? p.dataInicio : p.dataFim;
    if (!valido(iso)) return p;
    const novo = isoTeresina(partesTeresina(iso).data, hora);
    return campo === 'inicio' ? { ...p, dataInicio: novo } : { ...p, dataFim: novo };
  });
}

/** O lote que viria depois do último: mesmas noites, mesma folga, horários do padrão. */
export function proximoLote(periodos: PeriodoConfig[], padrao: PadraoDosLotes): PeriodoConfig | null {
  const fins = periodos.map((p) => Date.parse(p.dataFim)).filter((t) => !Number.isNaN(t));
  if (!fins.length) return null;
  const entra = somarDias(partesTeresina(new Date(Math.max(...fins)).toISOString()).data, padrao.folga);
  return {
    dataInicio: isoTeresina(entra, padrao.horaCheckin),
    dataFim: isoTeresina(somarDias(entra, padrao.noites), padrao.horaCheckout),
  };
}

/**
 * Quantos lotes: os novos entram no FIM seguindo o padrão; os que saem são os
 * mais tardios — nunca um travado (a tela nem mostra o padrão quando há trava).
 */
export function comQuantidade(periodos: PeriodoConfig[], quantidade: number, padrao: PadraoDosLotes): PeriodoConfig[] {
  const n = Math.max(1, Math.min(30, Math.floor(quantidade)));
  if (n < periodos.length) {
    const tempo = (p: PeriodoConfig) => (valido(p.dataInicio) ? Date.parse(p.dataInicio) : Infinity);
    const sobram = new Set(
      periodos
        .map((p, i) => ({ p, i }))
        .sort((x, y) => Number(!!y.p.travado) - Number(!!x.p.travado) || tempo(x.p) - tempo(y.p))
        .slice(0, n)
        .map((x) => x.i),
    );
    return periodos.filter((p, i) => sobram.has(i) || p.travado);
  }
  let lista = periodos;
  while (lista.length < n) {
    const proximo = proximoLote(lista, padrao);
    if (!proximo) break;
    lista = [...lista, proximo];
  }
  return lista;
}

// ---------------------------------------------------------------------------
// O quadro: os lotes no calendário, um quarto por linha
// ---------------------------------------------------------------------------

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-12-28" → "dom, 28/12" (dia de calendário: sem fuso nenhum no meio). */
export function diaCurto(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  if (!a || !m || !d) return data;
  return `${SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** "2026-12-28" → "domingo". */
export function diaDaSemana(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  if (!a || !m || !d) return '';
  return ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][
    new Date(Date.UTC(a, m - 1, d)).getUTCDay()
  ];
}

export interface QuadroDosLotes {
  dias: { data: string; semana: string; dia: number; fimDeSemana: boolean }[];
  meses: { rotulo: string; inicio: number; dias: number }[];
  /** Posição em FRAÇÃO da largura (0–1), com a hora: sai 12h e entra 14h deixam um fio entre as barras. */
  barras: { indice: number; inicio: number; fim: number; noites: number; faixa: number; sobreposta: boolean }[];
  faixas: number;
}

/** O desenho do calendário. Mais de `maxDias` dias não cabe num quadro legível: null. */
export function quadroDosLotes(periodos: PeriodoConfig[], maxDias = 62): QuadroDosLotes | null {
  const v = lotesLidos(periodos);
  if (!v.length) return null;
  const primeiro = v[0].ini.data;
  const ultimo = v.map((l) => l.fim.data).sort().at(-1)!;
  const total = diasEntre(primeiro, ultimo) + 1;
  if (total > maxDias) return null;

  const dias = Array.from({ length: total }, (_, k) => {
    const data = somarDias(primeiro, k);
    const [a, m, d] = data.split('-').map(Number);
    const sem = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    return { data, semana: SEMANA[sem], dia: d, fimDeSemana: sem === 0 || sem === 6 };
  });
  const meses: QuadroDosLotes['meses'] = [];
  dias.forEach((d, k) => {
    const rotulo = MESES_CURTOS[Number(d.data.slice(5, 7)) - 1];
    const ultimoMes = meses.at(-1);
    if (ultimoMes && ultimoMes.rotulo === rotulo) ultimoMes.dias += 1;
    else meses.push({ rotulo, inicio: k, dias: 1 });
  });

  const pos = (x: { data: string; hora: string }) => {
    const [h, min] = x.hora.split(':').map(Number);
    return (diasEntre(primeiro, x.data) + (h * 60 + min) / 1440) / total;
  };
  const fins: number[] = [];
  const barras = v.map((l) => {
    const inicio = pos(l.ini);
    const fim = pos(l.fim);
    // Faixas: quem se sobrepõe desce uma linha, para nenhuma barra esconder a outra.
    let faixa = fins.findIndex((f) => f <= inicio + 1e-9);
    if (faixa === -1) {
      faixa = fins.length;
      fins.push(fim);
    } else fins[faixa] = fim;
    return {
      indice: l.indice,
      inicio,
      fim,
      noites: diasEntre(l.ini.data, l.fim.data),
      faixa,
      sobreposta: v.some((o) => o !== l && o.a < l.b && l.a < o.b),
    };
  });
  return { dias, meses, barras, faixas: Math.max(1, fins.length) };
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
  // Contra o FIM MAIS TARDIO até aqui, não só o do vizinho: um lote esticado
  // por cima de três acende os três (o quadro já pinta os três de vermelho).
  let fimMaisTarde = -Infinity;
  for (const x of ordem) {
    if (x.a < fimMaisTarde && !r.has(x.i)) r.set(x.i, 'Começa antes do lote anterior terminar.');
    fimMaisTarde = Math.max(fimMaisTarde, x.b);
  }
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

/**
 * O nome pelo mês que tem MAIS NOITES, não pelo do 1º check-in: 28/12 a 07/01
 * tem 4 noites em dezembro e 6 em janeiro — é a "Colônia de Janeiro 2027".
 */
export function nomeSugeridoDosLotes(periodos: PeriodoConfig[]): string {
  const conta = new Map<string, number>();
  for (const l of lotesLidos(periodos))
    for (let k = 0; k < Math.min(62, diasEntre(l.ini.data, l.fim.data)); k++) {
      const mes = somarDias(l.ini.data, k).slice(0, 7);
      conta.set(mes, (conta.get(mes) ?? 0) + 1);
    }
  if (conta.size === 0) return '';
  // Empate: o mês mais cedo.
  const [mes] = [...conta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return nomeSugerido(`${mes}-01`);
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
// Acomodações (24/12/2026): cada uma diz o que é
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

/**
 * O que dá para marcar num toque. `frase` é como entra no meio de um texto
 * ("Quarto com ar-condicionado"; "Acessível" vira "com acessibilidade").
 * Qualquer outra coisa a diretoria escreve.
 */
export const COMODIDADES_SUGERIDAS: readonly { rotulo: string; frase: string }[] = [
  { rotulo: 'Ar-condicionado', frase: 'ar-condicionado' },
  { rotulo: 'Ventilador', frase: 'ventilador' },
  { rotulo: 'TV', frase: 'TV' },
  { rotulo: 'Frigobar', frase: 'frigobar' },
  { rotulo: 'Wi-Fi', frase: 'Wi-Fi' },
  { rotulo: 'Banheiro privativo', frase: 'banheiro privativo' },
  { rotulo: 'Cozinha', frase: 'cozinha' },
  { rotulo: 'Varanda', frase: 'varanda' },
  { rotulo: 'Churrasqueira', frase: 'churrasqueira' },
  { rotulo: 'Suporte para rede', frase: 'suporte para rede' },
  { rotulo: 'Acessível', frase: 'acessibilidade' },
];

function posicaoSugerida(c: string): number {
  const n = normalizarTexto(c);
  return COMODIDADES_SUGERIDAS.findIndex((s) => normalizarTexto(s.rotulo) === n);
}

/** "Ar-condicionado" → "ar-condicionado"; "TV" e "Wi-Fi" ficam como são. */
export function comodidadeEmFrase(c: string): string {
  const i = posicaoSugerida(c);
  if (i >= 0) return COMODIDADES_SUGERIDAS[i].frase;
  const t = c.trim();
  // "Micro-ondas" → "micro-ondas"; sigla ("TV a cabo") fica.
  return /^[A-ZÀ-Þ][a-zß-ÿ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/** As sugeridas na ordem de sempre; as escritas à mão depois, na ordem em que entraram. */
export function ordenarComodidades(lista: readonly string[]): string[] {
  return limparComodidades(lista)
    .map((c, i) => ({ c, i, p: posicaoSugerida(c) }))
    .sort((a, b) => (a.p < 0 ? 999 : a.p) - (b.p < 0 ? 999 : b.p) || a.i - b.i)
    .map((x) => x.c);
}

export function temComodidade(lista: readonly string[], c: string): boolean {
  const n = normalizarTexto(c);
  return lista.some((x) => normalizarTexto(x) === n);
}

/** Um toque numa sugestão: entra ou sai. Ar e ventilador não brigam — há quarto com os dois. */
export function alternarComodidade(lista: readonly string[], c: string): string[] {
  return temComodidade(lista, c)
    ? lista.filter((x) => normalizarTexto(x) !== normalizarTexto(c))
    : ordenarComodidades([...lista, c]);
}

/**
 * Duas acomodações são a MESMA OPÇÃO para quem reserva: mesmo tipo, mesmo "o
 * que tem" (em qualquer ordem), mesma lotação, mesmas camas e mesmo detalhe.
 * O nome e o jeito de reservar não entram. A MESMA conta da API
 * (colonia-regras.ts): a página agrupa por ela e o servidor troca a reserva
 * por outra igual — nunca o chalé "de frente para o mar" por um que não é.
 */
export function chaveDaCategoria(u: {
  tipo: string; comodidades: readonly string[]; capacidade: number | null; camas: string | null; detalhe?: string | null;
}): string {
  return JSON.stringify([
    normalizarTexto(u.tipo),
    u.comodidades.map(normalizarTexto).sort(),
    u.capacidade ?? null,
    normalizarTexto(u.camas),
    normalizarTexto(u.detalhe),
  ]);
}

export function rotuloClimatizacao(c: Climatizacao | string): string {
  return c === 'AR_CONDICIONADO' ? 'Ar-condicionado' : 'Ventilador';
}

/**
 * O que a acomodação é, venha de onde vier. A API de 24/12/2026 em diante
 * manda tudo resolvido (julho de 2026 inclusive); a anterior — na janela de
 * troca do deploy — só manda o número e o ar/ventilador, e o resto sai da
 * temporada, como a tela de julho fazia.
 */
export function acomodacaoDe(
  q: {
    numero: number;
    climatizacao?: Climatizacao | string;
    tipo?: string | null;
    nome?: string | null;
    comodidades?: readonly string[] | null;
    capacidade?: number | null;
    camas?: string | null;
    detalhe?: string | null;
  },
  t?: { unidadeNome?: string | null; estrutura?: string | null } | null,
): DescricaoDaUnidade {
  if (q.tipo)
    return {
      tipo: q.tipo,
      nome: q.nome || `${q.tipo} ${q.numero}`,
      comodidades: limparComodidades(q.comodidades),
      capacidade: q.capacidade ?? null,
      camas: q.camas || null,
      detalhe: q.detalhe || null,
    };
  const tipo = t?.unidadeNome || 'Quarto';
  return {
    tipo,
    nome: q.nome || `${tipo} ${q.numero}`,
    comodidades: q.climatizacao ? [rotuloClimatizacao(q.climatizacao)] : [],
    capacidade: q.capacidade ?? null,
    camas: t?.estrutura || null,
    detalhe: q.detalhe || null,
  };
}

/** "Até 6 pessoas" / "1 pessoa" — null quando não informado. */
export function rotuloCapacidade(capacidade: number | null | undefined): string | null {
  if (!capacidade) return null;
  return capacidade === 1 ? 'Para 1 pessoa' : `Até ${capacidade} pessoas`;
}

/** "Chalé 2" → "C2", "Apto 101" → "A101", "Suíte Master" → "SM": o rótulo que cabe no celular. */
export function rotuloCurto(nome: string): string {
  const t = nome.trim();
  const numero = t.match(/\d+(?!.*\d)/)?.[0];
  const palavras = t.replace(/\d+/g, ' ').split(/\s+/).filter(Boolean);
  if (numero) return `${(palavras[0] ?? '').charAt(0).toUpperCase()}${numero}`;
  return palavras.slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('') || t.slice(0, 2);
}

// ---- Palavras da temporada: "seu chalé" × "sua acomodação" ----

export interface PalavrasDaUnidade {
  /** "chalé" ou, com tipos misturados, "acomodação". */
  singular: string;
  plural: string;
  /** "um"/"uma", "o"/"a", "os"/"as", "seu"/"sua". */
  um: 'um' | 'uma';
  o: 'o' | 'a';
  os: 'os' | 'as';
  seu: 'seu' | 'sua';
}

function pluralDoTipo(tipo: string): string {
  return `${tipo.toLowerCase()}s`;
}

/**
 * Todas do mesmo tipo: "chalé", e os textos dizem "seu chalé". Misturadas (ou
 * nenhuma ainda): "acomodação" — feminina, e os textos dizem "sua acomodação".
 */
export function palavrasDaTemporada(tipos: readonly string[]): PalavrasDaUnidade {
  const unicos = [...new Set(tipos.map(normalizarTexto))];
  if (unicos.length === 1 && tipos[0]) {
    const tipo = tipos[0];
    return { singular: tipo.toLowerCase(), plural: pluralDoTipo(tipo), um: 'um', o: 'o', os: 'os', seu: 'seu' };
  }
  return { singular: 'acomodação', plural: 'acomodações', um: 'uma', o: 'a', os: 'as', seu: 'sua' };
}

export function contar(n: number, p: Pick<PalavrasDaUnidade, 'singular' | 'plural'>): string {
  return `${n} ${n === 1 ? p.singular : p.plural}`;
}

/** "guardado", "guardados", "guardada"… — todo tipo é masculino; "acomodação" (tipos misturados), não. */
export function guardadoEm(p: Pick<PalavrasDaUnidade, 'o'>, n = 1): string {
  return `guardad${p.o}${n === 1 ? '' : 's'}`;
}

// ---- Títulos das opções: "Quarto com ar-condicionado", "Chalé para 6 pessoas" ----

export interface TituloDaOpcao {
  titulo: string;
  /** O item que distingue a opção (para o ícone do botão); null = o tipo basta. */
  destaque: string | null;
}

/**
 * Como a página chama cada opção. Tipo sozinho quando só há uma daquele tipo
 * ("Chalé"). Duas do mesmo tipo se distinguem pelo que uma tem e a outra não
 * (julho: "Quarto com ar-condicionado" × "Quarto com ventilador"), depois pela
 * lotação ("Chalé para 6 pessoas"). Se ainda empatar — cada chalé de um jeito,
 * diferentes só no detalhe —, a opção de UMA acomodação usa o nome dela
 * ("Chalé Azul") e a de várias, o detalhe ("Chalé · De frente para o mar").
 * Nunca dois títulos iguais.
 */
export function titulosDasOpcoes(
  opcoes: readonly {
    tipo: string; comodidades: readonly string[]; capacidade: number | null; detalhe?: string | null;
    /** Os nomes das acomodações da opção (o desempate de quem é uma só). */
    nomes?: readonly string[];
  }[],
): TituloDaOpcao[] {
  const saida = opcoes.map((o, i): TituloDaOpcao => {
    const mesmas = opcoes.filter((x, k) => k !== i && normalizarTexto(x.tipo) === normalizarTexto(o.tipo));
    if (mesmas.length === 0) return { titulo: o.tipo, destaque: null };
    const proprias = ordenarComodidades(o.comodidades).filter((c) => mesmas.some((x) => !temComodidade(x.comodidades, c)));
    if (proprias.length) {
      const [a, b] = proprias;
      return { titulo: `${o.tipo} com ${comodidadeEmFrase(a)}${b ? ` e ${comodidadeEmFrase(b)}` : ''}`, destaque: a };
    }
    if (o.capacidade && mesmas.some((x) => x.capacidade !== o.capacidade))
      return { titulo: `${o.tipo} para ${o.capacidade} ${o.capacidade === 1 ? 'pessoa' : 'pessoas'}`, destaque: null };
    return { titulo: o.tipo, destaque: null };
  });
  // Empate: o nome de quem é uma só, o detalhe de quem é várias.
  const repete = (t: string) => saida.filter((x) => x.titulo === t).length > 1;
  const desempatada = saida.map((t, i) => {
    if (!repete(t.titulo)) return t;
    const o = opcoes[i];
    if (o.nomes?.length === 1 && o.nomes[0].trim()) return { ...t, titulo: o.nomes[0].trim() };
    if (o.detalhe?.trim()) return { ...t, titulo: `${t.titulo} · ${o.detalhe.trim()}` };
    return t;
  });
  // O que ainda empatar ganha um número, para o filiado poder dizer qual quer.
  const vistos = new Map<string, number>();
  return desempatada.map((t) => {
    const n = (vistos.get(t.titulo) ?? 0) + 1;
    vistos.set(t.titulo, n);
    return n === 1 ? t : { ...t, titulo: `${t.titulo} (${n})` };
  });
}

/** "Quarto com ar-condicionado" → "quartos com ar-condicionado" (para contar). Nome próprio fica como está. */
function tituloNoPlural(titulo: string, tipo: string, n: number): string {
  if (!normalizarTexto(titulo).startsWith(normalizarTexto(tipo))) return titulo;
  const resto = titulo.slice(tipo.length);
  return `${n === 1 ? tipo.toLowerCase() : pluralDoTipo(tipo)}${resto}`;
}

// ---- As opções de uma lista de acomodações ----

export interface OpcaoDeAcomodacao<T> {
  chave: string;
  titulo: string;
  destaque: string | null;
  tipo: string;
  comodidades: string[];
  capacidade: number | null;
  camas: string | null;
  detalhe: string | null;
  /** As acomodações desta opção, por número. */
  unidades: T[];
  /** Quantas por sorteio — sem as guardadas. */
  sorteio: number;
  /** Quantas nascem guardadas para a diretoria (só no formulário: a página pública não as recebe). */
  guardadas: number;
}

/**
 * As acomodações agrupadas em OPÇÕES (o que o filiado escolhe), na ordem do
 * menor número de cada uma. `descrever` diz o que cada acomodação é.
 */
export function opcoesDeAcomodacao<T extends { numero: number; modoReserva: ModoReserva | string; guardada?: boolean }>(
  lista: readonly T[],
  descrever: (u: T) => DescricaoDaUnidade,
): OpcaoDeAcomodacao<T>[] {
  const mapa = new Map<string, Omit<OpcaoDeAcomodacao<T>, 'titulo' | 'destaque'> & { nomes: string[] }>();
  for (const u of [...lista].sort((a, b) => a.numero - b.numero)) {
    const d = descrever(u);
    const chave = chaveDaCategoria(d);
    let o = mapa.get(chave);
    if (!o) {
      o = {
        chave, tipo: d.tipo, comodidades: d.comodidades, capacidade: d.capacidade, camas: d.camas, detalhe: d.detalhe || null,
        unidades: [], sorteio: 0, guardadas: 0, nomes: [],
      };
      mapa.set(chave, o);
    }
    o.unidades.push(u);
    o.nomes.push(d.nome);
    if (u.guardada) o.guardadas += 1;
    else if (u.modoReserva === 'SORTEIO_OU_MANUAL') o.sorteio += 1;
  }
  const opcoes = [...mapa.values()];
  const titulos = titulosDasOpcoes(opcoes);
  return opcoes.map(({ nomes: _nomes, ...o }, i) => ({ ...o, ...titulos[i] }));
}

/**
 * "6 em cada lote: 3 quartos com ar-condicionado e 3 quartos com ventilador
 * (1 por sorteio)." — o resumo do formulário e do painel.
 */
export function resumoDasUnidades(lista: readonly UnidadeConfig[]): string {
  if (lista.length === 0) return 'Nenhuma acomodação ainda.';
  const opcoes = opcoesDeAcomodacao(lista, (u) => ({ ...u, camas: u.camas || null, detalhe: u.detalhe || null }));
  const partes = opcoes.map((o) => {
    const n = o.unidades.length;
    const g = `${guardadoEm({ o: 'o' }, o.guardadas)} para a diretoria`;
    const jeitos = [
      o.sorteio === 0 ? null : o.sorteio === n ? 'por sorteio' : `${o.sorteio} por sorteio`,
      o.guardadas === 0 ? null : o.guardadas === n ? g : `${o.guardadas} ${g}`,
    ].filter(Boolean);
    const como = jeitos.length ? ` (${jeitos.join(', ')})` : '';
    // A opção de uma só, chamada pelo nome dela ("Chalé 3"), não ganha número na frente.
    if (n === 1 && o.titulo === o.unidades[0].nome.trim()) return `${o.titulo}${como}`;
    return `${n} ${tituloNoPlural(o.titulo, o.tipo, n)}${como}`;
  });
  const lista_ = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0];
  return opcoes.length > 1 ? `${lista.length} em cada lote: ${lista_}.` : `Em cada lote: ${lista_}.`;
}

// ---- O formulário: as acomodações em cartões ----

/** O nome é o automático do tipo ("Chalé 3") — a numeração pode refazê-lo. */
export function nomeAutomatico(nome: string, tipo: string): boolean {
  const n = normalizarTexto(nome);
  const t = normalizarTexto(tipo);
  if (!n) return true;
  return n.startsWith(`${t} `) && /^\d+$/.test(n.slice(t.length + 1));
}

/**
 * Não sai da temporada, nem troca de número: a que tem reserva e a que está
 * guardada para a diretoria em algum lote — tirá-la levaria a vaga junto (o
 * servidor recusa: libera-se no painel antes).
 */
function naoSai(u: { travada?: boolean; guardadaNos?: readonly number[] }): boolean {
  return !!u.travada || !!u.guardadaNos?.length;
}

/**
 * Números das acomodações: em sequência enquanto nada tem reserva (é
 * rascunho); com reserva — ou quarto guardado no painel —, os números que já
 * saíram em comprovante ficam e as novas entram depois do maior.
 */
export function renumerar<T extends { numero: number; travada?: boolean; guardadaNos?: readonly number[] }>(unidades: T[]): T[] {
  if (!unidades.some(naoSai)) return unidades.map((u, i) => ({ ...u, numero: i + 1 }));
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

/**
 * Números e nomes depois de qualquer mudança. Rascunho (nada reservado): o
 * nome automático é a POSIÇÃO no tipo — o 3º chalé é o "Chalé 3", mesmo que o
 * 1º tenha ganhado nome próprio (renomear um não faz os outros pularem). Com
 * reserva, nome que existe fica (pode estar num comprovante) e o que está
 * vazio ganha o primeiro "Tipo N" livre. Nome escrito à mão nunca é trocado.
 */
export function arrumarUnidades(unidades: UnidadeConfig[]): UnidadeConfig[] {
  const numeradas = renumerar(unidades);
  const proprio = (u: UnidadeConfig) => !!u.nomeProprio || !nomeAutomatico(u.nome, u.tipo);
  const rascunho = !numeradas.some(naoSai);
  const fica = (u: UnidadeConfig) => (rascunho ? proprio(u) : !!u.nome.trim());
  const usados = new Set(numeradas.filter(fica).map((u) => normalizarTexto(u.nome)));
  const posicao = new Map<string, number>();
  return numeradas.map((u) => {
    const tipo = normalizarTexto(u.tipo);
    const pos = (posicao.get(tipo) ?? 0) + 1;
    posicao.set(tipo, pos);
    if (fica(u)) return u;
    let k = rascunho ? pos - 1 : 0;
    let nome: string;
    do {
      k += 1;
      nome = `${u.tipo} ${k}`;
    } while (usados.has(normalizarTexto(nome)));
    usados.add(normalizarTexto(nome));
    return { ...u, nome };
  });
}

/**
 * Ao abrir o formulário: as acomodações iguais vão para o mesmo cartão (o
 * desenho de julho vira dois — "com ar" e "com ventilador"), em ordem de
 * número. O cartão é da TELA: editar um não o funde com outro igual no meio
 * da digitação.
 */
export function agruparEmCartoes(unidades: readonly UnidadeConfig[]): UnidadeConfig[] {
  const grupos = new Map<string, UnidadeConfig[]>();
  for (const u of [...unidades].sort((a, b) => a.numero - b.numero)) {
    const chave = chaveDaCategoria(u);
    const lista = grupos.get(chave) ?? [];
    if (!grupos.has(chave)) grupos.set(chave, lista);
    lista.push({ ...u, nomeProprio: u.nomeProprio ?? !nomeAutomatico(u.nome, u.tipo) });
  }
  return [...grupos.values()].flatMap((lista, i) => lista.map((u) => ({ ...u, grupo: `g${i + 1}` })));
}

export interface CartaoDeAcomodacao {
  grupo: string;
  tipo: string;
  comodidades: string[];
  capacidade: number | null;
  camas: string;
  detalhe: string;
  unidades: UnidadeConfig[];
  /** Quantas por sorteio — sem as guardadas para a diretoria. */
  sorteio: number;
  /** Quantas nascem guardadas para a diretoria (26/12/2026). */
  guardadas: number;
  /** Quantas têm reserva: não saem, não mudam de tipo nem de nome. */
  travadas: number;
  /** Quantas não podem sair: as com reserva e as guardadas em algum lote (libera-se no painel antes). */
  naoSaem: number;
  /** O que as travadas já têm: dá para acrescentar, não tirar. */
  comodidadesTravadas: string[];
}

export function cartoesDasUnidades(unidades: readonly UnidadeConfig[]): CartaoDeAcomodacao[] {
  const mapa = new Map<string, CartaoDeAcomodacao>();
  for (const u of unidades) {
    const grupo = u.grupo ?? chaveDaCategoria(u);
    let c = mapa.get(grupo);
    if (!c) {
      c = {
        grupo, tipo: u.tipo, comodidades: u.comodidades, capacidade: u.capacidade, camas: u.camas, detalhe: u.detalhe ?? '',
        unidades: [], sorteio: 0, guardadas: 0, travadas: 0, naoSaem: 0, comodidadesTravadas: [],
      };
      mapa.set(grupo, c);
    }
    c.unidades.push(u);
    if (u.guardada) c.guardadas += 1;
    else if (u.modoReserva === 'SORTEIO_OU_MANUAL') c.sorteio += 1;
    if (naoSai(u)) c.naoSaem += 1;
    if (u.travada) {
      c.travadas += 1;
      c.comodidadesTravadas = limparComodidades([...c.comodidadesTravadas, ...(u.comodidadesGravadas ?? u.comodidades)]);
    }
  }
  return [...mapa.values()];
}

type MudancaDoCartao = Partial<Pick<UnidadeConfig, 'tipo' | 'comodidades' | 'capacidade' | 'camas' | 'detalhe'>>;

/** Muda o cartão inteiro: todas as acomodações dele andam juntas. */
export function mudarCartao(unidades: UnidadeConfig[], grupo: string, mudanca: MudancaDoCartao): UnidadeConfig[] {
  return arrumarUnidades(
    unidades.map((u) => {
      if (u.grupo !== grupo) return u;
      const nova: UnidadeConfig = { ...u, ...mudanca };
      if (mudanca.comodidades) nova.comodidades = ordenarComodidades(mudanca.comodidades);
      if (u.travada) {
        // Quem reservou não perde nada: o tipo fica e o que estava gravado continua.
        nova.tipo = u.tipo;
        nova.comodidades = ordenarComodidades([...nova.comodidades, ...(u.comodidadesGravadas ?? u.comodidades)]);
      } else if (mudanca.tipo && mudanca.tipo !== u.tipo && !u.nomeProprio && nomeAutomatico(u.nome, u.tipo)) {
        nova.nome = ''; // "Quarto 3" virou chalé: o nome se refaz ("Chalé 1")
      }
      return nova;
    }),
  );
}

/**
 * Quantas acomodações o cartão tem. As novas copiam o cartão e entram como
 * reserva direta, antes das de sorteio; ao diminuir, saem primeiro as de
 * reserva direta do fim (a quantidade do sorteio não muda sem ninguém pedir),
 * por último a guardada para a diretoria, e nunca uma que tem reserva.
 */
export function quantidadeNoCartao(unidades: UnidadeConfig[], grupo: string, quantidade: number): UnidadeConfig[] {
  const doCartao = unidades.filter((u) => u.grupo === grupo);
  if (doCartao.length === 0 || quantidade === doCartao.length) return unidades;
  if (quantidade > doCartao.length) {
    const molde = doCartao[0];
    const novas: UnidadeConfig[] = Array.from({ length: quantidade - doCartao.length }, () => ({
      numero: 0, nome: '', tipo: molde.tipo, comodidades: [...molde.comodidades], capacidade: molde.capacidade,
      camas: molde.camas, detalhe: molde.detalhe ?? '', modoReserva: 'RESERVA_DIRETA', travada: false, grupo, nomeProprio: false,
    }));
    let ultimaDireta = -1;
    unidades.forEach((u, i) => { if (u.grupo === grupo && u.modoReserva === 'RESERVA_DIRETA') ultimaDireta = i; });
    const depoisDe = ultimaDireta >= 0 ? ultimaDireta : unidades.findIndex((u) => u.grupo === grupo) - 1;
    return arrumarUnidades([...unidades.slice(0, depoisDe + 1), ...novas, ...unidades.slice(depoisDe + 1)]);
  }
  const livres = doCartao.filter((u) => !naoSai(u));
  const ordem = [
    ...livres.filter((u) => !u.guardada && u.modoReserva === 'RESERVA_DIRETA').reverse(),
    ...livres.filter((u) => !u.guardada && u.modoReserva !== 'RESERVA_DIRETA').reverse(),
    ...livres.filter((u) => u.guardada).reverse(),
  ];
  const saem = new Set(ordem.slice(0, doCartao.length - quantidade));
  return arrumarUnidades(unidades.filter((u) => !saem.has(u)));
}

/** Quantas do cartão ficam para o sorteio — as do fim; a que tem reserva não muda, e a guardada não entra na conta. */
export function sorteioNoCartao(unidades: UnidadeConfig[], grupo: string, quantas: number): UnidadeConfig[] {
  const doCartao = unidades.filter((u) => u.grupo === grupo && !u.guardada);
  const atual = doCartao.filter((u) => u.modoReserva === 'SORTEIO_OU_MANUAL').length;
  const trocar = new Set<UnidadeConfig>();
  if (quantas > atual)
    doCartao.filter((u) => !u.travada && u.modoReserva === 'RESERVA_DIRETA').reverse().slice(0, quantas - atual).forEach((u) => trocar.add(u));
  else if (quantas < atual)
    doCartao.filter((u) => !u.travada && u.modoReserva === 'SORTEIO_OU_MANUAL').slice(0, atual - quantas).forEach((u) => trocar.add(u));
  if (trocar.size === 0) return unidades;
  const lista = unidades.map((u) =>
    trocar.has(u) ? { ...u, modoReserva: (u.modoReserva === 'RESERVA_DIRETA' ? 'SORTEIO_OU_MANUAL' : 'RESERVA_DIRETA') as ModoReserva } : u,
  );
  // As de sorteio vão para o fim do cartão (julho: o quarto 6 era o último).
  const doGrupo = lista.filter((u) => u.grupo === grupo);
  const ordenado = [...doGrupo.filter((u) => u.modoReserva === 'RESERVA_DIRETA'), ...doGrupo.filter((u) => u.modoReserva !== 'RESERVA_DIRETA')];
  let k = 0;
  return arrumarUnidades(lista.map((u) => (u.grupo === grupo ? ordenado[k++] : u)));
}

/**
 * Quantas do cartão nascem guardadas para a diretoria (26/12/2026) — as do fim:
 * antes as de reserva direta, para não encolher o sorteio sem ninguém pedir.
 * Cada uma continua com o jeito que tinha: liberada, volta a ser o que era. Só
 * as que este salvamento vai criar; as que já existem se guardam no painel.
 */
export function guardadasNoCartao(unidades: UnidadeConfig[], grupo: string, quantas: number): UnidadeConfig[] {
  const novas = unidades.filter((u) => u.grupo === grupo && !u.guardadaNos);
  const direta = (u: UnidadeConfig) => u.modoReserva === 'RESERVA_DIRETA';
  const guardadas = novas.filter((u) => u.guardada);
  const abertas = novas.filter((u) => !u.guardada);
  const mudam = new Set(
    quantas > guardadas.length
      ? [...abertas.filter(direta).reverse(), ...abertas.filter((u) => !direta(u)).reverse()].slice(0, quantas - guardadas.length)
      // Na volta, a última a entrar é a primeira a sair.
      : [...guardadas.filter((u) => !direta(u)), ...guardadas.filter(direta)].slice(0, guardadas.length - quantas),
  );
  return mudam.size ? unidades.map((u) => (mudam.has(u) ? { ...u, guardada: !u.guardada } : u)) : unidades;
}

/** Esta acomodação está — ou vai nascer — guardada para a diretoria neste lote? */
export function guardadaNoLote(
  u: Pick<UnidadeConfig, 'guardada' | 'guardadaNos'>, p: Pick<PeriodoConfig, 'id' | 'numero'>,
): boolean {
  // Lote e acomodação que já existem: vale o que está no painel, lote a lote.
  if (p.id && p.numero && u.guardadaNos) return u.guardadaNos.includes(p.numero);
  return !!u.guardada;
}

/**
 * Como se reserva UM lote, em uma frase — já sem o que a diretoria guardou:
 * "Os 6 quartos deste lote vão a sorteio — a fila abre junto com o link."
 */
export function explicacaoDoLote(
  p: Pick<PeriodoConfig, 'id' | 'numero' | 'sorteio'>, unidades: readonly UnidadeConfig[], palavras: PalavrasDaUnidade,
): string {
  const total = unidades.length;
  const abertas = unidades.filter((u) => !guardadaNoLote(u, p));
  const n = abertas.length;
  const g = total - n;
  const inicial = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const todas = total === 1 ? `${inicial(palavras.o)} ${palavras.singular} deste lote` : `${inicial(palavras.os)} ${contar(total, palavras)} deste lote`;

  if (g > 0 && n === 0) return `${todas} ${total === 1 ? 'fica' : 'ficam'} com a diretoria: nada vai ao link.`;
  if (p.sorteio) {
    const vao = g === 0
      ? `${todas} ${total === 1 ? 'vai' : 'vão'} a sorteio`
      : `${contar(n, palavras)} deste lote ${n === 1 ? 'vai' : 'vão'} a sorteio e ${g} ${g === 1 ? 'fica' : 'ficam'} com a diretoria`;
    return `${vao} — a fila abre junto com o link.`;
  }
  const porSorteio = abertas.filter((u) => u.modoReserva === 'SORTEIO_OU_MANUAL').length;
  const mais = [
    porSorteio > 0 && `${porSorteio} por sorteio quando as diretas acabarem`,
    g > 0 && `${g} ${guardadoEm(palavras, g)} para a diretoria`,
  ].filter(Boolean);
  return `Pelo formulário, por ordem de chegada${mais.length ? `; ${mais.join(' e ')}` : ''}.`;
}

/** Um cartão novo: um tipo que ainda não está na temporada, uma acomodação, nada marcado. */
export function novoCartao(unidades: UnidadeConfig[]): { unidades: UnidadeConfig[]; grupo: string } {
  const usados = new Set(unidades.map((u) => normalizarTexto(u.tipo)));
  const tipo = TIPOS_DE_ACOMODACAO.find((t) => !usados.has(normalizarTexto(t))) ?? 'Quarto';
  const grupo = grupoNovo(unidades);
  const nova: UnidadeConfig = {
    numero: 0, nome: '', tipo, comodidades: [], capacidade: null, camas: '', detalhe: '', modoReserva: 'RESERVA_DIRETA',
    travada: false, grupo, nomeProprio: false,
  };
  return { unidades: arrumarUnidades([...unidades, nova]), grupo };
}

/** O próximo nome de cartão livre ("g4"). */
function grupoNovo(unidades: readonly UnidadeConfig[]): string {
  const maior = Math.max(0, ...unidades.map((u) => Number((u.grupo ?? '').replace(/\D/g, '')) || 0));
  return `g${maior + 1}`;
}

/**
 * "Deixar diferente" (24/12/2026) — "cada chalé pode ser de um jeito". A
 * acomodação sai do cartão das iguais para um cartão só dela, logo depois,
 * com tudo o que tinha; daí a diretoria muda o que for diferente (o que tem,
 * as camas, o detalhe). O cartão que fica não perde nada. Sozinha no cartão,
 * nada a separar.
 */
export function separarUnidade(unidades: UnidadeConfig[], numero: number): { unidades: UnidadeConfig[]; grupo: string | null } {
  const alvo = unidades.find((u) => u.numero === numero);
  if (!alvo || unidades.filter((u) => u.grupo === alvo.grupo).length < 2) return { unidades, grupo: null };
  const grupo = grupoNovo(unidades);
  const sem = unidades.filter((u) => u !== alvo);
  let ultimaDoCartao = -1;
  sem.forEach((u, i) => { if (u.grupo === alvo.grupo) ultimaDoCartao = i; });
  const separada = { ...alvo, grupo };
  return { unidades: arrumarUnidades([...sem.slice(0, ultimaDoCartao + 1), separada, ...sem.slice(ultimaDoCartao + 1)]), grupo };
}

/** Tira o cartão — menos as acomodações que não saem: com reserva, ou guardadas em algum lote. */
export function removerCartao(unidades: UnidadeConfig[], grupo: string): UnidadeConfig[] {
  return arrumarUnidades(unidades.filter((u) => u.grupo !== grupo || naoSai(u)));
}

/**
 * O nome de uma acomodação, escrito à mão. Enquanto digita, vazio é vazio —
 * apagar tudo para escrever "Apto 101" não pode trazer "Quarto 3" de volta a
 * cada tecla. Ao sair do campo, `concluirNome` resolve o vazio.
 */
export function renomearUnidade(unidades: UnidadeConfig[], numero: number, nome: string): UnidadeConfig[] {
  return unidades.map((u) => (u.numero === numero && !u.travada ? { ...u, nome, nomeProprio: true } : u));
}

/** Saiu do campo do nome: em branco volta ao automático; o resto perde o espaço sobrando. */
export function concluirNome(unidades: UnidadeConfig[], numero: number): UnidadeConfig[] {
  return arrumarUnidades(
    unidades.map((u) => {
      if (u.numero !== numero || u.travada) return u;
      const nome = u.nome.replace(/\s+/g, ' ').trim();
      return nome ? { ...u, nome } : { ...u, nome: '', nomeProprio: false };
    }),
  );
}

/** Antes de salvar: todo nome vazio vira o automático. */
export function unidadesParaSalvar(unidades: UnidadeConfig[]): UnidadeConfig[] {
  return arrumarUnidades(
    unidades.map((u) => {
      const nome = u.nome.replace(/\s+/g, ' ').trim();
      return nome ? { ...u, nome } : { ...u, nome: '', nomeProprio: false };
    }),
  );
}

/** Nomes repetidos (a recepção não saberia qual é qual) → o primeiro, ou null. */
export function nomeRepetido(unidades: readonly UnidadeConfig[]): string | null {
  const vistos = new Set<string>();
  for (const u of unidades) {
    const n = normalizarTexto(u.nome);
    if (!n) continue;
    if (vistos.has(n)) return u.nome.trim();
    vistos.add(n);
  }
  return null;
}

/**
 * Uma acomodação como a configuração do servidor manda → como o formulário
 * edita. A API anterior (janela de troca) só manda o ar/ventilador: o resto
 * sai da temporada, como em julho.
 */
export function unidadeDaConfiguracao(
  u: {
    numero: number;
    modoReserva: ModoReserva;
    travada?: boolean;
    climatizacao?: Climatizacao;
    tipo?: string | null;
    nome?: string | null;
    comodidades?: readonly string[] | null;
    capacidade?: number | null;
    camas?: string | null;
    detalhe?: string | null;
    guardada?: boolean;
    guardadaNos?: number[];
  },
  t: { unidadeNome?: string | null; estruturaUnidade?: string | null },
): UnidadeConfig {
  const d = acomodacaoDe(u, { unidadeNome: t.unidadeNome, estrutura: t.estruturaUnidade });
  return {
    numero: u.numero,
    nome: d.nome,
    tipo: d.tipo,
    comodidades: d.comodidades,
    capacidade: d.capacidade,
    camas: d.camas ?? '',
    detalhe: d.detalhe ?? '',
    modoReserva: u.modoReserva,
    travada: !!u.travada,
    ...(u.travada ? { comodidadesGravadas: d.comodidades } : {}),
    ...(u.guardada ? { guardada: true } : {}),
    ...(u.guardadaNos ? { guardadaNos: u.guardadaNos } : {}),
  };
}

/** O desenho de julho: 3 quartos com ar + 2 com ventilador diretos, 1 de sorteio. */
const CAMAS_DE_JULHO = '2 camas de casal, 1 cama de solteiro e suportes para redes';
export const DESENHO_JULHO: UnidadeConfig[] = [1, 2, 3, 4, 5, 6].map((numero) => ({
  numero,
  nome: `Quarto ${numero}`,
  tipo: 'Quarto',
  comodidades: [numero <= 3 ? 'Ar-condicionado' : 'Ventilador'],
  capacidade: null,
  camas: CAMAS_DE_JULHO,
  modoReserva: numero === 6 ? 'SORTEIO_OU_MANUAL' : 'RESERVA_DIRETA',
}));

// ---- Sorteio ----

/** "Sorteio do Quarto 6" — com nome escrito à mão que não começa pelo tipo, sem o "do". */
function doNome(nome: string): string {
  return /^(quarto|apartamento|apto|chal[eé])\b/i.test(nome.trim()) ? `do ${nome}` : `— ${nome}`;
}

/**
 * O título do sorteio. Uma vaga (julho: "Sorteio do Quarto 6 (Ventilador)");
 * várias ("Sorteio de 2 chalés" / "de 3 acomodações"); nenhuma → null.
 */
export function tituloDoSorteio(vagas: readonly { nome: string; tipo: string; comodidades: readonly string[] }[]): string | null {
  if (vagas.length === 0) return null;
  if (vagas.length === 1) {
    const v = vagas[0];
    return `Sorteio ${doNome(v.nome)}${v.comodidades.length ? ` (${v.comodidades.slice(0, 2).join(', ')})` : ''}`;
  }
  return `Sorteio de ${contar(vagas.length, palavrasDaTemporada(vagas.map((v) => v.tipo)))}`;
}

/** As vagas de sorteio de uma lista de acomodações (de vários lotes), por número, sem repetir. */
export function vagasDeSorteio<T extends { numero: number; modoReserva: ModoReserva | string }>(
  lista: readonly T[],
  descrever: (u: T) => DescricaoDaUnidade,
): (DescricaoDaUnidade & { numero: number })[] {
  const vistas = new Map<number, DescricaoDaUnidade & { numero: number }>();
  for (const q of lista)
    if (q.modoReserva === 'SORTEIO_OU_MANUAL' && !vistas.has(q.numero)) vistas.set(q.numero, { ...descrever(q), numero: q.numero });
  return [...vistas.values()].sort((a, b) => a.numero - b.numero);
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

/**
 * QUANDO É, E ATÉ QUANDO RESPONDER — as datas de um formulário, por extenso.
 *
 * Tudo no horário de Teresina, qualquer que seja o relógio do aparelho: a festa
 * das 20h não vira 19h para quem abre o link em Manaus.
 *
 * DUAS CONVENÇÕES, para a tela não precisar perguntar mais nada:
 *   · começo às 00:00 = "sem hora marcada" (a página mostra só o dia);
 *   · prazo às 23:59 = "até o fim do dia" (a página não mostra a hora).
 */

const FUSO = 'America/Fortaleza';
const HORA_MS = 3_600_000;

export const SEM_HORA = '00:00';
export const FIM_DO_DIA = '23:59';

/** O dia e a hora de Teresina num instante: `{ dia: '2027-01-15', hora: '20:00' }`. */
export function diaEHora(iso: string | null | undefined): { dia: string; hora: string } {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return { dia: '', hora: '' };
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: FUSO, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/** O contrário: do que está nos campos para o instante. Nulo quando falta o dia ou ele não existe. */
export function instanteDe(dia: string, hora: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const texto = `${dia}T${hora}:00-03:00`;
  return Number.isNaN(new Date(texto).getTime()) ? null : texto;
}

export function diaSeguinte(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const formatar = (iso: string, opcoes: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleDateString('pt-BR', { ...opcoes, timeZone: FUSO }).replace(/(^|\s)1 de /, '$11º de ');
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "20h", "20h30", "8h05". */
export function horaPorExtenso(hora: string): string {
  const [h, m] = hora.split(':');
  return `${Number(h)}h${m === '00' ? '' : m}`;
}
const umaHora = (hora: string) => Number(hora.slice(0, 2)) === 1;
const das = (hora: string) => `${umaHora(hora) ? 'da' : 'das'} ${horaPorExtenso(hora)}`;
const as = (hora: string) => `${umaHora(hora) ? 'à' : 'às'} ${horaPorExtenso(hora)}`;

/** "Sexta-feira, 15 de janeiro de 2027". */
export function diaPorExtenso(iso: string): string {
  return maiuscula(formatar(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
}

/** Acaba no mesmo dia — ou de madrugada, que para quem vai à festa é a mesma noite. */
function numDiaSo(de: { dia: string }, ate: { dia: string; hora: string }): boolean {
  return ate.dia === de.dia || (ate.dia === diaSeguinte(de.dia) && ate.hora <= '12:00');
}

export interface Quando {
  /** "Sexta-feira, 15 de janeiro de 2027", ou "De 15 a 17 de janeiro de 2027". */
  data: string;
  /** "A partir das 20h", "Das 20h às 2h" — nula quando não há hora marcada. */
  hora: string | null;
}

export function quandoDoFormulario(inicio: string | null | undefined, fim?: string | null): Quando | null {
  const de = diaEHora(inicio);
  if (!inicio || !de.dia) return null;
  const ate = diaEHora(fim);
  const temHora = de.hora !== SEM_HORA;

  if (!fim || !ate.dia || numDiaSo(de, ate)) {
    const hora = !temHora ? null : fim && ate.dia ? `${maiuscula(das(de.hora))} ${as(ate.hora)}` : `A partir ${das(de.hora)}`;
    return { data: diaPorExtenso(inicio), hora };
  }

  const mesmoAno = de.dia.slice(0, 4) === ate.dia.slice(0, 4);
  const mesmoMes = de.dia.slice(0, 7) === ate.dia.slice(0, 7);
  const comeco = formatar(inicio, { day: 'numeric', ...(mesmoMes ? {} : { month: 'long' }), ...(mesmoAno ? {} : { year: 'numeric' }) });
  return {
    data: `De ${comeco === '1' ? '1º' : comeco} a ${formatar(fim, { day: 'numeric', month: 'long', year: 'numeric' })}`,
    hora: !temHora ? null : ate.hora === FIM_DO_DIA ? `A partir ${das(de.hora)}` : `Começa ${as(de.hora)} e termina ${as(ate.hora)}`,
  };
}

/** "domingo, 10 de janeiro" — com a hora quando não é o fim do dia. */
export function prazoPorExtenso(iso: string): string {
  const { hora } = diaEHora(iso);
  const dia = formatar(iso, { weekday: 'long', day: 'numeric', month: 'long' });
  return hora === FIM_DO_DIA ? dia : `${dia}, ${as(hora)}`;
}

/** "15/01/2027". */
export function dataCurta(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO }) : '—';
}

/** "27/12/2026, 14:05". */
export function dataHoraCurta(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' }) : '—';
}

/** "hoje às 14:05", "ontem às 9:30", "20/12 às 8:00" — para "última resposta". */
export function haQuanto(iso: string, agora: Date = new Date()): string {
  const { dia, hora } = diaEHora(iso);
  const hoje = diaEHora(agora.toISOString()).dia;
  const quando = dia === hoje ? 'hoje' : diaSeguinte(dia) === hoje ? 'ontem' : `${dia.slice(8, 10)}/${dia.slice(5, 7)}${dia.slice(0, 4) === hoje.slice(0, 4) ? '' : `/${dia.slice(0, 4)}`}`;
  return `${quando} às ${hora}`;
}

// ---------------------------------------------------------------------------
// "Pôr na agenda"
// ---------------------------------------------------------------------------

export interface CompromissoDaAgenda {
  titulo: string;
  inicio: string;
  fim: string | null;
  onde: string | null;
  /** O endereço da página, para voltar a ela pela agenda. */
  link: string;
}

/** Sem término informado, a agenda precisa de um: três horas. Sem hora, é o dia inteiro. */
function periodo(c: CompromissoDaAgenda): { de: string; ate: string; diaInteiro: boolean } {
  const de = diaEHora(c.inicio);
  if (de.hora === SEM_HORA) {
    const ultimo = c.fim ? diaEHora(c.fim).dia : de.dia;
    return { de: de.dia.replace(/-/g, ''), ate: diaSeguinte(ultimo < de.dia ? de.dia : ultimo).replace(/-/g, ''), diaInteiro: true };
  }
  const emUtc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const inicio = new Date(c.inicio);
  return { de: emUtc(inicio), ate: emUtc(c.fim ? new Date(c.fim) : new Date(inicio.getTime() + 3 * HORA_MS)), diaInteiro: false };
}

export function linkDoGoogleAgenda(c: CompromissoDaAgenda): string {
  const { de, ate } = periodo(c);
  const p = new URLSearchParams({ action: 'TEMPLATE', text: c.titulo, dates: `${de}/${ate}`, details: c.link });
  if (c.onde) p.set('location', c.onde);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** Linha do .ics: no máximo 75 bytes, a continuação começa com espaço (RFC 5545). */
function dobrar(linha: string): string {
  const bytes = new TextEncoder();
  const saida: string[] = [];
  let atual = '';
  for (const c of linha) {
    if (bytes.encode(atual + c).length > (saida.length ? 74 : 75)) {
      saida.push(atual);
      atual = '';
    }
    atual += c;
  }
  return [...saida, atual].join('\r\n ');
}

/** O arquivo que o iPhone, o Mac e o Outlook abrem direto na agenda. */
export function arquivoDeAgenda(c: CompromissoDaAgenda, agora: Date = new Date()): string {
  const { de, ate, diaInteiro } = periodo(c);
  const texto = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const tipo = diaInteiro ? ';VALUE=DATE' : '';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Formularios//PT-BR',
    'BEGIN:VEVENT',
    `UID:${de}-${encodeURIComponent(c.link)}`,
    `DTSTAMP:${agora.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART${tipo}:${de}`,
    `DTEND${tipo}:${ate}`,
    `SUMMARY:${texto(c.titulo)}`,
    ...(c.onde ? [`LOCATION:${texto(c.onde)}`] : []),
    `DESCRIPTION:${texto(c.link)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(dobrar).join('\r\n') + '\r\n';
}

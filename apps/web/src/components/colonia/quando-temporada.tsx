'use client';

import { useMemo, useState } from 'react';
import { History, Lock, Plus, SlidersHorizontal, Ticket, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Campo, Contador, Segmentado } from './campos-temporada';
import { QuadroDosLotes } from './quadro-dos-lotes';
import {
  PalavrasDaUnidade, PeriodoConfig, UnidadeConfig,
  comHora, contar, comQuantidade, dataPlausivel, diaCurto, diaDaSemana, fraseDosLotes, horaFalada, isoTeresina,
  lotesPadrao, moverLotes, noitesEntre, padraoDosLotes, partesDaFrase, partesTeresina, primeiroCheckin, problemasDosPeriodos,
  proximoLote, refazerEmSequencia, rotuloDoPeriodo, rotuloNoites,
} from '@/lib/colonia-temporada';

/**
 * QUANDO (24/12/2026) — refeito depois do "Está confuso" do dono.
 *
 * O caminho comum é UM gesto: escolher o dia do primeiro check-in. Os lotes
 * da temporada anterior andam juntos para lá (noites, horários e até a
 * exceção — julho entrou às 10h no 1º lote) e a frase diz em português o que
 * ficou: "5 lotes de 2 noites, um emendado no outro…". Embaixo, o quadro
 * mostra no calendário que cada quarto é uma reserva em cada lote, e a lista
 * deixa mudar o check-in ou o check-out de UM lote tocando na data ou na hora.
 *
 * A LISTA é a verdade: "Mudar quantos lotes, noites ou horários" só a
 * transforma, e os números que esse painel mostra são LIDOS dela — nunca mais
 * "5 lotes de 2 noites" escrito ao lado de um lote só.
 */

export function QuandoDaTemporada({
  periodos,
  setPeriodos,
  dataEscolhida,
  setDataEscolhida,
  origem,
  unidades,
  palavras,
}: {
  periodos: PeriodoConfig[];
  setPeriodos: React.Dispatch<React.SetStateAction<PeriodoConfig[]>>;
  /** Na criação, os lotes da anterior só aparecem depois de escolhido o dia. */
  dataEscolhida: boolean;
  setDataEscolhida: (v: boolean) => void;
  /** De onde vieram os lotes ("Colônia de Julho 2026") e a frase deles. */
  origem: { nome: string; frase: string | null } | null;
  unidades: UnidadeConfig[];
  /** "chalé"/"chalés", ou "acomodação" quando os tipos se misturam. */
  palavras: PalavrasDaUnidade;
}) {
  const [mudandoPadrao, setMudandoPadrao] = useState(false);
  const algumTravado = periodos.some((p) => p.travado);
  const padrao = useMemo(() => padraoDosLotes(periodos), [periodos]);
  const frase = partesDaFrase(padrao);
  const igualAOrigem = !!origem?.frase && fraseDosLotes(padrao) === origem.frase;
  const problemas = useMemo(() => problemasDosPeriodos(periodos), [periodos]);
  const rotulos = periodos.map((p, i) => rotuloDoPeriodo(p, i, algumTravado));
  const primeira = primeiroCheckin(periodos);
  const proximo = proximoLote(periodos, padrao);
  const unidadeMin = palavras.singular;
  const deSorteio = unidades.filter((u) => u.modoReserva === 'SORTEIO_OU_MANUAL').length;
  const lotesDeSorteio = periodos.filter((p) => p.sorteio).length;
  // "Os 4 chalés deste lote vão a sorteio" / "A acomodação deste lote vai".
  const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const fraseDoSorteio = unidades.length === 1
    ? `${maiuscula(palavras.o)} ${palavras.singular} deste lote vai a sorteio`
    : `${maiuscula(palavras.os)} ${contar(unidades.length, palavras)} deste lote vão a sorteio`;

  function escolherData(data: string) {
    if (!dataPlausivel(data)) return; // ano no meio da digitação
    // Lista vazia não tem o que mover: começa do desenho de julho.
    setPeriodos((lista) => moverLotes(lista.length ? lista : lotesPadrao(), data));
    setDataEscolhida(true);
  }

  function mudarMomento(i: number, campo: 'inicio' | 'fim', parte: 'data' | 'hora', valor: string) {
    if (parte === 'data' ? !dataPlausivel(valor) : !/^\d{2}:\d{2}$/.test(valor)) return;
    setPeriodos((lista) => lista.map((p, k) => {
      if (k !== i) return p;
      const iso = campo === 'inicio' ? p.dataInicio : p.dataFim;
      const atual = iso && !Number.isNaN(Date.parse(iso))
        ? partesTeresina(iso)
        : { data: '', hora: campo === 'inicio' ? padrao.horaCheckin : padrao.horaCheckout };
      const novo = { ...atual, [parte]: valor };
      if (!novo.data || !novo.hora) return p;
      const isoNovo = isoTeresina(novo.data, novo.hora);
      return campo === 'inicio' ? { ...p, dataInicio: isoNovo } : { ...p, dataFim: isoNovo };
    }));
  }

  // O painel do padrão transforma a lista; cada clique relê o padrão da lista de agora.
  const mudarQuantidade = (n: number) => setPeriodos((l) => comQuantidade(l, n, padraoDosLotes(l)));
  const mudarNoites = (n: number) => setPeriodos((l) => {
    const p = padraoDosLotes(l);
    return refazerEmSequencia(l, n, p.folga, p);
  });
  const mudarFolga = (f: number) => setPeriodos((l) => {
    const p = padraoDosLotes(l);
    return refazerEmSequencia(l, p.noites, f, p);
  });
  const mudarHora = (campo: 'inicio' | 'fim', hora: string) => {
    if (/^\d{2}:\d{2}$/.test(hora)) setPeriodos((l) => comHora(l, campo, hora));
  };

  function adicionar() {
    setPeriodos((l) => {
      const p = proximoLote(l, padraoDosLotes(l));
      return p ? [...l, p] : l;
    });
  }

  return (
    <div className="space-y-4">
      {!algumTravado && (
        <div className="space-y-3 rounded-xl bg-muted/50 p-3 sm:p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-5">
            <Campo
              rotulo="Primeiro check-in"
              dica={dataEscolhida && primeira ? diaDaSemana(primeira) : 'Os lotes se montam a partir deste dia.'}
            >
              <Input
                type="date"
                min="2020-01-01"
                max="2099-12-31"
                value={dataEscolhida ? primeira : ''}
                onChange={(e) => escolherData(e.target.value)}
                className={cn(!dataEscolhida && 'border-brand-600 ring-2 ring-brand-600/25')}
              />
            </Campo>
            {frase && (
              <div className="min-w-0 space-y-1.5 text-sm leading-relaxed md:pt-5">
                {igualAOrigem && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-800 dark:text-brand-400">
                    <History className="h-3.5 w-3.5 shrink-0" /> Igual à {origem!.nome}
                  </p>
                )}
                <p>
                  <strong>{frase.lotes}</strong>
                  {frase.encaixe ? `, ${frase.encaixe}` : ''}. Check-in às <strong>{frase.checkin}</strong> e check-out às{' '}
                  <strong>{frase.checkout}</strong>
                  {frase.excecoes ? ` — ${frase.excecoes}` : ''}.
                </p>
                {padrao.quantidade === 1 && padrao.noites > 1 && (
                  <p className="text-xs text-muted-foreground">
                    Com um lote só, cada {unidadeMin} recebe uma família pelas {padrao.noites} noites.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setMudandoPadrao((v) => !v)}
                  aria-expanded={mudandoPadrao}
                  className="inline-flex items-center gap-1.5 py-1 text-xs font-semibold text-brand-800 hover:underline dark:text-brand-400"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {mudandoPadrao ? 'Fechar' : 'Mudar quantos lotes, noites ou horários'}
                </button>
              </div>
            )}
          </div>

          {mudandoPadrao && (
            <div className="grid grid-cols-2 gap-3 border-t border-border/70 pt-3 lg:grid-cols-6">
              <Campo rotulo="Lotes" grupo>
                <Contador rotulo="lotes" valor={padrao.quantidade} min={1} max={30} onChange={mudarQuantidade} />
              </Campo>
              <Campo rotulo="Noites em cada" grupo>
                <Contador rotulo="noites" valor={padrao.noites} min={1} max={14} onChange={mudarNoites} />
              </Campo>
              <Campo rotulo="Entre um lote e outro" grupo className="col-span-2">
                <Segmentado
                  className="h-12 md:h-10"
                  opcoes={[
                    { valor: 0, rotulo: 'Emendado' },
                    { valor: 1, rotulo: '1 dia livre' },
                    { valor: 2, rotulo: '2 dias livres' },
                  ]}
                  valor={padrao.folgaIgual ? padrao.folga : null}
                  onChange={mudarFolga}
                />
              </Campo>
              <Campo rotulo="Check-in de todos">
                <Input type="time" value={padrao.horaCheckin} onChange={(e) => mudarHora('inicio', e.target.value)} />
              </Campo>
              <Campo rotulo="Check-out de todos">
                <Input type="time" value={padrao.horaCheckout} onChange={(e) => mudarHora('fim', e.target.value)} />
              </Campo>
              <p className="col-span-2 text-[11px] leading-snug text-muted-foreground lg:col-span-6">
                Cada mudança aqui vale para <strong>todos</strong> os lotes. Um lote diferente dos outros? Mude só ele na lista.
              </p>
            </div>
          )}
        </div>
      )}

      {dataEscolhida ? (
        <>
          <QuadroDosLotes periodos={periodos} rotulos={rotulos} unidades={unidades} palavras={palavras} />

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Lote a lote.</span> Toque na data ou na hora para mudar só aquele lote,
              e escolha como cada um se reserva: direto pelo formulário ou por <span className="font-semibold text-amber-700 dark:text-amber-400">sorteio</span>
              {lotesDeSorteio > 0 ? ` (${lotesDeSorteio === 1 ? '1 lote' : `${lotesDeSorteio} lotes`} por sorteio)` : ''}.
            </p>
            {/* O contêiner `lotes`: a linha deita pela largura DESTA lista (`lote-largo:`), não da tela. */}
            <ol className="space-y-2 [container-name:lotes] [container-type:inline-size]">
              {periodos.map((p, i) => (
                <LinhaDoLote
                  key={p.id ?? `novo-${i}`}
                  rotulo={rotulos[i]}
                  periodo={p}
                  problema={problemas.get(i)}
                  onMudar={(campo, parte, valor) => mudarMomento(i, campo, parte, valor)}
                  onSorteio={(v) => setPeriodos((l) => l.map((x, k) => (k === i ? { ...x, sorteio: v } : x)))}
                  fraseDoSorteio={fraseDoSorteio}
                  deSorteio={deSorteio}
                  onRemover={periodos.length > 1 ? () => setPeriodos((l) => l.filter((_, k) => k !== i)) : undefined}
                />
              ))}
            </ol>
            <Button type="button" variant="outline" size="sm" onClick={adicionar} disabled={!proximo || periodos.length >= 30}>
              <Plus className="h-4 w-4" /> Adicionar lote
              {proximo && (
                <span className="font-normal text-muted-foreground">
                  · entra {diaCurto(partesTeresina(proximo.dataInicio).data)}
                </span>
              )}
            </Button>
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Escolha o dia do primeiro check-in: {padrao.quantidade === 1 ? 'o lote aparece' : `os ${padrao.quantidade} lotes aparecem`} aqui,
          com as datas, os horários e o calendário de cada {unidadeMin}.
        </p>
      )}
    </div>
  );
}

/**
 * Um lote: check-in e check-out sempre à vista, cada um com o dia (com a
 * semana: a diretoria pensa em "sexta a domingo") e a hora. Tocar no chip
 * abre o seletor do próprio aparelho.
 *
 * Deitada (uma linha por lote) só com a lista larga (`lote-largo:`, 46rem):
 * ela precisa de ~724 px. Pelo tamanho da TELA (`sm:`) ela vazava do cartão
 * em 1366 px com a prévia ao lado e no tablet com a barra lateral (24/12).
 */
function LinhaDoLote({ rotulo, periodo, problema, onMudar, onSorteio, fraseDoSorteio, deSorteio, onRemover }: {
  rotulo: string;
  periodo: PeriodoConfig;
  problema?: string;
  onMudar: (campo: 'inicio' | 'fim', parte: 'data' | 'hora', valor: string) => void;
  onSorteio: (sorteio: boolean) => void;
  /** "Os 4 chalés deste lote vão a sorteio". */
  fraseDoSorteio: string;
  /** Quantas acomodações são de sorteio nos lotes diretos (julho: o quarto 6). */
  deSorteio: number;
  onRemover?: () => void;
}) {
  const completo = !Number.isNaN(Date.parse(periodo.dataInicio)) && !Number.isNaN(Date.parse(periodo.dataFim));
  const noites = completo ? noitesEntre(periodo.dataInicio, periodo.dataFim) : 0;
  const daqui = rotulo.toLowerCase();
  const acao = periodo.travado ? (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-muted-foreground" title="Tem reserva: não muda nem sai">
      <Lock className="h-3.5 w-3.5" /> tem reserva
    </span>
  ) : onRemover ? (
    <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 md:h-9 md:w-9" aria-label={`Tirar o ${daqui}`} title="Tirar este lote" onClick={onRemover}>
      <Trash2 className="h-4 w-4" />
    </Button>
  ) : null;

  const sorteio = !!periodo.sorteio;

  return (
    <li
      className={cn(
        'relative rounded-xl border p-3 lote-largo:py-2.5',
        sorteio && 'border-amber-300 bg-amber-50/50 dark:border-amber-900/60 dark:bg-amber-950/15',
        periodo.travado && !sorteio && 'bg-muted/40',
        problema && 'border-red-300 dark:border-red-900/60',
      )}
    >
      <div className="lote-largo:flex lote-largo:items-center lote-largo:gap-4">
        <div className="flex min-h-9 items-center justify-between gap-2 lote-largo:w-28 lote-largo:shrink-0 lote-largo:flex-col lote-largo:items-start lote-largo:justify-center lote-largo:gap-0">
          <p className="text-sm font-semibold">
            {rotulo}
            <span className="ml-1.5 font-normal text-muted-foreground lote-largo:ml-0 lote-largo:block lote-largo:text-xs">
              <span className="lote-largo:hidden">· </span>{noites > 0 ? rotuloNoites(noites) : 'sem data'}
            </span>
          </p>
          <span className="lote-largo:hidden">{acao}</span>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-2 lote-largo:mt-0 lote-largo:flex lote-largo:flex-1 lote-largo:items-end lote-largo:gap-3">
          <Momento rotulo="Check-in" iso={periodo.dataInicio} doLote={daqui} desabilitado={periodo.travado} onMudar={(parte, v) => onMudar('inicio', parte, v)} />
          <span aria-hidden className="hidden pb-2.5 text-muted-foreground lote-largo:block">→</span>
          <Momento rotulo="Check-out" iso={periodo.dataFim} doLote={daqui} desabilitado={periodo.travado} onMudar={(parte, v) => onMudar('fim', parte, v)} />
        </div>
        <span className="hidden lote-largo:ml-auto lote-largo:block">{acao}</span>
      </div>
      <JeitoDeReservar
        daqui={daqui}
        sorteio={sorteio}
        travado={!!periodo.travado}
        onMudar={onSorteio}
        explicacao={
          sorteio
            ? `${fraseDoSorteio} — a fila abre junto com o link.`
            : deSorteio > 0
              ? `Pelo formulário, por ordem de chegada; ${deSorteio} por sorteio quando as diretas acabarem.`
              : 'Pelo formulário, por ordem de chegada.'
        }
      />
      {problema && <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{problema}</p>}
    </li>
  );
}

/**
 * Direto ou sorteio, lote a lote (24/12/2026) — "essa definição é melhor
 * definir qual lote é sorteio ou por preenchimento". Âmbar e o bilhete são o
 * sorteio em todo o módulo (a página pública, o painel, as acomodações).
 * Lote com reserva não troca: quem reservou direto não vira sorteio por
 * baixo, e a fila de um sorteio não some numa edição.
 */
function JeitoDeReservar({ daqui, sorteio, travado, onMudar, explicacao }: {
  daqui: string;
  sorteio: boolean;
  travado: boolean;
  onMudar: (sorteio: boolean) => void;
  explicacao: string;
}) {
  const botao = (ativo: boolean, cor: string) =>
    cn(
      'flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors lote-largo:flex-none',
      ativo ? cor : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      travado && 'cursor-not-allowed',
    );
  return (
    <div className="mt-2.5 flex flex-col gap-1.5 border-t border-dashed border-border pt-2.5 lote-largo:flex-row lote-largo:items-center lote-largo:gap-3">
      <div
        role="group"
        aria-label={`Como se reserva o ${daqui}`}
        title={travado ? 'Tem reserva: o jeito de reservar fica como está' : undefined}
        className={cn('flex h-9 shrink-0 rounded-lg border border-input bg-card p-0.5', travado && 'opacity-60')}
      >
        <button type="button" aria-pressed={!sorteio} disabled={travado} onClick={() => onMudar(false)} className={botao(!sorteio, 'bg-brand-800 text-white shadow-sm')}>
          Reserva direta
        </button>
        <button type="button" aria-pressed={sorteio} disabled={travado} onClick={() => onMudar(true)} className={botao(sorteio, 'bg-amber-500 text-white shadow-sm dark:bg-amber-600')}>
          <Ticket className="h-3.5 w-3.5 shrink-0" /> Sorteio
        </button>
      </div>
      <p className="min-w-0 text-xs leading-snug text-muted-foreground">{explicacao}</p>
    </div>
  );
}

function Momento({ rotulo, iso, doLote, desabilitado, onMudar }: {
  rotulo: 'Check-in' | 'Check-out';
  iso: string;
  doLote: string;
  desabilitado?: boolean;
  onMudar: (parte: 'data' | 'hora', valor: string) => void;
}) {
  const partes = iso && !Number.isNaN(Date.parse(iso)) ? partesTeresina(iso) : null;
  const deQue = `${rotulo.toLowerCase()} do ${doLote}`;
  return (
    <div className="min-w-0">
      <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{rotulo}</span>
      <div className="mt-1 flex gap-1.5">
        <Chip className="min-w-0 flex-1 lote-largo:w-[8.5rem] lote-largo:flex-none" desabilitado={desabilitado} texto={partes ? diaCurto(partes.data) : 'Escolher dia'}>
          <input
            type="date"
            aria-label={`Dia do ${deQue}`}
            min="2020-01-01"
            max="2099-12-31"
            value={partes?.data ?? ''}
            disabled={desabilitado}
            onChange={(e) => onMudar('data', e.target.value)}
            onClick={abrirSeletor}
            className={INPUT_SOB_O_CHIP}
          />
        </Chip>
        <Chip className="w-[3.75rem] shrink-0 sm:w-[4.5rem]" desabilitado={desabilitado} texto={partes ? horaFalada(partes.hora) : '--'}>
          <input
            type="time"
            aria-label={`Hora do ${deQue}`}
            value={partes?.hora ?? ''}
            disabled={desabilitado}
            onChange={(e) => onMudar('hora', e.target.value)}
            onClick={abrirSeletor}
            className={INPUT_SOB_O_CHIP}
          />
        </Chip>
      </div>
    </div>
  );
}

/**
 * O input de verdade fica POR CIMA do chip, invisível: o toque cai nele e o
 * aparelho abre o próprio seletor. `text-base` porque o Safari do iPhone dá
 * zoom em campo com letra menor que 16 px.
 */
const INPUT_SOB_O_CHIP = 'absolute inset-0 h-full w-full cursor-pointer text-base opacity-0 disabled:cursor-not-allowed';

function Chip({ texto, desabilitado, className, children }: {
  texto: string; desabilitado?: boolean; className?: string; children: React.ReactNode;
}) {
  return (
    // `relative`: o input absoluto não pode escapar e esticar a página (o vão branco de 30/11).
    <span
      className={cn(
        'relative flex h-11 items-center justify-center overflow-hidden rounded-md border border-input bg-background px-1.5 text-[13px] font-semibold tabular-nums shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring sm:h-10 sm:px-2.5 sm:text-sm',
        desabilitado
          ? 'bg-muted/50 text-muted-foreground shadow-none'
          : 'hover:border-brand-600/60 hover:bg-brand-50/60 dark:hover:bg-brand-900/20',
        className,
      )}
    >
      <span aria-hidden className="pointer-events-none truncate">{texto}</span>
      {children}
    </span>
  );
}

/** No computador o Chrome só abre o calendário pelo ícone; assim abre pelo chip inteiro. */
function abrirSeletor(e: React.MouseEvent<HTMLInputElement>) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    /* já aberto, ou o navegador não tem seletor (digita-se) */
  }
}

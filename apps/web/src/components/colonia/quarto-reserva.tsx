'use client';

import { useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, Check, KeyRound, Loader2, LockOpen, Ticket, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useDialogo } from '@/components/escalas/use-dialogo';
import { cn } from '@/lib/utils';
import {
  acomodacaoDoOcupante, cancelarReserva, formatarPeriodoLote, guardarQuartos, liberarQuarto, lotesPorExtenso, mensagemDaApi,
  type ApresentacaoTemporada, type LotePainel, type Ocupante, type QuartoPainel, type SuplentePromovido,
} from '@/lib/colonia';
import {
  destinoDaVaga, efeitoDeGuardar, nosLotes, oferecidos, opcoesDeGuardar, relatoDeGuardar, resumoDosGuardados,
  sugestaoDeGuardar, type DestinoDaVaga, type OpcaoDeGuardar,
} from '@/lib/colonia-guardados';
import { FUSO_COLONIA, acomodacaoDe, guardadoEm, palavrasDaTemporada, rotuloCurto } from '@/lib/colonia-temporada';
import { ChipsDeComodidades, iconeDoTipo } from './comodidades';

/**
 * O QUARTO RESERVA DA DIRETORIA (26/12/2026) — "queria poder deixar no sistema
 * 1 quarto reserva, que ele não entra no sorteio e nem fica disponível para
 * reservar no lote".
 *
 * Guardar é por LOTE e vale até alguém liberar. Enquanto guardado, a página
 * pública nem sabe que o quarto existe; aqui ele aparece junto dos hóspedes,
 * em roxo — a cor da diretoria neste módulo, a mesma do selo "Manual" —, com
 * para quem é, "Alocar alguém" e "Liberar". Ninguém sai da vaga para um quarto
 * ser guardado: o lote que esgotou ganha o seu quando alguém desistir, marcando
 * "guardar" ao cancelar a reserva.
 */

type Temporada = Pick<ApresentacaoTemporada, 'unidadeNome' | 'estrutura' | 'status'>;

const SELO_DA_DIRETORIA = 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300';
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function nomeador(temporada: Temporada) {
  return (q: QuartoPainel) => acomodacaoDe(q, temporada).nome;
}

/** "quarto"/"chalé", ou "acomodação" quando os tipos se misturam. */
function palavrasDosLotes(lotes: readonly LotePainel[], temporada: Temporada) {
  return palavrasDaTemporada((lotes[0]?.quartos ?? []).map((q) => acomodacaoDe(q, temporada).tipo));
}

/** O lote já terminou? Não há o que guardar nele. */
export function lotePassou(l: Pick<LotePainel, 'lote'>, agora = Date.now()): boolean {
  return Date.parse(l.lote.dataFim) < agora;
}

/** Há quarto livre e ainda não guardado neste lote? */
export function temVagaParaGuardar(l: Pick<LotePainel, 'quartos'>): boolean {
  return oferecidos(l.quartos).some((q) => !q.ocupado);
}

// ---------------------------------------------------------------------------
// O cartão da temporada: o que está guardado, e o botão
// ---------------------------------------------------------------------------

export function QuartoReservaCard({ lotes, temporada, pode, onGuardar }: {
  lotes: LotePainel[];
  temporada: Temporada;
  /** Pode editar a colônia — quem só vê, vê o que está guardado. */
  pode: boolean;
  onGuardar: () => void;
}) {
  const palavras = palavrasDosLotes(lotes, temporada);
  const { frase, sem } = resumoDosGuardados(lotes, nomeador(temporada));
  const cheios = sem.filter((l) => l.cheio).map((l) => l.numero);
  const comVaga = sem.filter((l) => !l.cheio).map((l) => l.numero);
  const abertos = lotes.filter((l) => !lotePassou(l));
  const podeGuardar = pode && abertos.some(temVagaParaGuardar);
  // Temporada passada (ou quem só vê) sem nada guardado: não há o que dizer.
  if (!frase && (!pode || abertos.length === 0)) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="shrink-0 rounded-xl bg-purple-100 p-2 dark:bg-purple-900/40">
            <KeyRound className="h-6 w-6 text-purple-700 dark:text-purple-300" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold">{maiuscula(palavras.singular)} reserva da diretoria</p>
            {frase ? (
              <>
                <p className="text-sm">{frase} — fora do link e do sorteio.</p>
                {(cheios.length > 0 || comVaga.length > 0) && (
                  <p className="text-xs text-muted-foreground">
                    {[
                      cheios.length > 0 && `Sem ${palavras.singular} ${guardadoEm(palavras)} ${nosLotes(cheios)}: já ${cheios.length === 1 ? 'estava cheio' : 'estavam cheios'}, e ninguém sai da vaga.`,
                      comVaga.length > 0 && `Sem ${palavras.singular} ${guardadoEm(palavras)} ${nosLotes(comVaga)}.`,
                    ].filter(Boolean).join(' ')}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Nenhum{palavras.o === 'a' ? 'a' : ''} {guardadoEm(palavras)}. {maiuscula(palavras.o)} {palavras.singular} {guardadoEm(palavras)} não
                aparece no link e não entra no sorteio — para um diretor, uma emergência, o que precisar.
              </p>
            )}
            {pode && !podeGuardar && abertos.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Não há vaga livre para guardar: ninguém sai da sua. Quando alguém desistir, marque “guardar” ao cancelar a reserva.
              </p>
            )}
          </div>
        </div>
        {podeGuardar && (
          <Button size="sm" variant="outline" className="w-full shrink-0 sm:w-auto" onClick={onGuardar}>
            <KeyRound className="h-4 w-4" /> Guardar {palavras.singular}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// O quarto guardado, dentro do lote (ao lado dos hóspedes)
// ---------------------------------------------------------------------------

function quandoGuardou(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `em ${d.toLocaleString('pt-BR', { timeZone: FUSO_COLONIA, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(', ', ' às ')}`;
}

export function QuartoGuardadoCard({ quarto, temporada, onAlocar, onLiberar }: {
  quarto: QuartoPainel;
  temporada: Temporada;
  /** Ausentes para quem só vê a colônia. */
  onAlocar?: () => void;
  onLiberar?: () => void;
}) {
  const d = acomodacaoDe(quarto, temporada);
  const Icone = iconeDoTipo(d.tipo);
  const g = quarto.guardado;
  const registro = [g?.por ? `por ${g.por}` : null, quandoGuardou(g?.em ?? null)].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-purple-300 bg-purple-50/50 p-4 dark:border-purple-900/60 dark:bg-purple-950/15">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Icone className="mt-0.5 h-5 w-5 shrink-0 text-purple-700 dark:text-purple-300" />
          <div className="min-w-0 space-y-1 leading-tight">
            <div className="break-words font-semibold">{d.nome}</div>
            <ChipsDeComodidades comodidades={d.comodidades} pequeno />
          </div>
        </div>
        <Badge className={cn('shrink-0 gap-1', SELO_DA_DIRETORIA)}><KeyRound className="h-3 w-3" /> Guardado</Badge>
      </div>

      <div className="min-w-0 space-y-0.5">
        <p className="break-words font-medium">{g?.motivo || 'Para a diretoria'}</p>
        <p className="text-xs text-muted-foreground">Fora do link e do sorteio, até alguém liberar.</p>
        {registro && <p className="text-xs text-muted-foreground">Guardado {registro}.</p>}
      </div>

      {(onAlocar || onLiberar) && (
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-purple-200/70 pt-3 dark:border-purple-900/50">
          {onAlocar && <Button size="sm" onClick={onAlocar}><UserPlus className="h-4 w-4" /> Alocar alguém</Button>}
          {onLiberar && <Button size="sm" variant="outline" onClick={onLiberar}><LockOpen className="h-4 w-4" /> Liberar</Button>}
        </div>
      )}
    </div>
  );
}

/** A linha roxa no cartão do hóspede que está no quarto da diretoria. */
export function SeloDoQuartoGuardado({ motivo }: { motivo: string | null }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-purple-700 dark:text-purple-300">
      <KeyRound className="mt-px h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words">Vaga da diretoria{motivo ? ` — ${motivo}` : ''}</span>
    </p>
  );
}

// ---------------------------------------------------------------------------
// Guardar: um toque por quarto, um lote por linha
// ---------------------------------------------------------------------------

export function GuardarQuartosModal({ lotes, todos, temporada, onClose, onMudou }: {
  /** Os lotes à mostra: todos os que ainda não passaram, ou só o do botão. */
  lotes: LotePainel[];
  /** A temporada inteira — para sugerir o quarto que os outros lotes já guardaram. */
  todos: LotePainel[];
  temporada: Temporada;
  onClose: () => void;
  onMudou: () => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const [marcados, setMarcados] = useState<Set<string>>(() => sugestaoDeGuardar(lotes, todos));
  const [motivo, setMotivo] = useState('');
  const palavras = palavrasDosLotes(todos, temporada);
  const nomeDe = nomeador(temporada);
  const varios = lotes.length > 1;

  // Calculado de novo a cada resposta do painel: quem reservou agora há pouco
  // tira o quarto da lista, e o que estava marcado nele deixa de valer.
  const porLote = lotes.map((l) => ({ l, opcoes: opcoesDeGuardar(l, marcados, nomeDe) }));
  const escolhidos = porLote.flatMap((x) => x.opcoes.filter((o) => o.marcado).map((o) => o.quarto.id));

  // "O Quarto 6 já vem marcado": só o que a tela sugeriu ao abrir.
  const sugerido = useMemo(() => {
    const ids = sugestaoDeGuardar(lotes, todos);
    const nomes = new Set(lotes.flatMap((l) => l.quartos.filter((q) => ids.has(q.id)).map(nomeador(temporada))));
    return nomes.size === 1 ? [...nomes][0] : null;
    // Só ao abrir: a frase descreve o ponto de partida.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const salvar = useMutation({
    mutationFn: () => guardarQuartos(escolhidos, motivo),
    onSuccess: (r) => {
      const { sucesso, aviso } = relatoDeGuardar(r);
      if (sucesso) toast.success(sucesso);
      if (aviso) toast.warning(aviso, { duration: 12_000 });
      onMudou();
      // Nenhum foi: a tela fica, já com o que mudou, para escolher outro.
      if (r.guardados.length) onClose();
    },
    onError: (e) => toast.error(mensagemDaApi(e, 'Não foi possível guardar. Tente de novo.')),
  });
  useDialogo({ painel, ocupado: salvar.isPending, onFechar: onClose });

  function alternar(o: OpcaoDeGuardar) {
    if (o.motivo || salvar.isPending) return;
    setMarcados((m) => {
      const n = new Set(m);
      if (o.marcado) n.delete(o.quarto.id);
      else n.add(o.quarto.id);
      return n;
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={() => !salvar.isPending && onClose()}>
      <div
        ref={painel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-guardar-quarto"
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-lg animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b p-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="shrink-0 rounded-xl bg-purple-100 p-2 dark:bg-purple-900/40">
              <KeyRound className="h-6 w-6 text-purple-700 dark:text-purple-300" />
            </div>
            <div className="min-w-0">
              <h3 id="titulo-guardar-quarto" className="font-semibold leading-tight">
                Guardar {palavras.singular} para a diretoria{varios ? '' : ` — Lote ${lotes[0]?.lote.numero}`}
              </h3>
              <p className="text-xs text-muted-foreground">Sai do link e não entra no sorteio, até alguém liberar.</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="shrink-0" onClick={onClose} disabled={salvar.isPending} aria-label="Fechar"><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          <p className="text-sm text-muted-foreground">
            {sugerido
              ? <><strong className="text-foreground">{sugerido}</strong> já vem marcado{varios ? ' em cada lote que tem vaga' : ''}. Toque para trocar ou desmarcar.</>
              : <>Toque {palavras.o === 'a' ? 'nas' : 'nos'} {palavras.plural} que a diretoria quer guardar.</>}
          </p>

          <ul className="space-y-2">
            {porLote.map(({ l, opcoes }) => {
              const cheio = l.quartos.every((q) => q.ocupado);
              const travado = opcoes.find((o) => o.motivo && !o.jaGuardado && !o.quarto.ocupado);
              return (
                <li key={l.lote.id} className={cn('rounded-xl border p-3', opcoes.some((o) => o.marcado) && 'border-purple-300 dark:border-purple-900/70')}>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="text-sm font-semibold">
                      Lote {l.lote.numero}{' '}
                      <span className="font-normal text-xs text-muted-foreground">{formatarPeriodoLote(l.lote.dataInicio, l.lote.dataFim)}</span>
                    </p>
                    {l.lote.sorteio && (
                      <Badge className="gap-1 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"><Ticket className="h-3 w-3" /> Só sorteio</Badge>
                    )}
                  </div>
                  <div role="group" aria-label={`${maiuscula(palavras.plural)} do Lote ${l.lote.numero}`} className="mt-2 grid grid-cols-6 gap-1.5">
                    {opcoes.map((o) => <BotaoDoQuarto key={o.quarto.id} opcao={o} onTocar={() => alternar(o)} />)}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
                    {cheio
                      ? 'Cheio: ninguém sai da vaga. Quando alguém desistir, marque “guardar” ao cancelar a reserva — ela não volta ao link.'
                      : efeitoDeGuardar(l, marcados, palavras)}
                    {travado && <span className="block">{travado.motivo}</span>}
                  </p>
                </li>
              );
            })}
          </ul>

          <label className="block space-y-1">
            <span className="block text-xs font-medium text-muted-foreground">Para quem ou por quê (opcional)</span>
            <Input value={motivo} maxLength={120} placeholder="Ex.: diretor de plantão" disabled={salvar.isPending} onChange={(e) => setMotivo(e.target.value)} />
            <span className="block text-[11px] leading-snug text-muted-foreground">Só o painel mostra: não aparece no link nem no comprovante.</span>
          </label>
        </div>

        <div className="flex gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={onClose} disabled={salvar.isPending}>Voltar</Button>
          <Button className="flex-[2]" disabled={escolhidos.length === 0 || salvar.isPending} onClick={() => salvar.mutate()}>
            {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            {escolhidos.length === 0 ? `Escolha ${palavras.um} ${palavras.singular}` : `Guardar ${escolhidos.length} ${escolhidos.length === 1 ? palavras.singular : palavras.plural}`}
          </Button>
        </div>
      </div>
    </div>
  );
}

function BotaoDoQuarto({ opcao: o, onTocar }: { opcao: OpcaoDeGuardar; onTocar: () => void }) {
  const estado = o.jaGuardado ? 'guardado' : o.quarto.ocupado ? 'ocupado' : o.marcado ? 'guardar' : o.motivo ? 'sorteio' : 'livre';
  return (
    <button
      type="button"
      disabled={!!o.motivo}
      aria-pressed={o.marcado || o.jaGuardado}
      aria-label={`${o.nome}: ${estado}`}
      title={o.motivo ?? (o.marcado ? `${o.nome}: toque para desmarcar` : `Guardar ${o.nome}`)}
      onClick={onTocar}
      className={cn(
        'flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border px-0.5 text-xs transition-colors',
        o.marcado && 'border-purple-700 bg-purple-700 text-white hover:bg-purple-800 dark:border-purple-500 dark:bg-purple-600',
        o.jaGuardado && 'cursor-not-allowed border-purple-200 bg-purple-100 text-purple-700 dark:border-purple-900/60 dark:bg-purple-900/40 dark:text-purple-300',
        !o.marcado && !o.jaGuardado && (o.motivo ? 'cursor-not-allowed border-input opacity-40' : 'border-input hover:border-purple-600'),
      )}
    >
      <span className="flex max-w-full items-center gap-0.5 truncate font-bold">
        {o.marcado && <Check className="h-3 w-3 shrink-0" />}
        {o.jaGuardado && <KeyRound className="h-3 w-3 shrink-0" />}
        {rotuloCurto(o.nome)}
      </span>
      <span className={cn('max-w-full truncate text-[9px] leading-tight', !o.marcado && !o.jaGuardado && 'text-muted-foreground')}>{estado}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Liberar: diz antes para onde o quarto vai
// ---------------------------------------------------------------------------

function DestinoAoLiberar({ destino, lote, aberta }: { destino: DestinoDaVaga; lote: number; aberta: boolean }) {
  if (destino.tipo === 'suplente')
    return <>O sorteio do Lote {lote} já aconteceu: <strong className="text-foreground">{destino.nome}</strong>{destino.posicao ? ` (${destino.posicao}º suplente)` : ''} fica com ele na hora.</>;
  if (destino.tipo === 'sorteio')
    return (
      <>
        Volta para o <strong className="text-foreground">sorteio</strong> do Lote {lote}
        {destino.inscritos > 0 ? `, que tem ${destino.inscritos} ${destino.inscritos === 1 ? 'inscrito' : 'inscritos'}` : ''}.
      </>
    );
  return aberta
    ? <>Volta para o <strong className="text-foreground">link</strong> agora: o primeiro que tocar em reservar fica com ele.</>
    : <>Volta a ser oferecido no <strong className="text-foreground">link</strong>, quando ele estiver aberto.</>;
}

export function LiberarQuartoDialogo({ quarto, lote, temporada, onClose, onMudou }: {
  quarto: QuartoPainel;
  lote: LotePainel;
  temporada: Temporada;
  onClose: () => void;
  onMudou: () => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const nome = nomeador(temporada)(quarto);
  const destino = destinoDaVaga(lote, quarto, true);

  const liberar = useMutation({
    mutationFn: () => liberarQuarto(quarto.id),
    onSuccess: (r) => {
      const p = r.suplentePromovido;
      toast.success(
        p
          ? `${nome} liberado — ${relatoDoSuplente(p)}.`
          : destino.tipo === 'link'
            ? `${nome} do Lote ${lote.lote.numero} liberado: voltou para o link.`
            : `${nome} do Lote ${lote.lote.numero} liberado: voltou para o sorteio.`,
      );
      onMudou();
      onClose();
    },
    onError: (e) => {
      toast.error(mensagemDaApi(e, 'Não foi possível liberar. Tente de novo.'));
      onMudou();
    },
  });
  useDialogo({ painel, ocupado: liberar.isPending, onFechar: onClose });

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-center justify-center bg-black/50 p-4" onClick={() => !liberar.isPending && onClose()}>
      <div ref={painel} role="dialog" aria-modal="true" aria-labelledby="titulo-liberar-quarto" tabIndex={-1}
        className="w-full max-w-sm animate-dialogo-entrar rounded-xl bg-card p-6 shadow-xl outline-none" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-purple-100 dark:bg-purple-900/40">
            <LockOpen className="h-6 w-6 text-purple-700 dark:text-purple-300" />
          </div>
          <h3 id="titulo-liberar-quarto" className="font-bold">Liberar {nome} do Lote {lote.lote.numero}?</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          <DestinoAoLiberar destino={destino} lote={lote.lote.numero} aberta={temporada.status === 'ATIVA'} />
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={liberar.isPending}>Voltar</Button>
          <Button disabled={liberar.isPending} onClick={() => liberar.mutate()}>
            {liberar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />} Liberar
          </Button>
        </div>
      </div>
    </div>
  );
}

/** "suplente Ana (1º) assumiu a vaga e saiu da fila do Lote 4". */
function relatoDoSuplente(p: SuplentePromovido): string {
  const saiu = p.saiuDasFilas ?? [];
  return `suplente ${p.nomeCompleto}${p.posicaoSuplente ? ` (${p.posicaoSuplente}º)` : ''} assumiu a vaga${saiu.length ? ` e saiu da fila ${lotesPorExtenso(saiu)}` : ''}`;
}

// ---------------------------------------------------------------------------
// Cancelar a reserva de alguém — com a vaga podendo ficar para a diretoria
// ---------------------------------------------------------------------------

/**
 * É aqui que o lote que esgotou antes ganha o quarto reserva dele: "decidimos
 * não tirar ninguém" — mas, se alguém desistir, a vaga não volta ao link no
 * mesmo segundo (nem o suplente é chamado) quando a diretoria marca guardar.
 */
export function CancelarReservaDialogo({ ocupante, lote, temporada, podeGuardar, onClose, onMudou }: {
  ocupante: Ocupante;
  lote: LotePainel | undefined;
  temporada: Temporada;
  /** A API sabe guardar (desde 26/12/2026) e a pessoa pode editar a colônia. */
  podeGuardar: boolean;
  onClose: () => void;
  onMudou: () => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const [guardar, setGuardar] = useState(false);
  const [motivo, setMotivo] = useState('');
  const d = acomodacaoDoOcupante(ocupante, temporada);
  const quarto = lote?.quartos.find((q) => q.numero === ocupante.quartoNumero);
  const { singular } = palavrasDaTemporada([d.tipo]);
  const jaGuardado = !!quarto?.guardado;
  const destino: DestinoDaVaga = lote && quarto ? destinoDaVaga(lote, quarto) : { tipo: 'link' };

  const cancelar = useMutation({
    mutationFn: () => cancelarReserva(ocupante.reservaId, 'Cancelado pela diretoria', guardar && !jaGuardado ? { motivo } : null),
    onSuccess: (r) => {
      const p = r?.suplentePromovido;
      toast.success(
        p
          ? `Reserva cancelada — ${relatoDoSuplente(p)}.`
          : r?.quartoGuardado
            ? `Reserva cancelada — ${d.nome} ${jaGuardado ? 'continua' : 'ficou'} guardado para a diretoria.`
            : destino.tipo === 'link'
              ? 'Reserva cancelada — vaga devolvida ao público'
              : 'Reserva cancelada — a vaga voltou para o sorteio',
      );
      onMudou();
      onClose();
    },
    onError: (e) => toast.error(mensagemDaApi(e, 'Erro ao cancelar')),
  });
  useDialogo({ painel, ocupado: cancelar.isPending, onFechar: onClose });

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-center justify-center bg-black/50 p-4" onClick={() => !cancelar.isPending && onClose()}>
      <div ref={painel} role="dialog" aria-modal="true" aria-labelledby="titulo-cancelar-reserva" tabIndex={-1}
        className="max-h-[92vh] w-full max-w-sm animate-dialogo-entrar overflow-y-auto rounded-xl bg-card p-6 shadow-xl outline-none" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-950/40"><Ban className="h-6 w-6 text-red-600 dark:text-red-400" /></div>
          <h3 id="titulo-cancelar-reserva" className="font-bold">Cancelar reserva</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Cancelar a reserva de <strong>{ocupante.nomeCompleto}</strong> ({d.nome}
          {d.comodidades.length ? ` — ${d.comodidades.slice(0, 3).join(', ')}` : ''}).{' '}
          {destino.tipo === 'diretoria' ? (
            <>O {singular} é o da diretoria: <strong>continua guardado</strong>, fora do link e do sorteio.</>
          ) : guardar ? (
            destino.tipo === 'suplente'
              ? <>O {singular} fica <strong>guardado para a diretoria</strong>: {destino.nome}{destino.posicao ? ` (${destino.posicao}º suplente)` : ''} não é chamado agora.</>
              : <>O {singular} fica <strong>guardado para a diretoria</strong>: não volta {destino.tipo === 'link' ? 'ao link' : 'ao sorteio'}.</>
          ) : destino.tipo === 'suplente' ? (
            <>É vaga do sorteio: <strong>{destino.nome}{destino.posicao ? ` (${destino.posicao}º suplente)` : ''} assume na hora</strong>.</>
          ) : destino.tipo === 'sorteio' ? (
            <>É vaga do sorteio: <strong>volta a ser sorteada</strong>.</>
          ) : (
            <>A vaga volta a ficar <strong>disponível ao público</strong> imediatamente.</>
          )}
        </p>

        {podeGuardar && !jaGuardado && (
          <div className={cn('mt-4 rounded-lg border p-3', guardar && 'border-purple-300 bg-purple-50/50 dark:border-purple-900/60 dark:bg-purple-950/15')}>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-purple-700" checked={guardar} disabled={cancelar.isPending}
                onChange={(e) => setGuardar(e.target.checked)} />
              <span>Guardar este {singular} para a diretoria</span>
            </label>
            {guardar && (
              <Input className="mt-2.5" value={motivo} maxLength={120} placeholder="Para quem ou por quê (opcional)" aria-label="Para quem ou por quê (opcional)"
                disabled={cancelar.isPending} onChange={(e) => setMotivo(e.target.value)} />
            )}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={cancelar.isPending}>Voltar</Button>
          <Button variant="destructive" disabled={cancelar.isPending} onClick={() => cancelar.mutate()}>
            {cancelar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Cancelar reserva
          </Button>
        </div>
      </div>
    </div>
  );
}

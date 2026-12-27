'use client';

import { useMemo } from 'react';
import { KeyRound, Ticket } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  PalavrasDaUnidade, PeriodoConfig, UnidadeConfig, contar, guardadaNoLote, momentoCurto, quadroDosLotes, rotuloCurto,
} from '@/lib/colonia-temporada';

/**
 * O QUADRO DOS LOTES (24/12/2026) — "lembrando que cada quarto é separado".
 *
 * A lista de datas dizia QUANDO; não dizia que, em cada lote, cada quarto é
 * uma reserva de uma família. O quadro diz as duas coisas de uma vez: os dias
 * em colunas, os lotes na faixa de cima e, embaixo, uma linha por quarto —
 * cada barrinha é uma reserva. Sai às 12h e entra às 14h deixa um fio entre
 * as barras (a posição leva a hora); lote por cima do outro desce uma faixa e
 * acende, para nenhuma barra esconder a outra. A barrinha roxa é a acomodação
 * guardada para a diretoria naquele lote (26/12/2026).
 */

const ALTURA_DA_FAIXA = 28; // px
const MAX_LINHAS = 8;

export function QuadroDosLotes({ periodos, rotulos, unidades, palavras }: {
  periodos: PeriodoConfig[];
  rotulos: string[];
  unidades: UnidadeConfig[];
  palavras: PalavrasDaUnidade;
}) {
  const q = useMemo(() => quadroDosLotes(periodos), [periodos]);
  if (!q) return null;

  const dias = q.dias.length;
  const colunas = { gridTemplateColumns: `repeat(${dias}, minmax(0, 1fr))` };
  const linhas = unidades.slice(0, MAX_LINHAS);
  const resto = unidades.length - linhas.length;
  const total = periodos.length * unidades.length;
  // Por sorteio: todas as do lote de sorteio + as de sorteio dos outros lotes — menos as guardadas.
  const guardadas = periodos.reduce((n, p) => n + unidades.filter((u) => guardadaNoLote(u, p)).length, 0);
  const porSorteio = periodos.reduce(
    (n, p) => n + unidades.filter((u) => !guardadaNoLote(u, p) && (p.sorteio || u.modoReserva === 'SORTEIO_OU_MANUAL')).length, 0,
  );
  const algumLoteDeSorteio = periodos.some((p) => p.sorteio);
  const larguraDa = (b: { inicio: number; fim: number }) => ({
    left: `${b.inicio * 100}%`,
    width: `calc(${(b.fim - b.inicio) * 100}% - 1px)`,
  });

  return (
    <figure className="space-y-2">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <div aria-hidden className="flex p-2" style={{ minWidth: `calc(${dias} * 1.375rem + 3.25rem)` }}>
          {/* Rótulos das linhas ("A101" cabe nos 36 px do celular) */}
          <div className="w-9 shrink-0 sm:w-[4.5rem]">
            <div className="h-4" />
            <div className="h-9" />
            <div className="flex items-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground" style={{ height: q.faixas * ALTURA_DA_FAIXA }}>
              <span className="hidden sm:inline">Lotes</span>
            </div>
            {linhas.map((u) => (
              <div key={u.numero} className="flex h-4 items-center gap-0.5 text-[10px] font-medium text-muted-foreground" title={u.nome}>
                {/* "Chalé 2" no computador; "C2" no celular, onde a coluna é estreita */}
                <span className="sm:hidden">{rotuloCurto(u.nome)}</span>
                <span className="hidden truncate sm:inline">{u.nome}</span>
                {u.guardada
                  ? <KeyRound className="h-2.5 w-2.5 shrink-0 text-purple-700 dark:text-purple-300" />
                  : u.modoReserva === 'SORTEIO_OU_MANUAL' && <Ticket className="h-2.5 w-2.5 shrink-0" />}
              </div>
            ))}
          </div>

          {/* A linha do tempo */}
          <div className="relative min-w-0 flex-1">
            <div className="pointer-events-none absolute inset-0 grid" style={colunas}>
              {q.dias.map((d, k) => (
                <div key={d.data} className={cn(k > 0 && 'border-l border-border/70', d.fimDeSemana && 'bg-muted/70')} />
              ))}
            </div>
            <div className="relative grid h-4" style={colunas}>
              {q.meses.map((m) => (
                <span
                  key={`${m.rotulo}-${m.inicio}`}
                  style={{ gridColumn: `${m.inicio + 1} / span ${m.dias}` }}
                  className="truncate pl-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {m.rotulo}
                </span>
              ))}
            </div>
            <div className="relative grid h-9" style={colunas}>
              {q.dias.map((d) => (
                <div key={d.data} className="flex flex-col items-center justify-center leading-none">
                  <span className="text-[9px] text-muted-foreground sm:text-[10px]">{d.semana}</span>
                  <span className="mt-0.5 text-[11px] font-semibold tabular-nums">{d.dia}</span>
                </div>
              ))}
            </div>
            <div className="relative" style={{ height: q.faixas * ALTURA_DA_FAIXA }}>
              {q.barras.map((b, k) => {
                const p = periodos[b.indice];
                const rotulo = rotulos[b.indice] ?? '';
                return (
                  <div
                    key={b.indice}
                    title={`${rotulo}${p.sorteio ? ' (sorteio)' : ''}: ${momentoCurto(p.dataInicio)} → ${momentoCurto(p.dataFim)}`}
                    className={cn(
                      'absolute flex h-5 items-center gap-0.5 overflow-hidden rounded-md px-1 text-[10px] font-semibold text-white sm:px-1.5 sm:text-[11px]',
                      b.sobreposta ? 'bg-red-600' : p.sorteio ? (k % 2 ? 'bg-amber-500' : 'bg-amber-600') : k % 2 ? 'bg-brand-600' : 'bg-brand-800',
                    )}
                    style={{ ...larguraDa(b), top: b.faixa * ALTURA_DA_FAIXA + 4 }}
                  >
                    {p.sorteio && b.noites >= 2 && <Ticket className="h-3 w-3 shrink-0" />}
                    {/* 1 noite é uma coluna: só o número cabe */}
                    <span className="truncate">{b.noites >= 2 ? rotulo : rotulo.replace(/^Lote /, '')}</span>
                  </div>
                );
              })}
            </div>
            {linhas.map((u) => (
              <div key={u.numero} className="relative h-4">
                {q.barras.map((b, k) => (
                  <div
                    key={b.indice}
                    className={cn(
                      'absolute top-1 h-2 rounded-full',
                      b.sobreposta
                        ? 'bg-red-300 dark:bg-red-800'
                        : guardadaNoLote(u, periodos[b.indice])
                          ? 'bg-purple-400 dark:bg-purple-500'
                          : periodos[b.indice].sorteio
                            ? k % 2 ? 'bg-amber-300 dark:bg-amber-700' : 'bg-amber-400'
                            : k % 2 ? 'bg-brand-300 dark:bg-brand-700' : 'bg-brand-500',
                    )}
                    style={larguraDa(b)}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="text-xs leading-relaxed text-muted-foreground">
        Cada linha é {palavras.um} {palavras.singular} e cada barrinha, uma reserva:{' '}
        <strong className="text-foreground">
          {periodos.length} {periodos.length === 1 ? 'lote' : 'lotes'} × {contar(unidades.length, palavras)} = {total}{' '}
          {total === 1 ? 'reserva' : 'reservas'}
        </strong>
        {resto > 0 ? ` (o quadro mostra ${MAX_LINHAS}; os outros ${resto} são iguais).` : '.'}
        {(guardadas > 0 || porSorteio > 0) && (
          <>
            {' '}Dessas,{' '}
            {guardadas > 0 && (
              <strong className="text-purple-700 dark:text-purple-300">
                {guardadas} {guardadas === 1 ? 'guardada' : 'guardadas'} para a diretoria
              </strong>
            )}
            {guardadas > 0 && porSorteio > 0 && ' e '}
            {porSorteio > 0 && <strong className="text-amber-700 dark:text-amber-400">{porSorteio} por sorteio</strong>}
            {porSorteio > 0 && algumLoteDeSorteio ? ' (em âmbar, os lotes de sorteio).' : '.'}
          </>
        )}
      </figcaption>
    </figure>
  );
}

'use client';

import { Minus, Plus, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * As peças de campo do formulário da temporada — usadas pelo formulário e
 * pela seção "Quando", que mora em arquivo próprio.
 */

/**
 * Rótulo + campo. `grupo` para controles feitos de BOTÕES (contador, abas):
 * dentro de um <label>, um clique no texto aciona o primeiro botão — e o
 * "Lotes" diminuiria sozinho.
 */
export function Campo({ rotulo, dica, className, grupo = false, children }: {
  rotulo: string; dica?: React.ReactNode; className?: string; grupo?: boolean; children: React.ReactNode;
}) {
  const conteudo = (
    <>
      <span className="block text-xs font-medium text-muted-foreground">{rotulo}</span>
      {children}
      {dica && <span className="block text-[11px] leading-snug text-muted-foreground">{dica}</span>}
    </>
  );
  return grupo ? (
    <div role="group" aria-label={rotulo} className={cn('block min-w-0 space-y-1', className)}>
      {conteudo}
    </div>
  ) : (
    <label className={cn('block min-w-0 space-y-1', className)}>{conteudo}</label>
  );
}

export function Contador({ rotulo, valor, min, max, onChange, formatar }: {
  rotulo: string; valor: number; min: number; max: number; onChange: (v: number) => void;
  /** Como mostrar o número (a lotação mostra "—" no zero: não informada). */
  formatar?: (v: number) => string;
}) {
  return (
    <div className="flex h-12 items-center rounded-md border border-input bg-background md:h-10">
      <button type="button" aria-label={`Menos ${rotulo}`} disabled={valor <= min} onClick={() => onChange(Math.max(min, valor - 1))}
        className="flex h-full w-11 items-center justify-center rounded-l-md text-muted-foreground hover:bg-muted disabled:opacity-30">
        <Minus className="h-4 w-4" />
      </button>
      <span className="flex-1 text-center font-semibold tabular-nums" aria-live="polite">{formatar ? formatar(valor) : valor}</span>
      <button type="button" aria-label={`Mais ${rotulo}`} disabled={valor >= max} onClick={() => onChange(Math.min(max, valor + 1))}
        className="flex h-full w-11 items-center justify-center rounded-r-md text-muted-foreground hover:bg-muted disabled:opacity-30">
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Duas opções lado a lado, com ícone (ar × ventilador, reserva × sorteio). */
export function Alternador({ rotulo, valor, opcoes, desabilitado, onChange }: {
  rotulo: string;
  valor: string;
  opcoes: { valor: string; rotulo: string; Icon: LucideIcon }[];
  desabilitado?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={rotulo} className={cn('grid grid-cols-2 rounded-lg border border-input p-0.5', desabilitado && 'opacity-60')}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          disabled={desabilitado}
          onClick={() => onChange(o.valor)}
          className={cn(
            'flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors md:py-1.5',
            valor === o.valor ? 'bg-brand-800 text-white' : 'text-muted-foreground hover:bg-muted',
            desabilitado && 'cursor-not-allowed',
          )}
        >
          <o.Icon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{o.rotulo}</span>
        </button>
      ))}
    </div>
  );
}

/** Abas de texto: uma escolha entre poucas (Quarto/Chalé/Apartamento, emendado/1 dia/2 dias). */
export function Segmentado<T extends string | number>({ opcoes, valor, onChange, className, desabilitado, titulo }: {
  opcoes: { valor: T; rotulo: string; Icon?: LucideIcon }[];
  valor: T | null;
  onChange: (v: T) => void;
  className?: string;
  desabilitado?: boolean;
  /** Por que está desabilitado (vira dica ao passar o mouse). */
  titulo?: string;
}) {
  return (
    <div className={cn('flex rounded-lg border border-input bg-card p-1', desabilitado && 'opacity-60', className)} title={titulo}>
      {opcoes.map((o) => (
        <button
          key={String(o.valor)}
          type="button"
          aria-pressed={valor === o.valor}
          disabled={desabilitado}
          onClick={() => onChange(o.valor)}
          className={cn(
            'flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            // Com ícone, no celular o ícone vai em cima: "Apartamento" cabe inteiro num terço da tela.
            o.Icon && 'flex-col gap-0.5 px-1.5 text-xs sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm',
            valor === o.valor ? 'bg-brand-800 text-white shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            desabilitado && 'cursor-not-allowed',
          )}
        >
          {o.Icon && <o.Icon className="h-4 w-4 shrink-0" />}
          <span className="max-w-full truncate">{o.rotulo}</span>
        </button>
      ))}
    </div>
  );
}

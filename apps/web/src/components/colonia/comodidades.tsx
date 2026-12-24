'use client';

import {
  Accessibility, Armchair, Bath, BedDouble, Building2, Check, CookingPot, Fan, Flame, House,
  Refrigerator, Snowflake, Tv, Users, Wifi, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { normalizarTexto, rotuloCapacidade, type DescricaoDaUnidade } from '@/lib/colonia-temporada';

/**
 * O QUE TEM NA ACOMODAÇÃO, EM ÍCONES (24/12/2026). Antes só existia "ar ou
 * ventilador"; agora cada acomodação diz o que tem — TV, frigobar, cozinha —
 * e a mesma peça aparece no formulário, na página do filiado, no checkout e
 * no painel. Item escrito à mão ganha o ✓.
 */

const ICONES: Record<string, LucideIcon> = {
  'ar condicionado': Snowflake,
  ar: Snowflake,
  ventilador: Fan,
  tv: Tv,
  televisao: Tv,
  frigobar: Refrigerator,
  geladeira: Refrigerator,
  'wi fi': Wifi,
  wifi: Wifi,
  internet: Wifi,
  'banheiro privativo': Bath,
  banheiro: Bath,
  cozinha: CookingPot,
  varanda: Armchair,
  churrasqueira: Flame,
  'suporte para rede': BedDouble,
  acessivel: Accessibility,
  acessibilidade: Accessibility,
};

export function iconeDaComodidade(c: string): LucideIcon {
  return ICONES[normalizarTexto(c)] ?? Check;
}

const ICONES_DO_TIPO: Record<string, LucideIcon> = {
  quarto: BedDouble,
  apartamento: Building2,
  chale: House,
};

export function iconeDoTipo(tipo: string | null | undefined): LucideIcon {
  return ICONES_DO_TIPO[normalizarTexto(tipo)] ?? BedDouble;
}

/** Ar azul, o resto na cor da marca — o ar era o que mais pesava na escolha em julho. */
function corDoIcone(c: string): string {
  const n = normalizarTexto(c);
  if (n === 'ar condicionado' || n === 'ar') return 'text-sky-600 dark:text-sky-400';
  return 'text-brand-700 dark:text-brand-400';
}

export function ChipsDeComodidades({ comodidades, className, pequeno = false }: {
  comodidades: readonly string[];
  className?: string;
  pequeno?: boolean;
}) {
  if (comodidades.length === 0) return null;
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)}>
      {comodidades.map((c) => {
        const Icone = iconeDaComodidade(c);
        return (
          <li
            key={c}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border bg-background font-medium',
              pequeno ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
            )}
          >
            <Icone className={cn('shrink-0', pequeno ? 'h-3 w-3' : 'h-3.5 w-3.5', corDoIcone(c))} />
            {c}
          </li>
        );
      })}
    </ul>
  );
}

/** "Até 6 pessoas · 2 de casal e 1 de solteiro" — a linha das camas e da lotação. */
export function LinhaDasCamas({ d, className }: { d: Pick<DescricaoDaUnidade, 'capacidade' | 'camas'>; className?: string }) {
  const pessoas = rotuloCapacidade(d.capacidade);
  if (!pessoas && !d.camas) return null;
  return (
    <p className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground', className)}>
      {pessoas && (
        <span className="inline-flex items-center gap-1">
          <Users className="h-3.5 w-3.5 shrink-0" /> {pessoas}
        </span>
      )}
      {d.camas && (
        <span className="inline-flex min-w-0 items-start gap-1">
          <BedDouble className="mt-px h-3.5 w-3.5 shrink-0" /> <span className="min-w-0">{d.camas}</span>
        </span>
      )}
    </p>
  );
}

'use client';

import { useMemo, useState } from 'react';
import { CopyCheck, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { RespostaDaEquipe } from '@/lib/formularios';
import { haQuanto } from '@/lib/formularios-quando';
import { combinaCom, emUmaLinha } from '@/lib/formularios-respostas';
import { contar } from '@/lib/plural';
import { cn } from '@/lib/utils';

const POR_VEZ = 50;
/** Até aqui a lista se lê de uma vez; procurar só atrapalharia. */
const POUCAS = 6;

type Filtro = 'todas' | 'vao' | 'nao' | 'conferir' | 'descartadas';

/** Vai? Com quantos? A resposta que saiu da conta diz só isso. */
export function SeloDaPresenca({ r }: { r: Pick<RespostaDaEquipe, 'vai' | 'pessoas' | 'descarte'> }) {
  if (r.descarte) return <Badge className="shrink-0 whitespace-nowrap bg-muted text-muted-foreground">Descartada</Badge>;
  if (r.vai === false) return <Badge className="shrink-0 whitespace-nowrap bg-muted text-foreground">Não vai</Badge>;
  if (r.vai === null && r.pessoas < 2) return null;
  const quantos = r.pessoas > 1 ? contar(r.pessoas, 'pessoa', 'pessoas') : null;
  return <Badge className="shrink-0 whitespace-nowrap bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-400">{[r.vai ? 'Vai' : null, quantos].filter(Boolean).join(' · ')}</Badge>;
}

/** Uma resposta por linha, da mais nova para a mais antiga. O toque abre a resposta inteira. */
export function ListaDeRespostas({ respostas, avisos, temPresenca, onAbrir }: {
  respostas: RespostaDaEquipe[];
  /** O que parece repetido, por resposta. */
  avisos: Map<string, string>;
  temPresenca: boolean;
  /** Os ids da lista como ela está na tela, para andar de uma em uma. */
  onAbrir: (id: string, naOrdem: string[]) => void;
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [quantas, setQuantas] = useState(POR_VEZ);

  const grupos = useMemo(() => {
    const valem = respostas.filter((r) => !r.descarte);
    const g: Record<Filtro, RespostaDaEquipe[]> = {
      todas: valem,
      vao: temPresenca ? valem.filter((r) => r.vai === true) : [],
      nao: temPresenca ? valem.filter((r) => r.vai === false) : [],
      conferir: valem.filter((r) => avisos.has(r.id)),
      descartadas: respostas.filter((r) => r.descarte),
    };
    return g;
  }, [respostas, avisos, temPresenca]);
  // A última "para conferir" foi resolvida: o filtro some, e a lista volta a ser a de todas.
  const atual: Filtro = grupos[filtro].length ? filtro : 'todas';
  const achadas = useMemo(() => grupos[atual].filter((r) => combinaCom(r, busca)), [grupos, atual, busca]);
  const naOrdem = achadas.map((r) => r.id);

  const botoes = ([['todas', 'Todas'], ['vao', 'Vão'], ['nao', 'Não vão'], ['conferir', 'Para conferir'], ['descartadas', 'Descartadas']] as const)
    .filter(([id]) => id === 'todas' || grupos[id].length > 0);

  return (
    <Card className="overflow-hidden">
      {(respostas.length > POUCAS || botoes.length > 1) && (
        <div className="flex flex-col gap-3 border-b p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          {botoes.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mostrar">
              {botoes.map(([id, rotulo]) => (
                <button key={id} type="button" aria-pressed={atual === id} onClick={() => { setFiltro(id); setQuantas(POR_VEZ); }}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    atual === id ? 'border-brand-800 bg-brand-800 text-white' : 'border-input hover:bg-muted',
                    id === 'conferir' && atual !== id && 'border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300',
                  )}>
                  {rotulo} <span className="tabular-nums opacity-80">{grupos[id].length}</span>
                </button>
              ))}
            </div>
          )}
          {respostas.length > POUCAS && (
            <div className="relative w-full lg:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busca} onChange={(e) => { setBusca(e.target.value); setQuantas(POR_VEZ); }} placeholder="Procurar nas respostas" aria-label="Procurar nas respostas" className="pl-9" />
            </div>
          )}
        </div>
      )}

      {achadas.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-muted-foreground">
          {busca.trim() ? <>Nenhuma resposta com “{busca.trim()}”{atual !== 'todas' && ' neste filtro'}.</> : 'Todas as respostas foram descartadas.'}
        </p>
      ) : (
        <ul className="divide-y">
          {achadas.slice(0, quantas).map((r) => {
            const linha = emUmaLinha(r);
            return (
              <li key={r.id}>
                <button type="button" id={`resposta-${r.id}`} onClick={() => onAbrir(r.id, naOrdem)}
                  className="flex w-full min-w-0 flex-col gap-1.5 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex-row sm:items-center sm:gap-4">
                  <span className="min-w-0 flex-1">
                    {/* Pesquisa sem nome: o que a pessoa respondeu já é o título da linha. */}
                    <span className={cn('block break-words text-sm', r.identificacao ? 'font-medium' : 'line-clamp-2', r.descarte && 'text-muted-foreground line-through')}>{r.identificacao ?? (linha || 'Resposta sem texto')}</span>
                    {r.identificacao && linha && <span className="line-clamp-2 break-words text-xs text-muted-foreground">{linha}</span>}
                    {avisos.has(r.id) && <span className="mt-0.5 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400"><CopyCheck className="mt-0.5 h-3 w-3 shrink-0" /><span className="min-w-0 break-words">{avisos.get(r.id)}</span></span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <SeloDaPresenca r={r} />
                    <span className="whitespace-nowrap text-xs text-muted-foreground sm:w-28 sm:text-right">{haQuanto(r.createdAt)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {achadas.length > quantas && (
        <div className="border-t p-3 text-center">
          <Button type="button" variant="ghost" size="sm" onClick={() => setQuantas((n) => n + POR_VEZ)}>Mostrar mais ({achadas.length - quantas})</Button>
        </div>
      )}
    </Card>
  );
}

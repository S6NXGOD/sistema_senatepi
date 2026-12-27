import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

/** Uma etapa de um formulário comprido: o número, o que se decide ali e o campo. */
export function SecaoNumerada({ numero, Icon, titulo, subtitulo, acao, children }: {
  numero: number; Icon: LucideIcon; titulo: string; subtitulo: string; acao?: ReactNode; children: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-900 dark:bg-brand-900/30 dark:text-brand-400">
            {numero}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 font-semibold"><Icon className="h-4 w-4 text-muted-foreground" /> {titulo}</h3>
            <p className="text-xs text-muted-foreground">{subtitulo}</p>
          </div>
          {acao && <div className="w-full pl-11 sm:w-auto sm:pl-0">{acao}</div>}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

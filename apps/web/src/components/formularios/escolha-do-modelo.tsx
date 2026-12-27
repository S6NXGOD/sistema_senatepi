import Link from 'next/link';
import { ClipboardList, FilePlus2, PenLine, Shirt, Star, UserCheck, type LucideIcon } from 'lucide-react';
import { MODELOS } from '@/lib/formularios-editor';

const ICONE: Record<string, LucideIcon> = { presenca: UserCheck, camisa: Shirt, inscricao: PenLine, pesquisa: Star, branco: FilePlus2 };

/** De onde começar: as perguntas de praxe já postas, para só trocar o que for diferente. */
export function EscolhaDoModelo() {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {MODELOS.map((m) => {
        const Icone = ICONE[m.id] ?? ClipboardList;
        return (
          <li key={m.id}>
            <Link href={`/formularios/novo?modelo=${m.id}`}
              className="flex h-full items-start gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-brand-600 hover:bg-brand-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-brand-900/20">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-400"><Icone className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block font-semibold">{m.nome}</span>
                <span className="block text-sm text-muted-foreground">{m.para}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

import type { ReactNode } from 'react';

/** Liga e desliga, com o texto ao lado: o toque vale na linha inteira. */
export function Chave({ ligada, onChange, children }: { ligada: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="relative inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" role="switch" checked={ligada} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      <span aria-hidden className="relative h-5 w-9 shrink-0 rounded-full bg-muted-foreground/30 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand-700 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 dark:peer-checked:bg-brand-600" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

import { Fragment } from 'react';
import { pedacosDoTexto } from '@/lib/texto-rico';
import { cn } from '@/lib/utils';

/** O texto da equipe como foi escrito: linhas, emoji, *negrito*, _itálico_ e links. */
export function TextoRico({ texto, className }: { texto: string; className?: string }) {
  return (
    <p className={cn('whitespace-pre-line break-words', className)}>
      {pedacosDoTexto(texto).map((p, i) => {
        const miolo = p.link ? (
          <a href={p.link} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-brand-800 underline underline-offset-2 [overflow-wrap:anywhere] dark:text-brand-400">
            {p.texto}
          </a>
        ) : p.texto;
        const inclinado = p.italico ? <em>{miolo}</em> : miolo;
        return <Fragment key={i}>{p.negrito ? <strong className="font-semibold text-foreground">{inclinado}</strong> : inclinado}</Fragment>;
      })}
    </p>
  );
}

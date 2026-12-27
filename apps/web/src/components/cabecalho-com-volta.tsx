import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** O alto de uma tela de dentro: a seta, de onde se veio e o nome dela. */
export function CabecalhoComVolta({ voltarHref, migalha, titulo, subtitulo }: {
  voltarHref: string; migalha: string; titulo: string; subtitulo?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <Link href={voltarHref}>
        <Button variant="ghost" size="icon" aria-label={`Voltar para ${migalha}`} title="Voltar"><ArrowLeft className="h-5 w-5" /></Button>
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={voltarHref} className="text-xs text-muted-foreground hover:underline">{migalha}</Link>
        <h2 className="truncate text-2xl font-bold">{titulo}</h2>
        {subtitulo && <p className="text-sm text-muted-foreground">{subtitulo}</p>}
      </div>
    </div>
  );
}

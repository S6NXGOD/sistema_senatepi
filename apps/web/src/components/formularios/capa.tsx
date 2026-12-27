'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { coresDoFormulario } from './moldura';

/** A arte em miniatura; sem arte (ou se ela não abrir), a cor do formulário. */
export function Capa({ f, className }: { f: { miniaturaUrl: string | null; cor: string | null }; className?: string }) {
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [f.miniaturaUrl]);
  const arte = falhou ? null : f.miniaturaUrl;
  return (
    <span aria-hidden style={coresDoFormulario(f.cor)}
      className={cn('block shrink-0 overflow-hidden rounded-lg border', arte ? 'bg-muted' : 'bg-gradient-to-br from-brand-800 to-brand-600', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {arte && <img src={arte} alt="" loading="lazy" onError={() => setFalhou(true)} className="h-full w-full object-cover" />}
    </span>
  );
}

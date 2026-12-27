'use client';

import { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import type { ImagemDoFormulario } from '@/lib/formularios';
import { cn } from '@/lib/utils';

/** Em pé (ou quadrada): no computador vai ao lado do formulário; deitada, em cima. */
export const arteEmPe = (arte: ImagemDoFormulario | null) => !!arte && arte.largura / arte.altura < 1.2;

/**
 * A arte INTEIRA, nunca cortada: é nela que estão o dia, o lugar e os
 * patrocinadores. A de story (9:16) não pode empurrar o formulário para fora da
 * tela, então a altura tem teto e o fundo é a própria arte, desfocada. Um toque
 * abre em tela cheia.
 */
export function Arte({ arte, titulo, className }: { arte: ImagemDoFormulario; titulo: string; className?: string }) {
  const [aberta, setAberta] = useState(false);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [arte.url]);

  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberta(false); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberta]);

  if (falhou) return null;
  const alt = titulo ? `Arte: ${titulo}` : 'Arte do formulário';

  return (
    <>
      <button
        type="button"
        onClick={() => setAberta(true)}
        aria-label="Ver a arte em tela cheia"
        style={{ aspectRatio: `${arte.largura} / ${arte.altura}` }}
        className={cn(
          'group relative block max-h-[62vh] w-full overflow-hidden rounded-2xl border bg-muted shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:max-h-[calc(100vh-7rem)]',
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={arte.url} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={arte.url} alt={alt} onError={() => setFalhou(true)} className="absolute inset-0 h-full w-full object-contain" />
        <span aria-hidden className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white opacity-80 transition-opacity group-hover:opacity-100">
          <Maximize2 className="h-4 w-4" />
        </span>
      </button>

      {aberta && (
        <div role="dialog" aria-modal="true" aria-label={alt} className="fixed inset-0 z-50 flex animate-overlay-entrar items-center justify-center bg-black/90 p-2" onClick={() => setAberta(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={arte.url} alt={alt} className="max-h-full max-w-full object-contain" />
          <button type="button" autoFocus onClick={() => setAberta(false)} aria-label="Fechar"
            className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
    </>
  );
}

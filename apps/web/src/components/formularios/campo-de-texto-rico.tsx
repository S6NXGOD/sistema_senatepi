'use client';

import { useLayoutEffect, useRef } from 'react';
import { Bold, Italic } from 'lucide-react';
import { marcarTexto } from '@/lib/texto-rico';
import { cn } from '@/lib/utils';

/**
 * Um texto de várias linhas com os botões de negrito e itálico. A escrita é a do
 * WhatsApp (*negrito*, _itálico_): quem já a conhece nem olha para os botões.
 */
export function CampoDeTextoRico({ rotulo, valor, onChange, maximo, linhas = 4, placeholder, dica, className }: {
  rotulo: string; valor: string; onChange: (v: string) => void; maximo: number; linhas?: number; placeholder?: string; dica?: string; className?: string;
}) {
  const campo = useRef<HTMLTextAreaElement>(null);
  const selecao = useRef<[number, number] | null>(null);

  // A altura acompanha o texto: a descrição inteira à vista, sem barra de rolagem dentro da caixa.
  useLayoutEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
    if (selecao.current) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(...selecao.current);
      selecao.current = null;
    }
  }, [valor]);

  function marcar(marca: '*' | '_') {
    const el = campo.current;
    if (!el) return;
    const r = marcarTexto(valor, el.selectionStart, el.selectionEnd, marca);
    if (r.texto.length > maximo) return;
    selecao.current = [r.inicio, r.fim];
    onChange(r.texto);
  }

  const botao = 'flex h-8 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <div className="flex items-end justify-between gap-2">
        <span aria-hidden className="text-xs font-medium text-muted-foreground">{rotulo}</span>
        <div role="group" aria-label={`Formatar: ${rotulo}`} className="flex">
          {/* `onMouseDown`: o clique não pode tirar a seleção do texto antes de marcá-la. */}
          <button type="button" className={botao} aria-label="Negrito" title="Negrito (*texto*)" onMouseDown={(e) => e.preventDefault()} onClick={() => marcar('*')}><Bold className="h-4 w-4" /></button>
          <button type="button" className={botao} aria-label="Itálico" title="Itálico (_texto_)" onMouseDown={(e) => e.preventDefault()} onClick={() => marcar('_')}><Italic className="h-4 w-4" /></button>
        </div>
      </div>
      <textarea
        ref={campo}
        aria-label={rotulo}
        value={valor}
        maxLength={maximo}
        rows={linhas}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="block w-full resize-none overflow-hidden rounded-md border border-input bg-background px-3 py-2 text-base leading-relaxed shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm md:leading-relaxed"
      />
      {dica && <span className="block text-[11px] leading-snug text-muted-foreground">{dica}</span>}
    </div>
  );
}

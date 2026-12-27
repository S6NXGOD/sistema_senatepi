'use client';

import { useEffect, useRef } from 'react';
import { Download, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { Portal } from '@/components/ui/portal';
import { useSobreposicao } from '@/components/ui/use-sobreposicao';

/** Do tamanho de um cartaz: impresso grande, o código não fica serrilhado. */
const LADO = 1024;

/** O QR Code do link: para a tela do auditório, o mural ou a arte impressa. */
export function QrDoLink({ link, slug, onFechar }: { link: string; slug: string; onFechar: () => void }) {
  const codigo = useRef<HTMLCanvasElement>(null);
  const fechar = useRef<HTMLButtonElement>(null);
  const { fundo } = useSobreposicao(true, onFechar);
  useEffect(() => {
    const veioDe = document.activeElement as HTMLElement | null;
    // O diálogo só existe no DOM depois da primeira pintura (Portal).
    const t = setTimeout(() => fechar.current?.focus(), 0);
    return () => { clearTimeout(t); veioDe?.focus?.(); };
  }, []);

  function baixar() {
    const a = document.createElement('a');
    a.href = codigo.current!.toDataURL('image/png');
    a.download = `qrcode-${slug}.png`;
    a.click();
  }

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4" {...fundo}>
        <div role="dialog" aria-modal="true" aria-label="QR Code do link" className="flex max-h-[95dvh] w-full max-w-sm animate-dialogo-entrar flex-col gap-4 overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold leading-tight">QR Code do link</h3>
              <p className="mt-1 text-sm text-muted-foreground">Quem apontar a câmera cai direto no formulário. Serve para o mural, o telão ou a arte impressa.</p>
            </div>
            <button ref={fechar} type="button" onClick={onFechar} aria-label="Fechar"
              className="-m-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" />
            </button>
          </div>
          {/* Preto no branco também no tema escuro: é assim que toda câmera lê. */}
          <QRCodeCanvas ref={codigo} value={link} size={LADO} level="M" marginSize={4} className="mx-auto rounded-xl border bg-white" style={{ width: '100%', maxWidth: 260, height: 'auto' }} />
          <p className="break-all text-center text-xs text-muted-foreground">{link}</p>
          <Button type="button" onClick={baixar}><Download className="h-4 w-4" /> Baixar a imagem</Button>
        </div>
      </div>
    </Portal>
  );
}

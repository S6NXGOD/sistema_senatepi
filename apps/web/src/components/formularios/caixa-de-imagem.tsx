'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ImagePlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { mensagemDoErro } from '@/lib/escalas';
import { enviarImagemDoFormulario, type ImagemDoFormulario, type ImagemEnviada } from '@/lib/formularios';
import { reduzirFoto } from '@/lib/reduzir-foto';
import { cn } from '@/lib/utils';

/** Acima disto é foto de câmera: encolhe antes de subir. */
const PESADA = 6 * 1024 * 1024;
const LIMITE = 10 * 1024 * 1024;

/**
 * A arte sobe como saiu do Canva: recomprimir no aparelho borraria a letra
 * miúda do cartaz. Só a foto pesada (ou em formato que a API não lê) passa pela
 * redução.
 */
async function preparar(arquivo: File): Promise<Blob> {
  if (arquivo.size <= PESADA && /^image\/(jpeg|png|webp)$/.test(arquivo.type)) return arquivo;
  return reduzirFoto(arquivo).catch(() => arquivo);
}

/** A primeira imagem do que foi colado ou arrastado. */
export const imagemDe = (d: DataTransfer | null): File | undefined => Array.from(d?.files ?? []).find((f) => f.type.startsWith('image/'));

/**
 * ESCOLHER UMA IMAGEM: tocar, arrastar para cima ou colar (Ctrl+V). Sobe na
 * hora, e a prévia ao lado já mostra com a arte.
 */
export function CaixaDeImagem({ imagem, nome, chamada, dica, proporcaoVazia = 'aspect-[16/9] md:aspect-[4/5]', colarNaJanela = false, onEnviada, onTirar, onEnviando }: {
  imagem: ImagemDoFormulario | null | undefined;
  /** "a arte", "a imagem". */
  nome: string;
  chamada: string;
  dica?: string;
  proporcaoVazia?: string;
  /** Colar em qualquer lugar da tela vem para cá. */
  colarNaJanela?: boolean;
  onEnviada: (i: ImagemEnviada) => void;
  onTirar: () => void;
  /** Enquanto sobe, salvar gravaria sem ela. */
  onEnviando: (enviando: boolean) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [porCima, setPorCima] = useState(false);
  const [venceu, setVenceu] = useState(false);
  const seletor = useRef<HTMLInputElement>(null);
  const vez = useRef(0);
  useEffect(() => setVenceu(false), [imagem?.url]);

  async function receber(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) return void toast.error('Escolha uma imagem (JPG, PNG ou WebP).');
    const minha = ++vez.current;
    setEnviando(true);
    onEnviando(true);
    try {
      const pronta = await preparar(arquivo);
      if (pronta.size > LIMITE) throw new Error('grande');
      const enviada = await enviarImagemDoFormulario(pronta);
      // Escolheu outra enquanto esta subia: vale a última.
      if (minha === vez.current) onEnviada(enviada);
    } catch (e) {
      if (minha === vez.current)
        toast.error(e instanceof Error && e.message === 'grande' ? 'A imagem passa de 10 MB. Escolha uma menor.' : mensagemDoErro(e, 'A imagem não subiu. Confira a internet e tente de novo.'));
    } finally {
      onEnviando(false);
      if (minha === vez.current) setEnviando(false);
    }
  }

  const receberAtual = useRef(receber);
  receberAtual.current = receber;
  useEffect(() => {
    if (!colarNaJanela) return;
    const colar = (e: ClipboardEvent) => {
      const arquivo = imagemDe(e.clipboardData);
      if (e.defaultPrevented || !arquivo) return;
      e.preventDefault();
      void receberAtual.current(arquivo);
    };
    window.addEventListener('paste', colar);
    return () => window.removeEventListener('paste', colar);
  }, [colarNaJanela]);

  const arrastar = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setPorCima(true); },
    onDragLeave: () => setPorCima(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setPorCima(false); void receber(imagemDe(e.dataTransfer) ?? e.dataTransfer.files[0]); },
  };

  return (
    <div className="space-y-2">
      <div
        {...arrastar}
        className={cn('relative overflow-hidden rounded-xl border bg-muted transition-shadow', !imagem && 'border-2 border-dashed', porCima && 'border-brand-600 ring-2 ring-brand-500')}
      >
        {imagem ? (
          venceu ? (
            <p className="flex aspect-square items-center justify-center p-6 text-center text-xs text-muted-foreground">
              A imagem está guardada, mas o endereço dela venceu. Ela volta a aparecer quando você salvar.
            </p>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imagem.url} alt={`Prévia d${nome}`} width={imagem.largura} height={imagem.altura} onError={() => setVenceu(true)} className="mx-auto h-auto max-h-[420px] w-auto max-w-full object-contain" />
          )
        ) : (
          <button type="button" onClick={() => seletor.current?.click()} disabled={enviando}
            className={cn('flex w-full flex-col items-center justify-center gap-2 px-5 py-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', proporcaoVazia)}>
            <ImagePlus className="h-8 w-8" />
            <span className="font-medium text-foreground">{chamada}</span>
            {dica && <span className="text-xs leading-snug">{dica}</span>}
          </button>
        )}
        {enviando && (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 text-sm font-medium">
            <Loader2 className="h-6 w-6 animate-spin" /> Enviando {nome}…
          </div>
        )}
      </div>
      <input ref={seletor} type="file" accept="image/*" className="hidden" aria-label={`Escolher ${nome}`}
        onChange={(e) => { void receber(e.target.files?.[0]); e.target.value = ''; }} />
      {imagem && (
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" className="flex-1" disabled={enviando} onClick={() => seletor.current?.click()}>
            <RefreshCw className="h-4 w-4" /> Trocar
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={enviando} onClick={onTirar} aria-label={`Tirar ${nome}`}>
            <Trash2 className="h-4 w-4" /> Tirar
          </Button>
        </div>
      )}
    </div>
  );
}

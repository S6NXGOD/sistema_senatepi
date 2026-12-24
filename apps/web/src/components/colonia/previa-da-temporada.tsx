'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Eye, Loader2, Monitor, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  FONTE_DA_PREVIA, ehMensagemDaPrevia,
  type AbaDaPrevia, type MensagemParaAPrevia, type RascunhoDaPrevia,
} from '@/lib/colonia-previa';

/**
 * A PRÉVIA AO VIVO AO LADO DO FORMULÁRIO (24/12/2026).
 *
 * No computador largo (≥ 1280 px) ela fica FIXA à direita enquanto a
 * diretoria rola o formulário; abaixo disso, abre por cima, em tela cheia
 * (o botão "Prévia" do rodapé e o "Ver como fica" de cada seção). Dentro, um
 * iframe com a página da prévia: o celular tem 390 px de verdade (os
 * breakpoints do celular valem) e o computador é a página de 1280 px em
 * escala.
 */

const LARGURA_CELULAR = 390;
const LARGURA_COMPUTADOR = 1280;

const ABAS: { valor: AbaDaPrevia; rotulo: string }[] = [
  { valor: 'pagina', rotulo: 'Página' },
  { valor: 'formulario', rotulo: 'Formulário' },
  { valor: 'comprovante', rotulo: 'Comprovante' },
];

type Aparelho = 'celular' | 'computador';

const CONSULTA_LARGA = '(min-width: 1280px)';
function assinar(avisar: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(CONSULTA_LARGA);
  mq.addEventListener('change', avisar);
  return () => mq.removeEventListener('change', avisar);
}
const ler = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_LARGA).matches;

/** A tela cabe a prévia ao lado (≥ 1280 px)? */
export function usePreviaAoLado(): boolean {
  return useSyncExternalStore(assinar, ler, () => false);
}

export function PreviaDaTemporada({ rascunho, aba, setAba, aberta, setAberta }: {
  rascunho: RascunhoDaPrevia;
  aba: AbaDaPrevia;
  setAba: (a: AbaDaPrevia) => void;
  /** Abaixo de 1280 px: a prévia aberta por cima do formulário. */
  aberta: boolean;
  setAberta: (v: boolean) => void;
}) {
  const aoLado = usePreviaAoLado();
  const [aparelho, setAparelho] = useState<Aparelho>('celular');

  // Esc fecha a prévia em tela cheia.
  useEffect(() => {
    if (aoLado || !aberta) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberta(false); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoLado, aberta, setAberta]);

  if (aoLado)
    return (
      <aside aria-label="Prévia ao vivo" className="sticky top-0 flex h-[calc(100dvh-7rem)] min-h-[520px] flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><Eye className="h-4 w-4 text-muted-foreground" /> Prévia ao vivo</p>
          <EscolhaDoAparelho valor={aparelho} onChange={setAparelho} />
        </div>
        <AbasDaPrevia aba={aba} setAba={setAba} />
        <Quadro rascunho={rascunho} aba={aba} setAba={setAba} aparelho={aparelho} />
        <p className="text-[11px] leading-snug text-muted-foreground">
          Muda enquanto você mexe. Dá para tocar e preencher: nada aqui é gravado.
        </p>
      </aside>
    );

  if (!aberta) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Prévia ao vivo" className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex items-center gap-2 border-b p-2 sm:px-4">
        <Button variant="ghost" size="icon" onClick={() => setAberta(false)} aria-label="Fechar a prévia" title="Fechar (Esc)">
          <X className="h-5 w-5" />
        </Button>
        <AbasDaPrevia aba={aba} setAba={setAba} className="min-w-0 flex-1 sm:max-w-md" />
        <EscolhaDoAparelho valor={aparelho} onChange={setAparelho} className="hidden sm:flex sm:ml-auto" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col sm:p-3">
        <Quadro rascunho={rascunho} aba={aba} setAba={setAba} aparelho={aparelho} />
      </div>
    </div>
  );
}

/** As três abas — miúdas no celular, para "Comprovante" caber inteiro em 400 px. */
function AbasDaPrevia({ aba, setAba, className }: { aba: AbaDaPrevia; setAba: (a: AbaDaPrevia) => void; className?: string }) {
  return (
    <div role="tablist" aria-label="O que ver na prévia" className={cn('flex rounded-lg border border-input bg-card p-1', className)}>
      {ABAS.map((a) => (
        <button
          key={a.valor}
          type="button"
          role="tab"
          aria-selected={aba === a.valor}
          onClick={() => setAba(a.valor)}
          className={cn(
            'min-w-0 flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm',
            aba === a.valor ? 'bg-brand-800 text-white shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {a.rotulo}
        </button>
      ))}
    </div>
  );
}

function EscolhaDoAparelho({ valor, onChange, className }: { valor: Aparelho; onChange: (a: Aparelho) => void; className?: string }) {
  const opcoes: { valor: Aparelho; rotulo: string; Icon: typeof Smartphone }[] = [
    { valor: 'celular', rotulo: 'Celular', Icon: Smartphone },
    { valor: 'computador', rotulo: 'Computador', Icon: Monitor },
  ];
  return (
    <div role="group" aria-label="Ver como" className={cn('flex rounded-lg border border-input p-0.5', className)}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          title={`Ver no ${o.rotulo.toLowerCase()}`}
          onClick={() => onChange(o.valor)}
          className={cn(
            'flex h-8 w-9 items-center justify-center rounded-md transition-colors',
            valor === o.valor ? 'bg-brand-800 text-white' : 'text-muted-foreground hover:bg-muted',
          )}
        >
          <o.Icon className="h-4 w-4" />
          <span className="sr-only">{o.rotulo}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * O iframe. Sempre o MESMO elemento (trocar celular × computador só muda o
 * tamanho — recarregar a página da prévia a cada toque piscaria). A página
 * avisa que está pronta; daí em diante cada mudança vai, com uma folga de
 * 120 ms para não redesenhar a cada letra.
 */
function Quadro({ rascunho, aba, setAba, aparelho }: {
  rascunho: RascunhoDaPrevia;
  aba: AbaDaPrevia;
  setAba: (a: AbaDaPrevia) => void;
  aparelho: Aparelho;
}) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  // Conta as vezes que a página ficou pronta: se ela recarregar, recebe tudo de novo.
  const [pronta, setPronta] = useState(0);
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== iframe.current?.contentWindow || !ehMensagemDaPrevia(e.data)) return;
      if (e.data.tipo === 'pronta') setPronta((n) => n + 1);
      else if (e.data.tipo === 'aba') setAba(e.data.aba);
    };
    window.addEventListener('message', ouvir);
    return () => window.removeEventListener('message', ouvir);
  }, [setAba]);

  useEffect(() => {
    if (!pronta) return;
    const t = window.setTimeout(() => {
      const m: MensagemParaAPrevia = { fonte: FONTE_DA_PREVIA, tipo: 'estado', rascunho, aba };
      iframe.current?.contentWindow?.postMessage(m, window.location.origin);
    }, 120);
    return () => window.clearTimeout(t);
  }, [pronta, rascunho, aba]);

  useEffect(() => {
    const el = caixa.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setTamanho({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const computador = aparelho === 'computador';
  const escala = computador && tamanho.w ? Math.min(1, tamanho.w / LARGURA_COMPUTADOR) : 1;
  const estilo: React.CSSProperties = computador
    ? { width: LARGURA_COMPUTADOR, height: tamanho.h / escala, transform: `scale(${escala})`, transformOrigin: 'top left' }
    : { width: Math.min(LARGURA_CELULAR, tamanho.w || LARGURA_CELULAR), height: '100%', marginInline: 'auto' };

  return (
    <div ref={caixa} className="relative min-h-0 flex-1 overflow-hidden bg-muted/60 sm:rounded-xl sm:border">
      {/* Contorno com `ring` (sombra), não borda: a borda comeria 2 px dos 390 do celular. */}
      <div style={estilo} className={cn('bg-background', !computador && 'sm:shadow-sm sm:ring-1 sm:ring-border')}>
        <iframe
          ref={iframe}
          src="/colonia/previa/ao-vivo"
          title="Prévia da página da colônia"
          className="block h-full w-full border-0"
        />
      </div>
      {!pronta && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/60">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando a prévia" />
        </div>
      )}
    </div>
  );
}

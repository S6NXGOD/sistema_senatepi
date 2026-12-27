'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarPlus, Check, MapPin, UserPlus } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import type { PaginaDoFormulario, ReciboDaResposta } from '@/lib/formularios';
import { arquivoDeAgenda, linkDoGoogleAgenda, type CompromissoDaAgenda } from '@/lib/formularios-quando';
import { cn } from '@/lib/utils';
import { TextoRico } from './texto-rico';

/** Sem mensagem da equipe, o que faz sentido para o que foi respondido. */
function titulo(r: ReciboDaResposta): string {
  if (r.vai === true) return 'Presença confirmada!';
  if (r.vai === false) return 'Obrigado por avisar!';
  return 'Resposta enviada!';
}

/** O que a pessoa vê depois de enviar: a certeza de que chegou, o que ficou gravado e o próximo passo. */
export function Confirmacao({ pagina, recibo, onOutra, focar = true }: {
  pagina: PaginaDoFormulario;
  recibo: ReciboDaResposta;
  onOutra: () => void;
  /** Na prévia o foco fica no editor. */
  focar?: boolean;
}) {
  const cabecalho = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focar) cabecalho.current?.focus({ preventScroll: true });
  }, [focar]);

  return (
    <section className="animate-surgir overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-col items-center gap-3 px-5 pb-6 pt-8 text-center sm:px-7">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-700 text-white shadow-md ring-8 ring-brand-50 dark:ring-brand-900/40">
          <Check className="h-8 w-8" strokeWidth={3} />
        </span>
        <h2 ref={cabecalho} tabIndex={-1} className="text-balance text-2xl font-bold outline-none">{titulo(recibo)}</h2>
        {recibo.mensagemFinal
          ? <TextoRico texto={recibo.mensagemFinal} className="max-w-md text-[15px] leading-relaxed text-foreground/85" />
          : <p className="max-w-md text-[15px] text-muted-foreground">Recebemos a sua resposta. Não precisa fazer mais nada.</p>}
        {recibo.vai !== false && <Proximos pagina={pagina} />}
      </div>

      <dl className="space-y-3 border-t bg-muted/30 px-5 py-5 sm:px-7">
        <p className="text-sm font-semibold">O que ficou registrado</p>
        {recibo.respostas.map((r) => (
          <div key={r.id} className="min-w-0">
            <dt className="break-words text-xs text-muted-foreground">{r.pergunta}</dt>
            <dd className="whitespace-pre-line break-words text-[15px] font-medium">{r.texto}</dd>
          </div>
        ))}
      </dl>

      <div className="border-t px-5 py-4 sm:px-7">
        <Button type="button" variant="outline" className="w-full rounded-xl" onClick={onOutra}>
          <UserPlus className="h-4 w-4" /> Responder por outra pessoa
        </Button>
      </div>
    </section>
  );
}

function Proximos({ pagina }: { pagina: PaginaDoFormulario }) {
  const botoes: ReactNode[] = [];
  if (pagina.inicio) {
    const onde = [pagina.localNome, pagina.localEndereco].filter(Boolean).join(', ') || null;
    botoes.push(<PorNaAgenda key="agenda" titulo={pagina.titulo} inicio={pagina.inicio} fim={pagina.fim} onde={onde} slug={pagina.slug} />);
  }
  if (pagina.localMapaUrl) {
    botoes.push(
      <a key="mapa" href={pagina.localMapaUrl} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: 'outline' }), 'rounded-xl')}>
        <MapPin className="h-4 w-4" /> Ver no mapa
      </a>,
    );
  }
  return botoes.length ? <div className="mt-1 flex w-full flex-col justify-center gap-2 sm:w-auto sm:flex-row">{botoes}</div> : null;
}

/** No iPhone e no Mac, o arquivo abre direto no calendário; nos outros, o Google Agenda. */
function PorNaAgenda({ slug, ...c }: Omit<CompromissoDaAgenda, 'link'> & { slug: string }) {
  const [daApple, setDaApple] = useState(false);
  useEffect(() => setDaApple(/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)), []);

  function abrir() {
    const compromisso = { ...c, link: `${window.location.origin}/formulario/${slug}` };
    if (!daApple) {
      window.open(linkDoGoogleAgenda(compromisso), '_blank', 'noopener');
      return;
    }
    const url = URL.createObjectURL(new Blob([arquivoDeAgenda(compromisso)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'evento'}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <Button type="button" className="rounded-xl" onClick={abrir}>
      <CalendarPlus className="h-4 w-4" /> Pôr na agenda
    </Button>
  );
}

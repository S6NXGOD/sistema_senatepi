import Link from 'next/link';
import { CalendarDays, Hourglass, Link2, MapPin, Users } from 'lucide-react';
import { copiar } from '@/lib/copiar';
import { linkDoFormulario, type FormularioResumo } from '@/lib/formularios';
import { dataCurta, haQuanto, quandoDoFormulario } from '@/lib/formularios-quando';
import { contar } from '@/lib/plural';
import { Capa } from './capa';
import { EtiquetaDaSituacao } from './situacao';

/** Quantos vão (ou responderam), que é o número que a pessoa veio buscar; e embaixo, de onde ele sai. */
function resumo(f: FormularioResumo): { numero: string; detalhe: string | null } {
  if (f.situacao === 'RASCUNHO') return { numero: `Criado em ${dataCurta(f.createdAt)}`, detalhe: null };
  if (f.respostas === 0) return { numero: 'Nenhuma resposta ainda', detalhe: null };
  const respostas = contar(f.respostas, 'resposta', 'respostas');
  const ultima = f.ultimaEm ? `última ${haQuanto(f.ultimaEm)}` : null;
  return f.temPresenca
    ? { numero: contar(f.pessoas, 'pessoa vai', 'pessoas vão'), detalhe: [respostas, ultima].filter(Boolean).join(' · ') }
    : { numero: respostas, detalhe: ultima && ultima.charAt(0).toUpperCase() + ultima.slice(1) };
}

/** Um formulário na lista: a arte, o que é, quando e quanta gente. */
export function ItemDaLista({ f }: { f: FormularioResumo }) {
  const quando = quandoDoFormulario(f.inicio, null);
  const aberto = f.situacao === 'ABERTO';
  const { numero, detalhe } = resumo(f);
  return (
    <li className="relative flex min-w-0 gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-brand-600 focus-within:border-brand-600">
      <Capa f={f} className="h-28 w-20 sm:w-24" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-sm font-semibold leading-snug">
            {/* O cartão inteiro é o link; o "Copiar" fica por cima dele. */}
            <Link href={`/formularios/${f.id}`} className="line-clamp-2 break-words after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">{f.titulo}</Link>
          </h3>
          <EtiquetaDaSituacao situacao={f.situacao} />
        </div>
        {quando && <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="min-w-0">{quando.data}{quando.hora ? `, ${quando.hora.toLowerCase()}` : ''}</span></p>}
        {f.localNome && <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{f.localNome}</span></p>}
        {aberto && f.encerraEm && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Hourglass className="h-3.5 w-3.5 shrink-0" />Recebe até {dataCurta(f.encerraEm)}</p>}
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <p className="min-w-0 text-xs">
            <span className="flex items-center gap-1.5 font-medium"><Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />{numero}</span>
            {detalhe && <span className="mt-0.5 block text-muted-foreground">{detalhe}</span>}
          </p>
          {aberto && (
            <button type="button" onClick={() => void copiar(linkDoFormulario(f.slug), 'Link copiado.')} aria-label="Copiar link"
              className="relative z-10 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link2 className="h-3.5 w-3.5" /> <span>Copiar<span className="hidden sm:inline"> link</span></span>
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

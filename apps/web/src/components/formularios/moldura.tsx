import type { CSSProperties, ReactNode } from 'react';
import { CalendarDays, Clock, ExternalLink, Hourglass, MapPin, Ticket, type LucideIcon } from 'lucide-react';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import type { PaginaDoFormulario } from '@/lib/formularios';
import { prazoPorExtenso, quandoDoFormulario } from '@/lib/formularios-quando';
import { derivarPaleta, hexParaHslCss, paletaParaCanaisCss } from '@/lib/paleta';
import { cn } from '@/lib/utils';
import { Arte, arteEmPe } from './arte';
import { TextoRico } from './texto-rico';

/**
 * A cor do formulário vale só dentro da página dele: as mesmas classes `brand-*`
 * do sistema, com outras variáveis. Quem deriva os tons já garante texto branco
 * legível em qualquer cor escolhida.
 */
export function coresDoFormulario(cor: string | null): CSSProperties {
  const paleta = cor ? derivarPaleta(cor) : null;
  if (!paleta) return {};
  return {
    ...paletaParaCanaisCss(paleta),
    '--primary': hexParaHslCss(paleta['800']) ?? undefined,
    '--ring': hexParaHslCss(paleta['500']) ?? undefined,
  } as CSSProperties;
}

/** Abaixo disto, dizer quantas vagas restam ajuda a decidir; acima, é só número. */
const POUCAS_VAGAS = 30;

/**
 * A MOLDURA DA PÁGINA: a marca do sindicato, a arte, o que é, quando e onde. O
 * miolo — as perguntas, a confirmação, "encerrado" — é de quem chama. A mesma
 * peça na página real, na prévia ao vivo e na prévia de um rascunho.
 */
export function Moldura({ pagina, aviso, respondido = false, children }: {
  pagina: PaginaDoFormulario;
  aviso?: ReactNode;
  /** Já enviou: o prazo e as vagas que restam não são mais assunto de quem respondeu. */
  respondido?: boolean;
  children: ReactNode;
}) {
  const { arte } = pagina;
  const aoLado = arteEmPe(arte);
  return (
    <div style={coresDoFormulario(pagina.cor)} className="min-h-screen bg-gradient-to-b from-brand-50 via-background to-background text-foreground dark:from-brand-900/25">
      <header className="sticky top-0 z-30 border-b bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2.5">
          <Logo orientation="horizontal" variant="auto" className="h-8 sm:h-9" />
          <ThemeToggle />
        </div>
      </header>
      {aviso}
      <main
        className={cn(
          'mx-auto w-full max-w-2xl px-3 py-4 sm:px-4 sm:py-8',
          aoLado && 'lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-8',
        )}
      >
        {arte && (
          <div className={cn('mb-4', aoLado && 'lg:sticky lg:top-20 lg:mb-0')}>
            <Arte arte={arte} titulo={pagina.titulo} />
          </div>
        )}
        <div className="min-w-0 space-y-4">
          <Apresentacao pagina={pagina} comPrazo={!respondido} />
          {children}
        </div>
      </main>
    </div>
  );
}

function Apresentacao({ pagina, comPrazo }: { pagina: PaginaDoFormulario; comPrazo: boolean }) {
  const quando = quandoDoFormulario(pagina.inicio, pagina.fim);
  const semArte = !pagina.arte;
  const temDetalhe = !!quando || !!pagina.localNome || !!pagina.localEndereco;
  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      {/* Sem arte, a cor faz as vezes dela. */}
      <div className={cn('px-5 pt-5 sm:px-7 sm:pt-7', semArte ? 'bg-gradient-to-br from-brand-800 to-brand-600 pb-6 text-white sm:pb-7' : 'pb-0')}>
        <h1 className="break-words text-2xl font-bold leading-tight text-balance sm:text-3xl">{pagina.titulo || 'Título do formulário'}</h1>
      </div>
      {(temDetalhe || pagina.descricao) && (
        <div className={cn('space-y-4 px-5 pb-5 sm:px-7 sm:pb-7', semArte ? 'pt-5' : 'pt-4')}>
          {temDetalhe && (
            <ul className="space-y-2.5 text-base">
              {quando && <Linha Icon={CalendarDays}>{quando.data}</Linha>}
              {quando?.hora && <Linha Icon={Clock}>{quando.hora}</Linha>}
              {(pagina.localNome || pagina.localEndereco) && (
                <Linha Icon={MapPin}>
                  {pagina.localNome ?? pagina.localEndereco}
                  {pagina.localNome && pagina.localEndereco && <span className="block text-sm font-normal text-muted-foreground">{pagina.localEndereco}</span>}
                  {pagina.localMapaUrl && (
                    <a href={pagina.localMapaUrl} target="_blank" rel="noopener noreferrer" className="mt-0.5 flex w-fit items-center gap-1 text-sm font-semibold text-brand-800 hover:underline dark:text-brand-400">
                      Ver no mapa <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </Linha>
              )}
            </ul>
          )}
          {pagina.descricao && <TextoRico texto={pagina.descricao} className="text-[15px] leading-relaxed text-foreground/85" />}
        </div>
      )}
      {!temDetalhe && !pagina.descricao && !semArte && <div className="pb-5 sm:pb-7" />}
      {comPrazo && <Prazo pagina={pagina} />}
    </section>
  );
}

function Linha({ Icon, children }: { Icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-700 dark:text-brand-400" />
      <span className="min-w-0 break-words font-medium leading-snug">{children}</span>
    </li>
  );
}

function Prazo({ pagina }: { pagina: PaginaDoFormulario }) {
  if (pagina.situacao !== 'ABERTO') return null;
  const poucas = pagina.restam !== null && pagina.restam <= POUCAS_VAGAS;
  if (!pagina.encerraEm && !poucas) return null;
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 border-t bg-muted/40 px-5 py-3 text-sm text-muted-foreground sm:px-7">
      {pagina.encerraEm && (
        <span className="inline-flex items-center gap-1.5"><Hourglass className="h-4 w-4 shrink-0" /> Responda até {prazoPorExtenso(pagina.encerraEm)}</span>
      )}
      {poucas && (
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <Ticket className="h-4 w-4 shrink-0" /> {pagina.restam === 1 ? 'Resta 1 vaga' : `Restam ${pagina.restam} vagas`}
        </span>
      )}
    </div>
  );
}

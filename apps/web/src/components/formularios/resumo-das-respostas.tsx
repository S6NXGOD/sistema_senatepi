'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import type { RespostaDaEquipe } from '@/lib/formularios';
import type { Pergunta } from '@/lib/formulario-regras';
import { resumirRespostas, type LinhaDoResumo, type ResumoDaPergunta } from '@/lib/formularios-respostas';
import { contar } from '@/lib/plural';
import { ICONE_DO_TIPO } from './icones';

/** Mais que isto é lista para rolar: o resto vem no "Mostrar". */
const LINHAS = 10;
const FRASES = 6;

/** O QUE RESPONDERAM, pergunta por pergunta: quanto deu cada opção e o que escreveram. */
export function ResumoDasRespostas({ perguntas, respostas, onAbrir }: {
  perguntas: Pergunta[];
  respostas: RespostaDaEquipe[];
  onAbrir: (respostaId: string) => void;
}) {
  const resumo = useMemo(() => resumirRespostas(perguntas, respostas), [perguntas, respostas]);
  const mostrar = resumo.filter((r) => r.forma !== 'preenchidas');
  const soQuantos = resumo.filter((r) => r.forma === 'preenchidas' && r.responderam > 0);
  if (!mostrar.length)
    return <Card className="px-6 py-10 text-center text-sm text-muted-foreground">Nenhuma pergunta deste formulário tem o que somar. As respostas estão uma a uma na outra aba.</Card>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {mostrar.map((r) => <UmaPergunta key={r.id} r={r} onAbrir={onAbrir} />)}
      </div>
      {soQuantos.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Também preenchidas: {soQuantos.map((r) => `${r.pergunta.replace(/\s*[:?]\s*$/, '')} (${r.responderam})`).join(' · ')}.
        </p>
      )}
    </div>
  );
}

function UmaPergunta({ r, onAbrir }: { r: ResumoDaPergunta; onAbrir: (respostaId: string) => void }) {
  const Icone = ICONE_DO_TIPO[r.tipo];
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <h4 className="flex items-start gap-2 text-sm font-semibold"><Icone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 break-words">{r.pergunta}</span></h4>
      <p className="mb-4 mt-0.5 pl-6 text-xs text-muted-foreground">
        {contar(r.responderam, 'resposta', 'respostas')}{r.tirada && ' · pergunta que já saiu do formulário'}
      </p>
      {r.forma === 'barras' && (
        <>
          <Barras linhas={r.linhas} de={r.responderam} />
          {r.outros.length > 0 && <p className="mt-4 break-words border-t pt-3 text-xs text-muted-foreground">Escreveram em “Outro”: {r.outros.map((o) => (o.n > 1 ? `${o.texto} (${o.n})` : o.texto)).join(' · ')}</p>}
        </>
      )}
      {r.forma === 'numero' && (
        <>
          <dl className="mb-4 grid grid-cols-3 gap-2 text-sm">
            {([['Soma', r.soma], ['Menor', r.menor], ['Maior', r.maior]] as const).map(([rotulo, valor]) => (
              <div key={rotulo} className="min-w-0"><dt className="text-xs text-muted-foreground">{rotulo}</dt><dd className="break-words text-lg font-semibold">{valor.toLocaleString('pt-BR')}</dd></div>
            ))}
          </dl>
          {r.linhas.length > 0 && <Barras linhas={r.linhas} de={r.responderam} />}
        </>
      )}
      {r.forma === 'textos' && <Frases textos={r.textos} onAbrir={onAbrir} />}
    </Card>
  );
}

/** Uma cor só: aqui ela não distingue nada, quem distingue é o nome de cada linha. */
function Barras({ linhas, de }: { linhas: LinhaDoResumo[]; de: number }) {
  const [todas, setTodas] = useState(false);
  const maior = Math.max(1, ...linhas.map((l) => l.n));
  const cabem = todas || linhas.length <= LINHAS + 2 ? linhas : linhas.slice(0, LINHAS);
  return (
    <>
      <ul className="space-y-3">
        {cabem.map((l) => (
          <li key={l.chave} title={`${l.texto}: ${l.n} de ${de} (${Math.round((l.n / Math.max(1, de)) * 100)}%)`}>
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className={`min-w-0 break-words ${l.n ? '' : 'text-muted-foreground'}`}>{l.texto}</span>
              <span className={`shrink-0 tabular-nums ${l.n ? 'font-semibold' : 'text-muted-foreground'}`}>{l.n}</span>
            </p>
            <span aria-hidden className="mt-1 block h-2 rounded-r bg-brand-700 dark:bg-brand-500" style={{ width: l.n ? `max(4px, ${(l.n / maior) * 100}%)` : 0 }} />
          </li>
        ))}
      </ul>
      {cabem.length < linhas.length && <Mostrar onClick={() => setTodas(true)}>Mostrar as {linhas.length}</Mostrar>}
    </>
  );
}

function Frases({ textos, onAbrir }: { textos: { respostaId: string; de: string | null; texto: string }[]; onAbrir: (id: string) => void }) {
  const [todas, setTodas] = useState(false);
  const cabem = todas ? textos : textos.slice(0, FRASES);
  return (
    <>
      <ul className="space-y-1.5">
        {cabem.map((t) => (
          <li key={t.respostaId}>
            <button type="button" onClick={() => onAbrir(t.respostaId)} title="Ver a resposta inteira"
              className="w-full rounded-lg bg-muted/50 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="block whitespace-pre-line break-words">{t.texto}</span>
              {t.de && t.de !== t.texto && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{t.de}</span>}
            </button>
          </li>
        ))}
      </ul>
      {cabem.length < textos.length && <Mostrar onClick={() => setTodas(true)}>Mostrar as {textos.length}</Mostrar>}
    </>
  );
}

function Mostrar({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="mt-3 text-xs font-semibold text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400">{children}</button>;
}

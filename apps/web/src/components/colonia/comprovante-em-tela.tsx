'use client';

import { ArrowRight, Navigation } from 'lucide-react';
import { cn } from '@/lib/utils';
import { tenant } from '@/tenant.config';
import { linhaDaAcomodacao, type PlanoDoComprovante } from '@/lib/colonia-comprovante';

/**
 * O COMPROVANTE NA TELA (24/12/2026) — o mesmo plano que o PDF desenha
 * (`planoDoComprovante`), em papel: a diretoria confere na prévia e o filiado
 * vê na tela de sucesso exatamente o que vai levar. Sempre claro, como o
 * papel: no modo escuro do sistema ele não escurece.
 */
export function ComprovanteEmTela({ plano, className }: { plano: PlanoDoComprovante; className?: string }) {
  const a = plano.acomodacao;
  const sub = a ? linhaDaAcomodacao(a) : null;
  const camas = a ? [a.camas && `Camas: ${a.camas}`, a.lotacao].filter(Boolean).join(' · ') : '';
  return (
    <article
      aria-label={plano.titulo}
      className={cn('relative overflow-hidden rounded-lg border border-zinc-200 bg-white text-zinc-900 shadow-sm', className)}
    >
      {plano.exemplo && (
        <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[35deg] select-none text-6xl font-black tracking-widest text-zinc-100 sm:text-8xl">EXEMPLO</span>
        </span>
      )}

      {/* Faixa com a logo, como no PDF */}
      <header className="relative flex items-center justify-between gap-3 bg-brand-800 px-4 py-3 text-white">
        <img src={`/${tenant.id}-horizontal-branco.png`} alt={tenant.sigla} className="h-7 w-auto max-w-[55%] object-contain" />
        <span className="text-right text-xs font-medium leading-tight sm:text-sm">{plano.titulo}</span>
      </header>

      <div className="relative space-y-4 p-4 text-sm">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <p className="text-base font-bold text-brand-800">{plano.status}</p>
          <div className="text-right">
            <p className="font-semibold">Protocolo {plano.protocolo}</p>
            <p className="text-[11px] text-zinc-500">Emitido em {plano.emitidoEm}</p>
          </div>
        </div>

        {/* O resumo: lote, datas e a acomodação */}
        <section className="rounded-lg border border-brand-700/60 bg-brand-50 p-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-brand-800">{plano.lote} · {plano.campanha}</p>
          <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
            <Data rotulo="Check-in" p={plano.checkin} />
            <div className="flex flex-col items-center text-zinc-500">
              <ArrowRight className="h-4 w-4" />
              <span className="text-[10px] font-bold uppercase">{plano.noites}</span>
            </div>
            <Data rotulo="Check-out" p={plano.checkout} />
          </div>
          {a && (
            <div className="mt-3 border-t border-brand-700/20 pt-2">
              <p className="font-bold">{a.titulo}</p>
              {sub && <p className="text-xs text-zinc-600">{sub}</p>}
              {camas && <p className="text-xs text-zinc-600">{camas}</p>}
              {a.detalhe && <p className="text-xs italic text-zinc-800">{a.detalhe}</p>}
            </div>
          )}
        </section>

        <Secao titulo="Titular">
          {plano.titular.map((l) => <Linha key={l.rotulo} rotulo={l.rotulo} valor={l.valor} />)}
        </Secao>

        {plano.local && (
          <Secao titulo="Onde fica">
            <Linha rotulo="Local" valor={[plano.local.nome, plano.local.cidade].filter(Boolean).join(' — ')} />
            {plano.local.mapaUrl && (
              <a href={plano.local.mapaUrl} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 underline">
                <Navigation className="h-3 w-3" /> Abrir no mapa
              </a>
            )}
          </Secao>
        )}

        {plano.respostas.length > 0 && (
          <Secao titulo="Suas respostas">
            <dl className="space-y-1.5">
              {plano.respostas.map((r) => (
                <div key={r.pergunta}>
                  <dt className="text-xs text-zinc-500">{r.pergunta}</dt>
                  <dd className="whitespace-pre-line font-semibold">{r.resposta}</dd>
                </div>
              ))}
            </dl>
          </Secao>
        )}

        {plano.avisos.length > 0 && (
          <Secao titulo="Bom saber antes de ir">
            <ul className="space-y-1">
              {plano.avisos.map((av) => (
                <li key={av} className="flex items-start gap-2 text-[13px]">
                  <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-700" />
                  <span>{av}</span>
                </li>
              ))}
            </ul>
          </Secao>
        )}

        <p className="rounded-md border border-brand-700/60 bg-brand-50 p-2.5 text-xs font-semibold text-brand-900">{plano.avisoApresentar}</p>

        <div className="space-y-1.5 rounded-md border border-amber-400 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900">
          <p className="text-xs font-bold">AVISO IMPORTANTE</p>
          {plano.prazo && <p className="font-semibold">{plano.prazo}</p>}
          <p>{plano.avisoLegal}</p>
        </div>

        <footer className="border-t border-zinc-200 pt-2 text-[11px] text-zinc-500">
          <p className="font-semibold">{plano.secretaria.titulo}</p>
          {plano.secretaria.linhas.map((l) => <p key={l}>{l}</p>)}
        </footer>
      </div>
    </article>
  );
}

function Data({ rotulo, p }: { rotulo: string; p: PlanoDoComprovante['checkin'] }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">{rotulo}</p>
      <p className="text-3xl font-extrabold leading-none">{p.dia}</p>
      <p className="text-xs font-bold uppercase text-brand-800">{p.mes}</p>
      <p className="text-[11px] text-zinc-600">{p.diaSemana} · {p.hora}</p>
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1">
      <h4 className="text-xs font-bold uppercase tracking-wide text-brand-800">{titulo}</h4>
      {children}
    </section>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <p className="flex gap-2">
      <span className="w-14 shrink-0 text-zinc-500">{rotulo}</span>
      <span className="min-w-0 break-words font-medium">{valor}</span>
    </p>
  );
}

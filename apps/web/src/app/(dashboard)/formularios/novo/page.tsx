'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, History } from 'lucide-react';
import { CabecalhoComVolta } from '@/components/cabecalho-com-volta';
import { EditorDeFormulario } from '@/components/formularios/editor';
import { EscolhaDoModelo } from '@/components/formularios/escolha-do-modelo';
import { lerRascunhoDe } from '@/components/formularios/usar-rascunho';
import { ESTADO_VAZIO, MODELOS, modeloPorId, type RascunhoGuardado } from '@/lib/formularios-editor';
import { haQuanto } from '@/lib/formularios-quando';

/** NOVO FORMULÁRIO: primeiro de que tipo, depois o editor já com as perguntas de praxe. */
export default function NovoFormularioPage() {
  return <Suspense><NovoFormulario /></Suspense>;
}

function NovoFormulario() {
  const params = useSearchParams();
  const continuar = params.has('continuar');
  const modelo = MODELOS.find((m) => m.id === (continuar ? 'branco' : params.get('modelo')));
  if (!modelo) return <Escolher />;
  return <Montar key={modelo.id} id={modelo.id} continuar={continuar} />;
}

function Escolher() {
  const [comecado, setComecado] = useState<RascunhoGuardado | null>(null);
  useEffect(() => setComecado(lerRascunhoDe(null)), []);
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <CabecalhoComVolta voltarHref="/formularios" migalha="Formulários" titulo="Novo formulário" subtitulo="Escolha por onde começar. Tudo pode ser trocado depois." />
      {comecado && (
        <Link href="/formularios/novo?continuar" className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3 text-sm transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-brand-900/50 dark:bg-brand-900/20 sm:p-4">
          <History className="h-5 w-5 shrink-0 text-brand-800 dark:text-brand-400" />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-semibold">{comecado.estado.titulo.trim() || 'Formulário sem título'}</span>
            <span className="block text-xs text-muted-foreground">Começado {haQuanto(comecado.em)} e não salvo. Toque para continuar.</span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      )}
      <EscolhaDoModelo />
    </div>
  );
}

function Montar({ id, continuar }: { id: string; continuar: boolean }) {
  const modelo = modeloPorId(id);
  const inicial = useMemo(() => ({ ...ESTADO_VAZIO, ...modelo.montar() }), [modelo]);
  return (
    <div className="mx-auto max-w-5xl space-y-5 xl:max-w-[1500px]">
      <CabecalhoComVolta voltarHref="/formularios/novo" migalha="Novo formulário" titulo={continuar ? 'Continuar o formulário' : modelo.id === 'branco' ? 'Formulário em branco' : modelo.nome} />
      <EditorDeFormulario inicial={inicial} formulario={null} exemploDeTitulo={modelo.exemploDeTitulo} deEvento={modelo.deEvento} continuar={continuar} />
    </div>
  );
}

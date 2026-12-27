'use client';

import { useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CabecalhoComVolta } from '@/components/cabecalho-com-volta';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import { EditorDeFormulario } from '@/components/formularios/editor';
import { Card } from '@/components/ui/card';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { obterFormulario, type FormularioDaEquipe } from '@/lib/formularios';
import { estadoDoFormulario } from '@/lib/formularios-editor';

/** EDITAR: sempre a partir do que está gravado agora, e não do que ficou guardado na tela anterior. */
export default function EditarFormularioPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, isFetching, refetch } = useQuery({ queryKey: ['formulario', id, 'editar'], queryFn: () => obterFormulario(id), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  return (
    <div className="mx-auto max-w-5xl space-y-5 xl:max-w-[1500px]">
      <CabecalhoComVolta voltarHref={`/formularios/${id}`} migalha={data?.titulo ?? 'Formulário'} titulo="Editar formulário" />
      {data ? <Editor formulario={data} /> : error && !isFetching ? (
        <Card><FalhaAoCarregar erro={error} oQue="o formulário" onTentarDeNovo={() => refetch()} /></Card>
      ) : (
        <Carregando texto="Abrindo o formulário…" className="space-y-5">
          <Esqueleto className="h-80 w-full rounded-xl" />
          <Esqueleto className="h-40 w-full rounded-xl" />
          <Esqueleto className="h-64 w-full rounded-xl" />
        </Carregando>
      )}
    </div>
  );
}

function Editor({ formulario }: { formulario: FormularioDaEquipe }) {
  const inicial = useMemo(() => estadoDoFormulario(formulario), [formulario]);
  return <EditorDeFormulario inicial={inicial} formulario={formulario} />;
}

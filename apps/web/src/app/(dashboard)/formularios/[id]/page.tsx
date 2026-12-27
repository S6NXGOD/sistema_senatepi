'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CopyPlus, ExternalLink, Loader2, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import { CartaoDoLink } from '@/components/formularios/cartao-do-link';
import { Capa } from '@/components/formularios/capa';
import { Numeros } from '@/components/formularios/numeros';
import { PainelDasRespostas } from '@/components/formularios/painel-das-respostas';
import { PerguntasEmLista } from '@/components/formularios/perguntas-em-lista';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Carregando, Esqueleto, EsqueletoLinhas } from '@/components/ui/esqueleto';
import { useAuth } from '@/lib/auth';
import { mensagemDoErro } from '@/lib/escalas';
import {
  caminhoDoFormulario, duplicarFormulario, excluirFormulario, obterFormulario, obterRespostas, type FormularioDaEquipe,
} from '@/lib/formularios';
import { dataCurta, quandoDoFormulario } from '@/lib/formularios-quando';
import { contaDe, listaEmDia } from '@/lib/formularios-respostas';
import { podeEditar } from '@/lib/permissoes';
import { contar } from '@/lib/plural';
import { cn } from '@/lib/utils';

/** Enquanto o link está no ar, o que chega aparece sozinho. */
const RELER_MS = 30_000;

/** UM FORMULÁRIO por dentro: o link, os números e o que cada pessoa respondeu. */
export default function FormularioPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const pode = podeEditar(user?.role, user?.permissoes, 'formularios');
  const formulario = useQuery({
    queryKey: ['formulario', id],
    queryFn: () => obterFormulario(id),
    refetchInterval: (q) => (q.state.data?.status === 'ABERTO' ? RELER_MS : false),
  });
  const f = formulario.data;
  const respostas = useQuery({ queryKey: ['formulario', id, 'respostas'], queryFn: () => obterRespostas(id) });
  // De tempo em tempo descem só os números, que são leves; a lista inteira, quando eles dizem que ela mudou.
  const { data: lista, refetch: baixarLista } = respostas;
  useEffect(() => {
    if (f && lista && !listaEmDia(f, lista)) void baixarLista();
    // Uma conferência por leitura do formulário: a lista que chega não pode disparar outra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formulario.dataUpdatedAt]);

  if (!f)
    return formulario.isLoading ? (
      <Carregando texto="Buscando o formulário…" className="flex flex-col gap-6">
        <div className="flex gap-3"><Esqueleto className="h-20 w-16" /><div className="flex-1 space-y-3 pt-1"><Esqueleto className="h-7 w-2/3" /><Esqueleto className="h-4 w-1/2" /></div></div>
        <Esqueleto className="h-32 w-full rounded-xl" />
        <Card><EsqueletoLinhas quantidade={5} altura={64} /></Card>
      </Carregando>
    ) : (
      <Card><FalhaAoCarregar erro={formulario.error} oQue="o formulário" onTentarDeNovo={() => formulario.refetch()} /></Card>
    );

  // Os números de cima e a lista de baixo saem da mesma leitura; sem ela, valem os do formulário.
  const conta = respostas.data ? contaDe(respostas.data) : f;
  const nenhuma = f.respostas + f.descartadas === 0 && !respostas.data?.length;
  return (
    <div className="flex flex-col gap-6">
      <Cabecalho f={f} pode={pode} ehAdmin={user?.role === 'ADMINISTRADOR'} />
      <CartaoDoLink f={f} pessoas={conta.pessoas} pode={pode} />
      {nenhuma ? (
        <>
          {f.status !== 'RASCUNHO' && (
            <Card className="px-6 py-10 text-center">
              <p className="font-medium">{f.situacao === 'ABERTO' ? 'Nenhuma resposta ainda' : 'Ninguém respondeu'}</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                {f.situacao === 'ABERTO' ? 'Mande o link para o grupo. O que chegar aparece aqui sozinho, sem precisar recarregar.' : 'O link foi fechado antes da primeira resposta.'}
              </p>
            </Card>
          )}
          <PerguntasEmLista perguntas={f.perguntas} />
        </>
      ) : (
        <>
          <Numeros f={f} conta={conta} />
          {respostas.data ? (
            <PainelDasRespostas f={f} respostas={respostas.data} pode={pode} />
          ) : respostas.isLoading ? (
            <Carregando texto="Buscando as respostas…"><Card><EsqueletoLinhas quantidade={5} altura={64} /></Card></Carregando>
          ) : (
            <Card><FalhaAoCarregar erro={respostas.error} oQue="as respostas" onTentarDeNovo={() => respostas.refetch()} /></Card>
          )}
        </>
      )}
    </div>
  );
}

function Cabecalho({ f, pode, ehAdmin }: { f: FormularioDaEquipe; pode: boolean; ehAdmin: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [excluindo, setExcluindo] = useState(false);
  const guardadas = f.respostas + f.descartadas;
  const quando = quandoDoFormulario(f.inicio, f.fim);
  const detalhe = [quando && [quando.data, quando.hora?.toLowerCase()].filter(Boolean).join(', '), f.localNome].filter(Boolean).join(' · ');

  const duplicar = useMutation({
    mutationFn: () => duplicarFormulario(f.id),
    onSuccess: (copia) => {
      void qc.invalidateQueries({ queryKey: ['formularios'] });
      toast.success('Cópia criada em rascunho, com as mesmas perguntas e a mesma arte.');
      router.push(`/formularios/${copia.id}/editar`);
    },
    onError: (e) => toast.error(mensagemDoErro(e, 'Não foi possível duplicar. Tente de novo.')),
  });
  const excluir = useMutation({
    mutationFn: () => excluirFormulario(f.id, guardadas),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['formularios'] });
      toast.success('Formulário excluído.');
      router.replace('/formularios');
    },
    onError: (e) => {
      setExcluindo(false);
      toast.error(mensagemDoErro(e, 'Não foi possível excluir. Tente de novo.'));
      void qc.invalidateQueries({ queryKey: ['formulario', f.id] });
    },
  });

  // No celular, dois por linha; o que sobrar sozinho ocupa a linha.
  const lugar = 'flex-1 basis-[40%] px-3 sm:flex-none sm:basis-auto sm:px-4';
  const botao = cn(buttonVariants({ variant: 'outline' }), lugar);
  return (
    <header className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex min-w-0 items-start gap-2 sm:gap-3">
        <Link href="/formularios" aria-label="Voltar para Formulários" title="Voltar" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), '-ml-2 shrink-0')}><ArrowLeft className="h-5 w-5" /></Link>
        <Capa f={f} className="hidden h-20 w-16 sm:block" />
        <div className="min-w-0">
          <Link href="/formularios" className="text-xs text-muted-foreground hover:underline">Formulários</Link>
          <h2 className="break-words text-xl font-bold leading-tight sm:text-2xl">{f.titulo}</h2>
          <p className="mt-1 break-words text-sm text-muted-foreground">
            {detalhe || `Criado em ${dataCurta(f.createdAt)}${f.criadoPor ? ` por ${f.criadoPor}` : ''}`}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {pode && <Link href={`/formularios/${f.id}/editar`} className={botao}><Pencil className="h-4 w-4 shrink-0" /> Editar</Link>}
        <a href={f.situacao === 'ABERTO' ? caminhoDoFormulario(f.slug) : `/formulario/previa/${f.id}`} target="_blank" rel="noopener noreferrer" className={botao}><ExternalLink className="h-4 w-4 shrink-0" /> Ver a página</a>
        {pode && (
          <Button type="button" variant="outline" className={lugar} disabled={duplicar.isPending} onClick={() => duplicar.mutate()} title="Começar outro a partir deste">
            {duplicar.isPending ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <CopyPlus className="h-4 w-4 shrink-0" />} Duplicar
          </Button>
        )}
        {ehAdmin && (
          <Button type="button" variant="ghost" className={cn(lugar, 'text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/30')} onClick={() => setExcluindo(true)}><Trash2 className="h-4 w-4 shrink-0" /> Excluir</Button>
        )}
      </div>

      <ConfirmDialog
        open={excluindo}
        variant="destructive"
        title="Excluir este formulário?"
        description={
          <>
            <strong className="break-words text-foreground">{f.titulo}</strong> some de vez{guardadas > 0 ? <>, junto com <strong className="text-foreground">{contar(guardadas, 'resposta', 'respostas')}</strong>. Se for precisar delas, baixe a planilha antes</> : ', e o link deixa de existir'}. Não dá para desfazer.
          </>
        }
        confirmLabel="Excluir"
        loading={excluir.isPending}
        onClose={() => setExcluindo(false)}
        onConfirm={() => excluir.mutate()}
      />
    </header>
  );
}

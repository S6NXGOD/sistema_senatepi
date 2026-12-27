'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Plus, Search } from 'lucide-react';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import { EscolhaDoModelo } from '@/components/formularios/escolha-do-modelo';
import { ItemDaLista } from '@/components/formularios/item-da-lista';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/lib/auth';
import { paraComparar, type SituacaoDoFormulario } from '@/lib/formulario-regras';
import { listarFormularios, type FormularioResumo } from '@/lib/formularios';
import { podeEditar } from '@/lib/permissoes';
import { cn } from '@/lib/utils';

/** Até aqui a lista se lê de uma vez; procurar só atrapalharia. */
const POUCOS = 6;

/** O que está no ar vem primeiro; depois o que falta terminar; no fim, o que já passou. */
const GRUPOS: { titulo: string; situacoes: SituacaoDoFormulario[] }[] = [
  { titulo: 'No ar', situacoes: ['ABERTO', 'ESGOTADO'] },
  { titulo: 'Rascunhos', situacoes: ['RASCUNHO'] },
  { titulo: 'Encerrados', situacoes: ['ENCERRADO'] },
];

/** FORMULÁRIOS (27/12/2026): confirmar presença, tamanho de camisa, inscrição, pesquisa — a equipe monta, põe a arte e manda o link. */
export default function FormulariosPage() {
  const { user } = useAuth();
  const pode = podeEditar(user?.role, user?.permissoes, 'formularios');
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['formularios'], queryFn: listarFormularios });
  const [busca, setBusca] = useState('');
  const achados = useMemo(() => {
    const t = paraComparar(busca);
    return (data ?? []).filter((f) => !t || paraComparar(`${f.titulo} ${f.localNome ?? ''}`).includes(t));
  }, [data, busca]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/30">
            <ClipboardList className="h-5 w-5 text-brand-800 dark:text-brand-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-2xl font-bold">Formulários</h2>
            <p className="text-sm text-muted-foreground">
              {pode ? 'Confirmar presença, tamanho de camisa, inscrição, pesquisa: monte, ponha a arte e mande o link.' : 'Abra um formulário para ver quem respondeu e baixar a planilha.'}
            </p>
          </div>
        </div>
        {pode && !!data?.length && (
          <Link href="/formularios/novo" className={cn(buttonVariants(), 'w-full sm:w-auto')}><Plus className="h-4 w-4" /> Novo formulário</Link>
        )}
      </div>

      {isLoading ? (
        <Carregando texto="Buscando os formulários…" className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {[1, 2, 3, 4].map((i) => <Esqueleto key={i} className="h-36 w-full rounded-xl" />)}
        </Carregando>
      ) : !data ? (
        <Card><FalhaAoCarregar erro={error} oQue="os formulários" onTentarDeNovo={() => refetch()} /></Card>
      ) : data.length === 0 ? (
        <Vazio pode={pode} />
      ) : (
        <>
          {data.length > POUCOS && (
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar pelo título ou lugar" aria-label="Procurar formulário" className="pl-9" />
            </div>
          )}
          {achados.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Nenhum formulário com “{busca.trim()}”.</p>}
          {GRUPOS.map((g) => <Grupo key={g.titulo} titulo={g.titulo} lista={achados.filter((f) => g.situacoes.includes(f.situacao))} />)}
        </>
      )}
    </div>
  );
}

function Grupo({ titulo, lista }: { titulo: string; lista: FormularioResumo[] }) {
  if (!lista.length) return null;
  return (
    <section className="space-y-2.5">
      <h3 className="text-sm font-semibold text-muted-foreground">{titulo}</h3>
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">{lista.map((f) => <ItemDaLista key={f.id} f={f} />)}</ul>
    </section>
  );
}

function Vazio({ pode }: { pode: boolean }) {
  if (!pode)
    return <Card className="px-6 py-14 text-center text-sm text-muted-foreground">Ainda não há formulários. Quando a equipe criar um, ele aparece aqui.</Card>;
  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-semibold">Comece por um destes</h3>
        <p className="text-sm text-muted-foreground">As perguntas de praxe já vêm postas. Troque o que quiser, ponha a arte e abra o link.</p>
      </div>
      <EscolhaDoModelo />
    </section>
  );
}

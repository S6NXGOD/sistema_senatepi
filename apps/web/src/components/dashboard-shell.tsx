'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Sidebar } from '@/components/sidebar';
import { Topbar } from '@/components/topbar';
import { FaixaDeAtraso } from '@/components/faixa-de-atraso';
import { LembreteDaPauta } from '@/components/agenda/lembrete-da-pauta';
import { LembreteDeAtrasadas } from '@/components/agenda/lembrete-de-atrasadas';
import { LembreteSonoro } from '@/components/lembrete-sonoro';
import { Loader2 } from 'lucide-react';

/** Casca do administrativo (guard de auth + Sidebar + Topbar). Mobile-first. */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, carregando } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!carregando && !user) router.replace('/login');
  }, [carregando, user, router]);

  if (carregando || !user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-800" />
      </div>
    );
  }

  return (
    /*
      `relative` É A TRAVA DO VÃO BRANCO (30/11/2026). Tudo aqui rola dentro do
      <main>; a página em si nunca deveria rolar. Mas um elemento `absolute` sem
      ancestral posicionado (o `sr-only` de leitor de tela é um) se posiciona
      pela PÁGINA: escapa do `overflow-hidden`, e a página ganha uma segunda
      barra de rolagem com um vão vazio embaixo — foi o que apareceu na lista da
      triagem. Com a casca posicionada, ele fica preso a ela e é cortado aqui.
    */
    <div className="relative flex h-screen overflow-hidden bg-cinza-claro dark:bg-background">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar />
        {/*
          FORA do <main> que rola: a faixa fica fixa abaixo do cabeçalho, e
          não some ao descer a página. Prazo vencido não é rodapé.
        */}
        <FaixaDeAtraso />
        {/*
          No shell, e não numa tela: a audiência começa onde a pessoa
          estiver. Ele só existe na janela em volta do horário — fora
          dela a rota devolve nada e nada é renderizado.
        */}
        <LembreteDaPauta />
        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
        {/*
          O LEMBRETE SEMANAL DAS ATRASADAS — na casca, e não no painel, porque
          "assim que ele loga" não quer dizer "assim que ele abre o painel": o
          link do e-mail, o atalho do celular e o F5 numa ficha caem direto na
          tela de dentro. Some sozinho quando não há atraso ou quando a pessoa
          já viu esta semana; o corte é no servidor.
        */}
        <LembreteDeAtrasadas />
        {/*
          O LEMBRETE SONORO (29/11/2026) — também na casca: o som e o cartão
          valem em qualquer tela, a cada 10 minutos, enquanto houver atividade
          ou triagem parada da pessoa. O cartão fica abaixo dos diálogos.
        */}
        <LembreteSonoro />
      </div>
    </div>
  );
}

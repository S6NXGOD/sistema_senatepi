'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CalendarClock, ChevronRight, Headset, Users, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { podeVer } from '@/lib/permissoes';
import { listarAtendimentos, type PaginaAtendimentos } from '@/lib/atendimentos';
import { minhasPendencias, type MinhasPendencias } from '@/lib/pendencias';
import {
  INTERVALO_DO_AVISO_MS, estaNaHoraDoAviso, oQueEstaParado, ondeVerOResto, tituloDoLembrete,
  type TipoDoParado,
} from '@/lib/lembrete-sonoro';
import { escutarOPrimeiroToque, esquecerOSomPendente, jaHouveToqueNaPagina, tocarLembrete } from '@/lib/som-do-lembrete';
import { cn } from '@/lib/utils';

/**
 * O LEMBRETE SONORO — o aviso na tela e o som, a cada 10 minutos, enquanto
 * houver atividade ou triagem parada da pessoa (29/11/2026). As regras moram em
 * `lib/lembrete-sonoro.ts`; o som, em `lib/som-do-lembrete.ts`.
 *
 * "APENAS DENTRO DO SISTEMA": nada de notificação do Windows ou do celular, nem
 * de permissão do navegador. O aviso é um cartão desta página, e o som sai
 * desta página.
 *
 * UMA VEZ POR PESSOA, NÃO POR ABA. Com o sistema aberto em três abas, tocar três
 * vezes seria barulho, não aviso. O carimbo do último aviso fica no navegador,
 * por pessoa; a aba que avisa grava, e as outras mostram o cartão sem tocar de
 * novo (o evento `storage` as acorda). A trava do navegador (`navigator.locks`)
 * garante que duas abas não toquem no mesmo segundo. Em OUTRO aparelho o aviso
 * soa também — é outro lugar onde a pessoa está.
 *
 * DADO FRESCO ANTES DE TOCAR. Quem acabou de concluir a última tarefa não pode
 * ouvir o aviso dela: antes de cada toque, as duas consultas são refeitas.
 *
 * O CARTÃO NÃO COBRE DIÁLOGO. Fica no `z-40`, abaixo do fundo escuro dos
 * diálogos e gavetas (`z-50`): quem está no meio de um formulário ouve o som e
 * encontra o cartão quando fechar o que estava fazendo. Fechar o cartão no X
 * vale até o próximo aviso — o que o cala de vez é resolver.
 */

/** A mesma chave da faixa: uma requisição serve as duas. */
const CHAVE_DAS_PENDENCIAS = ['minhas-pendencias'] as const;
/** Começa por 'atendimentos': tudo que invalida a lista da triagem invalida esta também. */
const CHAVE_DAS_TRIAGENS = ['atendimentos', 'paradas-comigo'] as const;

/** As que a PESSOA registrou e estão com a triagem — o recorte "Comigo, com a triagem" do painel. */
const minhasComATriagem = () =>
  listarAtendimentos({ status: 'PENDENTE', fila: 'TRIAGEM', atendente: 'me', page: 1, pageSize: 100 });

/** De quanto em quanto tempo a aba confere se é hora — não é o intervalo do aviso. */
const CONFERE_A_CADA_MS = 30_000;

const chaveDoCarimbo = (usuarioId: string) => `lembrete-sonoro:${usuarioId}`;

function lerCarimbo(chave: string): number | null {
  try {
    const valor = window.localStorage.getItem(chave);
    return valor ? Number(valor) : null;
  } catch {
    return null;
  }
}

function gravarCarimbo(chave: string, quando: number): void {
  try {
    window.localStorage.setItem(chave, String(quando));
  } catch {
    /* Janela sem armazenamento: vale o carimbo da memória (ver `ultimoNestaAba`). */
  }
}

/** Uma aba de cada vez; navegador sem a trava cai no carimbo, que basta quase sempre. */
async function comATrava(fn: () => Promise<void> | void): Promise<void> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks?.request) {
    await fn();
    return;
  }
  await locks.request('lembrete-sonoro', { ifAvailable: true }, async (trava) => {
    if (trava) await fn();
  });
}

const ICONE: Record<TipoDoParado, typeof CalendarClock> = {
  ATRASADA: CalendarClock,
  PRECISA_DA_EQUIPE: Users,
  TRIAGEM: Headset,
};

export function LembreteSonoro() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const usuarioId = user?.id ?? null;
  const veAgenda = podeVer(user?.role, user?.permissoes, 'agenda');
  const veTriagem = podeVer(user?.role, user?.permissoes, 'atendimentos');
  const ativo = !!usuarioId && (veAgenda || veTriagem);

  const { data: pendencias } = useQuery({
    queryKey: CHAVE_DAS_PENDENCIAS,
    queryFn: minhasPendencias,
    enabled: !!usuarioId && veAgenda,
  });
  const { data: triagens } = useQuery({
    queryKey: CHAVE_DAS_TRIAGENS,
    queryFn: minhasComATriagem,
    enabled: !!usuarioId && veTriagem,
    staleTime: 60_000,
  });

  const parados = useMemo(
    () => oQueEstaParado(pendencias?.pendencias, triagens?.items, new Date()),
    [pendencias, triagens],
  );
  const temParado = useRef(false);
  temParado.current = parados.total > 0;

  const [aberto, setAberto] = useState(false);
  /** Se o navegador não guardar nada (janela restrita), a aba lembra sozinha. */
  const ultimoNestaAba = useRef<number | null>(null);

  /** As duas consultas refeitas agora — o que a pessoa acabou de resolver não toca. */
  const conferirAgora = useCallback(async () => {
    const [p, t] = await Promise.all([
      veAgenda
        ? qc.fetchQuery<MinhasPendencias>({ queryKey: CHAVE_DAS_PENDENCIAS, queryFn: minhasPendencias, staleTime: 0 }).catch(() => null)
        : null,
      veTriagem
        ? qc.fetchQuery<PaginaAtendimentos>({ queryKey: CHAVE_DAS_TRIAGENS, queryFn: minhasComATriagem, staleTime: 0 }).catch(() => null)
        : null,
    ]);
    return oQueEstaParado(p?.pendencias, t?.items, new Date());
  }, [qc, veAgenda, veTriagem]);

  useEffect(() => {
    if (!ativo || !usuarioId) return;
    const chave = chaveDoCarimbo(usuarioId);
    const ultimo = () => {
      const guardado = lerCarimbo(chave);
      const daAba = ultimoNestaAba.current;
      return guardado === null ? daAba : daAba === null ? guardado : Math.max(guardado, daAba);
    };
    let vivo = true;
    let ocupado = false;

    const ciclo = async () => {
      if (!vivo || ocupado || !estaNaHoraDoAviso(ultimo(), Date.now())) return;
      ocupado = true;
      try {
        /*
          QUEM TOCA É A ABA CERTA. A que a pessoa está olhando passa na frente
          (o cartão aparece onde ela está), e a que já recebeu um clique também
          (o navegador deixa tocar). Uma aba aberta sem clique nenhum — janela
          restaurada, F5 — só toca se nenhuma outra puder, e aí o som espera o
          primeiro clique NELA; se a pessoa clicar em outra aba, aquele aviso
          sai sem som, e o seguinte já sai da aba clicada.
        */
        const espera =
          (document.visibilityState === 'hidden' ? 3_000 : 0) + (jaHouveToqueNaPagina() ? 0 : 1_500);
        if (espera) await new Promise((r) => setTimeout(r, espera));
        if (!vivo || !estaNaHoraDoAviso(ultimo(), Date.now())) return;
        const agora = await conferirAgora();
        if (!vivo) return;
        if (agora.total === 0) {
          esquecerOSomPendente();
          return;
        }
        await comATrava(async () => {
          // Outra aba pode ter avisado enquanto esta esperava a resposta.
          if (!estaNaHoraDoAviso(ultimo(), Date.now())) return;
          const quando = Date.now();
          ultimoNestaAba.current = quando;
          gravarCarimbo(chave, quando);
          setAberto(true);
          await tocarLembrete();
        });
      } finally {
        ocupado = false;
      }
    };

    void ciclo();
    const relogio = window.setInterval(() => void ciclo(), CONFERE_A_CADA_MS);
    // OUTRA ABA AVISOU: o cartão aparece aqui também, sem um segundo som.
    const aoMudarOCarimbo = (e: StorageEvent) => {
      if (e.key === chave && e.newValue) setAberto(true);
    };
    window.addEventListener('storage', aoMudarOCarimbo);
    const pararDeEscutar = escutarOPrimeiroToque(() => temParado.current);
    return () => {
      vivo = false;
      window.clearInterval(relogio);
      window.removeEventListener('storage', aoMudarOCarimbo);
      pararDeEscutar();
      // Quem sai (ou troca de conta) não deixa som esperando para o próximo.
      esquecerOSomPendente();
    };
  }, [ativo, usuarioId, conferirAgora]);

  // Resolveu o último item: o cartão fecha e o som que esperava um toque é esquecido.
  useEffect(() => {
    if (parados.total === 0) {
      setAberto(false);
      esquecerOSomPendente();
    }
  }, [parados.total]);

  if (!ativo || !aberto || parados.total === 0) return null;

  const resto = ondeVerOResto(parados);
  const naoNomeados = parados.total - parados.itens.length;
  const minutos = INTERVALO_DO_AVISO_MS / 60_000;

  return (
    <section
      role="alert"
      aria-labelledby="lembrete-sonoro-titulo"
      data-lembrete-sonoro
      className={cn(
        'fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex max-h-[70vh] flex-col overflow-hidden',
        'animate-surgir-leve rounded-2xl border border-amber-300 bg-card shadow-xl dark:border-amber-900/60',
        'sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[23rem]',
      )}
    >
      <div className="flex items-start gap-3 border-b bg-amber-50/70 px-4 py-3 dark:bg-amber-950/25">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40">
          <BellRing className="h-4 w-4 text-amber-700 dark:text-amber-300" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="lembrete-sonoro-titulo" className="text-sm font-semibold leading-snug">
            {tituloDoLembrete(parados)}
          </h2>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            O aviso volta, com som, a cada {minutos} minutos até cada item ser resolvido.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAberto(false)}
          aria-label="Fechar até o próximo aviso"
          title="Fechar até o próximo aviso"
          className="-mr-2 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-amber-100/60 hover:text-foreground dark:hover:bg-amber-900/30"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <ul className="divide-y overflow-y-auto">
        {parados.itens.map((item) => {
          const Icone = ICONE[item.tipo];
          return (
            <li key={item.chave}>
              <Link
                href={item.href}
                onClick={() => setAberto(false)}
                className="flex min-h-11 items-start gap-3 px-4 py-2.5 hover:bg-muted/60"
              >
                <Icone className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.titulo}</span>
                  <span className="block truncate text-xs text-muted-foreground">{item.detalhe}</span>
                </span>
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>

      {naoNomeados > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-2.5 text-xs">
          <span className="text-muted-foreground">e mais {naoNomeados}</span>
          {resto.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setAberto(false)}
              className="inline-flex min-h-8 items-center font-medium text-brand-800 underline-offset-2 hover:underline dark:text-brand-400"
            >
              {l.rotulo}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { BedDouble, Eye, FileDown, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Disponibilidade } from '@/lib/colonia';
import { gerarComprovantePdf, planoDoComprovante } from '@/lib/colonia-comprovante';
import {
  FONTE_DA_PREVIA, comprovanteDeExemplo, ehMensagemDaPrevia,
  type AbaDaPrevia, type MensagemDaPrevia, type RascunhoDaPrevia,
} from '@/lib/colonia-previa';
import { avisoDeQuemReserva } from '@/lib/colonia-conferencia';
import { CabecalhoDaColonia, VitrineDaColonia, lotesComSorteio, opcoesDoLote, vagaDoSorteioDe, type Escolha } from './colonia-publica';
import { CheckoutModal } from './checkout-modal';
import { ComprovanteEmTela } from './comprovante-em-tela';
import { Segmentado } from './campos-temporada';

/**
 * A PÁGINA DA PRÉVIA AO VIVO (24/12/2026) — mora num iframe dentro da tela
 * de configurar a temporada e desenha o que ela manda (`postMessage`, só da
 * janela-mãe e da MESMA origem). Três abas: a página que o filiado vê, o
 * formulário da reserva (preenchível, sem gravar nada) e o comprovante de
 * exemplo, com o PDF.
 */
export function PaginaDaPrevia() {
  const [estado, setEstado] = useState<{ rascunho: RascunhoDaPrevia; aba: AbaDaPrevia } | null>(null);
  const [solta, setSolta] = useState(false);
  const [escolha, setEscolha] = useState<Escolha | null>(null);

  useEffect(() => {
    if (window.parent === window) {
      setSolta(true);
      return;
    }
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent || !ehMensagemDaPrevia(e.data)) return;
      if (e.data.tipo === 'estado') setEstado({ rascunho: e.data.rascunho, aba: e.data.aba });
    };
    window.addEventListener('message', ouvir);
    const pronta: MensagemDaPrevia = { fonte: FONTE_DA_PREVIA, tipo: 'pronta' };
    window.parent.postMessage(pronta, window.location.origin);
    return () => window.removeEventListener('message', ouvir);
  }, []);

  const aba = estado?.aba ?? 'pagina';
  // Trocar de aba fecha o formulário que a página abriu.
  useEffect(() => setEscolha(null), [aba]);

  if (solta) return <PreviaSolta />;
  if (!estado)
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" aria-label="Carregando a prévia" />
      </div>
    );

  const { data, semDatas } = estado.rascunho;
  const pedirAba = (a: AbaDaPrevia) => {
    const m: MensagemDaPrevia = { fonte: FONTE_DA_PREVIA, tipo: 'aba', aba: a };
    window.parent.postMessage(m, window.location.origin);
  };

  if (aba === 'comprovante') return <ComprovanteDaPrevia data={data} semDatas={semDatas} />;

  // Na aba "Formulário", o da primeira opção do primeiro lote já vem aberto.
  const padrao = aba === 'formulario' ? escolhaPadrao(data) : null;
  const aberta = escolha ?? padrao;

  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50/60 via-background to-background dark:from-brand-900/10">
      <CabecalhoDaColonia />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
        <div className="space-y-6 pb-28 sm:pb-6">
          <VitrineDaColonia data={data} semDatas={semDatas} onEscolher={setEscolha} />
        </div>
      </main>

      {aba === 'formulario' && !aberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
          <div className="max-w-xs rounded-2xl bg-card p-6 text-center text-sm shadow-xl">
            <BedDouble className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            Monte ao menos uma acomodação para ver o formulário da reserva.
          </div>
        </div>
      )}

      {aberta && (
        <CheckoutModal
          key={`${aba}:${aberta.lote.id}:${aberta.opcao?.chave ?? aberta.tipo}`}
          previa
          slug={data.temporada.slug}
          campanha={data.temporada.nome || 'Nova temporada'}
          temporada={data.temporada}
          vagaDoSorteio={vagaDoSorteioDe(data, aberta.lote.id)}
          variosSorteios={lotesComSorteio(data) > 1}
          avisoDaReserva={avisoDeQuemReserva(data)}
          lote={aberta.lote}
          tipo={aberta.tipo}
          quarto={aberta.quarto}
          opcao={aberta.opcao}
          quartosDoLote={aberta.quartosDoLote}
          onClose={() => {
            setEscolha(null);
            if (aba === 'formulario') pedirAba('pagina');
          }}
          onReservado={() => {}}
        />
      )}
    </div>
  );
}

/**
 * A primeira opção de reserva direta do primeiro lote que a tem — ou a fila
 * do sorteio, se só houver sorteio. (O 1º lote pode ser só de sorteio: o de
 * sexta-feira, em janeiro de 2027.)
 */
function escolhaPadrao(data: Disponibilidade): Escolha | null {
  const direto = data.lotes.find((x) => x.quartos.some((q) => q.modoReserva === 'RESERVA_DIRETA'));
  const l = direto ?? data.lotes[0];
  if (!l || l.quartos.length === 0) return null;
  const opcao = opcoesDoLote(l.quartos, data.temporada).find((o) => o.unidades.some((q) => q.modoReserva === 'RESERVA_DIRETA'));
  const quarto = opcao?.unidades.find((q) => q.modoReserva === 'RESERVA_DIRETA');
  return opcao && quarto
    ? { lote: l.lote, tipo: 'RESERVA', quarto, opcao, quartosDoLote: l.quartos }
    : { lote: l.lote, tipo: 'SORTEIO', quartosDoLote: l.quartos };
}

function ComprovanteDaPrevia({ data, semDatas }: { data: Disponibilidade; semDatas: boolean }) {
  // A inscrição de exemplo é a do primeiro lote que tem sorteio.
  const loteDoSorteio = data.lotes.find((l) => l.quartos.some((q) => q.modoReserva === 'SORTEIO_OU_MANUAL'));
  const vaga = vagaDoSorteioDe(data, loteDoSorteio?.lote.id);
  const soSorteio = !data.lotes.some((l) => l.quartos.some((q) => q.modoReserva === 'RESERVA_DIRETA'));
  const [escolhido, setEscolhido] = useState<'RESERVA' | 'SORTEIO'>('RESERVA');
  const tipo = soSorteio ? 'SORTEIO' : vaga ? escolhido : 'RESERVA';
  const info = useMemo(() => comprovanteDeExemplo(data, tipo, vaga), [data, tipo, vaga]);
  const plano = useMemo(() => planoDoComprovante(info), [info]);

  return (
    <div className="min-h-screen bg-zinc-100 px-3 py-4 dark:bg-zinc-900 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[640px] space-y-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Eye className="h-3.5 w-3.5 shrink-0" /> O comprovante que o filiado baixa — com dados de exemplo.
        </p>
        {vaga && !soSorteio && (
          <Segmentado
            opcoes={[{ valor: 'RESERVA' as const, rotulo: 'Reserva' }, { valor: 'SORTEIO' as const, rotulo: 'Inscrição no sorteio' }]}
            valor={tipo}
            onChange={setEscolhido}
          />
        )}
        {semDatas && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Datas de exemplo: escolha o dia do primeiro check-in e elas viram as de verdade.
          </p>
        )}
        <ComprovanteEmTela plano={plano} />
        <Button
          className="w-full"
          onClick={() => gerarComprovantePdf(info).catch(() => toast.error('Não foi possível gerar o PDF.'))}
        >
          <FileDown className="h-4 w-4" /> Baixar o PDF de exemplo
        </Button>
      </div>
    </div>
  );
}

/** Aberta fora da tela de configurar (link copiado, aba nova): explica e leva de volta. */
function PreviaSolta() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-sm space-y-3 text-center text-sm text-muted-foreground">
        <Eye className="mx-auto h-7 w-7" />
        <p>
          Esta é a <strong className="text-foreground">prévia ao vivo</strong> da colônia. Ela aparece ao lado da tela
          de montar a temporada e mostra o que está sendo configurado, antes de salvar.
        </p>
        <Link href="/colonia-admin" className="inline-block font-semibold text-brand-800 hover:underline dark:text-brand-400">
          Ir para a Colônia de Férias
        </Link>
      </div>
    </div>
  );
}

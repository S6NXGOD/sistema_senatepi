'use client';

import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Loader2, Phone, TicketX, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useDialogo } from '@/components/escalas/use-dialogo';
import { cn } from '@/lib/utils';
import {
  acomodacaoDoOcupante, lotesPorExtenso, mensagemDaApi, retirarDoSorteio,
  type ApresentacaoTemporada, type CruzamentoDoSorteio, type LotePainel, type Ocupante,
} from '@/lib/colonia';
import {
  cpfsDiferentes, lotesDaPessoa, outrosNomes, pessoasParaConferir, sinaisPorExtenso, type PessoaNaConferencia,
} from '@/lib/colonia-conferencia';
import { lotePassou } from './quarto-reserva';

/**
 * QUEM TEM RESERVA E ESTÁ NO SORTEIO (26/12/2026) — "a pessoa só estaria
 * segurando a vaga (…) quero que o sistema me acuse se alguém já fez isso".
 *
 * A regra vale sozinha: quem tem reserva não entra no sorteio e, se já estava
 * nele, não concorre. Este quadro é a acusação: quem é, onde está nos dois
 * lugares e a prova, com o botão ao lado. Âmbar só para a mesma pessoa; quem
 * apenas tem algo em comum (um casal) fica recolhido, sem cor. E quando não há
 * ninguém, ele DIZ que conferiu — sumir pareceria que o sistema não olhou.
 */

type Temporada = Pick<ApresentacaoTemporada, 'unidadeNome' | 'estrutura'>;

export function ReservaESorteioCard({ lotes, conferencia, temporada, pode, onCancelarReserva, onMudou }: {
  lotes: LotePainel[];
  /** Ausente = a API anterior, que não confere: o quadro não aparece. */
  conferencia: CruzamentoDoSorteio[] | undefined;
  temporada: Temporada;
  /** Pode editar a colônia — quem só vê, vê a acusação sem os botões. */
  pode: boolean;
  onCancelarReserva: (o: Ocupante) => void;
  onMudou: () => void;
}) {
  const [tirar, setTirar] = useState<{ p: PessoaNaConferencia; duvida: boolean } | null>(null);
  const abertos = lotes.filter((l) => !lotePassou(l));
  if (!conferencia || abertos.length === 0) return null;

  const { certas, duvidas } = pessoasParaConferir(lotes, conferencia);
  const noSorteio = abertos.reduce((n, l) => n + l.inscritos.length + l.suplentes.length, 0);
  const linha = (p: PessoaNaConferencia, duvida: boolean) => (
    <PessoaNosDois key={p.chave} p={p} temporada={temporada} duvida={duvida}
      onTirar={pode ? () => setTirar({ p, duvida }) : undefined}
      onCancelar={pode ? () => onCancelarReserva(p.reserva) : undefined} />
  );

  return (
    <Card className={cn(certas.length > 0 && 'border-amber-300 dark:border-amber-900/60')}>
      <CardContent className="space-y-3 p-5">
        <div className="flex items-start gap-3">
          <div className={cn('shrink-0 rounded-xl p-2', certas.length > 0 ? 'bg-amber-100 dark:bg-amber-950/40' : 'bg-muted')}>
            {certas.length > 0
              ? <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
              : <CheckCircle2 className="h-6 w-6 text-muted-foreground" />}
          </div>
          <div className="min-w-0">
            {certas.length > 0 ? (
              <>
                <p className="font-semibold">
                  {certas.length === 1 ? '1 pessoa tem reserva e está no sorteio' : `${certas.length} pessoas têm reserva e estão no sorteio`}
                </p>
                <p className="text-sm text-muted-foreground">
                  Quem tem reserva não participa do sorteio. Na hora de sortear, o sistema já {certas.length === 1 ? 'a deixa' : 'as deixa'} de
                  fora — tire antes para poder avisar.
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold">Ninguém com reserva está no sorteio</p>
                <p className="text-xs text-muted-foreground">
                  {noSorteio === 0
                    ? 'O sorteio ainda não tem inscritos. Quem já tem reserva não consegue se inscrever.'
                    : `${noSorteio === 1 ? 'A inscrição foi comparada' : `As ${noSorteio} inscrições foram comparadas`} com as reservas por CPF, nome, nascimento, COREN, telefone e e-mail.`}
                </p>
              </>
            )}
          </div>
        </div>

        {certas.length > 0 && <ul className="space-y-2">{certas.map((p) => linha(p, false))}</ul>}

        {duvidas.length > 0 && (
          <details className="rounded-lg border border-dashed p-3">
            <summary className="cursor-pointer text-sm font-medium">
              {duvidas.length === 1 ? '1 caso para conferir' : `${duvidas.length} casos para conferir`}
              <span className="font-normal text-muted-foreground"> — algo em comum com uma reserva, mas pode ser outra pessoa da família</span>
            </summary>
            <ul className="mt-3 space-y-2">{duvidas.map((p) => linha(p, true))}</ul>
          </details>
        )}
      </CardContent>

      {tirar && (
        <TirarDoSorteioDialogo p={tirar.p} duvida={tirar.duvida} onClose={() => setTirar(null)} onMudou={onMudou} />
      )}
    </Card>
  );
}

const ORIGEM: Record<Ocupante['origem'], string> = {
  RESERVA_DIRETA: 'reserva direta', SORTEIO: 'pelo sorteio', ALOCACAO_MANUAL: 'pela diretoria',
};

function PessoaNosDois({ p, temporada, duvida, onTirar, onCancelar }: {
  p: PessoaNaConferencia;
  temporada: Temporada;
  duvida: boolean;
  onTirar?: () => void;
  onCancelar?: () => void;
}) {
  const nomes = outrosNomes(p);
  const cpfs = cpfsDiferentes(p);
  const suplente = p.inscricoes.some((i) => i.posicao !== null);
  const iguais = sinaisPorExtenso(p.sinais);
  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-card p-3 text-sm lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="break-words font-medium">{p.reserva.nomeCompleto}</p>
        <p className="text-muted-foreground">
          Reserva: Lote {p.loteDaReserva}, {acomodacaoDoOcupante(p.reserva, temporada).nome} ({ORIGEM[p.reserva.origem]}).{' '}
          Sorteio{suplente ? ' (suplente)' : ''}: {lotesDaPessoa(p).map((n) => `Lote ${n}`).join(', ')}
          {nomes.length > 0 && <>, em nome de <strong className="font-medium text-foreground">{nomes.join(' e ')}</strong></>}.
        </p>
        <p className="text-xs text-muted-foreground">
          {duvida ? 'Em comum' : 'Iguais nos dois'}: {iguais}.{cpfs && <> {cpfs}.</>}
        </p>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Phone className="h-3 w-3 shrink-0" /> {p.reserva.telefone}</p>
      </div>
      {(onTirar || onCancelar) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {onTirar && (
            <Button size="sm" variant={duvida ? 'outline' : 'default'} onClick={onTirar}><TicketX className="h-4 w-4" /> Tirar do sorteio</Button>
          )}
          {onCancelar && <Button size="sm" variant="ghost" onClick={onCancelar}>Cancelar a reserva</Button>}
        </div>
      )}
    </li>
  );
}

/** A marca ao lado do nome, na fila do lote: esta pessoa não vai concorrer. */
export function SeloTemReserva() {
  return (
    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
      title="Quem tem reserva não participa do sorteio">
      Tem reserva
    </span>
  );
}

function TirarDoSorteioDialogo({ p, duvida, onClose, onMudou }: {
  p: PessoaNaConferencia;
  duvida: boolean;
  onClose: () => void;
  onMudou: () => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const lotes = lotesPorExtenso(lotesDaPessoa(p));
  const inscrita = outrosNomes(p)[0] ?? p.reserva.nomeCompleto;
  const tirar = useMutation({
    mutationFn: () => retirarDoSorteio(p.reserva.reservaId, p.inscricoes.map((i) => i.id)),
    onSuccess: () => {
      toast.success(`${inscrita} saiu do sorteio ${lotes}.`);
      onMudou();
      onClose();
    },
    onError: (e) => {
      toast.error(mensagemDaApi(e, 'Não foi possível tirar do sorteio.'));
      onMudou();
    },
  });
  useDialogo({ painel, ocupado: tirar.isPending, onFechar: onClose });

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-center justify-center bg-black/50 p-4" onClick={() => !tirar.isPending && onClose()}>
      <div ref={painel} role="dialog" aria-modal="true" aria-labelledby="titulo-tirar-do-sorteio" tabIndex={-1}
        className="max-h-[92vh] w-full max-w-sm animate-dialogo-entrar overflow-y-auto rounded-xl bg-card p-6 shadow-xl outline-none" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950/40">
            <TicketX className="h-6 w-6 text-amber-600 dark:text-amber-400" />
          </div>
          <h3 id="titulo-tirar-do-sorteio" className="font-bold">Tirar do sorteio</h3>
        </div>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            <strong className="text-foreground">{inscrita}</strong> sai do sorteio {lotes}. A reserva de{' '}
            {p.reserva.nomeCompleto === inscrita ? 'que já tem' : p.reserva.nomeCompleto} no Lote {p.loteDaReserva} continua.
          </p>
          {duvida && (
            <p className="flex items-start gap-1.5">
              <Users className="mt-0.5 h-4 w-4 shrink-0" />
              Confira antes se é a mesma pessoa: em comum, só {sinaisPorExtenso(p.sinais)}.
            </p>
          )}
          <p>O sistema não avisa a pessoa: o telefone é {p.inscricoes[0].telefone}.</p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={tirar.isPending}>Voltar</Button>
          <Button disabled={tirar.isPending} onClick={() => tirar.mutate()}>
            {tirar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Tirar do sorteio
          </Button>
        </div>
      </div>
    </div>
  );
}

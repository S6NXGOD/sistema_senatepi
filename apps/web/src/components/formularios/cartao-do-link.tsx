'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Loader2, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { WhatsAppIcon } from '@/components/whatsapp-icon';
import { copiar } from '@/lib/copiar';
import { mensagemDoErro } from '@/lib/escalas';
import {
  compartilharNoWhatsApp, conviteDoFormulario, estadoDoLink, linkDoFormulario, mudarStatusDoFormulario, type AcaoDoLink, type FormularioDaEquipe,
} from '@/lib/formularios';
import { cn } from '@/lib/utils';
import { QrDoLink } from './qr-do-link';
import { EtiquetaDaSituacao } from './situacao';

/** Quando o conserto é no editor, para qual parte dele ir. */
const NO_EDITOR: Partial<Record<AcaoDoLink, { rotulo: string; ancora: string }>> = {
  completar: { rotulo: 'Completar', ancora: '' },
  'mudar-prazo': { rotulo: 'Mudar o prazo', ancora: '#respostas' },
  'mudar-vagas': { rotulo: 'Aumentar as vagas', ancora: '#respostas' },
};

/** O LINK: se está recebendo, até quando, e como mandar para as pessoas. */
export function CartaoDoLink({ f, pessoas, pode }: { f: FormularioDaEquipe; pessoas: number; pode: boolean }) {
  const qc = useQueryClient();
  const [encerrando, setEncerrando] = useState(false);
  const [qr, setQr] = useState(false);
  const { frase, acao } = estadoDoLink(f, pessoas);
  const link = linkDoFormulario(f.slug);
  const noEditor = NO_EDITOR[acao];

  const mudar = useMutation({
    mutationFn: (status: 'ABERTO' | 'ENCERRADO') => mudarStatusDoFormulario(f.id, status),
    onSuccess: (novo, status) => {
      qc.setQueryData(['formulario', f.id], novo);
      void qc.invalidateQueries({ queryKey: ['formularios'] });
      toast.success(status === 'ABERTO' ? 'O link está aberto. Agora é só compartilhar.' : 'Encerrado: o link não recebe mais respostas.');
    },
    onError: (e) => toast.error(mensagemDoErro(e, 'Não foi possível mudar. Tente de novo.')),
    onSettled: () => setEncerrando(false),
  });

  return (
    <Card className="flex flex-col gap-3 p-4">
      {/* No celular a frase desce e o botão fica no canto: encerrar é raro, não merece uma linha inteira. */}
      <div className="flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-2 sm:flex-nowrap">
        <EtiquetaDaSituacao situacao={f.situacao} />
        <p className="order-last w-full min-w-0 break-words text-sm sm:order-none sm:w-auto sm:flex-1">{frase}</p>
        {pode && (noEditor ? (
          <Link href={`/formularios/${f.id}/editar${noEditor.ancora}`} className={cn(buttonVariants(), 'ml-auto shrink-0')}>{noEditor.rotulo}</Link>
        ) : acao === 'encerrar' ? (
          <Button type="button" variant="outline" className="ml-auto h-10 shrink-0" onClick={() => setEncerrando(true)}>Encerrar</Button>
        ) : (
          <Button type="button" className="ml-auto shrink-0" disabled={mudar.isPending} onClick={() => mudar.mutate('ABERTO')}>
            {mudar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {acao === 'reabrir' ? 'Reabrir o link' : 'Abrir o link'}
          </Button>
        ))}
      </div>

      {f.situacao === 'ABERTO' && (
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <p className="min-w-0 flex-1 select-all truncate rounded-md border bg-muted/40 px-3 py-2.5 text-sm" title={link}>{link.replace(/^https?:\/\//, '')}</p>
          <div className="grid grid-cols-3 gap-2 lg:flex">
            <Button type="button" className="px-2 sm:px-4" onClick={() => void copiar(link, 'Link copiado. É só colar no grupo.')}><Copy className="h-4 w-4 shrink-0" /> Copiar</Button>
            <a href={compartilharNoWhatsApp(conviteDoFormulario(f, link))} target="_blank" rel="noopener noreferrer" title="Abre o WhatsApp com o convite pronto"
              className={cn(buttonVariants({ variant: 'outline' }), 'px-2 sm:px-4')}><WhatsAppIcon className="h-4 w-4 shrink-0" /> WhatsApp</a>
            <Button type="button" variant="outline" className="px-2 sm:px-4" onClick={() => setQr(true)}><QrCode className="h-4 w-4 shrink-0" /> QR Code</Button>
          </div>
        </div>
      )}

      {qr && <QrDoLink link={link} slug={f.slug} onFechar={() => setQr(false)} />}
      <ConfirmDialog
        open={encerrando}
        title="Encerrar as respostas?"
        description="Quem abrir o link lerá que as respostas terminaram. Nada do que já chegou se perde, e dá para reabrir quando quiser."
        confirmLabel="Encerrar"
        loading={mudar.isPending}
        onClose={() => setEncerrando(false)}
        onConfirm={() => mudar.mutate('ENCERRADO')}
      />
    </Card>
  );
}

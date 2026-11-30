'use client';

import { useState } from 'react';
import { Send } from 'lucide-react';
import { EnviarLinkModal } from '@/components/filiados/enviar-link-modal';
import { useAuth } from '@/lib/auth';
import { nivelEfetivo } from '@/lib/permissoes';
import { cn } from '@/lib/utils';

/**
 * O LINK DE RECADASTRAMENTO ONDE FALTA O CONTATO — 30/11/2026.
 *
 * "Se a triagem marcar remoto, já puxa sozinho o WhatsApp do filiado? E caso
 * ele não tenha, mandar preencher com o link de recadastramento? A ideia é
 * chegar bem mastigada ao advogado." — o dono.
 *
 * O número já vinha do cadastro; faltando, a linha só dizia "peça e atualize a
 * ficha". Este botão abre a MESMA moldura da ficha (`EnviarLinkModal`): a
 * mensagem pronta para copiar e colar na conversa em que a triagem já está, o
 * atalho de WhatsApp e o de e-mail. O filiado informa o celular do próprio
 * telefone e a ficha recebe na hora — a conferência da equipe vem depois —, de
 * modo que o advogado encontra o WhatsApp na consulta.
 *
 * SÓ APARECE PARA QUEM PODE GERAR O LINK (`filiados: EDITAR`, a regra da rota).
 * Oferecer o que a API vai recusar é pior que não oferecer: a frase em volta
 * continua dizendo o que falta.
 */
export function BotaoDoLinkDeRecadastro({
  filiadoId,
  nome,
  rotulo = 'Mandar o link de recadastramento',
  className,
}: {
  filiadoId: string | null | undefined;
  /** Vai no cabeçalho do modal: no meio do atendimento, confirma de quem é o link. */
  nome?: string | null;
  rotulo?: string;
  className?: string;
}) {
  const { user } = useAuth();
  const [aberto, setAberto] = useState(false);
  if (!filiadoId || nivelEfetivo(user?.role, user?.permissoes, 'filiados') !== 'EDITAR') return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        data-link-recadastro
        className={cn(
          'inline-flex min-h-11 items-center gap-1.5 rounded-md border border-amber-300 bg-card px-3 text-xs font-medium text-amber-900',
          'hover:bg-amber-50 dark:border-amber-900/60 dark:text-amber-200 dark:hover:bg-amber-950/30 md:min-h-9',
          className,
        )}
      >
        <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {rotulo}
      </button>
      <EnviarLinkModal filiadoId={filiadoId} nome={nome} open={aberto} onClose={() => setAberto(false)} />
    </>
  );
}

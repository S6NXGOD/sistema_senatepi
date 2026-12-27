'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Eye, Loader2 } from 'lucide-react';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import { obterPreviaDoFormulario, type PaginaDoFormulario, type ReciboDaResposta } from '@/lib/formularios';
import { respostasDeExemplo } from '@/lib/formularios-editor';
import { FONTE_DA_PREVIA, lerEstado, type AbaDaPrevia, type EstadoDaPrevia, type RespostaDaPrevia } from '@/lib/formularios-previa';
import { conferirRespostas, type Respostas } from '@/lib/formulario-regras';
import { Confirmacao } from './confirmacao';
import { FormularioEmTela } from './formulario-em-tela';
import { Moldura } from './moldura';

/** O recibo que a API devolveria — sem API: a prévia não grava nada. */
function reciboDe(pagina: PaginaDoFormulario, mensagemFinal: string | null, respostas: Respostas): ReciboDaResposta {
  const c = conferirRespostas(pagina.perguntas, respostas);
  return { vai: c.vai, pessoas: c.pessoas, mensagemFinal, respostas: c.gravadas };
}

/** A página de verdade, com um envio de mentira. */
function Simulacao({ pagina, mensagemFinal, aviso, aba, setAba }: {
  pagina: PaginaDoFormulario; mensagemFinal: string | null; aviso?: ReactNode; aba: AbaDaPrevia; setAba: (a: AbaDaPrevia) => void;
}) {
  const [enviado, setEnviado] = useState<ReciboDaResposta | null>(null);
  // Voltar ao formulário esquece o que foi "enviado": o exemplo volta a valer.
  useEffect(() => { if (aba === 'formulario') setEnviado(null); }, [aba]);
  const exemplo = useMemo(() => reciboDe(pagina, null, respostasDeExemplo(pagina.perguntas)), [pagina]);
  const recibo = { ...(enviado ?? exemplo), mensagemFinal };
  return (
    <Moldura pagina={pagina} aviso={aviso} respondido={aba === 'final'}>
      {aba === 'final' ? (
        <Confirmacao pagina={pagina} recibo={recibo} onOutra={() => setAba('formulario')} focar={false} />
      ) : (
        <FormularioEmTela
          pagina={pagina}
          enviar={async (_, r) => reciboDe(pagina, mensagemFinal, r)}
          aoEnviar={(r) => { setEnviado(r); setAba('final'); }}
        />
      )}
    </Moldura>
  );
}

/** Mora num iframe do editor e desenha o que ele manda — só da janela-mãe e da mesma origem. */
export function PreviaAoVivoDoFormulario() {
  const [estado, setEstado] = useState<EstadoDaPrevia | null>(null);
  const [solta, setSolta] = useState(false);

  useEffect(() => {
    if (window.parent === window) {
      setSolta(true);
      return;
    }
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const novo = lerEstado(e.data);
      if (novo) setEstado(novo);
    };
    window.addEventListener('message', ouvir);
    dizer({ fonte: FONTE_DA_PREVIA, tipo: 'pronta' });
    return () => window.removeEventListener('message', ouvir);
  }, []);

  if (solta) return <PreviaSolta />;
  if (!estado) return <Esperando />;
  return (
    <Simulacao pagina={estado.pagina} mensagemFinal={estado.mensagemFinal} aba={estado.aba}
      setAba={(aba) => dizer({ fonte: FONTE_DA_PREVIA, tipo: 'aba', aba })} />
  );
}

const dizer = (m: RespostaDaPrevia) => window.parent.postMessage(m, window.location.origin);

/** O formulário SALVO como o público o verá — em rascunho ou encerrado também. */
export function PreviaDoFormularioSalvo({ id }: { id: string }) {
  const [aba, setAba] = useState<AbaDaPrevia>('formulario');
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['formulario', id, 'previa'], queryFn: () => obterPreviaDoFormulario(id) });
  if (isLoading) return <Esperando />;
  if (!data) return <FalhaAoCarregar erro={error} oQue="a prévia" onTentarDeNovo={() => refetch()} />;
  return (
    <Simulacao
      pagina={data}
      mensagemFinal={data.mensagemFinal}
      aba={aba}
      setAba={setAba}
      aviso={
        <div className="border-b border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/60 dark:text-amber-200">
          <p className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2 text-sm">
            <Eye className="h-4 w-4 shrink-0" />
            <span><strong>Prévia</strong> — é assim que a pessoa verá. Pode preencher e enviar: nada é gravado.</span>
          </p>
        </div>
      }
    />
  );
}

function Esperando() {
  return (
    <div className="flex min-h-screen items-center justify-center text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin" aria-label="Carregando a prévia" />
    </div>
  );
}

/** Aberta fora do editor (link copiado, aba nova): explica e leva de volta. */
function PreviaSolta() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-sm space-y-3 text-center text-sm text-muted-foreground">
        <Eye className="mx-auto h-7 w-7" />
        <p>Esta é a <strong className="text-foreground">prévia ao vivo</strong> de um formulário. Ela aparece ao lado da tela de montar e muda enquanto se mexe.</p>
        <Link href="/formularios" className="inline-block font-semibold text-brand-800 hover:underline dark:text-brand-400">Ir para Formulários</Link>
      </div>
    </div>
  );
}

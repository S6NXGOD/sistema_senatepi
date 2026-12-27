'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, CopyCheck, Loader2, Mail, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { WhatsAppIcon } from '@/components/whatsapp-icon';
import { mensagemDoErro } from '@/lib/escalas';
import type { RespostaGravada } from '@/lib/formulario-regras';
import { descartarResposta, restaurarResposta, type RespostaDaEquipe } from '@/lib/formularios';
import { dataHoraCurta } from '@/lib/formularios-quando';
import { celularParaWhatsApp, linkWhatsApp } from '@/lib/whatsapp';
import { SeloDaPresenca } from './lista-de-respostas';

/** Uma resposta inteira, na gaveta: tudo o que a pessoa escreveu, e o que a equipe pode fazer com ela. */
export function RespostaInteira({ formularioId, resposta, aviso, posicao, irPara, pode, onFechar }: {
  formularioId: string;
  /** Nula = gaveta fechada. */
  resposta: RespostaDaEquipe | null;
  aviso: string | null;
  /** Qual das que estão na lista: "3 de 41". Nula quando ela saiu do filtro. */
  posicao: { esta: number; total: number } | null;
  irPara: (passo: 1 | -1) => void;
  pode: boolean;
  onFechar: () => void;
}) {
  // A gaveta desliza ao fechar: o conteúdo fica até ela sair da tela.
  const [mostrada, setMostrada] = useState(resposta);
  useEffect(() => {
    if (resposta) return setMostrada(resposta);
    const t = setTimeout(() => setMostrada(null), 300);
    return () => clearTimeout(t);
  }, [resposta]);

  const titulo = useRef<HTMLHeadingElement>(null);
  const veioDe = useRef<HTMLElement | null>(null);
  const ultima = useRef<string | null>(null);
  if (resposta) ultima.current = resposta.id;
  const aberta = !!resposta;
  useEffect(() => {
    if (!aberta) return;
    veioDe.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => titulo.current?.focus({ preventScroll: true }), 0);
    return () => {
      clearTimeout(t);
      // Volta para a linha da última que se leu: a que abriu a gaveta pode ter mudado de lugar ao ser descartada.
      (document.getElementById(`resposta-${ultima.current}`) ?? veioDe.current)?.focus();
    };
  }, [aberta]);

  const r = resposta ?? mostrada;
  return (
    <Sheet open={aberta} onClose={onFechar} side="right" className="w-full max-w-lg">
      {r && (
        <>
          <div className="flex items-start gap-2 border-b p-4">
            <div className="min-w-0 flex-1">
              <h3 ref={titulo} tabIndex={-1} className="break-words text-lg font-semibold leading-tight outline-none">{r.identificacao ?? 'Resposta sem nome'}</h3>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"><SeloDaPresenca r={r} /> Respondeu em {dataHoraCurta(r.createdAt)}</p>
            </div>
            <button type="button" onClick={onFechar} aria-label="Fechar"
              className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="h-5 w-5" /></button>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {aviso && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <CopyCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 break-words">{aviso}. Pode ser a mesma pessoa contada duas vezes — ou só uma coincidência.{pode && ' Se for repetida, descarte uma delas.'}</span>
              </p>
            )}
            {r.descarte && (
              <p className="break-words rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                Descartada{r.descarte.por && <> por <strong className="text-foreground">{r.descarte.por}</strong></>} em {dataHoraCurta(r.descarte.em)}{r.descarte.motivo && <>: “{r.descarte.motivo}”</>}. Não entra na conta, na planilha nem na lista para imprimir.
              </p>
            )}
            <dl className="space-y-4">
              {r.respostas.map((x) => (
                <div key={x.id} className="min-w-0">
                  <dt className="break-words text-xs text-muted-foreground">{x.pergunta}</dt>
                  <dd className="mt-0.5 whitespace-pre-line break-words text-[15px]"><Valor x={x} /></dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="space-y-3 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {/* A chave zera o motivo digitado ao passar para outra resposta. */}
            {pode && <Descarte key={`${r.id}${r.descarte ? '-fora' : ''}`} formularioId={formularioId} r={r} />}
            {posicao && posicao.total > 1 && (
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="outline" size="sm" disabled={posicao.esta <= 1} onClick={() => irPara(-1)}><ChevronLeft className="h-4 w-4" /> Anterior</Button>
                <span className="text-xs text-muted-foreground">{posicao.esta} de {posicao.total}</span>
                <Button type="button" variant="outline" size="sm" disabled={posicao.esta >= posicao.total} onClick={() => irPara(1)}>Próxima <ChevronRight className="h-4 w-4" /></Button>
              </div>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

const NO_CELULAR = 'ml-2 inline-flex items-center gap-1 align-middle text-xs font-semibold text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400';

function Valor({ x }: { x: RespostaGravada }) {
  if (x.nomes?.length) return <>{x.nomes.map((n, i) => <span key={i} className="block">{n}</span>)}</>;
  const celular = x.tipo === 'telefone' ? celularParaWhatsApp(x.texto) : null;
  if (celular) return <>{x.texto}<a href={linkWhatsApp(celular)} target="_blank" rel="noopener noreferrer" className={NO_CELULAR}><WhatsAppIcon className="h-3.5 w-3.5" /> Conversar</a></>;
  if (x.tipo === 'email') return <>{x.texto}<a href={`mailto:${x.texto}`} className={NO_CELULAR}><Mail className="h-3.5 w-3.5" /> Escrever</a></>;
  return <>{x.texto}</>;
}

/** Descartar não apaga: tira da conta, e tem volta. */
function Descarte({ formularioId, r }: { formularioId: string; r: RespostaDaEquipe }) {
  const qc = useQueryClient();
  const [perguntando, setPerguntando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { if (perguntando) campo.current?.focus(); }, [perguntando]);
  const mudar = useMutation({
    mutationFn: () => (r.descarte ? restaurarResposta(formularioId, r.id) : descartarResposta(formularioId, r.id, motivo.trim() || undefined)),
    onSuccess: async () => {
      toast.success(r.descarte ? 'A resposta voltou a valer.' : 'Descartada: saiu da conta. Dá para voltar atrás.');
      void qc.invalidateQueries({ queryKey: ['formularios'] });
      await qc.invalidateQueries({ queryKey: ['formulario', formularioId] });
    },
    onError: (e) => toast.error(mensagemDoErro(e, 'Não foi possível mudar. Tente de novo.')),
  });
  const girando = mudar.isPending && <Loader2 className="h-4 w-4 animate-spin" />;

  if (r.descarte)
    return <Button type="button" variant="outline" className="w-full" disabled={mudar.isPending} onClick={() => mudar.mutate()}>{girando} Voltar a valer</Button>;
  if (!perguntando)
    return <Button type="button" variant="outline" className="w-full" onClick={() => setPerguntando(true)}>Descartar esta resposta</Button>;
  return (
    <form className="space-y-2 rounded-lg border bg-muted/30 p-3" onSubmit={(e) => { e.preventDefault(); if (!mudar.isPending) mudar.mutate(); }}>
      <label className="block text-sm font-medium" htmlFor="motivo-do-descarte">Por que descartar? <span className="font-normal text-muted-foreground">(opcional)</span></label>
      <Input ref={campo} id="motivo-do-descarte" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ex.: respondeu duas vezes" autoComplete="off" />
      <p className="text-xs text-muted-foreground">Ela sai da conta e da lista, mas continua guardada em “Descartadas”.</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setPerguntando(false)}>Voltar</Button>
        <Button type="submit" size="sm" disabled={mudar.isPending}>{girando} Descartar</Button>
      </div>
    </form>
  );
}

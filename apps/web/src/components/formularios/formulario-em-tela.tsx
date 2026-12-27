'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { mensagemDoErro } from '@/lib/escalas';
import type { PaginaDoFormulario, ReciboDaResposta } from '@/lib/formularios';
import { chaveDoOutro, conferirRespostas, perguntasVisiveis, type Respostas, type ValorDaResposta } from '@/lib/formulario-regras';
import { cn } from '@/lib/utils';
import { tenant } from '@/tenant.config';
import { CampoDaPergunta, idDoCampo, lerDaTela } from './campo-da-pergunta';

interface Rascunho {
  envioId: string;
  respostas: Respostas;
}

/**
 * Antes de pintar, e antes de qualquer tecla. Quem digita enquanto o JavaScript
 * chega aciona o campo no mesmo instante em que a página acorda; um efeito comum
 * só roda depois, e o rascunho guardado já teria virado uma letra só.
 */
export const useEfeitoAntesDaPintura = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const E_UM_ENVIO = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** `randomUUID` não existe em celular antigo (nem fora do https). */
export function novoEnvio(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** O que estava escrito nesta aba. Identificador que a API recusaria vira um novo: as respostas é que não podem se perder. */
export function lerRascunho(chave: string | undefined): Rascunho | null {
  if (!chave) return null;
  try {
    const r = JSON.parse(sessionStorage.getItem(chave) ?? 'null') as Partial<Rascunho> | null;
    if (!r?.respostas || typeof r.respostas !== 'object') return null;
    return { envioId: E_UM_ENVIO.test(r.envioId ?? '') ? r.envioId! : novoEnvio(), respostas: r.respostas };
  } catch {
    return null;
  }
}

function guardarRascunho(chave: string | undefined, r: Rascunho | null) {
  if (!chave) return;
  try {
    if (r) sessionStorage.setItem(chave, JSON.stringify(r));
    else sessionStorage.removeItem(chave);
  } catch {
    /* sem armazenamento: só não sobrevive a recarregar */
  }
}

type FalhaDoEnvio = { response?: { status?: number; data?: { erros?: Record<string, string>; codigo?: string } } };

/**
 * AS PERGUNTAS E O ENVIO. A mesma peça na página pública e na prévia: quem
 * grava (ou finge gravar) é `enviar`.
 */
export function FormularioEmTela({ pagina, enviar, aoEnviar, aoFechar, rascunhoEm }: {
  pagina: PaginaDoFormulario;
  enviar: (envioId: string, respostas: Respostas) => Promise<ReciboDaResposta>;
  aoEnviar: (recibo: ReciboDaResposta) => void;
  /** Encerrou, ou as vagas acabaram, com a página aberta. */
  aoFechar?: () => void;
  /** Onde guardar o que já foi escrito (só nesta aba): o celular recarrega a página quando troca de aplicativo. */
  rascunhoEm?: string;
}) {
  const [respostas, setRespostas] = useState<Respostas>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [falha, setFalha] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** Até a página acordar, "Enviar" recarregaria tudo e perderia o que foi escrito. */
  const [acordou, setAcordou] = useState(false);
  const envioId = useRef('');
  const deInicio = useRef(pagina.perguntas);
  const visiveis = useMemo(() => perguntasVisiveis(pagina.perguntas, respostas), [pagina.perguntas, respostas]);
  const quantosErros = visiveis.filter((p) => erros[p.id]).length;
  const temAlgo = Object.values(respostas).some((v) => (Array.isArray(v) ? v.some((x) => x.trim()) : v?.trim()));

  // Depois de montar: no servidor não há o que ler, e as duas telas precisam nascer iguais.
  useEfeitoAntesDaPintura(() => {
    const r = lerRascunho(rascunhoEm);
    envioId.current = r?.envioId ?? novoEnvio();
    setRespostas({ ...r?.respostas, ...lerDaTela(deInicio.current) });
    setAcordou(true);
  }, [rascunhoEm]);

  function mudar(novas: Respostas) {
    setRespostas(novas);
    setFalha(null);
    guardarRascunho(rascunhoEm, { envioId: envioId.current, respostas: novas });
    // Quem corrige vê o vermelho sumir na hora; quem ainda não chegou lá não é cobrado antes da hora.
    if (Object.keys(erros).length) {
      const agora = conferirRespostas(pagina.perguntas, novas).erros;
      setErros(Object.fromEntries(Object.entries(agora).filter(([id]) => erros[id])));
    }
  }
  const responder = (id: string, v: ValorDaResposta) => mudar({ ...respostas, [id]: v });

  function mostrarErros(novos: Record<string, string>) {
    setErros(novos);
    const primeira = visiveis.find((p) => novos[p.id]);
    if (!primeira) return;
    requestAnimationFrame(() => {
      const campo = document.getElementById(idDoCampo(primeira.id));
      campo?.focus({ preventScroll: true });
      campo?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  async function aoSubmeter(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const conferencia = conferirRespostas(pagina.perguntas, respostas);
    if (Object.keys(conferencia.erros).length) return mostrarErros(conferencia.erros);
    if (conferencia.gravadas.length === 0) return setFalha('Preencha ao menos uma pergunta.');
    setEnviando(true);
    setFalha(null);
    try {
      const recibo = await enviar(envioId.current, respostas);
      guardarRascunho(rascunhoEm, null);
      aoEnviar(recibo);
    } catch (erro) {
      const { status, data } = (erro as FalhaDoEnvio).response ?? {};
      if (data?.erros && Object.keys(data.erros).length) mostrarErros(data.erros);
      setFalha(mensagemDoErro(erro, status === 429
        ? 'Muita gente está respondendo agora. Espere um minuto e toque em Enviar de novo.'
        : 'A resposta não chegou. Confira a internet e toque em Enviar de novo: o que você escreveu continua aqui.'));
      if (data?.codigo === 'ENCERRADO' || data?.codigo === 'ESGOTADO') aoFechar?.();
    } finally {
      setEnviando(false);
    }
  }

  function limpar() {
    const antes = respostas;
    mudar({});
    setErros({});
    toast('O formulário foi limpo.', { action: { label: 'Desfazer', onClick: () => mudar(antes) } });
  }

  return (
    <form noValidate onSubmit={aoSubmeter} className="rounded-2xl border bg-card shadow-sm">
      <div className="space-y-8 px-5 py-6 sm:px-7 sm:py-7">
        {visiveis.map((p) => {
          const outro = respostas[chaveDoOutro(p.id)];
          return (
            <CampoDaPergunta
              key={p.id}
              pergunta={p}
              valor={respostas[p.id]}
              outro={typeof outro === 'string' ? outro : ''}
              erro={erros[p.id]}
              imagem={pagina.imagens[p.id]}
              onChange={(v) => responder(p.id, v)}
              onOutro={(v) => responder(chaveDoOutro(p.id), v)}
            />
          );
        })}
        {visiveis.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">As perguntas aparecem aqui.</p>}
      </div>

      <div className="space-y-3 border-t px-5 py-5 sm:px-7">
        {(falha || quantosErros > 0) && (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {falha ?? (quantosErros === 1 ? 'Falta conferir uma resposta.' : `Falta conferir ${quantosErros} respostas.`)}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:justify-between">
          <Button type="submit" size="lg" disabled={!acordou || enviando || visiveis.length === 0}
            className={cn('h-14 rounded-xl text-base font-semibold sm:h-12 sm:min-w-44', !acordou && 'disabled:opacity-100')}>
            {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} {enviando ? 'Enviando…' : 'Enviar'}
          </Button>
          {temAlgo && (
            <Button type="button" variant="ghost" disabled={enviando} onClick={limpar} className="rounded-xl text-muted-foreground">Limpar formulário</Button>
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Suas respostas vão só para a equipe do {tenant.sigla}, para o que este formulário pede.
        </p>
      </div>
    </form>
  );
}

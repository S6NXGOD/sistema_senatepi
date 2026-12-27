'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarRange, Eye, History, Inbox, ListChecks, Loader2, Palette } from 'lucide-react';
import { toast } from 'sonner';
import { usePreviaAoLado } from '@/components/previa-ao-vivo';
import { SecaoNumerada } from '@/components/secao-numerada';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { mensagemDoErro } from '@/lib/escalas';
import {
  criarFormulario, mudarStatusDoFormulario, obterFormulario, salvarFormulario, type FormularioDaEquipe,
} from '@/lib/formularios';
import {
  corpoDoFormulario, paginaDoEstado, pendenciasDoEditor, problemasParaSalvar, type EstadoDoEditor,
} from '@/lib/formularios-editor';
import type { AbaDaPrevia } from '@/lib/formularios-previa';
import { haQuanto } from '@/lib/formularios-quando';
import { contar } from '@/lib/plural';
import { cn } from '@/lib/utils';
import { EditorDePerguntas } from './editor-de-perguntas';
import { PreviaDoFormulario } from './previa-do-formulario';
import { Apresentacao, QuandoEOnde, RegrasDasRespostas } from './secoes-do-editor';
import { useRascunho } from './usar-rascunho';

type FalhaAoSalvar = { response?: { status?: number; data?: { codigo?: string } } };

/**
 * MONTAR UM FORMULÁRIO — o mesmo editor para criar e para mudar.
 *
 * Quatro partes, na ordem em que se pensa num convite: a ARTE e o texto, QUANDO
 * E ONDE (se for de um evento), O QUE PERGUNTAR e as regras das RESPOSTAS. Ao
 * lado, a página como vai ficar, mudando a cada tecla.
 *
 * Rascunho salva do jeito que estiver; o link só abre completo.
 */
export function EditorDeFormulario({ inicial, formulario, exemploDeTitulo = 'Título do formulário', deEvento = false, continuar = false }: {
  inicial: EstadoDoEditor;
  /** Nulo quando é um novo. */
  formulario: FormularioDaEquipe | null;
  exemploDeTitulo?: string;
  /** O modelo é de um evento: data e local já abrem. */
  deEvento?: boolean;
  /** Abre com o que ficou sem salvar neste aparelho. */
  continuar?: boolean;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [estado, setEstado] = useState(inicial);
  const [perguntaAberta, setPerguntaAberta] = useState<string | null>(null);
  /** O que já se cobra na tela: nada até a pessoa tentar. */
  const [cobrando, setCobrando] = useState<'nada' | 'salvar' | 'abrir'>('nada');
  const [salvando, setSalvando] = useState<'rascunho' | 'abrir' | null>(null);
  const [subindo, setSubindo] = useState(0);
  const [conflito, setConflito] = useState<{ abrir: boolean } | null>(null);
  // Salvou e a abertura falhou: salvar de novo muda este, não cria outro.
  const gravado = useRef(formulario && { id: formulario.id, versao: formulario.updatedAt });
  const rascunho = useRascunho({ id: formulario?.id ?? null, versao: formulario?.updatedAt ?? null, estado, inicial, continuar, aplicar: setEstado });

  // "Mudar o prazo", na tela do formulário, traz direto para a parte dele.
  useEffect(() => {
    if (window.location.hash === '#respostas') document.getElementById('respostas')?.scrollIntoView();
  }, []);

  const [aba, setAba] = useState<AbaDaPrevia>('formulario');
  const [previaAberta, setPreviaAberta] = useState(false);
  const aoLado = usePreviaAoLado();
  function verNaPrevia(qual: AbaDaPrevia) {
    setAba(qual);
    if (!aoLado) setPreviaAberta(true);
  }

  const pagina = useMemo(() => paginaDoEstado(estado), [estado]);
  const jaAbriu = !!formulario && formulario.status !== 'RASCUNHO';
  const exigeCompleto = formulario?.status === 'ABERTO';
  const respostas = formulario ? formulario.respostas + formulario.descartadas : 0;
  const pendencias = useMemo(() => pendenciasDoEditor(estado), [estado]);
  const problemas = problemasParaSalvar(estado);
  const porPergunta = useMemo(
    () => new Map(cobrando === 'abrir' ? pendencias.filter((p) => p.perguntaId).map((p) => [p.perguntaId!, p.mensagem]) : []),
    [cobrando, pendencias],
  );
  const cobranca = cobrando === 'nada' ? null : cobrando === 'abrir' ? (pendencias[0]?.mensagem ?? null) : (problemas[0] ?? null);

  function cobrar(o: 'salvar' | 'abrir', mensagem: string, perguntaId: string | null = null) {
    setCobrando(o);
    toast.error(mensagem);
    if (!perguntaId) return;
    setPerguntaAberta(perguntaId);
    requestAnimationFrame(() => document.getElementById(`pergunta-${perguntaId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  }

  async function salvar(abrir: boolean, porCima = false) {
    if (salvando) return;
    if (problemas.length) return cobrar('salvar', problemas[0]);
    if ((abrir || exigeCompleto) && pendencias.length) return cobrar('abrir', pendencias[0].mensagem, pendencias[0].perguntaId);
    setSalvando(abrir ? 'abrir' : 'rascunho');
    try {
      const corpo = corpoDoFormulario(estado);
      const atual = gravado.current;
      const versao = atual && (porCima ? (await obterFormulario(atual.id)).updatedAt : atual.versao);
      const salvo = atual && versao ? await salvarFormulario(atual.id, versao, corpo) : await criarFormulario(corpo);
      gravado.current = { id: salvo.id, versao: salvo.updatedAt };
      if (abrir) await mudarStatusDoFormulario(salvo.id, 'ABERTO');
      rascunho.concluir();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['formularios'] }),
        qc.invalidateQueries({ queryKey: ['formulario', salvo.id] }),
      ]);
      toast.success(abrir ? 'O link está aberto. Agora é só compartilhar.' : jaAbriu ? 'Alterações salvas: a página já mostra.' : 'Rascunho salvo. O link só abre quando você quiser.');
      router.push(`/formularios/${salvo.id}`);
    } catch (e) {
      const { status, data } = (e as FalhaAoSalvar).response ?? {};
      if (status === 409 && data?.codigo === 'VERSAO') setConflito({ abrir });
      else toast.error(mensagemDoErro(e, 'Não foi possível salvar. O que você escreveu continua aqui: tente de novo.'));
      setSalvando(null);
    }
  }

  const ocupado = !!salvando || subindo > 0;
  const aoEnviarImagem = (enviando: boolean) => setSubindo((n) => Math.max(0, n + (enviando ? 1 : -1)));
  const verComoFica = (qual: AbaDaPrevia) => (
    <button type="button" onClick={() => verNaPrevia(qual)}
      className="inline-flex shrink-0 items-center gap-1 py-1 text-xs font-semibold text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400">
      <Eye className="h-3.5 w-3.5" /> Ver como fica
    </button>
  );

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start xl:gap-6">
      <div className="flex min-w-0 flex-col gap-5 pb-36 md:pb-0">
        {rascunho.achado && (
          <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3 text-sm dark:border-brand-900/50 dark:bg-brand-900/20 sm:flex-row sm:items-center">
            <p className="flex min-w-0 flex-1 items-start gap-2.5">
              <History className="mt-0.5 h-4 w-4 shrink-0 text-brand-800 dark:text-brand-400" />
              <span className="min-w-0">
                Há {rascunho.achado.estado.titulo.trim() ? <>alterações em <strong className="break-words">{rascunho.achado.estado.titulo.trim()}</strong></> : 'um formulário começado'} que não {rascunho.achado.estado.titulo.trim() ? 'foram salvas' : 'foi salvo'}, de {haQuanto(rascunho.achado.em)}.
                {formulario && rascunho.achado.versao !== formulario.updatedAt && ' O formulário foi salvo depois disso: confira antes de salvar por cima.'}
              </span>
            </p>
            <div className="flex shrink-0 gap-2">
              <Button type="button" size="sm" onClick={() => { setEstado(rascunho.achado!.estado); rascunho.resolver(); }}>Continuar de onde parei</Button>
              <Button type="button" size="sm" variant="ghost" onClick={rascunho.resolver}>Descartar</Button>
            </div>
          </div>
        )}
        {respostas > 0 && (
          <p className="rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground">
            Já {respostas === 1 ? 'chegou' : 'chegaram'} <strong className="text-foreground">{contar(respostas, 'resposta', 'respostas')}</strong>. Pode mudar à vontade: quem já respondeu fica com o que escreveu, e pergunta nova só vale daqui em diante.
          </p>
        )}

        <SecaoNumerada numero={1} Icon={Palette} titulo="Arte e apresentação" subtitulo="O que a pessoa vê primeiro — e o que aparece quando o link chega no WhatsApp." acao={verComoFica('formulario')}>
          <Apresentacao estado={estado} setEstado={setEstado} exemploDeTitulo={exemploDeTitulo} onEnviando={aoEnviarImagem} />
        </SecaoNumerada>

        <SecaoNumerada numero={2} Icon={CalendarRange} titulo="Quando e onde" subtitulo="Se for de um evento. Quem confirmar ganha o botão de pôr na agenda.">
          <QuandoEOnde estado={estado} setEstado={setEstado} abrirVazio={deEvento} />
        </SecaoNumerada>

        <SecaoNumerada numero={3} Icon={ListChecks} titulo="O que perguntar" subtitulo="Toque numa pergunta para mudar. Quanto menos perguntas, mais gente responde.">
          <EditorDePerguntas estado={estado} setEstado={setEstado} aberta={perguntaAberta} setAberta={setPerguntaAberta} pendencias={porPergunta} onEnviando={aoEnviarImagem} />
        </SecaoNumerada>

        <div id="respostas" className="scroll-mt-4">
        <SecaoNumerada numero={4} Icon={Inbox} titulo="As respostas" subtitulo="Até quando, quantas cabem e o que a pessoa lê depois de enviar.">
          <RegrasDasRespostas estado={estado} setEstado={setEstado} linkTravado={respostas > 0} verComoFica={verComoFica('final')} />
        </SecaoNumerada>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:static md:z-auto md:rounded-xl md:border md:bg-card md:p-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
            {/* No celular a barra fica por cima do formulário: só fala quando há o que resolver. */}
            <p className={cn('min-w-0 text-xs', cobranca ? 'font-medium text-red-600 dark:text-red-400' : 'text-muted-foreground', !cobranca && !subindo && 'hidden md:block')}>
              {cobranca ?? (subindo > 0
                ? 'Enviando a imagem…'
                : jaAbriu
                  ? 'O que mudar aparece na página assim que salvar.'
                  : 'O rascunho só a equipe vê. O link começa a valer quando você o abrir.')}
            </p>
            <div className="flex shrink-0 flex-wrap gap-2">
              {!aoLado && (
                <Button type="button" variant="outline" className="flex-1 md:flex-none" onClick={() => verNaPrevia(aba)}><Eye className="h-4 w-4" /> Prévia</Button>
              )}
              <Link href={formulario ? `/formularios/${formulario.id}` : '/formularios'} className="hidden md:block">
                <Button type="button" variant="outline">Cancelar</Button>
              </Link>
              {jaAbriu ? (
                <Button type="button" className="flex-[2] md:flex-none" disabled={ocupado} onClick={() => void salvar(false)}>
                  {salvando && <Loader2 className="h-4 w-4 animate-spin" />} Salvar alterações
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" className="flex-1 md:flex-none" disabled={ocupado} onClick={() => void salvar(false)}>
                    {salvando === 'rascunho' && <Loader2 className="h-4 w-4 animate-spin" />} Salvar rascunho
                  </Button>
                  <Button type="button" className="w-full md:w-auto" disabled={ocupado} onClick={() => void salvar(true)}>
                    {salvando === 'abrir' && <Loader2 className="h-4 w-4 animate-spin" />} Salvar e abrir o link
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <PreviaDoFormulario pagina={pagina} mensagemFinal={corpoDoFormulario(estado).mensagemFinal} aba={aba} setAba={setAba} aberta={previaAberta} setAberta={setPreviaAberta} />

      <ConfirmDialog
        open={!!conflito}
        title="Outra pessoa salvou este formulário"
        description="Ele mudou enquanto você editava. Salvar por cima troca pelo que está nesta tela; cancelar mantém o que você escreveu aqui, para conferir antes."
        confirmLabel="Salvar por cima"
        loading={!!salvando}
        onClose={() => setConflito(null)}
        onConfirm={() => { const { abrir } = conflito!; setConflito(null); void salvar(abrir, true); }}
      />
    </div>
  );
}

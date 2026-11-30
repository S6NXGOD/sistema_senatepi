'use client';

import { useEffect, useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { X, Loader2, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ASSUNTO_LABEL, ASSUNTOS } from '@/lib/relatorios';
import { useInvalidarAtendimentoEAgenda } from '@/components/atendimentos/fechar-atendimento-modal';
import {
  ConfirmacaoDaConsulta, PainelDaConsulta, useConsultaDoEncaminhamento,
} from '@/components/atendimentos/painel-da-consulta';
import {
  registrarDesfecho, atualizarAssunto,
  DesfechoAtendimento, MODALIDADES, AtendimentoDossie, ASSUNTO_OUTRO_MAX, assuntoMudou,
  consultaPelaModalidade, corpoDoAssunto, erroDoAssuntoNoDesfecho, type ModalidadeAtendimento,
} from '@/lib/atendimentos';
import { V } from '@/lib/vocabulario';

const inputCls = 'h-12 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm';
import { Portal } from '@/components/ui/portal';

export interface AtendimentoParaDesfecho {
  id: string;
  numero: number;
  descricao: string;
  assunto?: string | null;
  assuntoOutro?: string | null;
  filiado: { id: string; nomeCompleto: string };
  /**
   * "Marcar nova consulta" (D13, 14/09/2026): todas as consultas nascidas foram
   * canceladas e a demanda segue aberta. O modal abre direto em Encaminhar, sem
   * perguntar de novo como terminou nem o assunto, que já estão gravados.
   */
  novaConsulta?: boolean;
  /**
   * Os telefones do cadastro — para dizer, ANTES de marcar por telefone ou por
   * vídeo, por onde o advogado vai chegar ao filiado. Ausentes, a linha some.
   */
  telefones?: { telefonePrincipal?: string | null; telefoneSecundario?: string | null } | null;
  /**
   * Presencial ou remoto, como a triagem classificou (28/11/2026). A consulta
   * ABRE com essa forma — presencial na sede, remoto por telefone — e continua
   * a um toque de mudar. Ausente (registro antigo): sede, como sempre foi.
   */
  modalidade?: ModalidadeAtendimento | null;
}

/**
 * REGISTRAR DESFECHO — resolvido no ato, ou encaminhado a um advogado.
 *
 * ENCAMINHAR É O PAINEL DE MARCAR (`PainelDaConsulta`), o MESMO que o Novo
 * atendimento mostra quando a consulta é marcada no balcão (28/11/2026): dia e
 * hora primeiro, depois quem estará na escala nessa hora. O que é só deste
 * modal fica aqui: como terminou, o assunto e a nota para quem vai atender.
 *
 * E A ESCALA VEM DE UMA ROTA DE ATENDIMENTOS. O modal lia `/escalas`, que a
 * Triagem não pode ver: a recusa aparecia como "ninguém de plantão" e o
 * dropdown vazio. Quem registra o desfecho alcança, por construção, o que o
 * desfecho precisa — e erro é erro, nunca lista vazia.
 */
export function RegistrarDesfechoModal({
  open, onClose, atendimento, onRegistrado,
}: {
  open: boolean;
  onClose: () => void;
  atendimento: AtendimentoParaDesfecho | null;
  onRegistrado: (resultado: DesfechoAtendimento) => void;
}) {
  // O encaminhamento cria uma consulta na agenda de quem vai atender: as chaves
  // da agenda entram junto (14/09/2026), a mesma lista do fechamento.
  const invalidar = useInvalidarAtendimentoEAgenda();
  const tituloId = useId();

  /*
    NADA PRÉ-MARCADO. Com "Encaminhado" já escolhido, a opção mais pesada (criar
    atividade na agenda de alguém) era o caminho de menor esforço.
  */
  const [resultado, setResultado] = useState<DesfechoAtendimento | null>(null);
  const [assunto, setAssunto] = useState('');
  const [assuntoOutro, setAssuntoOutro] = useState('');
  const [desfechoObs, setDesfechoObs] = useState('');
  /** Depois de encaminhar: a confirmação com o que o SERVIDOR gravou. */
  const [registrado, setRegistrado] = useState<AtendimentoDossie | null>(null);

  const encaminhando = open && resultado === 'ENCAMINHADO' && !registrado;
  const consulta = useConsultaDoEncaminhamento({
    ativo: encaminhando,
    filiadoId: atendimento?.filiado.id ?? null,
    filiadoNome: atendimento?.filiado.nomeCompleto ?? null,
    telefones: atendimento?.telefones,
  });
  const { reiniciar: reiniciarConsulta } = consulta;

  useEffect(() => {
    if (open) {
      setResultado(atendimento?.novaConsulta ? 'ENCAMINHADO' : null);
      setDesfechoObs(''); setRegistrado(null);
      setAssunto(atendimento?.assunto ?? '');
      setAssuntoOutro(atendimento?.assuntoOutro ?? '');
      reiniciarConsulta(consultaPelaModalidade(atendimento?.modalidade));
    }
    // Reinicia só ao abrir; o atendimento é fixo enquanto o modal está aberto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const salvar = useMutation({
    mutationFn: async () => {
      const a = atendimento!;
      // O assunto vai pela rota própria (e só se mudou): o desfecho não ganha
      // um segundo jeito de reclassificar.
      if (assuntoMudou(a, { assunto, assuntoOutro })) {
        await atualizarAssunto(a.id, corpoDoAssunto(assunto, assuntoOutro));
      }
      return registrarDesfecho(a.id, {
        resultado: resultado!,
        desfechoObs: desfechoObs.trim() || undefined,
        ...(resultado === 'ENCAMINHADO' ? consulta.corpo() : {}),
      });
    },
    onSuccess: (r) => {
      const a = atendimento!;
      invalidar(a.id);
      onRegistrado(resultado!);
      if (resultado === 'ENCAMINHADO' && r?.atendimento) setRegistrado(r);
      else onClose();
    },
    onError: (e: any) => {
      const m = e?.response?.data?.message;
      toast.error(Array.isArray(m) ? m[0] : m ?? 'Não foi possível registrar o desfecho.');
    },
  });

  function submeter() {
    if (!resultado) return toast.error('Escolha como o atendimento terminou.');
    // Registro antigo com "Outro" e sem texto fecha sem reclassificar: só se confere o que mudou.
    const erroAssunto = erroDoAssuntoNoDesfecho(atendimento ?? {}, { assunto, assuntoOutro });
    if (erroAssunto) return toast.error(erroAssunto);
    if (resultado === 'ENCAMINHADO') {
      const erroDaConsulta = consulta.erro();
      if (erroDaConsulta) return toast.error(erroDaConsulta);
    }
    salvar.mutate();
  }

  if (!open || !atendimento) return null;

  const fechar = salvar.isPending ? undefined : onClose;
  /** Encaminhar direto: sem "Como terminou?" nem o assunto, que já estão decididos. */
  const direto = !!atendimento.novaConsulta;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4"
        onClick={fechar}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={tituloId}
          className="flex max-h-[92vh] w-full max-w-lg animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 border-b py-3 pl-5 pr-2">
            <h3 id={tituloId} className="text-lg font-bold">
              {registrado ? 'Consulta marcada' : atendimento.novaConsulta ? 'Marcar nova consulta' : 'Registrar desfecho'}
            </h3>
            <button
              type="button"
              onClick={fechar}
              aria-label="Fechar"
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {registrado ? (
            <ConfirmacaoDaConsulta dossie={registrado} onFechar={onClose} />
          ) : (
            <>
              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                {/* Contexto do atendimento */}
                <div className="rounded-lg bg-muted/50 p-3">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Atendimento #{atendimento.numero}</p>
                  <p className="font-semibold">{atendimento.filiado.nomeCompleto}</p>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{atendimento.descricao}</p>
                </div>

                {atendimento.novaConsulta && (
                  <p className="text-sm text-muted-foreground">
                    A consulta anterior foi cancelada. A nova nasce ligada a este atendimento, como a primeira.
                  </p>
                )}

                {/* Resultado */}
                {!direto && (
                <fieldset className="space-y-1.5">
                  <legend className="mb-1.5 text-sm font-medium">Como terminou? *</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {([
                      { v: 'RESOLVIDO_ATO', titulo: 'Resolvido no ato', apoio: 'Orientação dada, sem consulta', Icone: CheckCircle2 },
                      { v: 'ENCAMINHADO', titulo: 'Encaminhar a um advogado', apoio: 'Marca uma consulta na agenda', Icone: ArrowRight },
                    ] as const).map(({ v, titulo, apoio, Icone }) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={resultado === v}
                        onClick={() => setResultado(v)}
                        className={cn(
                          'flex min-h-14 items-start gap-2.5 rounded-lg border p-3 text-left transition-colors',
                          resultado === v
                            ? 'border-brand-700 bg-brand-50 ring-1 ring-brand-700 dark:border-brand-400 dark:bg-brand-900/20 dark:ring-brand-400'
                            : 'border-input hover:bg-muted',
                        )}
                      >
                        <Icone className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" aria-hidden="true" />
                        <span>
                          <span className="block text-sm font-medium">{titulo}</span>
                          <span className="block text-xs text-muted-foreground">{apoio}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </fieldset>
                )}

                {/* Sobre o que era — o momento em que mais se sabe o assunto é este. */}
                {!direto && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium" htmlFor={`${tituloId}-assunto`}>
                    Sobre o que era? <span className="font-normal text-muted-foreground">(opcional)</span>
                  </label>
                  <select
                    id={`${tituloId}-assunto`}
                    className={inputCls}
                    value={assunto}
                    onChange={(e) => setAssunto(e.target.value)}
                  >
                    <option value="">Sem assunto</option>
                    {ASSUNTOS.map((a) => <option key={a} value={a}>{ASSUNTO_LABEL[a]}</option>)}
                  </select>
                  {assunto === 'OUTRO' && (
                    <Input
                      autoFocus={!atendimento.assuntoOutro}
                      maxLength={ASSUNTO_OUTRO_MAX}
                      value={assuntoOutro}
                      onChange={(e) => setAssuntoOutro(e.target.value)}
                      placeholder="Qual assunto? Ex.: aposentadoria, plano de saúde"
                      aria-label="Qual assunto?"
                    />
                  )}
                </div>
                )}

                {resultado === 'RESOLVIDO_ATO' && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium" htmlFor={`${tituloId}-obs`}>O que foi resolvido?</label>
                    <textarea
                      id={`${tituloId}-obs`}
                      className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm"
                      placeholder={`Descreva a orientação ou a solução dada ao ${V.filiado}…`}
                      value={desfechoObs}
                      onChange={(e) => setDesfechoObs(e.target.value)}
                    />
                  </div>
                )}

                {resultado === 'ENCAMINHADO' && (
                  <>
                    <PainelDaConsulta c={consulta} idBase={tituloId} formas={MODALIDADES} />

                    <div className="space-y-1.5">
                      <label className="text-sm font-medium" htmlFor={`${tituloId}-nota`}>
                        Nota para quem vai atender <span className="font-normal text-muted-foreground">(opcional)</span>
                      </label>
                      <textarea
                        id={`${tituloId}-nota`}
                        className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm"
                        placeholder="Algo que a descrição não diz"
                        value={desfechoObs}
                        onChange={(e) => setDesfechoObs(e.target.value)}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t bg-muted/30 p-4">
                <Button variant="outline" onClick={onClose} disabled={salvar.isPending}>Cancelar</Button>
                <Button onClick={submeter} disabled={salvar.isPending || !resultado}>
                  {salvar.isPending
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : resultado === 'ENCAMINHADO' ? <ArrowRight className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  {direto ? 'Marcar consulta' : resultado === 'ENCAMINHADO' ? 'Encaminhar' : 'Registrar'}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </Portal>
  );
}

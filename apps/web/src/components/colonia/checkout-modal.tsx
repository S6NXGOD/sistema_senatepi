'use client';

import { useMemo, useRef, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  X, Loader2, ShieldCheck, Ticket, CheckCircle2, FileDown, Eye,
  CalendarCheck2, CalendarX2, Info, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  FORMACAO_OPCOES, SUFIXO_COREN,
  ApresentacaoTemporada, CheckoutPayload, QuartoDisp, formatarDataHoraLote, lotesDaFilaNoErro, lotesPorExtenso,
  mascaraCpf, mascaraTelefone, montarCoren, postReservaDireta, postSorteio, soDigitos,
} from '@/lib/colonia';
import { acomodacaoDe, type DescricaoDaUnidade } from '@/lib/colonia-temporada';
import {
  esquemaDoCheckout, formularioDaTemporada, respostasDoFormulario, respostasParaEnviar, valoresIniciaisDoCheckout,
  type CampoAjustavel, type PerguntaDoFormulario, type ValoresDoCheckout,
} from '@/lib/colonia-formulario';
import {
  gerarComprovantePdf, montarTextoCompartilhamento, planoDoComprovante, ComprovanteInfo,
} from '@/lib/colonia-comprovante';
import { jaTemReservaNoErro } from '@/lib/colonia-conferencia';
import { ChipsDeComodidades, LinhaDasCamas, iconeDaComodidade, iconeDoTipo } from './comodidades';
import { ComprovanteEmTela } from './comprovante-em-tela';

/** Reserva direta (de uma opção: "Chalé com ar") ou inscrição no sorteio. */
export type TipoCheckout = 'RESERVA' | 'SORTEIO';

/** A opção que o filiado tocou — o título e o que ela é. */
export interface OpcaoDoCheckout extends Omit<DescricaoDaUnidade, 'nome'> {
  titulo: string;
  destaque: string | null;
}

/** O cabeçalho diz a opção escolhida ("Reserva — Chalé com ar-condicionado"). */
function cabecalho(tipo: TipoCheckout, opcao?: OpcaoDoCheckout, vagaDoSorteio?: string | null): { titulo: string; icon: LucideIcon; cor: string } {
  if (tipo === 'RESERVA') {
    const icon = opcao?.destaque ? iconeDaComodidade(opcao.destaque) : iconeDoTipo(opcao?.tipo);
    return { titulo: `Reserva — ${opcao?.titulo ?? 'Acomodação'}`, icon, cor: 'text-brand-700 dark:text-brand-400' };
  }
  return { titulo: `Inscrição no Sorteio${vagaDoSorteio ? ` — ${vagaDoSorteio}` : ''}`, icon: Ticket, cor: 'text-amber-600 dark:text-amber-400' };
}

export interface LoteCheckout {
  id: string;
  numero: number;
  dataInicio: string;
  dataFim: string;
}

/**
 * O FORMULÁRIO DA RESERVA. Desde 24/12/2026 ele é o que a TEMPORADA pede
 * (`temporada.formulario`): campos do padrão podem ser opcionais ou nem
 * aparecer, e a temporada pode ter perguntas dela. Sem formulário (a API
 * anterior), é o de sempre. Com `previa`, nada vai ao servidor: a diretoria
 * preenche e vê o comprovante de exemplo.
 */
export function CheckoutModal({
  slug,
  campanha,
  temporada,
  vagaDoSorteio,
  lote,
  tipo,
  quarto,
  opcao,
  quartosDoLote = [],
  previa = false,
  variosSorteios = false,
  avisoDaReserva = null,
  onClose,
  onReservado,
}: {
  slug: string;
  campanha: string;
  /** O lugar, os avisos e o formulário da temporada. */
  temporada?: ApresentacaoTemporada;
  /** "Quarto 6 (Ventilador)" — a vaga de quem entra na fila do sorteio. */
  vagaDoSorteio?: string | null;
  lote: LoteCheckout;
  tipo: TipoCheckout;
  /** A primeira livre da opção — o servidor pode dar outra igual, se esta for tomada no mesmo segundo. */
  quarto?: QuartoDisp;
  opcao?: OpcaoDoCheckout;
  /** As acomodações do lote: para dizer qual coube, se o servidor trocar. */
  quartosDoLote?: QuartoDisp[];
  /** Prévia da configuração: nada é gravado. */
  previa?: boolean;
  /** A temporada tem sorteio em mais de um lote: a inscrição explica que dá para concorrer em vários. */
  variosSorteios?: boolean;
  /** "É uma vaga por pessoa: com esta reserva você não participa do sorteio dos Lotes 1 e 4." */
  avisoDaReserva?: string | null;
  onClose: () => void;
  onReservado: () => void;
}) {
  const formulario = useMemo(() => formularioDaTemporada(temporada?.formulario), [temporada?.formulario]);
  const schema = useMemo(() => esquemaDoCheckout(formulario), [formulario]);
  const [enviando, setEnviando] = useState(false);
  const [sucesso, setSucesso] = useState<ComprovanteInfo | null>(null);
  // A reserva direta de quem espera um sorteio: o servidor avisa (409) e a
  // pessoa decide — reservar e sair da fila, ou continuar no sorteio.
  const [naFila, setNaFila] = useState<number[] | null>(null);
  const sairDasFilas = useRef(false);
  // Quem tem reserva não entra no sorteio: a recusa fica na tela, com o caminho.
  const [jaTemReserva, setJaTemReserva] = useState<string | null>(null);
  // Depois do envio: as filas que deixou (reserva) ou em que também concorre (inscrição).
  const [recado, setRecado] = useState<string | null>(null);
  const {
    register, control, watch, handleSubmit, formState: { errors },
  } = useForm<ValoresDoCheckout>({
    resolver: zodResolver(schema),
    defaultValues: valoresIniciaisDoCheckout(formulario),
  });
  const formacaoAtual = watch('formacao');
  const modo = (c: CampoAjustavel) => formulario.campos[c];
  const pede = (c: CampoAjustavel) => modo(c) !== 'oculto';
  /** "Data de nascimento *" no obrigatório, "E-mail (opcional)" no opcional. */
  const rotulo = (texto: string, c: CampoAjustavel) => (modo(c) === 'obrigatorio' ? `${texto} *` : `${texto} (opcional)`);
  const erroDaResposta = (id: string) => (errors.respostas as Record<string, { message?: string }> | undefined)?.[id]?.message;

  const cab = cabecalho(tipo, opcao, vagaDoSorteio);
  const Icon = cab.icon;

  async function onSubmit(d: ValoresDoCheckout) {
    const texto = (v?: string) => (v ?? '').trim();
    const respostas = respostasParaEnviar(formulario, d.respostas);
    // O que a temporada não pergunta não vai — e só vai o que foi preenchido.
    const payload: CheckoutPayload = {
      nomeCompleto: d.nomeCompleto.trim(),
      cpf: soDigitos(d.cpf),
      telefone: d.telefone,
      formacao: d.formacao,
      aceiteTermoNoShow: true,
      consentimentoLgpd: true,
      ...(pede('dataNascimento') && d.dataNascimento ? { dataNascimento: d.dataNascimento } : {}),
      ...(pede('coren') && soDigitos(d.coren ?? '') ? { coren: montarCoren(d.coren ?? '', d.formacao) } : {}),
      ...(pede('email') && texto(d.email) ? { email: texto(d.email) } : {}),
      ...(pede('localTrabalho') && texto(d.localTrabalho1) ? { localTrabalho1: texto(d.localTrabalho1) } : {}),
      ...(pede('localTrabalho') && texto(d.localTrabalho2) ? { localTrabalho2: texto(d.localTrabalho2) } : {}),
      ...(pede('cidade') && texto(d.cidade) ? { cidade: texto(d.cidade) } : {}),
      ...(pede('cidade') && texto(d.estado) ? { estado: texto(d.estado).toUpperCase() } : {}),
      // Só quando há pergunta: a API anterior recusaria o campo.
      ...(respostas ? { respostas } : {}),
    };
    const comum = {
      tipo,
      campanha,
      nome: payload.nomeCompleto,
      cpf: payload.cpf,
      loteNumero: lote.numero,
      dataInicio: lote.dataInicio,
      dataFim: lote.dataFim,
      vagaDoSorteio,
      local: temporada?.local
        ? { nome: temporada.local.nome, cidade: temporada.local.cidade, mapaUrl: temporada.local.mapaUrl }
        : null,
      respostas: respostasDoFormulario(formulario, d.respostas),
      avisos: temporada?.avisos ?? [],
    } as const;

    if (previa) {
      setSucesso({
        ...comum,
        protocolo: 'PRÉVIA',
        acomodacao: tipo === 'SORTEIO' || !quarto ? null : acomodacaoDe(quarto, temporada),
        criadoEm: new Date().toISOString(),
        exemplo: true,
      });
      return;
    }

    setEnviando(true);
    try {
      const res = tipo === 'SORTEIO'
        ? await postSorteio({ ...payload, slug, loteId: lote.id })
        : await postReservaDireta({
          ...payload, slug, loteId: lote.id, quartoId: quarto!.id,
          // Só na segunda tentativa, depois do "sim": a API anterior nunca recebe o campo.
          ...(sairDasFilas.current ? { sairDasFilas: true } : {}),
        });
      const saiu = (res as { saiuDasFilas?: unknown })?.saiuDasFilas;
      const outras = (res as { outrasFilas?: unknown })?.outrasFilas;
      const numeros = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : []);
      if (numeros(saiu).length)
        setRecado(`Você saiu ${numeros(saiu).length === 1 ? 'da fila do sorteio' : 'das filas dos sorteios'} ${lotesPorExtenso(numeros(saiu))}.`);
      else if (numeros(outras).length)
        setRecado(
          `Você também concorre no sorteio ${lotesPorExtenso(numeros(outras))}. Se for sorteado(a) em um, sai das outras filas sozinho(a).`,
        );

      // Na disputa o servidor pode ter dado OUTRA acomodação igual: o
      // comprovante diz a que de fato coube (`quartoId` da resposta).
      const coube = tipo === 'SORTEIO'
        ? undefined
        : quartosDoLote.find((q) => q.id === (res as { quartoId?: string })?.quartoId) ?? quarto;
      setSucesso({
        ...comum,
        protocolo: (res as { id?: string })?.id ?? '—',
        acomodacao: coube ? acomodacaoDe(coube, temporada) : null,
        criadoEm: (res as { createdAt?: string })?.createdAt ?? new Date().toISOString(),
      });
      onReservado();
    } catch (e: any) {
      const filas = tipo === 'RESERVA' ? lotesDaFilaNoErro(e) : null;
      if (filas) {
        // Não é erro: é uma escolha. A caixa âmbar pergunta, no lugar do botão.
        setNaFila(filas);
        return;
      }
      const recusa = tipo === 'SORTEIO' ? jaTemReservaNoErro(e) : null;
      if (recusa) {
        setJaTemReserva(recusa);
        return;
      }
      const msg = e?.response?.status === 429
        ? 'Muitas tentativas em pouco tempo. Aguarde um instante e tente novamente.'
        : e?.response?.data?.message ?? 'Não foi possível concluir. Tente novamente.';
      toast.error(Array.isArray(msg) ? msg[0] : msg);
      // Acabou a opção no meio do caminho: as vagas da página se atualizam.
      if (e?.response?.status === 409) onReservado();
    } finally {
      setEnviando(false);
    }
  }

  function compartilharWhatsApp() {
    if (!sucesso) return;
    const link = typeof window !== 'undefined' ? `${window.location.origin}/colonia/${slug}` : undefined;
    const texto = montarTextoCompartilhamento(sucesso, link);
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  }

  const Campo = ({ label, erro, children }: { label: string; erro?: string; children: React.ReactNode }) => (
    <div className="space-y-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
      {erro && <p className="text-xs text-red-500">{erro}</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-lg animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {sucesso ? (
          <SucessoView
            info={sucesso}
            recado={recado}
            previa={previa}
            onBaixarPdf={() => {
              gerarComprovantePdf(sucesso).catch(() => toast.error('Não foi possível gerar o comprovante.'));
            }}
            onCompartilhar={compartilharWhatsApp}
            onFechar={onClose}
          />
        ) : (
          <>
            <div className="flex items-start justify-between border-b p-5">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-muted p-2">
                  <Icon className={`h-6 w-6 ${cab.cor}`} />
                </div>
                <div>
                  <h3 className="font-semibold leading-tight">{cab.titulo}</h3>
                  <p className="text-xs text-muted-foreground">Lote {lote.numero}</p>
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar"><X className="h-4 w-4" /></Button>
            </div>

            {previa && (
              <p className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-5 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-200">
                <Eye className="h-3.5 w-3.5 shrink-0" /> Prévia: preencha à vontade — nada é gravado.
              </p>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Resumo: as datas e o que a opção escolhida tem — confere antes de preencher */}
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  <span className="flex items-center gap-1.5"><CalendarCheck2 className="h-4 w-4 text-brand-600 dark:text-brand-400" /> {formatarDataHoraLote(lote.dataInicio)}</span>
                  <span className="flex items-center gap-1.5"><CalendarX2 className="h-4 w-4 text-brand-600 dark:text-brand-400" /> {formatarDataHoraLote(lote.dataFim)}</span>
                </div>
                {tipo === 'RESERVA' && opcao && (
                  <>
                    <ChipsDeComodidades comodidades={opcao.comodidades} pequeno />
                    <LinhaDasCamas d={opcao} />
                    {opcao.detalhe && <p className="text-xs italic">{opcao.detalhe}</p>}
                  </>
                )}
                {tipo === 'RESERVA' && avisoDaReserva && (
                  <p className="flex items-start gap-1.5 text-xs font-medium">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {avisoDaReserva}
                  </p>
                )}
                {tipo === 'SORTEIO' && (
                  <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Quem já tem reserva nesta temporada não participa do sorteio.
                      {variosSorteios && ' Dá para se inscrever no sorteio de mais de um lote: se for sorteado(a) em um, sai das outras filas.'}
                    </span>
                  </p>
                )}
              </div>

              <Campo label="Nome completo *" erro={errors.nomeCompleto?.message}>
                <Input {...register('nomeCompleto')} placeholder="Seu nome" autoComplete="name" />
              </Campo>

              <div className="grid grid-cols-2 gap-3">
                <Campo label="CPF *" erro={errors.cpf?.message}>
                  <Controller name="cpf" control={control} render={({ field }) => (
                    <Input inputMode="numeric" placeholder="000.000.000-00" value={field.value ?? ''} onChange={(e) => field.onChange(mascaraCpf(e.target.value))} />
                  )} />
                </Campo>
                <Campo label="Telefone *" erro={errors.telefone?.message}>
                  <Controller name="telefone" control={control} render={({ field }) => (
                    <Input inputMode="numeric" placeholder="(86) 90000-0000" autoComplete="tel" value={field.value ?? ''} onChange={(e) => field.onChange(mascaraTelefone(e.target.value))} />
                  )} />
                </Campo>
              </div>

              {pede('dataNascimento') && (
                <Campo label={rotulo('Data de nascimento', 'dataNascimento')} erro={errors.dataNascimento?.message}>
                  <Input type="date" {...register('dataNascimento')} />
                </Campo>
              )}

              <div className={cn('grid gap-3', pede('coren') ? 'grid-cols-2' : 'grid-cols-1')}>
                <Campo label="Formação *" erro={errors.formacao?.message}>
                  <select className="h-12 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm" {...register('formacao')}>
                    {FORMACAO_OPCOES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </Campo>
                {pede('coren') && (
                  <Campo label={rotulo('Número do COREN', 'coren')} erro={errors.coren?.message}>
                    <div className="flex items-stretch">
                      <Controller name="coren" control={control} render={({ field }) => (
                        <Input inputMode="numeric" placeholder="123456" className="rounded-r-none"
                          value={field.value ?? ''} onChange={(e) => field.onChange(soDigitos(e.target.value).slice(0, 6))} />
                      )} />
                      <span className="inline-flex items-center rounded-r-md border border-l-0 border-input bg-muted px-3 text-sm font-medium text-muted-foreground">
                        -{SUFIXO_COREN[formacaoAtual]}
                      </span>
                    </div>
                  </Campo>
                )}
              </div>

              {pede('email') && (
                <Campo label={modo('email') === 'obrigatorio' ? 'E-mail *' : 'E-mail'} erro={errors.email?.message}>
                  <Input type="email" {...register('email')} placeholder="seu@email.com" autoComplete="email" />
                </Campo>
              )}

              {pede('localTrabalho') && (
                <>
                  <Campo label={modo('localTrabalho') === 'obrigatorio' ? 'Local de trabalho 1 *' : 'Local de trabalho (opcional)'} erro={errors.localTrabalho1?.message}>
                    <Input {...register('localTrabalho1')} placeholder="Instituição / Empresa" />
                  </Campo>
                  <Campo label="Local de trabalho 2 (opcional)">
                    <Input {...register('localTrabalho2')} placeholder="Instituição / Empresa" />
                  </Campo>
                </>
              )}

              {pede('cidade') && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Campo label={rotulo('Cidade', 'cidade')} erro={errors.cidade?.message}>
                      <Input {...register('cidade')} placeholder="Cidade" autoComplete="address-level2" />
                    </Campo>
                  </div>
                  <Campo label={modo('cidade') === 'obrigatorio' ? 'UF *' : 'UF'} erro={errors.estado?.message}>
                    <Input maxLength={2} {...register('estado')} placeholder="PI" />
                  </Campo>
                </div>
              )}

              {/* As perguntas da temporada (24/12/2026) */}
              {formulario.perguntas.length > 0 && (
                <fieldset className="space-y-4 rounded-lg border p-3">
                  <legend className="px-1 text-xs font-semibold text-muted-foreground">Sobre a sua estadia</legend>
                  {formulario.perguntas.map((p) => (
                    <PerguntaDoCheckout key={p.id} p={p} control={control} register={register} erro={erroDaResposta(p.id)} />
                  ))}
                </fieldset>
              )}

              {/* Termo de Responsabilidade (Código Civil - Lei 10.406/2002) */}
              <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/20">
                <label className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
                  <input type="checkbox" className="mt-0.5 accent-amber-600" {...register('aceiteTermoNoShow')} />
                  <span><strong>Estou ciente das regras de penalidade por no-show</strong> (não comparecimento), assumindo responsabilidade nos termos do Código Civil.</span>
                </label>
                {errors.aceiteTermoNoShow && <p className="text-xs text-red-600">{errors.aceiteTermoNoShow.message}</p>}
                <label className="flex items-start gap-2 text-xs text-amber-900/90 dark:text-amber-200/90">
                  <input type="checkbox" className="mt-0.5 accent-amber-600" {...register('consentimentoLgpd')} />
                  <span>Autorizo o tratamento dos meus dados para fins desta reserva, conforme a LGPD (Lei 13.709/2018).</span>
                </label>
                {errors.consentimentoLgpd && <p className="text-xs text-red-600">{errors.consentimentoLgpd.message}</p>}
              </div>

              {jaTemReserva ? (
                <div role="alert" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <p className="flex items-start gap-2">
                    <Ticket className="mt-0.5 h-4 w-4 shrink-0" /> <span>{jaTemReserva}</span>
                  </p>
                  <Button type="button" variant="outline" className="w-full" onClick={onClose}>Entendi</Button>
                </div>
              ) : naFila ? (
                <div role="alert" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <p className="flex items-start gap-2">
                    <Ticket className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Você está na fila do <strong>sorteio {lotesPorExtenso(naFila)}</strong>. Se reservar esta vaga agora, ela é sua
                      e você sai {naFila.length === 1 ? 'dessa fila' : 'dessas filas'}.
                    </span>
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      type="button"
                      disabled={enviando}
                      onClick={() => {
                        sairDasFilas.current = true;
                        setNaFila(null);
                        void handleSubmit(onSubmit)();
                      }}
                    >
                      {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      Reservar e sair da fila
                    </Button>
                    <Button type="button" variant="outline" disabled={enviando} onClick={onClose}>
                      Continuar no sorteio
                    </Button>
                  </div>
                </div>
              ) : (
                <Button type="submit" className="w-full" disabled={enviando}>
                  {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  {tipo === 'SORTEIO' ? 'Confirmar inscrição no sorteio' : 'Confirmar reserva'}
                </Button>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Uma pergunta da temporada, do jeito do tipo dela
// ---------------------------------------------------------------------------

function PerguntaDoCheckout({ p, control, register, erro }: {
  p: PerguntaDoFormulario;
  control: any;
  register: any;
  erro?: string;
}) {
  const nome = `respostas.${p.id}`;
  const titulo = (
    <span className="block text-sm font-medium">
      {p.rotulo}{p.obrigatoria ? ' *' : <span className="font-normal text-muted-foreground"> (opcional)</span>}
    </span>
  );
  const ajuda = p.ajuda && <span className="block text-xs text-muted-foreground">{p.ajuda}</span>;

  if (p.tipo === 'texto')
    return (
      <label className="block space-y-1">
        {titulo}
        {ajuda}
        <textarea
          rows={2}
          maxLength={500}
          {...register(nome)}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
        />
        {erro && <span className="block text-xs text-red-500">{erro}</span>}
      </label>
    );

  if (p.tipo === 'numero')
    return (
      <label className="block space-y-1">
        {titulo}
        {ajuda}
        <Controller name={nome} control={control} render={({ field }) => (
          <Input inputMode="numeric" className="w-28" placeholder="0"
            value={field.value ?? ''} onChange={(e) => field.onChange(soDigitos(e.target.value).slice(0, 3))} />
        )} />
        {erro && <span className="block text-xs text-red-500">{erro}</span>}
      </label>
    );

  const opcoes = p.tipo === 'sim_nao' ? ['Sim', 'Não'] : p.opcoes;
  return (
    <div role="group" aria-label={p.rotulo} className="space-y-1">
      {titulo}
      {ajuda}
      <Controller name={nome} control={control} render={({ field }) => (
        <div className="flex flex-wrap gap-2">
          {opcoes.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={field.value === o}
              onClick={() => field.onChange(field.value === o && !p.obrigatoria ? '' : o)}
              className={cn(
                'min-h-10 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
                field.value === o
                  ? 'border-brand-700 bg-brand-800 text-white'
                  : 'border-input text-foreground hover:bg-muted',
              )}
            >
              {o}
            </button>
          ))}
        </div>
      )} />
      {erro && <span className="block text-xs text-red-500">{erro}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tela de sucesso — o comprovante, como vai no PDF
// ---------------------------------------------------------------------------

function SucessoView({
  info, recado, previa, onBaixarPdf, onCompartilhar, onFechar,
}: {
  info: ComprovanteInfo;
  /** "Você saiu da fila do sorteio do Lote 1." / "Você também concorre no Lote 5." */
  recado?: string | null;
  previa: boolean;
  onBaixarPdf: () => void;
  onCompartilhar: () => void;
  onFechar: () => void;
}) {
  const sorteio = info.tipo === 'SORTEIO';
  const plano = useMemo(() => planoDoComprovante(info), [info]);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Faixa de sucesso */}
      <div className="flex items-center justify-between border-b bg-brand-800 p-5 text-white">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-7 w-7" />
          <div>
            <h3 className="font-bold leading-tight">{sorteio ? 'Inscrição Confirmada!' : 'Reserva Confirmada!'}</h3>
            <p className="text-xs text-white/85">{previa ? 'Prévia — nada foi gravado' : `Protocolo ${plano.protocolo}`}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" className="text-white hover:bg-white/15" onClick={onFechar} aria-label="Fechar"><X className="h-4 w-4" /></Button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto bg-muted/40 p-4">
        {recado && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <Ticket className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span>{recado}</span>
          </p>
        )}
        <p className="text-center text-xs text-muted-foreground">Este é o seu comprovante. Baixe e apresente na chegada.</p>
        <ComprovanteEmTela plano={plano} />
      </div>

      {/* Ações — sempre à mão, embaixo */}
      <div className="space-y-2 border-t bg-card p-4">
        <div className={cn('grid grid-cols-1 gap-2', !previa && 'sm:grid-cols-2')}>
          <Button onClick={onBaixarPdf}>
            <FileDown className="h-4 w-4" /> {previa ? 'Baixar o PDF de exemplo' : 'Baixar comprovante (PDF)'}
          </Button>
          {!previa && (
            <Button className="bg-[#25D366] text-white hover:bg-[#20bd5a]" onClick={onCompartilhar}>
              <WhatsAppGlyph className="h-4 w-4" /> Compartilhar no WhatsApp
            </Button>
          )}
        </div>
        <Button variant="ghost" className="w-full" onClick={onFechar}>Concluir</Button>
      </div>
    </div>
  );
}

function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.002-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

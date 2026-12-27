'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { X, Loader2, AlertTriangle, UserPlus, Search, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  FORMACAO_OPCOES,
  FORMACAO_LABEL,
  SUFIXO_COREN,
  mascaraCpf,
  mascaraTelefone,
  montarCoren,
  soDigitos,
  alocarManual,
  buscarFiliados,
  FiliadoBusca,
  QuartoDisp,
  type ApresentacaoTemporada,
  type QuartoPainel,
} from '@/lib/colonia';
import { acomodacaoDe, normalizarTexto, rotuloCurto, type DescricaoDaUnidade } from '@/lib/colonia-temporada';
import { ChipsDeComodidades, LinhaDasCamas, iconeDaComodidade, iconeDoTipo } from '@/components/colonia/comodidades';
import { V } from '@/lib/vocabulario';

/** A palavrinha embaixo do botão: "Ar", "Vent." ou o primeiro item do que tem. */
function rotuloMinimo(d: DescricaoDaUnidade): string {
  const c = d.comodidades[0];
  if (!c) return d.tipo;
  const n = normalizarTexto(c);
  if (n === 'ar condicionado') return 'Ar';
  if (n === 'ventilador') return 'Vent.';
  return c;
}

const schema = z.object({
  nomeCompleto: z.string().min(3, 'Informe o nome'),
  cpf: z.string().refine((v) => soDigitos(v).length === 11, 'CPF inválido'),
  telefone: z.string().refine((v) => [10, 11].includes(soDigitos(v).length), 'Telefone inválido'),
  coren: z.string().refine((v) => {
    const d = soDigitos(v);
    return d.length >= 1 && d.length <= 6;
  }, 'Informe o número do COREN (1 a 6 dígitos)'),
  email: z.string().email('E-mail inválido').optional().or(z.literal('')),
  formacao: z.enum(['ENFERMEIRO', 'TECNICO', 'AUXILIAR']),
  localTrabalho1: z.string().min(2, 'Informe o local de trabalho'),
  localTrabalho2: z.string().optional(),
  cidade: z.string().min(2, 'Cidade'),
  estado: z.string().min(2, 'UF'),
});
type FormData = z.infer<typeof schema>;

export function AlocarManualModal({
  loteId,
  loteNumero,
  quartos,
  sorteioInscritos,
  temporada,
  quartoInicial,
  onClose,
  onSuccess,
}: {
  loteId: string;
  loteNumero: number;
  quartos: QuartoPainel[];
  sorteioInscritos: number;
  /** Para dizer o que cada acomodação é quando a API anterior não manda (janela de troca). */
  temporada?: Pick<ApresentacaoTemporada, 'unidadeNome' | 'estrutura'> | null;
  /** "Alocar alguém" no quarto guardado: já vem escolhido. */
  quartoInicial?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState<FiliadoBusca[]>([]);
  const [buscando, setBuscando] = useState(false);

  // A vaga de SORTEIO é do sorteio: com inscritos aguardando, a alocação
  // manual não pode furar a fila (julho de 2026: o quarto 6). O quarto guardado
  // é da diretoria e nunca esteve na fila: ali ela aloca quem quiser (26/12/2026).
  const ehSorteio = (q: QuartoPainel) => q.modoReserva === 'SORTEIO_OU_MANUAL' && !q.guardado;
  const sorteioBloqueado = sorteioInscritos > 0;
  const quartosOrdenados = useMemo(() => [...quartos].sort((a, b) => a.numero - b.numero), [quartos]);
  const descrever = (q: QuartoDisp) => acomodacaoDe(q, temporada);
  // Tipos misturados: o ícone diz o tipo. Todos iguais (julho): diz o que distingue — ar ou ventilador.
  const variosTipos = new Set(quartos.map((q) => normalizarTexto(descrever(q).tipo))).size > 1;
  const [quartoId, setQuartoId] = useState<string>(() => {
    const livres = [...quartos]
      .sort((a, b) => a.numero - b.numero)
      .filter((q) => !q.ocupado && !(ehSorteio(q) && sorteioInscritos > 0));
    // O guardado só vem escolhido quando foi pedido, ou quando é o que resta.
    return (livres.find((q) => q.id === quartoInicial) ?? livres.find((q) => !q.guardado) ?? livres[0])?.id ?? '';
  });
  const quartoSel = quartos.find((q) => q.id === quartoId);
  const descricaoSel = quartoSel ? descrever(quartoSel) : null;
  const selDeSorteio = !!quartoSel && ehSorteio(quartoSel);
  const vagasDeSorteio = quartosOrdenados.filter(ehSorteio);
  const nomeDasVagas = vagasDeSorteio.length === 1 ? descrever(vagasDeSorteio[0]).nome : 'As vagas de sorteio';

  const { register, control, watch, setValue, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { formacao: 'ENFERMEIRO' },
  });
  const formacaoAtual = watch('formacao');

  // Autocomplete do cadastro legado de Filiados (Nome + CPF), com debounce.
  useEffect(() => {
    const termo = busca.trim();
    if (termo.length < 2) {
      setResultados([]);
      return;
    }
    setBuscando(true);
    const t = setTimeout(async () => {
      try {
        setResultados(await buscarFiliados(termo));
      } catch {
        setResultados([]);
      } finally {
        setBuscando(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  // Preenche o formulário com o PERFIL COMPLETO trazido do cadastro legado.
  function selecionarFiliado(f: FiliadoBusca) {
    setValue('nomeCompleto', f.nome, { shouldValidate: true });
    setValue('cpf', mascaraCpf(f.cpf), { shouldValidate: true });
    if (f.formacao) setValue('formacao', f.formacao, { shouldValidate: true });
    if (f.corenNumero) setValue('coren', f.corenNumero, { shouldValidate: true });
    if (f.email) setValue('email', f.email, { shouldValidate: true });
    if (f.telefone) setValue('telefone', mascaraTelefone(f.telefone), { shouldValidate: true });
    if (f.localTrabalho1) setValue('localTrabalho1', f.localTrabalho1, { shouldValidate: true });
    if (f.localTrabalho2) setValue('localTrabalho2', f.localTrabalho2, { shouldValidate: true });
    if (f.cidade) setValue('cidade', f.cidade, { shouldValidate: true });
    if (f.estado) setValue('estado', f.estado, { shouldValidate: true });
    setBusca('');
    setResultados([]);
  }

  async function onSubmit(d: FormData) {
    if (!quartoId) {
      toast.error('Escolha a acomodação da alocação.');
      return;
    }
    setEnviando(true);
    try {
      await alocarManual({
        loteId,
        quartoId,
        nomeCompleto: d.nomeCompleto,
        cpf: soDigitos(d.cpf),
        telefone: d.telefone,
        coren: montarCoren(d.coren, d.formacao),
        email: d.email || undefined,
        formacao: d.formacao,
        localTrabalho1: d.localTrabalho1,
        localTrabalho2: d.localTrabalho2 || undefined,
        cidade: d.cidade,
        estado: d.estado.toUpperCase(),
        // Ato administrativo: a diretoria assume a responsabilidade pelo aceite.
        aceiteTermoNoShow: true,
        consentimentoLgpd: true,
      });
      toast.success(`Alocação manual realizada (${descricaoSel?.nome ?? 'acomodação escolhida'}).`);
      onSuccess();
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? 'Não foi possível alocar.');
    } finally {
      setEnviando(false);
    }
  }

  const Campo = ({ label, erro, children }: { label: string; erro?: string; children: React.ReactNode }) => (
    <div className="space-y-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
      {erro && <p className="text-xs text-red-500">{erro}</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-lg animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-muted p-2"><UserPlus className="h-6 w-6 text-brand-800 dark:text-brand-400" /></div>
            <div>
              <h3 className="font-semibold leading-tight">Alocação manual (diretoria)</h3>
              <p className="text-xs text-muted-foreground">Lote {loteNumero}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Seletor da acomodação */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Acomodação de destino *</label>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {quartosOrdenados.map((q) => {
                const d = descrever(q);
                const ativo = q.id === quartoId;
                const travaSorteio = ehSorteio(q) && sorteioBloqueado;
                const desabilitado = q.ocupado || travaSorteio;
                const Icone = variosTipos || !d.comodidades[0] ? iconeDoTipo(d.tipo) : iconeDaComodidade(d.comodidades[0]);
                const ar = d.comodidades.some((c) => normalizarTexto(c) === 'ar condicionado');
                const oQueTem = d.comodidades.length ? ` — ${d.comodidades.join(', ')}` : '';
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={desabilitado}
                    onClick={() => setQuartoId(q.id)}
                    aria-pressed={ativo}
                    aria-label={`${d.nome}${oQueTem}${q.ocupado ? ' (ocupado)' : q.guardado ? ' (guardado para a diretoria)' : ehSorteio(q) ? ' (vaga do sorteio)' : ''}`}
                    title={q.ocupado ? `${d.nome}: ocupado` : travaSorteio ? `${d.nome}: sorteio público em andamento` : `${d.nome}${oQueTem}${q.guardado ? ' · guardado para a diretoria' : ehSorteio(q) ? ' · vaga do sorteio' : ''}`}
                    className={cn(
                      'flex min-w-0 flex-col items-center gap-1 rounded-lg border p-2 text-xs transition-colors',
                      desabilitado
                        ? 'cursor-not-allowed border-input opacity-40'
                        : ativo
                          ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30'
                          : q.guardado
                            ? 'border-dashed border-purple-400 hover:border-purple-600 dark:border-purple-800'
                            : 'border-input hover:border-brand-600',
                    )}
                  >
                    <Icone className={cn('h-4 w-4', !variosTipos && ar ? 'text-sky-600 dark:text-sky-400' : 'text-brand-600 dark:text-brand-400')} />
                    <span className="font-bold">{rotuloCurto(d.nome)}</span>
                    <span className={cn('max-w-full truncate text-[9px]', q.guardado && !q.ocupado ? 'font-medium text-purple-700 dark:text-purple-300' : 'text-muted-foreground')}>
                      {q.ocupado ? 'ocupado' : q.guardado ? 'guardado' : ehSorteio(q) ? 'sorteio' : rotuloMinimo(d)}
                    </span>
                  </button>
                );
              })}
            </div>
            {/* O nome inteiro e o que tem: o botão só cabe "C2" */}
            {descricaoSel && (
              <div className="mt-2 space-y-1.5 rounded-lg bg-muted/50 p-2.5">
                <p className="text-sm font-semibold">{descricaoSel.nome}</p>
                <ChipsDeComodidades comodidades={descricaoSel.comodidades} pequeno />
                <LinhaDasCamas d={descricaoSel} />
                {quartoSel?.guardado && (
                  <p className="flex items-start gap-1.5 text-xs text-purple-700 dark:text-purple-300">
                    <KeyRound className="mt-px h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-words">Guardado para a diretoria{quartoSel.guardado.motivo ? ` — ${quartoSel.guardado.motivo}` : ''}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Vaga de sorteio indisponível: já há inscritos no sorteio público (não pode furar a fila) */}
          {sorteioBloqueado && vagasDeSorteio.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-800 dark:border-sky-900/40 dark:bg-sky-950/20 dark:text-sky-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                <strong>{nomeDasVagas}</strong> {vagasDeSorteio.length === 1 ? 'está indisponível' : 'estão indisponíveis'} para alocação manual: há{' '}
                <strong>{sorteioInscritos}</strong> {sorteioInscritos === 1 ? 'inscrito' : 'inscritos'} no
                sorteio público deste lote. Realize o sorteio para definir o ocupante.
              </span>
            </div>
          )}

          {/* Aviso para a vaga de sorteio quando ainda é permitido (encerra o sorteio) */}
          {selDeSorteio && !sorteioBloqueado && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/20 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <span><strong>Aviso:</strong> {descricaoSel?.nome} é vaga do sorteio — alocar aqui {vagasDeSorteio.length === 1 ? 'encerra o' : 'tira uma vaga do'} sorteio público deste lote.</span>
            </div>
          )}

          {/* Autocomplete: cadastro legado de Filiados (Nome + CPF) */}
          <div className="relative space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Buscar {V.filiado} (opcional)</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder={`Nome ou CPF do ${V.filiado}…`} value={busca} onChange={(e) => setBusca(e.target.value)} />
              {buscando && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
            </div>
            {resultados.length > 0 && (
              <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border border-input bg-card shadow-lg">
                {resultados.map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => selecionarFiliado(f)} className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted">
                      <span className="font-medium">{f.nome}</span>
                      <span className="text-xs text-muted-foreground">
                        {f.cpfMascarado}
                        {f.formacao ? ` · ${FORMACAO_LABEL[f.formacao]}` : ''}
                        {f.localTrabalho1 ? ` · ${f.localTrabalho1}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Campo label="Nome completo *" erro={errors.nomeCompleto?.message}><Input {...register('nomeCompleto')} /></Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="CPF *" erro={errors.cpf?.message}>
              <Controller name="cpf" control={control} render={({ field }) => (
                <Input inputMode="numeric" placeholder="000.000.000-00" value={field.value ?? ''} onChange={(e) => field.onChange(mascaraCpf(e.target.value))} />
              )} />
            </Campo>
            <Campo label="Telefone *" erro={errors.telefone?.message}>
              <Controller name="telefone" control={control} render={({ field }) => (
                <Input inputMode="numeric" placeholder="(86) 90000-0000" value={field.value ?? ''} onChange={(e) => field.onChange(mascaraTelefone(e.target.value))} />
              )} />
            </Campo>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Formação *">
              <select className="h-12 w-full rounded-md border border-input md:h-10 bg-background px-3 text-base md:text-sm" {...register('formacao')}>
                {FORMACAO_OPCOES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            </Campo>
            <Campo label="Número do COREN *" erro={errors.coren?.message}>
              <div className="flex items-stretch">
                <Controller name="coren" control={control} render={({ field }) => (
                  <Input inputMode="numeric" placeholder="123456" className="rounded-r-none" value={field.value ?? ''} onChange={(e) => field.onChange(soDigitos(e.target.value).slice(0, 6))} />
                )} />
                <span className="inline-flex items-center rounded-r-md border border-l-0 border-input bg-muted px-3 text-sm font-medium text-muted-foreground">
                  -{SUFIXO_COREN[formacaoAtual]}
                </span>
              </div>
            </Campo>
          </div>
          <Campo label="E-mail" erro={errors.email?.message}><Input type="email" {...register('email')} /></Campo>
          <Campo label="Local de trabalho 1 *" erro={errors.localTrabalho1?.message}><Input {...register('localTrabalho1')} /></Campo>
          <Campo label="Local de trabalho 2 (opcional)"><Input {...register('localTrabalho2')} /></Campo>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2"><Campo label="Cidade *" erro={errors.cidade?.message}><Input {...register('cidade')} /></Campo></div>
            <Campo label="UF *" erro={errors.estado?.message}><Input maxLength={2} {...register('estado')} /></Campo>
          </div>

          <Button type="submit" className="w-full" disabled={enviando || !quartoId}>
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {descricaoSel ? `Confirmar alocação (${descricaoSel.nome})` : 'Confirmar alocação'}
          </Button>
        </form>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  X, Search, Loader2, User, Save, CalendarClock, MapPin, Gavel, AlertTriangle, Users, Video, Phone,
} from 'lucide-react';
import { normalizarLinkReuniao } from '@/lib/link-reuniao';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AvisoDeChoque } from '@/components/agenda/aviso-de-choque';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { listarAdvogadosDoProcesso } from '@/lib/partes';
import { buscarFiliados, FiliadoBusca } from '@/lib/colonia';
import { SeletorProcesso } from '@/components/processos/seletor-processo';
import {
  criarCompromisso, atualizarCompromisso, listarResponsaveis,
  Compromisso, TipoCompromisso, formatData,
  comoVaiSerAtividade, formaParaGravar, localDizRemoto, localEhSoAForma, temHoraMarcada, type ComoVaiSer,
} from '@/lib/agenda';
import { useTiposEvento } from '@/lib/use-tipos-evento';
import { V } from '@/lib/vocabulario';
import { SeletorDePessoas } from '@/components/agenda/seletor-de-pessoas';

const inputCls = 'h-12 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm';

function splitLocal(iso?: string | null) {
  if (!iso) return { data: '', hora: '' };
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return { data: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hora: `${p(d.getHours())}:${p(d.getMinutes())}` };
}
function combinar(data: string, hora: string): string | null {
  if (!data) return null;
  const dt = new Date(`${data}T${hora || '00:00'}`);
  return isNaN(dt.getTime()) ? null : dt.toISOString();
}
/** O formulário só enxerga até o minuto: segundos não são mudança de horário. */
function mesmoMinuto(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return Math.floor(new Date(a).getTime() / 60_000) === Math.floor(new Date(b).getTime() / 60_000);
}

export function CompromissoFormModal({
  open, onClose, onSalvo, editar, pre,
}: {
  open: boolean;
  onClose: () => void;
  onSalvo: () => void;
  editar?: Compromisso | null;
  pre?: { filiadoId?: string; filiadoNome?: string; atendimentoId?: string } | null;
}) {
  const { user } = useAuth();
  const ehEdicao = !!editar;

  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState<TipoCompromisso>('AUDIENCIA');
  const [responsavelId, setResponsavelId] = useState('');
  const [inicioData, setInicioData] = useState('');
  const [inicioHora, setInicioHora] = useState('');
  const [fimData, setFimData] = useState('');
  const [fimHora, setFimHora] = useState('');
  const [local, setLocal] = useState('');
  /** O que a pessoa colou — pode ser o convite inteiro; a regra extrai o link. */
  const [linkReuniao, setLinkReuniao] = useState('');
  /**
   * PRESENCIAL, POR VÍDEO OU POR TELEFONE (28/11/2026) — só nos tipos com hora
   * marcada. Grava no mesmo `local`/link que a consulta da triagem usa, para o
   * selo do cartão ler uma fonte só (`comoVaiSerAtividade`).
   */
  const [como, setComo] = useState<ComoVaiSer>('PRESENCIAL');
  const [descricao, setDescricao] = useState('');
  const [obsInternas, setObsInternas] = useState('');
  const [urgente, setUrgente] = useState(false);
  const [urgenteMotivo, setUrgenteMotivo] = useState('');
  /** Participantes ALEM do responsavel - ver `equipe.util.ts` na API. */
  const [participantes, setParticipantes] = useState<string[]>([]);
  const [filiadoId, setFiliadoId] = useState('');
  const [filiadoNome, setFiliadoNome] = useState('');
  const [processoId, setProcessoId] = useState('');
  const [atendimentoId, setAtendimentoId] = useState('');

  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState<FiliadoBusca[]>([]);
  const [buscando, setBuscando] = useState(false);

  const { tipos } = useTiposEvento();
  const responsaveis = useQuery({ queryKey: ['compromissos-responsaveis'], queryFn: listarResponsaveis, enabled: open });

  /*
    A EQUIPE DO CASO, OFERECIDA — nunca imposta.

    Quando o robô cria a tarefa, os advogados do processo entram sozinhos como
    reserva (gatilho no banco). Aqui quem cria é gente, e gente escolhe: impor a
    equipe do caso sobrescreveria a decisão de quem está preenchendo o
    formulário — que é justamente o que o sistema promete não fazer.

    Então a tela apenas AVISA quem mais atua no caso e deixa incluir num toque.
    Some sozinha quando não há processo, quando todos já estão, ou quando o
    único advogado do caso é o próprio responsável.
  */
  const equipeDoCaso = useQuery({
    queryKey: ['processo-advogados', processoId],
    queryFn: () => listarAdvogadosDoProcesso(processoId),
    enabled: open && !!processoId,
    // Quem não tem o módulo de processos leva 403 aqui: a sugestão some, e
    // nada mais. Sem repetir a chamada e sem erro na tela.
    retry: false,
  });
  const faltamDoCaso = (equipeDoCaso.data ?? []).filter(
    (a) => a.advogado.id !== responsavelId && !participantes.includes(a.advogado.id),
  );

  useEffect(() => {
    if (!open) return;
    if (editar) {
      const i = splitLocal(editar.inicio);
      const f = splitLocal(editar.fim);
      setTitulo(editar.titulo); setTipo(editar.tipo); setResponsavelId(editar.responsavel.id);
      setInicioData(i.data); setInicioHora(i.hora); setFimData(f.data); setFimHora(f.hora);
      // "Por telefone" no local é a forma, e a forma agora mora no controle: o campo abre vazio.
      setLocal(localEhSoAForma(editar.local) ? '' : editar.local ?? ''); setDescricao(editar.descricao ?? '');
      setLinkReuniao(editar.linkReuniao ?? '');
      setComo(comoVaiSerAtividade(editar) ?? 'PRESENCIAL');
      setObsInternas(''); setUrgente(editar.urgente);
      setUrgenteMotivo(editar.urgenteMotivo ?? '');
      setParticipantes(
        (editar.equipe ?? []).filter((e) => !e.principal).map((e) => e.usuario.id),
      );
      setFiliadoId(editar.filiado?.id ?? ''); setFiliadoNome(editar.filiado?.nomeCompleto ?? '');
      setProcessoId(editar.processo?.id ?? ''); setAtendimentoId(editar.atendimentoId ?? '');
    } else {
      const agora = new Date();
      const p = (n: number) => String(n).padStart(2, '0');
      setTitulo(''); setTipo('AUDIENCIA'); setResponsavelId(user?.id ?? '');
      setInicioData(`${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`);
      setInicioHora(`${p(agora.getHours())}:00`);
      setFimData(''); setFimHora('');
      setLocal(''); setDescricao(''); setObsInternas(''); setUrgente(false);
      // Sem isto, abrir "Nova atividade" depois de editar outra herdava a
      // equipe, o motivo de urgência e o link da anterior.
      setUrgenteMotivo(''); setParticipantes([]); setLinkReuniao(''); setComo('PRESENCIAL');
      setFiliadoId(pre?.filiadoId ?? ''); setFiliadoNome(pre?.filiadoNome ?? '');
      setProcessoId(''); setAtendimentoId(pre?.atendimentoId ?? '');
    }
    setBusca(''); setResultados([]);
  }, [open, editar, pre, user]);

  useEffect(() => {
    const termo = busca.trim();
    if (termo.length < 2) { setResultados([]); return; }
    setBuscando(true);
    const t = setTimeout(async () => {
      try { setResultados(await buscarFiliados(termo)); } catch { setResultados([]); } finally { setBuscando(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  const salvar = useMutation({
    mutationFn: () => {
      const inicioDigitado = combinar(inicioData, inicioHora)!;
      const fimDigitado = fimData
        ? combinar(fimData, fimHora || inicioHora)!
        : new Date(new Date(inicioDigitado).getTime() + 3600_000).toISOString();
      /*
        EDITAR SÓ O TÍTULO NÃO É REMARCAR. O formulário guarda até o minuto: a
        tarefa que o robô criou às 09:00:37 voltaria como 09:00:00, e o
        servidor leria a diferença como mudança de data. No mesmo minuto, vai o
        valor original.
      */
      const inicio = ehEdicao && mesmoMinuto(inicioDigitado, editar!.inicio) ? editar!.inicio : inicioDigitado;
      const fim = ehEdicao && mesmoMinuto(fimDigitado, editar!.fim) ? editar!.fim : fimDigitado;
      const link = normalizarLinkReuniao(linkReuniao);
      // A forma (presencial, vídeo, telefone) decide o que vai em `local` e no link — ver `formaParaGravar`.
      const forma = formaParaGravar({
        comHora: temHoraMarcada(tipo), como, local, linkUrl: link?.ok ? link.url : null, ehEdicao,
      });
      const dto = {
        titulo: titulo.trim(), tipo, inicio, fim,
        local: forma.local,
        // Vazio na edição apaga o link; na criação, simplesmente não vai.
        linkReuniao: forma.linkReuniao,
        descricao: descricao.trim() || undefined,
        observacoesInternas: obsInternas.trim() || undefined,
        urgente,
        urgenteMotivo: urgente ? urgenteMotivo.trim() || undefined : undefined,
        responsavelId,
        responsaveisIds: participantes,
        filiadoId: filiadoId || undefined,
        processoId: processoId || undefined,
        atendimentoId: atendimentoId || undefined,
      };
      return ehEdicao ? atualizarCompromisso(editar!.id, dto) : criarCompromisso(dto);
    },
    onSuccess: () => {
      toast.success(ehEdicao ? 'Atividade atualizada.' : 'Atividade criada na agenda.');
      onSalvo();
      onClose();
    },
    onError: (e: any) => {
      const m = e?.response?.data?.message;
      toast.error(Array.isArray(m) ? m[0] : m ?? 'Não foi possível salvar a atividade.');
    },
  });

  function submeter() {
    if (titulo.trim().length < 2) return toast.error('Informe o título.');
    if (!responsavelId) return toast.error('Selecione o responsável.');
    // A API recusa urgencia sem motivo; barrar aqui evita a viagem e devolve o
    // foco ao campo certo, em vez de um toast generico vindo do servidor.
    if (urgente && !urgenteMotivo.trim()) {
      return toast.error('Diga por que é urgente — sem motivo, a marca não pode ser revista depois.');
    }
    const link = normalizarLinkReuniao(linkReuniao);
    // Só confere o link que vai ser gravado: presencial ou por telefone, ele nem aparece.
    if (mostraLink && link && !link.ok) return toast.error(link.erro);
    const inicio = combinar(inicioData, inicioHora);
    if (!inicio) return toast.error('Informe a data e hora de início.');
    if (fimData) {
      const fim = combinar(fimData, fimHora || inicioHora);
      if (fim && new Date(fim) < new Date(inicio)) return toast.error('O fim não pode ser antes do início.');
    }
    salvar.mutate();
  }

  const remarcaAviso = ehEdicao && editar && !mesmoMinuto(combinar(inicioData, inicioHora), editar.inicio);
  /** Com hora marcada, a forma decide os campos; sem hora, local e link livres, como sempre. */
  const comHora = temHoraMarcada(tipo);
  const mostraLocal = !comHora || como !== 'TELEFONE';
  const mostraLink = !comHora || como === 'VIDEO';
  const linkAvaliado = normalizarLinkReuniao(linkReuniao);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={salvar.isPending ? undefined : onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[92vh] w-full max-w-2xl animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/30">
              <CalendarClock className="h-5 w-5 text-brand-800 dark:text-brand-400" />
            </div>
            <h3 className="text-lg font-bold">{ehEdicao ? 'Editar atividade' : 'Nova atividade'}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Título */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Título *</label>
            <Input placeholder="Ex: Audiência inaugural — João Silva x Município" value={titulo} onChange={(e) => setTitulo(e.target.value)} autoFocus />
          </div>

          {/* Tipo */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Tipo *</label>
            <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value as TipoCompromisso)}>
              {tipos.map((t) => <option key={t.id} value={t.slug}>{t.nome}</option>)}
            </select>
          </div>

          {/*
            UM CONTROLE SÓ PARA "QUEM TRABALHA NISTO".

            Eram dois: um `<select>` de Responsável, sem foto, e uma caixa com os
            dezesseis colaboradores como chips de texto, sem busca e sem avatar.
            Para pôr duas pessoas numa audiência era preciso entender que
            "Responsável" e "Também atuam" são listas diferentes da mesma coisa.

            Ver `SeletorDePessoas` para o porquê de continuar havendo UM
            responsável — e para o que a tela dizia de errado sobre concluir.
          */}
          <SeletorDePessoas
            pessoas={responsaveis.data ?? []}
            carregando={responsaveis.isLoading}
            responsavelId={responsavelId}
            participantes={participantes}
            onResponsavel={setResponsavelId}
            onParticipantes={setParticipantes}
          />

          {/* Data e Hora */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Data e Hora</label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Início *</p>
                <div className="flex gap-2">
                  <Input type="date" value={inicioData} onChange={(e) => setInicioData(e.target.value)} />
                  <Input type="time" value={inicioHora} onChange={(e) => setInicioHora(e.target.value)} className="w-28" />
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Fim (opcional)</p>
                <div className="flex gap-2">
                  <Input type="date" value={fimData} onChange={(e) => setFimData(e.target.value)} />
                  <Input type="time" value={fimHora} onChange={(e) => setFimHora(e.target.value)} className="w-28" />
                </div>
              </div>
            </div>
            {/*
              CHOQUE DE HORÁRIO — logo abaixo das datas, que é onde a decisão
              está sendo tomada. Avisa enquanto se preenche; descobrir depois de
              salvar significaria voltar, apagar e refazer.
            */}
            <AvisoDeChoque
              responsavelId={responsavelId}
              participantes={participantes}
              inicio={combinar(inicioData, inicioHora)}
              fim={
                fimData
                  ? combinar(fimData, fimHora || inicioHora)
                  : /*
                      Sem fim informado, o back assume uma hora — o aviso tem de
                      assumir a MESMA coisa, senão ele confere um intervalo que
                      não é o que vai ser gravado.
                    */
                    (() => {
                      const i = combinar(inicioData, inicioHora);
                      return i ? new Date(new Date(i).getTime() + 3600_000).toISOString() : null;
                    })()
              }
              ignorarId={editar?.id}
            />

            {remarcaAviso && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-950/20 dark:text-amber-300">
                Mudar o horário conta como <strong>remarcação</strong>: a atividade volta a pendente, o histórico
                registra a troca e a data original ({formatData(editar!.dataOriginal ?? editar!.inicio)}) fica guardada.
              </p>
            )}
          </div>

          {/*
            COMO VAI SER — presencial ou remota, à vista (28/11/2026). Só nos
            tipos com hora marcada: consulta, reunião, audiência e perícia têm
            lugar e alguém do outro lado; prazo e tarefa não. É a mesma escolha
            do "Encaminhar" da triagem, e grava no mesmo lugar.
          */}
          {comHora && (
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">Como vai ser?</legend>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { v: 'PRESENCIAL', rotulo: 'Presencial', Icone: MapPin },
                  { v: 'VIDEO', rotulo: 'Por vídeo', Icone: Video },
                  { v: 'TELEFONE', rotulo: 'Por telefone', Icone: Phone },
                ] as const).map(({ v, rotulo, Icone }) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={como === v}
                    onClick={() => setComo(v)}
                    className={cn(
                      // No celular, ícone sobre o texto: lado a lado, "Por telefone" quebrava em duas linhas a 400 px.
                      'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-[13px] leading-tight transition-colors sm:min-h-10 sm:flex-row sm:gap-1.5 sm:text-sm',
                      como === v
                        ? 'border-brand-700 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-700 dark:border-brand-400 dark:bg-brand-900/20 dark:text-brand-200 dark:ring-brand-400'
                        : 'border-input hover:bg-muted',
                    )}
                  >
                    <Icone className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {rotulo}
                  </button>
                ))}
              </div>
              {como === 'TELEFONE' && (
                <p className="text-xs text-muted-foreground">
                  Sem endereço nem link: combine antes quem liga para quem, e em qual número.
                </p>
              )}
            </fieldset>
          )}

          {/* Local */}
          {mostraLocal && (
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-sm font-medium">
                <MapPin className="h-4 w-4 text-muted-foreground" /> {comHora ? (como === 'VIDEO' ? 'Onde' : 'Onde vai ser') : 'Local'}
                {comHora && como === 'VIDEO' && <span className="font-normal text-muted-foreground">(opcional)</span>}
              </label>
              <Input
                placeholder={comHora && como === 'VIDEO' ? 'Ex.: 1ª Vara — audiência telepresencial' : 'Ex: 1ª Vara do Trabalho de Teresina'}
                value={local}
                onChange={(e) => setLocal(e.target.value)}
              />
              {comHora && como === 'PRESENCIAL' && localDizRemoto(local) && (
                <p className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  O local diz que é a distância, e o cartão vai mostrar “Por vídeo”. Se for presencial, tire a palavra.
                </p>
              )}
            </div>
          )}

          {/*
            O LINK DA CHAMADA — conferido ENQUANTO se cola, pela mesma regra que
            o servidor usa para gravar (`lib/link-reuniao.ts`). Descobrir que o
            link não serve só depois de salvar é voltar ao formulário com o
            filiado esperando na chamada.
          */}
          {mostraLink && (
          <div className="space-y-1.5">
            <label htmlFor="link-da-chamada" className="flex items-center gap-1.5 text-sm font-medium">
              <Video className="h-4 w-4 text-muted-foreground" /> Link da chamada{' '}
              <span className="font-normal text-muted-foreground">{comHora ? '(cole agora ou depois)' : '(se for por vídeo)'}</span>
            </label>
            <Input
              id="link-da-chamada"
              inputMode="url"
              autoComplete="off"
              maxLength={2000}
              placeholder="Cole o link ou o convite do Meet, Zoom ou Teams"
              value={linkReuniao}
              onChange={(e) => setLinkReuniao(e.target.value)}
              aria-invalid={linkAvaliado ? !linkAvaliado.ok : undefined}
              aria-describedby={linkAvaliado ? 'link-da-chamada-ajuda' : undefined}
            />
            {linkAvaliado && (
              <p
                id="link-da-chamada-ajuda"
                className={cn('text-xs', linkAvaliado.ok ? 'text-muted-foreground' : 'text-red-700 dark:text-red-400')}
              >
                {linkAvaliado.ok
                  ? `${linkAvaliado.provedor}. Na atividade vira o botão "Entrar na chamada".`
                  : linkAvaliado.erro}
              </p>
            )}
          </div>
          )}

          {/* Filiado vinculado */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-sm font-medium"><User className="h-4 w-4 text-muted-foreground" /> {V.Filiado} / Pessoa Vinculada</label>
            {filiadoNome ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-input bg-muted/40 px-3 py-2.5">
                <span className="truncate text-sm font-medium">{filiadoNome}</span>
                <button type="button" onClick={() => { setFiliadoId(''); setFiliadoNome(''); setProcessoId(''); }} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" placeholder={`Selecionar ${V.filiado}…`} value={busca} onChange={(e) => setBusca(e.target.value)} />
                {buscando && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
                {resultados.length > 0 && (
                  <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border border-input bg-card shadow-lg">
                    {resultados.map((f) => (
                      <li key={f.id}>
                        <button type="button" onClick={() => { setFiliadoId(f.id); setFiliadoNome(f.nome); setBusca(''); setResultados([]); }} className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted">
                          <span className="font-medium">{f.nome}</span>
                          <span className="text-xs text-muted-foreground">{f.cpfMascarado}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Processo vinculado */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-sm font-medium"><Gavel className="h-4 w-4 text-muted-foreground" /> Processo Vinculado</label>
            {/* Mesmo seletor da conclusão: os processos do filiado escolhido
                vêm primeiro, e a busca alcança o acervo inteiro. O `<select>`
                anterior listava no máximo 50 e não tinha como procurar. */}
            <SeletorProcesso
              valor={processoId}
              onChange={setProcessoId}
              filiadoId={filiadoId || undefined}
              filiadoNome={filiadoNome || undefined}
            />
            {faltamDoCaso.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-dashed px-3 py-2 text-xs">
                <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="text-muted-foreground">
                  {faltamDoCaso.length === 1 ? 'Também atua no caso:' : 'Também atuam no caso:'}{' '}
                  <span className="font-medium text-foreground">
                    {faltamDoCaso
                      .map((a) => a.advogado.nomeExibicao || a.advogado.nome)
                      .join(', ')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setParticipantes([...participantes, ...faltamDoCaso.map((a) => a.advogado.id)])
                  }
                  className="ml-auto min-h-9 rounded-full border px-3 font-medium transition hover:bg-muted"
                >
                  Incluir na atividade
                </button>
              </div>
            )}
          </div>

          {/* Descrição + Obs internas */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Descrição</label>
            <textarea className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm" placeholder="Detalhes sobre a atividade…" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </div>
          {!ehEdicao && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Observações Internas <span className="font-normal text-muted-foreground">(não visíveis ao {V.filiado})</span></label>
              <textarea className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm" placeholder="Notas para uso interno da equipe jurídica…" value={obsInternas} onChange={(e) => setObsInternas(e.target.value)} />
            </div>
          )}

          {/*
            URGENTE — e POR QUÊ.

            O motivo aparece só depois de ligar a chave, e é obrigatório. Não é
            burocracia: urgência sem justificativa não se revisa, ninguém
            desmarca, e em poucos meses metade da fila está urgente — que é o
            mesmo que nada estar. O campo é a diferença entre um selo decorativo
            e uma fila de trabalho que dá para auditar.
          */}
          <div className={cn('rounded-lg border transition-colors', urgente && 'border-red-300 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/20')}>
            <button
              type="button"
              onClick={() => setUrgente((v) => !v)}
              className="flex w-full items-center justify-between p-3 text-left transition-colors hover:bg-muted/40"
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <AlertTriangle className={cn('h-4 w-4', urgente ? 'text-red-600' : 'text-muted-foreground')} /> Marcar como Urgente
              </span>
              <span className={cn('relative h-6 w-11 rounded-full transition-colors', urgente ? 'bg-red-600' : 'bg-muted')}>
                <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', urgente ? 'left-[22px]' : 'left-0.5')} />
              </span>
            </button>
            {urgente && (
              <div className="space-y-1 border-t border-red-200 p-3 dark:border-red-900/50">
                <label className="text-xs font-medium text-red-900 dark:text-red-300">
                  Por que é urgente? *
                </label>
                <Input
                  autoFocus
                  maxLength={300}
                  value={urgenteMotivo}
                  onChange={(e) => setUrgenteMotivo(e.target.value)}
                  placeholder="Ex.: prazo fatal na sexta; filiado em risco de demissão"
                />
                <p className="text-[11px] text-red-800/80 dark:text-red-400/80">
                  Aparece no selo e permite revisar a fila depois.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t bg-muted/30 p-4">
          <Button variant="outline" onClick={onClose} disabled={salvar.isPending}>Cancelar</Button>
          <Button onClick={submeter} disabled={salvar.isPending}>
            {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {ehEdicao ? 'Salvar' : 'Criar atividade'}
          </Button>
        </div>
      </div>
    </div>
  );
}

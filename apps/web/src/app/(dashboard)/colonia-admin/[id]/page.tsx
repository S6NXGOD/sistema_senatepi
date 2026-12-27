'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Loader2, Download, Ban, UserPlus, Ticket,
  AlertTriangle, X, CheckCircle2, ArrowLeft, ExternalLink, Eye, FileText, FileDown,
  ChevronDown, Mail, Phone, MapPin, Table2, UserCog, CalendarClock, Save, Clock, Users,
  Settings2, CalendarRange, BedDouble, KeyRound,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { mascararCpf } from '@/lib/utils';
import { baixarArquivo } from '@/lib/pdf';
import {
  getPainelAdmin, setStatusTemporada, executarSorteio,
  definirDataSorteio,
  formatarPeriodoLote, formatarDataHoraLote, FORMACAO_LABEL, mascaraCpf,
  AVISO_NOSHOW_24H, prazoCancelamento24h, acomodacaoDoOcupante,
  LotePainel, Ocupante, TemporadaResumo, FormacaoColonia, QuartoDisp, QuartoPainel,
} from '@/lib/colonia';
import { guardadosLivres, oferecidos, sabeGuardar } from '@/lib/colonia-guardados';
import {
  acomodacaoDe, contar, intervaloDaTemporada, noitesEntre, palavrasDaTemporada, resumoDasUnidades,
  rotuloNoites, tituloDoSorteio, unidadeDaConfiguracao, vagasDeSorteio,
} from '@/lib/colonia-temporada';
import { ChipsDeComodidades, LinhaDasCamas, iconeDoTipo } from '@/components/colonia/comodidades';
import { useAuth } from '@/lib/auth';
import { podeEditar, podeVer } from '@/lib/permissoes';
import { gerarComprovantePdf, ComprovanteInfo } from '@/lib/colonia-comprovante';
import { gerarRelatorioCompletoPdf, gerarRelatorioLotePdf } from '@/lib/colonia-relatorio';
import { AlocarManualModal } from '@/components/colonia/alocar-manual-modal';
import { DrawModal } from '@/components/colonia/draw-modal';
import { SyncFiliadoModal } from '@/components/colonia/sync-filiado-modal';
import {
  CancelarReservaDialogo, GuardarQuartosModal, LiberarQuartoDialogo, QuartoGuardadoCard, QuartoReservaCard,
  SeloDoQuartoGuardado, lotePassou, temVagaParaGuardar,
} from '@/components/colonia/quarto-reserva';
import { ReservaESorteioCard, SeloTemReserva } from '@/components/colonia/reserva-e-sorteio';
import { foraDoSorteio } from '@/lib/colonia-conferencia';
import { V } from '@/lib/vocabulario';

type SyncArg = { tipo: 'reserva' | 'inscricao'; id: string; filiadoId: string | null; jaSincronizado: boolean };

/**
 * "ATUALIZAR CADASTRO" MEXE NA FICHA DA PESSOA, não na reserva (27/12/2026):
 * pede a edição da Colônia E a de Filiados, como a API confere. Consultar o que
 * já foi atualizado mostra dados da ficha: pede enxergar Filiados.
 */
function useAcessoAoCadastro() {
  const { user } = useAuth();
  return {
    atualizar: podeEditar(user?.role, user?.permissoes, 'colonia') && podeEditar(user?.role, user?.permissoes, 'filiados'),
    consultar: podeVer(user?.role, user?.permissoes, 'filiados'),
  };
}

/** Detalhe de um participante do sorteio (inscrito ou suplente) para o modal do olhinho. */
type ParticipanteDetalhe = {
  id: string;
  titulo: string;
  nomeCompleto: string;
  cpf: string;
  coren: string | null;
  formacao: FormacaoColonia;
  telefone: string;
  email: string | null;
  localTrabalho1: string;
  localTrabalho2: string | null;
  cidade: string;
  estado: string;
  createdAt: string | null;
  /** As respostas às perguntas da temporada (desde 24/12/2026). */
  respostas?: { id: string; pergunta: string; resposta: string }[];
  filiadoId: string | null;
  filiadoCandidatos: number;
  sincronizadoEm: string | null;
};

export default function ColoniaGestaoPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [alocar, setAlocar] = useState<{ loteId: string; numero: number; quartos: LotePainel['quartos']; sorteioInscritos: number; quartoId?: string } | null>(null);
  const [confirmar, setConfirmar] = useState<Ocupante | null>(null);
  // O quarto reserva da diretoria (26/12/2026): 'todos' = o botão da temporada; um id = o do lote.
  const [guardar, setGuardar] = useState<string | null>(null);
  const [liberar, setLiberar] = useState<{ loteId: string; quartoId: string } | null>(null);
  const [sorteioModal, setSorteioModal] = useState<{ lote: LotePainel['lote']; inscritos: LotePainel['inscritos']; comReserva: number; titulo: string } | null>(null);
  const [detalhe, setDetalhe] = useState<{ ocupante: Ocupante; lote: LotePainel['lote']; campanha: string } | null>(null);
  const [participante, setParticipante] = useState<ParticipanteDetalhe | null>(null);
  const [sincronizar, setSincronizar] = useState<SyncArg | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['colonia-painel', id],
    queryFn: () => getPainelAdmin(id),
  });

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['colonia-painel', id] });
    qc.invalidateQueries({ queryKey: ['colonia-campanhas'] });
  };

  const t = data?.temporada;
  const { user } = useAuth();
  const pode = podeEditar(user?.role, user?.permissoes, 'colonia');
  // As vagas de sorteio dos lotes de sempre (julho: o quarto 6). O lote só
  // de sorteio (o fim de semana, 24/12/2026) tem o título dele: "Sorteio do
  // Lote 1 — 4 chalés". Nenhum dos dois, nada de sorteio na tela.
  // O quarto guardado pela diretoria não é vaga de sorteio nenhum (26/12/2026):
  // 6 com 1 guardado é "Sorteio do Lote 1 — 5 quartos".
  const vagas = vagasDeSorteio(
    (data?.lotes ?? []).filter((l) => !l.lote.sorteio).flatMap((l) => oferecidos(l.quartos)), (q: QuartoDisp) => acomodacaoDe(q, t),
  );
  const tituloDosDiretos = tituloDoSorteio(vagas);
  const tituloDoLote = (l: LotePainel) => {
    if (!l.lote.sorteio) return tituloDosDiretos;
    const sorteados = oferecidos(l.quartos);
    const palavras = palavrasDaTemporada(sorteados.map((q) => acomodacaoDe(q, t).tipo));
    return `Sorteio do Lote ${l.lote.numero} — ${contar(sorteados.length, palavras)}`;
  };
  const temSorteio = !!tituloDosDiretos || (data?.lotes ?? []).some((l) => l.lote.sorteio);
  const loteDoConfirmar = confirmar ? (data?.lotes ?? []).find((l) => l.ocupacao.some((o) => o.reservaId === confirmar.reservaId)) : undefined;
  // Quem tem reserva não concorre (26/12/2026): marcado na fila e fora do quadro do sorteio.
  const semConcorrer = foraDoSorteio(data?.conferencia);
  const podeGuardar = pode && sabeGuardar(data?.lotes ?? []);
  const lotesParaGuardar = guardar === 'todos'
    ? (data?.lotes ?? []).filter((l) => !lotePassou(l))
    : (data?.lotes ?? []).filter((l) => l.lote.id === guardar);
  const loteDoLiberar = liberar ? (data?.lotes ?? []).find((l) => l.lote.id === liberar.loteId) : undefined;
  const quartoDoLiberar = loteDoLiberar?.quartos.find((q) => q.id === liberar?.quartoId && !!q.guardado);

  const toggle = useMutation({
    mutationFn: (novo: 'ATIVA' | 'INATIVA') => setStatusTemporada(t!.id, novo),
    onSuccess: (r, novo) => {
      const fechadas = r?.fechadas ?? [];
      toast.success(
        novo === 'ATIVA'
          ? `Link público ativado — recebendo reservas.${fechadas.length ? ` "${fechadas.join('", "')}" foi fechada: só uma temporada fica aberta.` : ''}`
          : 'Link público desativado',
      );
      invalidar();
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.message;
      toast.error((Array.isArray(msg) ? msg[0] : msg) ?? 'Não foi possível alterar o status');
    },
  });

  // "Atualizar cadastro": abre o modal de comparação (antes/depois) e seleção.
  const onSincronizar = (arg: SyncArg) => setSincronizar(arg);

  return (
    // `gap`, e não `space-y`: os quadros (guardar, alocar, sorteio…) são filhos
    // daqui, e a margem do `space-y` descia o fundo escuro deles 24 px.
    <div className="flex flex-col gap-6">
      {/* Cabeçalho + navegação de volta + configurar/prévia */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/colonia-admin">
          <Button variant="ghost" size="icon" aria-label="Voltar às campanhas" title="Voltar"><ArrowLeft className="h-5 w-5" /></Button>
        </Link>
        <div className="min-w-0 flex-1">
          <Link href="/colonia-admin" className="text-xs text-muted-foreground hover:underline">Campanhas</Link>
          <h2 className="truncate text-2xl font-bold">{t ? t.nome : 'Colônia de Férias'}</h2>
        </div>
        {t && (
          <div className="flex w-full gap-2 sm:w-auto">
            <a href={`/colonia/previa/${t.id}`} target="_blank" rel="noopener noreferrer" className="flex-1 sm:flex-none">
              <Button variant="outline" className="w-full"><Eye className="h-4 w-4" /> Prévia</Button>
            </a>
            {pode && (
              <Link href={`/colonia-admin/${t.id}/configurar`} className="flex-1 sm:flex-none">
                <Button variant="outline" className="w-full"><Settings2 className="h-4 w-4" /> Configurar</Button>
              </Link>
            )}
          </div>
        )}
      </div>

      {isLoading && (
        <Carregando texto="Carregando a campanha…" className="space-y-6">
          <Esqueleto className="h-24 w-full rounded-xl" />
          <Esqueleto className="h-16 w-full rounded-xl" />
          <Esqueleto className="h-72 w-full rounded-xl" />
        </Carregando>
      )}

      {isError && (
        <Card><FalhaAoCarregar erro={error} oQue="a campanha" onTentarDeNovo={() => refetch()} /></Card>
      )}

      {!isLoading && !isError && !t && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
            Campanha não encontrada.
            <Link href="/colonia-admin"><Button variant="outline"><ArrowLeft className="h-4 w-4" /> Voltar às campanhas</Button></Link>
          </CardContent>
        </Card>
      )}

      {t && (
        <>
          {/* Controle da campanha: toggle do link público + Exportar CSV */}
          <Card>
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                {/* Quem só vê lê o estado no texto ao lado: a chave é de quem edita. */}
                {pode && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={t.status === 'ATIVA'}
                    aria-label="Ativar/desativar link público"
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate(t.status === 'ATIVA' ? 'INATIVA' : 'ATIVA')}
                    className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${t.status === 'ATIVA' ? 'bg-brand-600' : 'bg-muted-foreground/30'}`}
                  >
                    <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${t.status === 'ATIVA' ? 'left-6' : 'left-1'}`} />
                  </button>
                )}
                <div className="min-w-0">
                  <p className="font-semibold">
                    Link público {t.status === 'ATIVA' ? 'ATIVO' : 'DESATIVADO'}
                    {toggle.isPending && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" />}
                  </p>
                  <a href={`/colonia/${t.slug}`} target="_blank" rel="noopener noreferrer"
                    className="inline-flex max-w-full items-center gap-1 break-all text-sm text-muted-foreground hover:text-foreground hover:underline">
                    /colonia/{t.slug} <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
              </div>
              <ExportarMenu temporadaId={t.id} campanha={t.nome} lotes={data!.lotes} temporada={t} />
            </CardContent>
          </Card>

          {/* Onde, quando e quais acomodações — o que a página pública mostra */}
          <ResumoDaTemporada temporada={t} lotes={data!.lotes} pode={pode} />

          {/* Agenda do sorteio público (data/hora anunciada aos inscritos) — só se a temporada tem sorteio */}
          {temSorteio && <SorteioAgendaCard temporada={t} pode={pode} onSalvar={invalidar} />}

          {/* Quem tem reserva e está no sorteio: o sistema acusa, a diretoria tira (26/12/2026) */}
          {temSorteio && (
            <ReservaESorteioCard lotes={data!.lotes} conferencia={data!.conferencia} temporada={t} pode={pode}
              onCancelarReserva={setConfirmar} onMudou={invalidar} />
          )}

          {/* O quarto reserva da diretoria: fora do link e do sorteio (26/12/2026) */}
          {sabeGuardar(data!.lotes) && (
            <QuartoReservaCard lotes={data!.lotes} temporada={t} pode={pode} onGuardar={() => setGuardar('todos')} />
          )}

          {/* Aviso global: prazo de cancelamento (Termo de No-Show) */}
          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-200">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            <span><strong>Prazo de cancelamento:</strong> {AVISO_NOSHOW_24H}</span>
          </div>

          {/* Lotes */}
          {data!.lotes.length === 0 && (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
                Esta temporada ainda não tem lotes.
                {pode && (
                  <Link href={`/colonia-admin/${t.id}/configurar`}>
                    <Button><Settings2 className="h-4 w-4" /> Configurar lotes e acomodações</Button>
                  </Link>
                )}
              </CardContent>
            </Card>
          )}
          {data!.lotes.map((l) => (
            <LoteAdmin key={l.lote.id} l={l} temporada={t} tituloSorteio={tituloDoLote(l)} semConcorrer={semConcorrer}
              onCancelar={pode ? (oc) => setConfirmar(oc) : undefined}
              onDetalhes={(oc) => setDetalhe({ ocupante: oc, lote: l.lote, campanha: t.nome })}
              onDetalheParticipante={setParticipante}
              onAlocar={pode ? () => setAlocar({ loteId: l.lote.id, numero: l.lote.numero, quartos: l.quartos, sorteioInscritos: l.inscritos.length }) : undefined}
              onAbrirSorteio={pode ? () => {
                const concorrem = l.inscritos.filter((i) => !semConcorrer.has(i.id));
                setSorteioModal({
                  lote: l.lote, inscritos: concorrem, comReserva: l.inscritos.length - concorrem.length, titulo: tituloDoLote(l) ?? 'Sorteio',
                });
              } : undefined}
              onSincronizar={onSincronizar}
              onGuardar={podeGuardar && !lotePassou(l) && temVagaParaGuardar(l) ? () => setGuardar(l.lote.id) : undefined}
              onAlocarNoGuardado={podeGuardar
                ? (q) => setAlocar({ loteId: l.lote.id, numero: l.lote.numero, quartos: l.quartos, sorteioInscritos: l.inscritos.length, quartoId: q.id })
                : undefined}
              onLiberar={podeGuardar ? (q) => setLiberar({ loteId: l.lote.id, quartoId: q.id }) : undefined}
            />
          ))}
        </>
      )}

      {/* Modal alocação manual (autocomplete /api/admin/filiados/buscar) */}
      {alocar && (
        <AlocarManualModal loteId={alocar.loteId} loteNumero={alocar.numero} quartos={alocar.quartos} sorteioInscritos={alocar.sorteioInscritos} temporada={t}
          quartoInicial={alocar.quartoId}
          onClose={() => setAlocar(null)} onSuccess={() => { setAlocar(null); invalidar(); }} />
      )}

      {/* O quarto reserva da diretoria: guardar (vários lotes ou um só) e liberar */}
      {guardar && t && lotesParaGuardar.length > 0 && (
        <GuardarQuartosModal lotes={lotesParaGuardar} todos={data!.lotes} temporada={t} onClose={() => setGuardar(null)} onMudou={invalidar} />
      )}
      {liberar && t && loteDoLiberar && quartoDoLiberar && (
        <LiberarQuartoDialogo quarto={quartoDoLiberar} lote={loteDoLiberar} temporada={t} onClose={() => setLiberar(null)} onMudou={invalidar} />
      )}

      {/* Confirmação de cancelamento: diz para onde vai a vaga — ou a guarda para a diretoria */}
      {confirmar && t && (
        <CancelarReservaDialogo ocupante={confirmar} lote={loteDoConfirmar} temporada={t} podeGuardar={podeGuardar}
          onClose={() => setConfirmar(null)} onMudou={invalidar} />
      )}

      {/* Sorteio Auditável (modal com mascaramento LGPD + suspense + selo) */}
      {sorteioModal && (
        <DrawModal
          titulo={sorteioModal.titulo}
          unidade={t?.unidadeNome || 'Quarto'}
          lote={sorteioModal.lote}
          inscritos={sorteioModal.inscritos}
          comReserva={sorteioModal.comReserva}
          onRealizar={() => executarSorteio(sorteioModal.lote.id)}
          onClose={() => setSorteioModal(null)}
          onSucesso={invalidar}
        />
      )}

      {/* Detalhes do hóspede + emissão do comprovante */}
      {detalhe && (
        <DetalheModal
          ocupante={detalhe.ocupante}
          lote={detalhe.lote}
          campanha={detalhe.campanha}
          temporada={t!}
          onSincronizar={onSincronizar}
          onClose={() => setDetalhe(null)}
        />
      )}

      {/* Detalhes de um participante do sorteio (inscrito/suplente) */}
      {participante && (
        <ParticipanteModal
          p={participante}
          onSincronizar={onSincronizar}
          onClose={() => setParticipante(null)}
        />
      )}

      {/* Atualizar cadastro do filiado (comparação antes/depois + seleção por campo) */}
      {sincronizar && (
        <SyncFiliadoModal
          tipo={sincronizar.tipo}
          id={sincronizar.id}
          filiadoId={sincronizar.filiadoId}
          jaSincronizado={sincronizar.jaSincronizado}
          onClose={() => setSincronizar(null)}
          onConcluido={invalidar}
        />
      )}
    </div>
  );
}

/**
 * Controle de "Atualizar cadastro": botão quando ainda não sincronizado; após
 * sincronizar, vira badge "Atualizado" que só abre a CONSULTA (não re-atualiza).
 * Cada um aparece para quem pode (`useAcessoAoCadastro`): sem Filiados, o
 * "Atualizado" continua dizendo o fato, só não abre a ficha.
 */
function BotaoSync({ tipo, id, filiadoId, filiadoCandidatos, sincronizadoEm, onOpen, compact }: {
  tipo: 'reserva' | 'inscricao';
  id: string;
  filiadoId: string | null;
  filiadoCandidatos: number;
  sincronizadoEm: string | null;
  onOpen: (arg: SyncArg) => void;
  compact?: boolean;
}) {
  const acesso = useAcessoAoCadastro();
  const abrir = () => onOpen({ tipo, id, filiadoId, jaSincronizado: !!sincronizadoEm });
  // Mostra quando há match (CPF/nome único), candidatos por nome (>1) ou já sincronizado.
  if (!filiadoId && filiadoCandidatos <= 1 && !sincronizadoEm) return null;
  if (sincronizadoEm && !acesso.consultar) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-700 dark:bg-green-900/40 dark:text-green-300">
        <CheckCircle2 className="h-3.5 w-3.5" /> Atualizado
      </span>
    );
  }
  if (!sincronizadoEm && !acesso.atualizar) return null;
  if (sincronizadoEm) {
    return (
      <button
        type="button"
        onClick={abrir}
        title="Ver o que foi atualizado"
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-700 transition-colors hover:bg-green-200 dark:bg-green-900/40 dark:text-green-300 dark:hover:bg-green-900/60"
      >
        <CheckCircle2 className="h-3.5 w-3.5" /> Atualizado
      </button>
    );
  }
  if (compact) {
    return (
      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" title={`Atualizar cadastro do ${V.filiado}`} onClick={abrir}>
        <UserCog className="h-4 w-4" />
      </Button>
    );
  }
  return (
    <Button variant="outline" size="sm" title={`Atualizar o cadastro do ${V.filiado} com estes dados`} onClick={abrir}>
      <UserCog className="h-4 w-4" /> Atualizar cadastro
    </Button>
  );
}

function LoteAdmin({
  l, temporada, tituloSorteio, semConcorrer, onCancelar, onDetalhes, onDetalheParticipante, onAlocar, onAbrirSorteio, onSincronizar,
  onGuardar, onAlocarNoGuardado, onLiberar,
}: {
  l: LotePainel;
  temporada: TemporadaResumo;
  tituloSorteio: string | null;
  /** Inscrições de quem já tem reserva: não concorrem. */
  semConcorrer: ReadonlySet<string>;
  /** Cancelar, alocar e sortear são de quem edita a Colônia: ausentes para quem só vê. */
  onCancelar?: (oc: Ocupante) => void;
  onDetalhes: (oc: Ocupante) => void;
  onDetalheParticipante: (p: ParticipanteDetalhe) => void;
  onAlocar?: () => void;
  onAbrirSorteio?: () => void;
  onSincronizar: (arg: SyncArg) => void;
  /** O quarto reserva da diretoria — ausentes para quem só vê, e sem vaga para guardar. */
  onGuardar?: () => void;
  onAlocarNoGuardado?: (q: QuartoPainel) => void;
  onLiberar?: (q: QuartoPainel) => void;
}) {
  // As vagas de sorteio DESTE lote todas ocupadas? (julho: "o quarto 6 já ocupado").
  // A guardada pela diretoria não é vaga do sorteio, com ou sem alguém nela.
  const vagasSorteio = oferecidos(l.quartos).filter((q) => q.modoReserva === 'SORTEIO_OU_MANUAL');
  const sorteioCheio = vagasSorteio.length > 0 && vagasSorteio.every((q) => q.ocupado);
  const temQuartoLivre = l.quartos.some((q) => !q.ocupado);
  const guardados = guardadosLivres(l.quartos);
  // Hóspedes e quartos guardados juntos, na ordem dos quartos.
  const cartoes = [
    ...l.ocupacao.map((o) => ({ numero: o.quartoNumero, ocupante: o, guardado: null })),
    ...guardados.map((q) => ({ numero: q.numero, ocupante: null, guardado: q })),
  ].sort((a, b) => a.numero - b.numero);
  const palavra = palavrasDaTemporada(l.quartos.map((q) => acomodacaoDe(q, temporada).tipo)).singular;
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            Lote {l.lote.numero}
            {l.esgotado && <Badge className="bg-muted text-muted-foreground">Esgotado</Badge>}
            {l.lote.sorteio ? (
              <Badge className="gap-1 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"><Ticket className="h-3 w-3" /> Só sorteio</Badge>
            ) : l.sorteioHabilitado && <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">Sorteio aberto</Badge>}
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            {formatarPeriodoLote(l.lote.dataInicio, l.lote.dataFim)} · {rotuloNoites(noitesEntre(l.lote.dataInicio, l.lote.dataFim))}
          </p>
        </div>
        {((temQuartoLivre && onAlocar) || onGuardar) && (
          <div className="flex flex-wrap gap-2">
            {onGuardar && (
              <Button size="sm" variant="outline" onClick={onGuardar}><KeyRound className="h-4 w-4" /> Guardar {palavra}</Button>
            )}
            {temQuartoLivre && onAlocar && (
              <Button size="sm" variant="outline" onClick={onAlocar}><UserPlus className="h-4 w-4" /> Alocar Manualmente</Button>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Ocupantes — cards responsivos (mobile-first, sem scroll horizontal) */}
        {l.ocupacao.length === 0 && (
          <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
            Nenhuma reserva neste lote ainda.
          </p>
        )}
        {cartoes.length > 0 && (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {cartoes.map((c) => c.ocupante ? (
              <OcupanteCard
                key={c.ocupante.reservaId}
                o={c.ocupante}
                guardado={l.quartos.find((q) => q.numero === c.numero)?.guardado ?? null}
                onCancelar={onCancelar && (() => onCancelar(c.ocupante))}
                onDetalhes={() => onDetalhes(c.ocupante)}
                onSincronizar={onSincronizar}
                temporada={temporada}
              />
            ) : (
              <QuartoGuardadoCard
                key={c.guardado.id}
                quarto={c.guardado}
                temporada={temporada}
                onAlocar={onAlocarNoGuardado && (() => onAlocarNoGuardado(c.guardado))}
                onLiberar={onLiberar && (() => onLiberar(c.guardado))}
              />
            ))}
          </div>
        )}

        {/* Sorteio */}
        {tituloSorteio && (l.inscritos.length > 0 || l.sorteioHabilitado) && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/40 dark:bg-amber-950/10">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300"><Ticket className="h-4 w-4" /> {tituloSorteio}</p>
              {onAbrirSorteio && (
                <Button size="sm" className="bg-amber-500 text-white hover:bg-amber-600" disabled={l.inscritos.length === 0 || sorteioCheio}
                  onClick={onAbrirSorteio}>
                  <Ticket className="h-4 w-4" /> Abrir Sorteio Auditável
                </Button>
              )}
            </div>
            {sorteioCheio ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="h-4 w-4" /> {vagasSorteio.length === 1 ? `A vaga do sorteio (${acomodacaoDe(vagasSorteio[0], temporada).nome}) já está ocupada.` : 'As vagas do sorteio já estão ocupadas.'}
              </p>
            ) : l.inscritos.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><AlertTriangle className="h-4 w-4" /> Sorteio aberto, aguardando inscritos.</p>
            ) : (
              <ul className="grid grid-cols-1 gap-1 lg:grid-cols-2">
                {l.inscritos.map((i, idx) => (
                  <li key={i.id} className="flex items-center gap-2 rounded-md border bg-card p-2 text-sm">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">{idx + 1}</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="max-w-full truncate">{i.nomeCompleto}</span>
                      {semConcorrer.has(i.id) && <SeloTemReserva />}
                    </span>
                    <span className="text-xs text-muted-foreground">{mascararCpf(i.cpf)}</span>
                    <BotaoSync tipo="inscricao" id={i.id} filiadoId={i.filiadoId} filiadoCandidatos={i.filiadoCandidatos} sincronizadoEm={i.sincronizadoEm} onOpen={onSincronizar} compact />
                    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" title="Ver detalhes"
                      onClick={() => onDetalheParticipante({
                        id: i.id, titulo: `Inscrito no ${(tituloSorteio ?? 'sorteio').replace(/^Sorteio/, 'sorteio')}`,
                        nomeCompleto: i.nomeCompleto, cpf: i.cpf, coren: i.coren, formacao: i.formacao,
                        telefone: i.telefone, email: i.email, localTrabalho1: i.localTrabalho1, localTrabalho2: i.localTrabalho2,
                        cidade: i.cidade, estado: i.estado, createdAt: i.createdAt, respostas: i.respostas,
                        filiadoId: i.filiadoId, filiadoCandidatos: i.filiadoCandidatos, sincronizadoEm: i.sincronizadoEm,
                      })}>
                      <Eye className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Fila de suplentes (após o sorteio): entram automaticamente se uma reserva do sorteio for cancelada */}
        {l.suplentes.length > 0 && (
          <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-4 dark:border-sky-900/40 dark:bg-sky-950/10">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-sky-800 dark:text-sky-300">
              <Users className="h-4 w-4" /> Fila de suplentes — entram automaticamente ao cancelar a reserva do sorteio
            </p>
            <ul className="grid grid-cols-1 gap-1 lg:grid-cols-2">
              {l.suplentes.map((s) => (
                <li key={s.id} className="flex items-center gap-2 rounded-md border bg-card p-2 text-sm">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 text-xs font-bold text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">{s.posicao}º</span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="max-w-full truncate">{s.nomeCompleto}</span>
                    {semConcorrer.has(s.id) && <SeloTemReserva />}
                  </span>
                  <span className="text-xs text-muted-foreground">{mascararCpf(s.cpf)}</span>
                  <BotaoSync tipo="inscricao" id={s.id} filiadoId={s.filiadoId} filiadoCandidatos={s.filiadoCandidatos} sincronizadoEm={s.sincronizadoEm} onOpen={onSincronizar} compact />
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" title="Ver detalhes"
                    onClick={() => onDetalheParticipante({
                      id: s.id, titulo: `Suplente ${s.posicao}º — fila do sorteio`,
                      nomeCompleto: s.nomeCompleto, cpf: s.cpf, coren: s.coren, formacao: s.formacao,
                      telefone: s.telefone, email: s.email, localTrabalho1: s.localTrabalho1, localTrabalho2: s.localTrabalho2,
                      cidade: s.cidade, estado: s.estado, createdAt: s.createdAt, respostas: s.respostas,
                      filiadoId: s.filiadoId, filiadoCandidatos: s.filiadoCandidatos, sincronizadoEm: s.sincronizadoEm,
                    })}>
                    <Eye className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Saíram da fila deste lote, cada um com o motivo. O registro fica à vista. */}
        {(l.saidas?.length ?? 0) > 0 && (
          <details className="rounded-lg border border-dashed p-3 text-sm">
            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
              {l.saidas!.length === 1 ? '1 pessoa saiu' : `${l.saidas!.length} pessoas saíram`} da fila deste lote
            </summary>
            <ul className="mt-2 space-y-1">
              {l.saidas!.map((x) => (
                <li key={x.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className="font-medium">{x.nomeCompleto}</span>
                  <span className="text-muted-foreground">{mascararCpf(x.cpf)}</span>
                  {x.motivo && <span className="text-muted-foreground">· {x.motivo}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

/** Card de um hóspede/ocupante do lote (substitui a antiga tabela horizontal). */
function OcupanteCard({ o, guardado, temporada, onCancelar, onDetalhes, onSincronizar }: {
  o: Ocupante;
  /** Está no quarto da diretoria: se esta reserva cair, ele continua guardado. */
  guardado: QuartoPainel['guardado'];
  temporada: TemporadaResumo;
  onCancelar?: () => void;
  onDetalhes: () => void;
  onSincronizar: (arg: SyncArg) => void;
}) {
  const d = acomodacaoDoOcupante(o, temporada);
  const Icone = iconeDoTipo(d.tipo);
  const locais = [o.localTrabalho1, o.localTrabalho2].filter(Boolean).join(' · ') || '—';
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      {/* Cabeçalho: a acomodação (nome + o que tem) + origem */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Icone className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-400" />
          <div className="min-w-0 space-y-1 leading-tight">
            <div className="break-words font-semibold">{d.nome}</div>
            <ChipsDeComodidades comodidades={d.comodidades} pequeno />
          </div>
        </div>
        <Badge className={
          o.alocacaoManual ? 'shrink-0 bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'
            : o.origem === 'SORTEIO' ? 'shrink-0 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
            : 'shrink-0 bg-muted text-muted-foreground'}>
          {o.alocacaoManual ? 'Manual' : o.origem === 'SORTEIO' ? 'Sorteio' : 'Direta'}
        </Badge>
      </div>

      {/* Identificação */}
      <div className="min-w-0">
        <p className="break-words font-medium">{o.nomeCompleto}</p>
        <p className="text-xs tabular-nums text-muted-foreground">{mascararCpf(o.cpf)}</p>
      </div>
      {guardado && <SeloDoQuartoGuardado motivo={guardado.motivo} />}

      {/* Dados */}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <InfoCampo rotulo="COREN" mono valor={o.coren ?? '—'} />
        <InfoCampo rotulo="Profissão" valor={FORMACAO_LABEL[o.formacao]} />
        <div className="col-span-2">
          <InfoCampo rotulo="Locais de trabalho" valor={locais} />
        </div>
      </dl>

      {/* Ações */}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <BotaoSync tipo="reserva" id={o.reservaId} filiadoId={o.filiadoId} filiadoCandidatos={o.filiadoCandidatos} sincronizadoEm={o.sincronizadoEm} onOpen={onSincronizar} />
        <Button variant="outline" size="sm" onClick={onDetalhes}><Eye className="h-4 w-4" /> Detalhes</Button>
        {onCancelar && <Button variant="destructive" size="sm" onClick={onCancelar}><Ban className="h-4 w-4" /> Cancelar</Button>}
      </div>
    </div>
  );
}

function InfoCampo({ rotulo, valor, mono }: { rotulo: string; valor: React.ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{rotulo}</dt>
      <dd className={`break-words font-medium ${mono ? 'font-mono' : ''}`}>{valor}</dd>
    </div>
  );
}

/** Detalhes de um participante do sorteio (inscrito ou suplente) — modal do olhinho. */
function ParticipanteModal({ p, onSincronizar, onClose }: {
  p: ParticipanteDetalhe;
  onSincronizar: (arg: SyncArg) => void;
  onClose: () => void;
}) {
  const inscritoEm = p.createdAt
    ? new Date(p.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : null;
  const locais = [p.localTrabalho1, p.localTrabalho2].filter(Boolean).join(' · ') || '—';
  const acesso = useAcessoAoCadastro();
  // O quadro convida a subir os dados (ou a consultar o que subiu): só para quem pode.
  const mostrarSync = p.sincronizadoEm ? acesso.consultar : acesso.atualizar && (!!p.filiadoId || p.filiadoCandidatos > 1);

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-lg animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-100 p-2 dark:bg-amber-900/40">
              <Ticket className="h-6 w-6 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="min-w-0">
              <h3 className="break-words font-semibold leading-tight">{p.nomeCompleto}</h3>
              <p className="text-xs text-muted-foreground">{p.titulo}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {mostrarSync && (
            <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-900/40 dark:bg-brand-900/10">
              <p className="mb-2 text-sm text-muted-foreground">
                {p.sincronizadoEm
                  ? 'Os dados desta inscrição já foram subidos para o cadastro do filiado. Consulte o que foi atualizado.'
                  : 'Existe um cadastro de filiado correspondente. Você pode subir os dados desta inscrição como atualização.'}
              </p>
              <BotaoSync tipo="inscricao" id={p.id} filiadoId={p.filiadoId} filiadoCandidatos={p.filiadoCandidatos} sincronizadoEm={p.sincronizadoEm} onOpen={onSincronizar} />
            </div>
          )}

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InfoCampo rotulo="CPF" valor={mascaraCpf(p.cpf)} />
            <InfoCampo rotulo="COREN" mono valor={p.coren ?? '—'} />
            <InfoCampo rotulo="Formação" valor={FORMACAO_LABEL[p.formacao]} />
            <InfoCampo rotulo="Telefone" valor={p.telefone} />
            <InfoCampo rotulo="E-mail" valor={p.email ?? '—'} />
            <InfoCampo rotulo="Cidade / Estado" valor={cidadeEstado(p.cidade, p.estado)} />
            <div className="sm:col-span-2">
              <InfoCampo rotulo="Locais de trabalho" valor={locais} />
            </div>
            {inscritoEm && <InfoCampo rotulo="Inscrito em" valor={inscritoEm} />}
          </dl>
          <RespostasDoFormulario respostas={p.respostas} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Menu de exportação: CSV + Relatório Completo (PDF) + Relatório por Lote (PDF)
// ---------------------------------------------------------------------------

function ExportarMenu({ temporadaId, campanha, lotes, temporada }: { temporadaId: string; campanha: string; lotes: LotePainel[]; temporada: TemporadaResumo }) {
  const [aberto, setAberto] = useState(false);
  const [picker, setPicker] = useState(false);
  const [gerando, setGerando] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  async function comGerando(fn: () => Promise<void>) {
    setGerando(true);
    try { await fn(); } catch { toast.error('Não foi possível gerar o documento.'); } finally { setGerando(false); }
  }

  const itemCls = 'flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm hover:bg-muted';

  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" onClick={() => setAberto((v) => !v)} disabled={gerando}>
        {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        Exportar <ChevronDown className="h-4 w-4" />
      </Button>

      {aberto && (
        <div className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-lg border bg-card py-1 shadow-lg">
          <button
            className={itemCls}
            onClick={() => {
              setAberto(false);
              baixarArquivo(`/colonia/admin/relatorio.csv?temporadaId=${temporadaId}`, `colonia-${campanha}.csv`)
                .catch(() => toast.error('Falha ao exportar CSV.'));
            }}
          >
            <Table2 className="h-4 w-4 text-muted-foreground" /> Exportar CSV (Dados Brutos)
          </button>
          <button
            className={itemCls}
            onClick={() => { setAberto(false); comGerando(() => gerarRelatorioCompletoPdf(campanha, lotes, temporada)); }}
          >
            <FileText className="h-4 w-4 text-brand-700 dark:text-brand-400" /> Baixar Relatório Completo (PDF)
          </button>
          <button
            className={itemCls}
            onClick={() => { setAberto(false); setPicker(true); }}
          >
            <FileDown className="h-4 w-4 text-brand-700 dark:text-brand-400" /> Baixar Relatório por Lote (PDF)
          </button>
        </div>
      )}

      {/* Seletor de lote para o relatório de conferência */}
      {picker && (
        <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-center justify-center bg-black/50 p-4" onClick={() => setPicker(false)}>
          <div className="w-full max-w-sm animate-dialogo-entrar rounded-xl bg-card p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-bold">Relatório por Lote</h3>
              <Button variant="ghost" size="icon" onClick={() => setPicker(false)}><X className="h-4 w-4" /></Button>
            </div>
            <p className="mb-3 text-sm text-muted-foreground">Escolha o lote para imprimir a lista de conferência do check-in.</p>
            <div className="space-y-2">
              {lotes.map((l) => (
                <button
                  key={l.lote.id}
                  className="flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm transition-colors hover:border-brand-600 hover:bg-muted"
                  onClick={() => { setPicker(false); comGerando(() => gerarRelatorioLotePdf(campanha, l, temporada)); }}
                >
                  <span className="font-medium">Lote {l.lote.numero}</span>
                  <span className="text-xs text-muted-foreground">{l.ocupacao.length} hóspede(s)</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detalhes do hóspede + emissão do comprovante (mesmo PDF do fluxo público)
// ---------------------------------------------------------------------------

function DetalheModal({ ocupante: o, lote, campanha, temporada, onSincronizar, onClose }: {
  ocupante: Ocupante;
  lote: LotePainel['lote'];
  campanha: string;
  temporada: TemporadaResumo;
  onSincronizar: (arg: SyncArg) => void;
  onClose: () => void;
}) {
  const [gerando, setGerando] = useState(false);
  const acesso = useAcessoAoCadastro();
  const d = acomodacaoDoOcupante(o, temporada);
  const Icone = iconeDoTipo(d.tipo);
  const prazo = prazoCancelamento24h(o.createdAt);

  async function baixarComprovante() {
    setGerando(true);
    try {
      // O MESMO comprovante que o filiado baixou (24/12/2026): com o prazo de
      // cancelamento, as respostas e o "Bom saber" da temporada.
      const info: ComprovanteInfo = {
        protocolo: o.reservaId,
        tipo: 'RESERVA',
        campanha,
        nome: o.nomeCompleto,
        cpf: o.cpf,
        loteNumero: lote.numero,
        dataInicio: lote.dataInicio,
        dataFim: lote.dataFim,
        acomodacao: d,
        local: temporada.local
          ? { nome: temporada.local.nome, cidade: temporada.local.cidade, mapaUrl: temporada.local.mapaUrl }
          : null,
        criadoEm: o.createdAt,
        respostas: o.respostas ?? [],
        avisos: temporada.avisos ?? [],
      };
      await gerarComprovantePdf(info);
    } catch {
      toast.error('Não foi possível gerar o comprovante.');
    } finally {
      setGerando(false);
    }
  }

  const Campo = ({ rotulo, valor, Icon }: { rotulo: string; valor: React.ReactNode; Icon?: any }) => (
    <div className="min-w-0">
      <p className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground">
        {Icon && <Icon className="h-3 w-3" />} {rotulo}
      </p>
      <p className="break-words text-sm font-medium">{valor || '—'}</p>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-lg animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-muted p-2">
              <Icone className="h-6 w-6 text-brand-600 dark:text-brand-400" />
            </div>
            <div className="min-w-0">
              <h3 className="break-words font-semibold leading-tight">{o.nomeCompleto}</h3>
              <p className="text-xs text-muted-foreground">Lote {lote.numero} · {d.nome}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
            <p><span className="text-muted-foreground">Check-in:</span> <strong>{formatarDataHoraLote(lote.dataInicio)}</strong></p>
            <p><span className="text-muted-foreground">Check-out:</span> <strong>{formatarDataHoraLote(lote.dataFim)}</strong></p>
            {(d.comodidades.length > 0 || d.camas || d.capacidade || d.detalhe) && (
              <div className="space-y-1.5 border-t pt-2">
                <ChipsDeComodidades comodidades={d.comodidades} pequeno />
                <LinhaDasCamas d={d} />
                {d.detalhe && <p className="text-xs italic">{d.detalhe}</p>}
              </div>
            )}
          </div>

          {/* Prazo de cancelamento (Termo de No-Show) */}
          <div className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
            prazo.expirado
              ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300'
              : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-200'}`}>
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {prazo.expirado
                ? <><strong>Prazo de cancelamento expirado</strong> (era até {prazo.texto}). Aplicam-se as penalidades do Termo de No-Show.</>
                : <>Prazo para cancelamento sem penalidade: <strong>até {prazo.texto}</strong> (24h após a reserva).</>}
            </span>
          </div>

          {o.filiadoId && (o.sincronizadoEm ? acesso.consultar : acesso.atualizar) && (
            <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-900/40 dark:bg-brand-900/10">
              <p className="mb-2 text-sm text-muted-foreground">
                {o.sincronizadoEm
                  ? 'Os dados desta reserva já foram subidos para o cadastro do filiado. Consulte o que foi atualizado.'
                  : 'Existe um cadastro de filiado com este CPF. Você pode subir os dados desta reserva como atualização de informações.'}
              </p>
              <BotaoSync tipo="reserva" id={o.reservaId} filiadoId={o.filiadoId} filiadoCandidatos={o.filiadoCandidatos} sincronizadoEm={o.sincronizadoEm} onOpen={onSincronizar} />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo rotulo="CPF" valor={mascaraCpf(o.cpf)} />
            <Campo rotulo="COREN" valor={o.coren} />
            <Campo rotulo="Formação" valor={FORMACAO_LABEL[o.formacao]} />
            <Campo rotulo="Telefone" valor={o.telefone} Icon={Phone} />
            <Campo rotulo="E-mail" valor={o.email} Icon={Mail} />
            <Campo rotulo="Cidade / Estado" valor={cidadeEstado(o.cidade, o.estado)} Icon={MapPin} />
            <Campo rotulo="Local de trabalho 1" valor={o.localTrabalho1} />
            <Campo rotulo="Local de trabalho 2" valor={o.localTrabalho2} />
          </div>

          <RespostasDoFormulario respostas={o.respostas} />

          <div>
            <Badge className={
              o.alocacaoManual ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'
                : o.origem === 'SORTEIO' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                : 'bg-muted text-muted-foreground'}>
              Origem: {o.alocacaoManual ? 'Alocação manual' : o.origem === 'SORTEIO' ? 'Sorteio' : 'Reserva direta'}
            </Badge>
          </div>
        </div>

        <div className="border-t p-4">
          <Button className="w-full" onClick={baixarComprovante} disabled={gerando}>
            {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
            Baixar Comprovante de Reserva (PDF)
          </Button>
        </div>
      </div>
    </div>
  );
}

/** "Teresina / PI"; o que a temporada não pediu fica de fora ('' gravado) — e nada, "—". */
function cidadeEstado(cidade: string | null | undefined, estado: string | null | undefined): string {
  return [cidade, estado].filter((x) => x && x.trim()).join(' / ') || '—';
}

/** As respostas às perguntas da temporada, com o texto da pergunta do dia em que foram dadas. */
function RespostasDoFormulario({ respostas }: { respostas?: { id: string; pergunta: string; resposta: string }[] }) {
  if (!respostas?.length) return null;
  return (
    <section className="rounded-lg border p-3">
      <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Respostas do formulário</h4>
      <dl className="space-y-2 text-sm">
        {respostas.map((r) => (
          <div key={r.id}>
            <dt className="text-xs text-muted-foreground">{r.pergunta}</dt>
            <dd className="whitespace-pre-line break-words font-medium">{r.resposta}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Resumo da temporada: onde, quando e quais acomodações (23/12/2026)
// ---------------------------------------------------------------------------

function ResumoDaTemporada({ temporada, lotes, pode }: { temporada: TemporadaResumo; lotes: LotePainel[]; pode: boolean }) {
  const inicio = lotes.length ? lotes.reduce((a, b) => (a.lote.dataInicio <= b.lote.dataInicio ? a : b)).lote.dataInicio : null;
  const fim = lotes.length ? lotes.reduce((a, b) => (a.lote.dataFim >= b.lote.dataFim ? a : b)).lote.dataFim : null;
  // A lista de acomodações é a mesma em todos os lotes: a de um lote de
  // sempre basta (no lote só de sorteio todas aparecem como de sorteio).
  const deSorteio = lotes.filter((l) => l.lote.sorteio).length;
  const unidades = ((lotes.find((l) => !l.lote.sorteio) ?? lotes[0])?.quartos ?? []).map((q) =>
    unidadeDaConfiguracao(q, { unidadeNome: temporada.unidadeNome, estruturaUnidade: temporada.estrutura }));
  const local = temporada.local;
  const onde = [local?.nome, local?.cidade].filter(Boolean).join(' · ');

  const Linha = ({ Icon, rotulo, children }: { Icon: any; rotulo: string; children: React.ReactNode }) => (
    <div className="flex min-w-0 items-start gap-3">
      <div className="mt-0.5 rounded-lg bg-muted p-1.5"><Icon className="h-4 w-4 text-brand-700 dark:text-brand-400" /></div>
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{rotulo}</p>
        <div className="break-words text-sm font-medium">{children}</div>
      </div>
    </div>
  );

  return (
    <Card>
      <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-3">
        <Linha Icon={MapPin} rotulo="Onde">
          {onde || <span className="text-muted-foreground">Lugar não informado</span>}
        </Linha>
        <Linha Icon={CalendarRange} rotulo="Quando">
          {inicio && fim
            ? (
              <>
                {intervaloDaTemporada(inicio, fim)}{' '}
                <span className="font-normal text-muted-foreground">
                  · {lotes.length} {lotes.length === 1 ? 'lote' : 'lotes'}
                  {deSorteio > 0 && <span className="text-amber-700 dark:text-amber-400"> ({deSorteio === lotes.length ? 'todos' : deSorteio} por sorteio)</span>}
                </span>
              </>
            )
            : <span className="text-muted-foreground">Sem lotes</span>}
        </Linha>
        <Linha Icon={BedDouble} rotulo="Acomodações">
          {unidades.length ? resumoDasUnidades(unidades) : <span className="text-muted-foreground">Nenhuma ainda</span>}
        </Linha>
        {pode && (!onde || !lotes.length || !unidades.length) && (
          <p className="text-xs text-muted-foreground md:col-span-3">
            Falta configurar o que está em cinza.{' '}
            <Link href={`/colonia-admin/${temporada.id}/configurar`} className="font-semibold text-brand-800 underline dark:text-brand-400">Configurar agora</Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Agenda do sorteio público: data/hora anunciada aos inscritos (área pública)
// ---------------------------------------------------------------------------

function SorteioAgendaCard({ temporada, pode, onSalvar }: { temporada: TemporadaResumo; pode: boolean; onSalvar: () => void }) {
  const [valor, setValor] = useState(() => paraInputLocal(temporada.dataSorteio));

  const salvar = useMutation({
    mutationFn: (iso: string | null) => definirDataSorteio(temporada.id, iso),
    onSuccess: () => { toast.success('Data do sorteio atualizada.'); onSalvar(); },
    onError: () => toast.error('Não foi possível salvar a data do sorteio.'),
  });

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="rounded-xl bg-amber-100 p-2 dark:bg-amber-950/40">
            <CalendarClock className="h-6 w-6 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold">Sorteio público</p>
            <p className="text-xs text-muted-foreground">
              {temporada.dataSorteio
                ? `Agendado para ${new Date(temporada.dataSorteio).toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short' })}`
                : pode ? 'Sem data definida — anuncie a data do sorteio ao vivo na área pública' : 'Sem data definida'}
            </p>
          </div>
        </div>
        {pode && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <input
              type="datetime-local"
              aria-label="Data e hora do sorteio"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              className="h-12 w-full rounded-md border border-input bg-background px-3 text-base sm:w-auto md:h-10 md:text-sm"
            />
            <Button size="sm" className="flex-1 sm:flex-none" disabled={salvar.isPending}
              onClick={() => salvar.mutate(valor ? new Date(valor).toISOString() : null)}>
              {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar
            </Button>
            {temporada.dataSorteio && (
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={salvar.isPending}
                onClick={() => { setValor(''); salvar.mutate(null); }}>
                Limpar
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Converte ISO → valor de <input type="datetime-local"> (horário local). */
function paraInputLocal(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

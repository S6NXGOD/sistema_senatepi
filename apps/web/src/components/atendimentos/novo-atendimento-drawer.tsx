'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  X, Search, Loader2, User, Send, FolderInput, AlertTriangle, ArrowRight,
  Building2, Phone, Mail, Globe, Inbox, CheckCircle2, CalendarClock, MapPin, Video,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { buscarFiliados, FiliadoBusca } from '@/lib/colonia';
import {
  avisoDeNomeRepetido, comoDistinguir, nomeComparavel, nomesRepetidos,
} from '@/lib/distinguir-filiado';
import {
  criarAtendimento, registrarDesfecho, concluirAtendimento, mensagemDaFalha,
  CanalAtendimento, CANAIS, CANAL_LABEL, DESTINOS_DO_NOVO, efeitoDoDestino, rotuloDoRegistrar,
  ASSUNTO_OUTRO_MAX, erroDoAssunto, limparAssuntoOutro,
  MODALIDADES_ATENDIMENTO, MODALIDADE_ATENDIMENTO_LABEL, contatoDoAtendimentoRemoto, modalidadePeloCanal,
  type DestinoDoNovo, type ModalidadeAtendimento,
} from '@/lib/atendimentos';
import { ASSUNTO_LABEL, ASSUNTOS } from '@/lib/relatorios';
import { AvisoCadastroIncompleto } from '@/components/filiados/aviso-cadastro-incompleto';
import { PuxarDocumentosModal } from '@/components/anexos/puxar-documentos-modal';
import { RegistrarDesfechoModal, type AtendimentoParaDesfecho } from '@/components/atendimentos/registrar-desfecho-modal';
import { WhatsAppIcon } from '@/components/whatsapp-icon';
import { listarAcervo } from '@/lib/anexos';
import { V } from '@/lib/vocabulario';
import { cn } from '@/lib/utils';

const inputCls = 'h-12 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm';

/** O ícone de cada canal — reconhecer o botão sem ler a palavra. */
const ICONE_DO_CANAL: Record<CanalAtendimento, (p: { className?: string }) => JSX.Element> = {
  PRESENCIAL: (p) => <Building2 {...p} aria-hidden="true" />,
  WHATSAPP: (p) => <WhatsAppIcon {...p} />,
  TELEFONE: (p) => <Phone {...p} aria-hidden="true" />,
  EMAIL: (p) => <Mail {...p} aria-hidden="true" />,
  SITE: (p) => <Globe {...p} aria-hidden="true" />,
};

const ICONE_DA_MODALIDADE: Record<ModalidadeAtendimento, typeof Inbox> = {
  PRESENCIAL: MapPin,
  REMOTA: Video,
};

const ICONE_DO_DESTINO: Record<DestinoDoNovo, typeof Inbox> = {
  FILA: Inbox,
  RESOLVIDO: CheckCircle2,
  CONSULTA: CalendarClock,
};

/**
 * NOVO ATENDIMENTO — quem veio, por onde, o que trouxe, e o que acontece agora.
 *
 * ATÉ 28/11/2026 O REGISTRO SÓ PUNHA A DEMANDA NA FILA. Resolver no balcão ou
 * marcar a consulta exigia, depois de registrar, achar a linha, abrir o menu e
 * passar pelo "Registrar desfecho" — três telas para o caso mais comum do
 * balcão, que é a pessoa sair de lá com a consulta marcada.
 *
 * Agora a escolha "E agora?" fica aqui, com três saídas:
 *
 *  · FICA NA FILA ...... o de sempre, e o padrão (a opção mais leve);
 *  · RESOLVIDO AQUI .... registra, dá o desfecho e conclui, nas rotas de sempre;
 *  · MARCAR CONSULTA ... registra e abre, em seguida, a MESMA tela de encaminhar
 *                         da lista — escala do dia, modalidade, link, choque de
 *                         agenda e confirmação com WhatsApp. Nada foi duplicado.
 *
 * ENCADEAR, E NÃO JUNTAR NUM FORMULÁRIO SÓ — e por quê. O encaminhamento tem
 * regra de sobra (plantão do dia, link conferido, processo, choque de horário) e
 * já é testado. Copiá-lo para cá criaria uma segunda implementação, livre para
 * divergir. E no celular dois passos curtos rolam menos que um comprido.
 *
 * O custo honesto: o atendimento nasce ANTES de a consulta ser marcada. Se a
 * pessoa desiste no segundo passo, ele fica na fila da triagem — que é
 * exatamente onde deveria estar, e a tela diz isso no botão ("Deixar na fila").
 */
export function NovoAtendimentoDrawer({
  open, onClose, onCriado, filiadoPre,
}: {
  open: boolean;
  onClose: () => void;
  onCriado: () => void;
  filiadoPre?: { id: string; nomeCompleto: string } | null;
}) {
  const [filiadoId, setFiliadoId] = useState('');
  const [filiadoNome, setFiliadoNome] = useState('');
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState<FiliadoBusca[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [canal, setCanal] = useState<CanalAtendimento>('PRESENCIAL');
  /**
   * PRESENCIAL OU REMOTO (28/11/2026) — não é o canal: quem escreveu pelo
   * WhatsApp pode vir à sede. A tela SUGERE pelo canal (`modalidadePeloCanal`)
   * e para de seguir o canal no primeiro toque aqui: a escolha de alguém nunca
   * é desfeita por outra escolha.
   */
  const [modalidade, setModalidade] = useState<ModalidadeAtendimento>('PRESENCIAL');
  const [modalidadeTocada, setModalidadeTocada] = useState(false);
  /**
   * SOBRE O QUE É — e por que fica em branco por padrão.
   *
   * O relatório precisa disto para responder "as pessoas vêm mais por nível ou
   * por salário?". Mas obrigar a classificar com o filiado esperando no balcão
   * produz o primeiro item da lista em toda ficha, e campo preenchido no
   * automático mente pior que campo vazio. Fica opcional, e o relatório conta
   * os não informados à parte.
   */
  const [assunto, setAssunto] = useState('');
  /** "Qual assunto?" — só aparece (e só é obrigatório) quando se escolhe Outro. */
  const [assuntoOutro, setAssuntoOutro] = useState('');
  const [descricao, setDescricao] = useState('');
  const [urgente, setUrgente] = useState(false);
  const [urgenteMotivo, setUrgenteMotivo] = useState('');
  const [destino, setDestino] = useState<DestinoDoNovo>('FILA');
  /** "Resolvido aqui": o que foi dito ou feito no balcão. */
  const [resolucao, setResolucao] = useState('');
  /** Depois de registrar: a tela de marcar a consulta, ou a de puxar documentos. */
  const [etapa, setEtapa] = useState<
    | { tipo: 'FORMULARIO' }
    | { tipo: 'CONSULTA'; atendimento: AtendimentoParaDesfecho }
    | { tipo: 'ACERVO'; atendimentoId: string }
  >({ tipo: 'FORMULARIO' });
  /** A consulta foi marcada no segundo passo? Decide o que se diz ao sair dele. */
  const [consultaMarcada, setConsultaMarcada] = useState(false);

  useEffect(() => {
    if (open) {
      setFiliadoId(filiadoPre?.id ?? '');
      setFiliadoNome(filiadoPre?.nomeCompleto ?? '');
      setBusca(''); setResultados([]);
      setCanal('PRESENCIAL'); setDescricao(''); setAssunto(''); setAssuntoOutro('');
      setModalidade(modalidadePeloCanal('PRESENCIAL')); setModalidadeTocada(false);
      /*
        A URGÊNCIA TAMBÉM ZERA (28/11/2026). O componente fica montado na página
        entre um registro e outro, e só os outros campos voltavam ao padrão: o
        atendimento seguinte nascia "urgente", com o motivo do anterior, se
        ninguém reparasse na chave ligada.
      */
      setUrgente(false); setUrgenteMotivo('');
      setDestino('FILA'); setResolucao('');
      setEtapa({ tipo: 'FORMULARIO' }); setConsultaMarcada(false);
    }
  }, [open, filiadoPre]);

  /**
   * Acervo do filiado — quantos documentos ele já entregou. Consultado assim que
   * o filiado é escolhido para que a triagem SAIBA, antes de pedir arquivo, que
   * há o que reaproveitar.
   */
  const { data: acervo = [] } = useQuery({
    queryKey: ['acervo', filiadoId, {}],
    queryFn: () => listarAcervo(filiadoId),
    enabled: open && !!filiadoId,
  });

  /**
   * A FICHA DO FILIADO, assim que ele é escolhido — para o aviso de cadastro
   * furado aparecer ANTES de o atendimento ser registrado (21/09/2026). Serve
   * também ao segundo passo: os telefones dizem por onde o advogado vai ligar.
   */
  const { data: fichaDoFiliado } = useQuery({
    queryKey: ['filiado', filiadoId],
    queryFn: async () => (await api.get(`/filiados/${filiadoId}`)).data,
    enabled: open && !!filiadoId,
    staleTime: 60_000,
  });

  useEffect(() => {
    const termo = busca.trim();
    if (termo.length < 2) { setResultados([]); return; }
    setBuscando(true);
    const t = setTimeout(async () => {
      try { setResultados(await buscarFiliados(termo)); } catch { setResultados([]); } finally { setBuscando(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  /** Depois de registrar: puxar documentos, se houver o que puxar; senão, acabou. */
  function terminar(atendimentoId: string) {
    if (acervo.length > 0) setEtapa({ tipo: 'ACERVO', atendimentoId });
    else onClose();
  }

  const criar = useMutation({
    mutationFn: async () => {
      const novo = await criarAtendimento({
        filiadoId,
        canal,
        modalidade,
        ...(assunto ? { assunto } : {}),
        // O texto só vai com Outro: um Outro trocado por Remuneração não leva
        // "aposentadoria" junto (a API também grava nulo nos demais).
        ...(assunto === 'OUTRO' ? { assuntoOutro: limparAssuntoOutro(assuntoOutro) } : {}),
        descricao: descricao.trim(),
        urgente,
        urgenteMotivo: urgente ? urgenteMotivo.trim() || undefined : undefined,
      });
      /*
        RESOLVIDO AQUI = as duas rotas de sempre, em sequência: o desfecho e a
        conclusão. Se a segunda parte falhar, o registro NÃO se perde — ele
        fica na fila, e a tela diz exatamente isso em vez de um erro genérico.
      */
      if (destino === 'RESOLVIDO') {
        try {
          await registrarDesfecho(novo.id, { resultado: 'RESOLVIDO_ATO', desfechoObs: resolucao.trim() || undefined });
          await concluirAtendimento(novo.id, {});
        } catch (e) {
          return { novo, falhaAoConcluir: mensagemDaFalha(e, 'Não foi possível concluir agora.') };
        }
      }
      return { novo, falhaAoConcluir: null as string | null };
    },
    onSuccess: ({ novo, falhaAoConcluir }) => {
      onCriado();
      if (destino === 'CONSULTA' && novo?.id) {
        setEtapa({
          tipo: 'CONSULTA',
          atendimento: {
            id: novo.id,
            numero: novo.numero,
            descricao: novo.descricao ?? descricao.trim(),
            assunto: novo.assunto ?? null,
            assuntoOutro: novo.assuntoOutro ?? null,
            filiado: { id: filiadoId, nomeCompleto: filiadoNome },
            // A consulta nasce com a forma escolhida aqui (remoto abre em telefone).
            modalidade: novo.modalidade ?? modalidade,
            recemRegistrado: true,
            telefones: fichaDoFiliado
              ? { telefonePrincipal: fichaDoFiliado.telefonePrincipal, telefoneSecundario: fichaDoFiliado.telefoneSecundario }
              : null,
          },
        });
        return;
      }
      if (falhaAoConcluir) {
        toast.error(`O atendimento foi registrado, mas não deu para concluir: ${falhaAoConcluir} Ele ficou na fila da triagem.`);
        onClose();
        return;
      }
      if (destino === 'RESOLVIDO') {
        toast.success('Atendimento registrado e concluído.');
        onClose();
        return;
      }
      toast.success('Atendimento registrado. Está na fila da triagem.');
      // Se o filiado já entregou documentos antes, o passo seguinte é escolher
      // quais valem para esta demanda — em vez de pedir upload do que já existe.
      if (novo?.id) terminar(novo.id);
      else onClose();
    },
    onError: (e: any) => {
      // O ValidationPipe devolve a lista de mensagens; a primeira já diz o que falta.
      const m = e?.response?.data?.message;
      toast.error(Array.isArray(m) ? m[0] : m ?? 'Não foi possível registrar o atendimento.');
    },
  });

  function registrar() {
    if (!filiadoId) return toast.error(`Selecione o ${V.filiado}.`);
    const erroAssunto = erroDoAssunto(assunto, assuntoOutro);
    if (erroAssunto) return toast.error(erroAssunto);
    if (descricao.trim().length < 3) return toast.error('Descreva a demanda.');
    // A API recusa urgência sem motivo; barrar aqui devolve o foco ao campo
    // certo, em vez de um toast genérico vindo do servidor.
    if (urgente && !urgenteMotivo.trim()) {
      return toast.error('Diga por que é urgente — sem motivo, a marca não pode ser revista depois.');
    }
    criar.mutate();
  }

  if (!open) return null;

  // Atendimento já registrado: o formulário sai de cena e entra a escolha dos
  // documentos do acervo. Fechar aqui encerra o fluxo (puxar é opcional).
  if (etapa.tipo === 'ACERVO') {
    return (
      <PuxarDocumentosModal
        open
        onClose={() => { setEtapa({ tipo: 'FORMULARIO' }); onClose(); }}
        filiadoId={filiadoId}
        alvo={{ atendimentoId: etapa.atendimentoId }}
        chaveCache={['anexos', etapa.atendimentoId]}
      />
    );
  }

  // Segundo passo do "Marcar consulta": a mesma tela de encaminhar da lista.
  if (etapa.tipo === 'CONSULTA') {
    const at = etapa.atendimento;
    return (
      <RegistrarDesfechoModal
        open
        atendimento={at}
        onRegistrado={() => { setConsultaMarcada(true); onCriado(); }}
        onClose={() => {
          if (!consultaMarcada) {
            toast.info('O atendimento ficou na fila da triagem. A consulta pode ser marcada depois, pela lista.');
          }
          terminar(at.id);
        }}
      />
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex animate-overlay-entrar items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={criar.isPending ? undefined : onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="novo-atendimento-titulo"
          className="flex max-h-[92vh] w-full max-w-md animate-dialogo-entrar flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 border-b py-4 pl-5 pr-2">
            <div className="min-w-0">
              <h3 id="novo-atendimento-titulo" className="text-lg font-bold">Novo Atendimento</h3>
              <p className="text-sm text-muted-foreground">Quem veio, por onde e o que precisa</p>
            </div>
            <button
              type="button"
              onClick={criar.isPending ? undefined : onClose}
              aria-label="Fechar"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {/* Filiado */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">{V.Filiado} *</label>
              {filiadoId ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-md border border-input bg-muted/40 px-3 py-2.5">
                    <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                      <User className="h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" />
                      <span className="truncate">{filiadoNome}</span>
                    </span>
                    {!filiadoPre && (
                      <button type="button" onClick={() => { setFiliadoId(''); setFiliadoNome(''); }} className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground" aria-label={`Trocar ${V.filiado}`}><X className="h-4 w-4" /></button>
                    )}
                  </div>
                  {/*
                    O CADASTRO FURADO É COBRADO AQUI, com o filiado do outro
                    lado da linha. Ver `AvisoCadastroIncompleto`: some quando
                    não falta nada, e traz as duas saídas reais (22/09/2026).
                  */}
                  <AvisoCadastroIncompleto
                    filiado={fichaDoFiliado}
                    filiadoId={filiadoId}
                    nome={filiadoNome}
                  />
                  {acervo.length > 0 && (
                    <p className="flex items-start gap-1.5 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800 dark:bg-brand-900/20 dark:text-brand-300">
                      <FolderInput className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Este filiado já tem <strong>{acervo.length} documento(s)</strong> no sistema.
                        Ao registrar, você poderá puxá-los para este atendimento — sem pedir o
                        arquivo de novo.
                      </span>
                    </p>
                  )}
                </div>
              ) : (
                <div className="relative">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input className="pl-9" placeholder={`Selecionar ${V.filiado} (nome ou CPF)…`} value={busca} onChange={(e) => setBusca(e.target.value)} />
                    {buscando && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
                  </div>
                  {/*
                    DUAS FICHAS COM O MESMO NOME PRECISAM PARECER DIFERENTES —
                    22/09/2026. `comoDistinguir` mostra o dado mais forte que a
                    ficha tem, e acrescenta a matrícula SÓ quando o nome se repete
                    na lista. Ver o porquê de não ser "duplicata" em
                    `distinguir-filiado`.
                  */}
                  {resultados.length > 0 && (() => {
                    const repetidos = nomesRepetidos(resultados);
                    const aviso = avisoDeNomeRepetido(resultados);
                    return (
                      <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border border-input bg-card shadow-lg">
                        {aviso && (
                          <p className="flex items-start gap-1.5 border-b bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {aviso}
                          </p>
                        )}
                        <ul className="max-h-56 overflow-auto">
                          {resultados.map((f) => {
                            const apoio = comoDistinguir(f, repetidos.has(nomeComparavel(f.nome)));
                            return (
                              <li key={f.id}>
                                <button type="button" onClick={() => { setFiliadoId(f.id); setFiliadoNome(f.nome); setBusca(''); setResultados([]); }} className="flex min-h-11 w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted">
                                  <span className="font-medium">{f.nome}</span>
                                  {apoio && <span className="text-xs text-muted-foreground">{apoio}</span>}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/*
              POR ONDE CHEGOU — botões de um toque, e não um select (28/11/2026).
              São cinco opções fixas: à vista, um toque escolhe; no select, eram
              dois toques e uma roda de opções no celular para trocar o padrão.
            */}
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">Por onde chegou *</legend>
              <div className="flex flex-wrap gap-2">
                {CANAIS.map((c) => {
                  const Icone = ICONE_DO_CANAL[c];
                  const sel = canal === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => {
                        setCanal(c);
                        if (!modalidadeTocada) setModalidade(modalidadePeloCanal(c));
                      }}
                      className={cn(
                        'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors md:min-h-9',
                        sel
                          ? 'border-brand-700 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-700 dark:border-brand-400 dark:bg-brand-900/20 dark:text-brand-200 dark:ring-brand-400'
                          : 'border-input text-foreground/80 hover:bg-muted',
                      )}
                    >
                      <Icone className="h-4 w-4 shrink-0" />
                      {CANAL_LABEL[c]}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/*
              PRESENCIAL OU REMOTO — ao lado do canal porque é ali que a pergunta
              aparece, mas não é a mesma: o canal é por onde a demanda CHEGOU, e
              isto é como a pessoa vai SER atendida. Dois botões, sempre com um
              escolhido: a lista e a agenda nunca ficam sem a resposta.
            */}
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">Presencial ou remoto? *</legend>
              <div className="grid grid-cols-2 gap-2">
                {MODALIDADES_ATENDIMENTO.map((m) => {
                  const Icone = ICONE_DA_MODALIDADE[m];
                  const sel = modalidade === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => { setModalidade(m); setModalidadeTocada(true); }}
                      className={cn(
                        'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm transition-colors md:min-h-9',
                        sel
                          ? 'border-brand-700 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-700 dark:border-brand-400 dark:bg-brand-900/20 dark:text-brand-200 dark:ring-brand-400'
                          : 'border-input text-foreground/80 hover:bg-muted',
                      )}
                    >
                      <Icone className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {MODALIDADE_ATENDIMENTO_LABEL[m]}
                    </button>
                  );
                })}
              </div>
              {(() => {
                // Remoto: por onde a triagem vai falar com a pessoa — o número da ficha.
                const contato = modalidade === 'REMOTA' ? contatoDoAtendimentoRemoto(fichaDoFiliado) : null;
                if (!contato) return null;
                return (
                  <p
                    className={cn(
                      'flex items-start gap-1.5 text-xs',
                      contato.falta ? 'text-amber-800 dark:text-amber-300' : 'text-muted-foreground',
                    )}
                    aria-live="polite"
                  >
                    {contato.falta
                      ? <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      : <Phone className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    {contato.texto}
                  </p>
                );
              })()}
            </fieldset>

            {/* Assunto — o que o relatório soma. Ver o comentário do estado. */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="novo-atendimento-assunto">
                Assunto <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <select
                id="novo-atendimento-assunto"
                className={inputCls}
                value={assunto}
                onChange={(e) => setAssunto(e.target.value)}
              >
                {/* O "depois" existe: a gaveta e o desfecho classificam. */}
                <option value="">Classificar depois</option>
                {ASSUNTOS.map((a) => (
                  <option key={a} value={a}>{ASSUNTO_LABEL[a]}</option>
                ))}
              </select>
              {assunto === 'OUTRO' && (
                <div className="space-y-1">
                  <label className="text-sm font-medium" htmlFor="novo-atendimento-assunto-outro">
                    Qual assunto? *
                  </label>
                  <Input
                    id="novo-atendimento-assunto-outro"
                    autoFocus
                    maxLength={ASSUNTO_OUTRO_MAX}
                    value={assuntoOutro}
                    onChange={(e) => setAssuntoOutro(e.target.value)}
                    placeholder="Ex.: aposentadoria, plano de saúde"
                  />
                  <p className="text-xs text-muted-foreground">
                    Em poucas palavras. Os detalhes vão na demanda logo abaixo.
                  </p>
                </div>
              )}
            </div>

            {/* Demanda */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="novo-atendimento-demanda">Demanda *</label>
              <textarea
                id="novo-atendimento-demanda"
                className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm"
                placeholder="O que a pessoa trouxe ou precisa…"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>

            {/*
              URGENTE NA TRIAGEM — é no balcão que se descobre que o caso tem
              prazo curto. O que é marcado aqui É HERDADO pela atividade da
              agenda e pelo caso que nascerem desta demanda. O motivo é
              obrigatório: urgência sem justificativa não se revisa, e em poucos
              meses metade da fila está urgente — que é o mesmo que nada estar.
            */}
            <div className={cn('rounded-lg border transition-colors', urgente && 'border-red-300 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/20')}>
              <button
                type="button"
                onClick={() => setUrgente((v) => !v)}
                aria-pressed={urgente}
                className="flex min-h-11 w-full items-center justify-between p-3 text-left transition-colors hover:bg-muted/40"
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <AlertTriangle className={cn('h-4 w-4', urgente ? 'text-red-600' : 'text-muted-foreground')} />
                  Marcar como urgente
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
                    placeholder="Ex.: prazo fatal na sexta; risco de demissão"
                  />
                  <p className="text-[11px] text-red-800/80 dark:text-red-400/80">
                    Segue junto para a agenda e para o processo que nascerem daqui.
                  </p>
                </div>
              )}
            </div>

            {/*
              E AGORA? — a decisão que antes exigia achar a linha e abrir outro
              modal. A frase embaixo diz o efeito ANTES do clique: o botão do
              rodapé muda de nome junto, para nunca prometer uma coisa e fazer
              outra.
            */}
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-sm font-medium">E agora?</legend>
              <div className="grid grid-cols-3 gap-2">
                {DESTINOS_DO_NOVO.map(({ valor, rotulo }) => {
                  const Icone = ICONE_DO_DESTINO[valor];
                  const sel = destino === valor;
                  return (
                    <button
                      key={valor}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => setDestino(valor)}
                      className={cn(
                        'flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-center text-[13px] leading-tight transition-colors',
                        sel
                          ? 'border-brand-700 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-700 dark:border-brand-400 dark:bg-brand-900/20 dark:text-brand-200 dark:ring-brand-400'
                          : 'border-input text-foreground/80 hover:bg-muted',
                      )}
                    >
                      <Icone className={cn('h-4 w-4 shrink-0', sel ? 'text-brand-700 dark:text-brand-300' : 'text-muted-foreground')} aria-hidden="true" />
                      {rotulo}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground" aria-live="polite">{efeitoDoDestino(destino)}</p>
              {destino === 'RESOLVIDO' && (
                <div className="space-y-1.5 pt-1">
                  <label className="text-sm font-medium" htmlFor="novo-atendimento-resolucao">
                    O que foi resolvido? <span className="font-normal text-muted-foreground">(opcional)</span>
                  </label>
                  <textarea
                    id="novo-atendimento-resolucao"
                    className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm"
                    placeholder="Ex.: orientado a levar o contracheque ao RH na segunda"
                    value={resolucao}
                    onChange={(e) => setResolucao(e.target.value)}
                  />
                </div>
              )}
            </fieldset>
          </div>

          <div className="flex justify-end gap-2 border-t bg-muted/30 p-4">
            <Button variant="outline" onClick={onClose} disabled={criar.isPending}>Cancelar</Button>
            <Button onClick={registrar} disabled={criar.isPending || !filiadoId}>
              {criar.isPending
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : destino === 'CONSULTA'
                  ? <ArrowRight className="h-4 w-4" />
                  : destino === 'RESOLVIDO' ? <CheckCircle2 className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              {rotuloDoRegistrar(destino)}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

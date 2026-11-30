'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle, Building2, CalendarDays, CheckCircle2, Inbox, Link2, Loader2, Phone, RotateCw, UserPlus, Video, X,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AvatarPessoa } from '@/components/ui/avatar-pessoa';
import { WhatsAppIcon } from '@/components/whatsapp-icon';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { podeVer } from '@/lib/permissoes';
import { plantaoPelaHora, turnoCobre } from '@/lib/escalas';
import { listarProcessos, formatNPU } from '@/lib/processos';
import { celularParaWhatsApp, linkWhatsApp as linkDoWhatsApp } from '@/lib/whatsapp';
import { normalizarLinkReuniao, provedorDoLink } from '@/lib/link-reuniao';
import {
  opcoesDeEncaminhamento, choquesNaAgenda,
  MODALIDADE_LABEL, type AtendimentoDossie, type ConsultaNova, type ModalidadeConsulta,
  agruparEquipe, confirmacaoDoEncaminhamento, contatoDaConsultaRemota, corpoDaConsultaNova, dataJaPassou,
  deQuem, diaBR, erroDaConsultaNova, horaBR, mensagemDaConsulta, ninguemNaHora, nomeDeQuemAtende, rotuloDoDia,
} from '@/lib/atendimentos';
import { V } from '@/lib/vocabulario';
import { BotaoDoLinkDeRecadastro } from '@/components/filiados/botao-link-recadastro';

const inputCls = 'h-12 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm';

const ICONE_DA_FORMA: Record<ModalidadeConsulta, typeof Video> = {
  SEDE: Building2,
  VIDEO: Video,
  TELEFONE: Phone,
};

/**
 * MARCAR A CONSULTA — o estado e as leituras do painel, num lugar só (28/11/2026).
 *
 * Mora fora das duas telas que o usam — o Novo atendimento e o "Registrar
 * desfecho" da lista — para que a regra de marcar (escala pela hora, choque de
 * agenda, link conferido, processo) seja UMA. Duas cópias divergiriam na
 * primeira correção.
 *
 * `ativo` liga as leituras: fechado, ou com outra saída escolhida, o painel não
 * pergunta nada ao servidor.
 */
export function useConsultaDoEncaminhamento({ ativo, filiadoId, filiadoNome, telefones }: {
  ativo: boolean;
  filiadoId: string | null | undefined;
  /** O nome vai no cabeçalho do link de recadastramento, quando falta o contato. */
  filiadoNome?: string | null;
  /** Para dizer, antes de marcar, por onde o advogado chega ao filiado. */
  telefones?: { telefonePrincipal?: string | null; telefoneSecundario?: string | null } | null;
}) {
  const { user } = useAuth();
  const podeVerAgenda = podeVer(user?.role, user?.permissoes, 'agenda');

  const [dia, setDia] = useState('');
  const [hora, setHora] = useState('');
  const [forma, setForma] = useState<ModalidadeConsulta>('SEDE');
  const [link, setLink] = useState('');
  const [pessoas, setPessoas] = useState<{ id: string; nome: string }[]>([]);
  const [processoId, setProcessoId] = useState('');
  /** "Fora da escala": a equipe inteira, para quando a escala não serve. */
  const [foraDaEscala, setForaDaEscala] = useState(false);

  const reiniciar = useCallback((formaInicial: ModalidadeConsulta) => {
    setDia(''); setHora(''); setForma(formaInicial); setLink('');
    setPessoas([]); setProcessoId(''); setForaDaEscala(false);
  }, []);

  /** A equipe inteira (e a escala do dia padrão, que serve quando o dia escolhido é ele). */
  const padrao = useQuery({
    queryKey: ['encaminhamento-opcoes', 'padrao'],
    queryFn: () => opcoesDeEncaminhamento(),
    enabled: ativo,
    staleTime: 60_000,
  });
  const precisaDiaProprio = !!dia && !!padrao.data && dia !== padrao.data.dia;
  const doDia = useQuery({
    queryKey: ['encaminhamento-opcoes', dia],
    queryFn: () => opcoesDeEncaminhamento(dia),
    enabled: ativo && precisaDiaProprio,
    staleTime: 60_000,
  });
  const escala = precisaDiaProprio ? doDia : padrao;
  /*
    A ESCALA É CONFERIDA CONTRA A HORA DA CONSULTA, e não contra a de agora: às
    8h, marcando para as 15h, vem primeiro quem estará lá às 15h. Sem dia
    escolhido, não há escala a mostrar — e a tela diz isso, em vez de mostrar a
    de um dia que ninguém escolheu.
  */
  const plantao = useMemo(
    () => (dia ? plantaoPelaHora(escala.data?.plantao ?? [], hora || null) : []),
    [dia, hora, escala.data],
  );
  const equipe = useMemo(() => agruparEquipe(padrao.data?.advogados ?? []), [padrao.data]);

  /** Os processos do filiado — a pergunta "é sobre um processo?" só aparece se houver algum. */
  const processos = useQuery({
    queryKey: ['processos-desfecho', filiadoId],
    queryFn: () => listarProcessos({ filiadoId: filiadoId!, pageSize: 50 }),
    enabled: ativo && !!filiadoId,
    staleTime: 60_000,
    // Quem não vê Processos leva 403: a pergunta some, em vez de piscar tentando.
    retry: false,
  });

  const inicioLocal = dia && hora ? `${dia}T${hora}` : '';
  const inicioISO = useMemo(() => {
    if (!inicioLocal) return null;
    const d = new Date(inicioLocal);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }, [inicioLocal]);
  const fimISO = inicioISO ? new Date(new Date(inicioISO).getTime() + 3_600_000).toISOString() : null;

  /** Choque de horário de cada pessoa escolhida: avisa, não bloqueia. */
  const choques = useQueries({
    queries: pessoas.map((s) => ({
      queryKey: ['agenda-conflitos', s.id, inicioISO, fimISO],
      queryFn: () => choquesNaAgenda({ responsavelId: s.id, inicio: inicioISO!, fim: fimISO! }),
      enabled: ativo && podeVerAgenda && !!inicioISO && !!fimISO,
      staleTime: 15_000,
    })),
  });

  /*
    O LINK É CONFERIDO ENQUANTO SE COLA, pelo espelho da regra do servidor
    (`lib/link-reuniao.ts`). Quem grava continua sendo o servidor; o espelho só
    evita descobrir "esse link não serve" depois de apertar o botão.
  */
  const linkConferido = forma === 'VIDEO' ? normalizarLinkReuniao(link) : null;
  const contato = contatoDaConsultaRemota(forma, telefones);

  const escolher = useCallback((id: string, nome: string) => {
    setPessoas((s) => (s.some((x) => x.id === id) ? s : [...s, { id, nome }]));
  }, []);
  const tirar = useCallback((id: string) => setPessoas((s) => s.filter((x) => x.id !== id)), []);

  const dados: ConsultaNova = { dia, hora, forma, link, pessoas, processoId };

  return {
    dia, setDia, hora, setHora, forma, setForma, link, setLink, pessoas, escolher, tirar,
    processoId, setProcessoId, foraDaEscala, setForaDaEscala,
    padrao, escala, plantao, equipe, processos, inicioLocal, choques, linkConferido, contato,
    filiadoId: filiadoId ?? null, filiadoNome: filiadoNome ?? null,
    reiniciar,
    /** O que falta para marcar, ou nulo. */
    erro: () => erroDaConsultaNova(dados),
    /** O corpo do `ENCAMINHADO` — `corpoDaConsultaNova`. */
    corpo: () => corpoDaConsultaNova(dados),
  };
}

export type ConsultaDoEncaminhamento = ReturnType<typeof useConsultaDoEncaminhamento>;

/**
 * O PAINEL DE MARCAR A CONSULTA — 1. dia e hora, 2. quem atende, pela escala.
 *
 * A ordem é a de quem está no balcão: primeiro QUANDO (o filiado diz "segunda à
 * tarde"), depois QUEM — e quem aparece é quem estará lá nessa hora, com o
 * rosto e o turno. "Fora da escala" abre a equipe inteira; ninguém na hora
 * marcada é dito com as saídas, nunca como lista vazia.
 */
export function PainelDaConsulta({
  c, idBase, formas, aoDeixarNaFila,
}: {
  c: ConsultaDoEncaminhamento;
  /** Prefixo dos ids — cada tela que usa o painel tem o seu. */
  idBase: string;
  /** As formas que a tela oferece. Uma só (o Novo atendimento presencial): não pergunta. */
  formas: ModalidadeConsulta[];
  /** No Novo atendimento: a saída "deixar na fila" quando ninguém da escala serve. */
  aoDeixarNaFila?: () => void;
}) {
  const hoje = diaBR(new Date());
  const idsEscolhidos = new Set(c.pessoas.map((p) => p.id));
  const naEscala = new Set(c.plantao.map((p) => p.advogado.id));
  const erroDoLink = c.linkConferido && !c.linkConferido.ok ? c.linkConferido.erro : null;
  const semEscalaNoDia = !!c.dia && c.escala.isSuccess && c.plantao.length === 0;
  const ninguem = ninguemNaHora(c.plantao, c.hora);
  /** A equipe inteira aparece a pedido — ou sozinha, quando a escala não tem como servir. */
  const mostraEquipe = c.foraDaEscala || semEscalaNoDia || c.escala.isError;
  /** Escolhidos que não estão nos botões da escala: aparecem à parte, para poder tirar. */
  const escolhidosFora = c.pessoas.filter((p) => !naEscala.has(p.id));
  const listaDeProcessos = c.processos.data?.items ?? [];
  const choquesVisiveis = c.pessoas
    .map((s, i) => ({ pessoa: s, q: c.choques[i] }))
    .filter(({ q }) => q && (q.isError || (q.data?.length ?? 0) > 0));

  return (
    <div className="space-y-4">
      {formas.length > 1 && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Como vai ser a consulta?</legend>
          <div className={cn('grid gap-2', formas.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
            {formas.map((m) => {
              const Icone = ICONE_DA_FORMA[m];
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={c.forma === m}
                  onClick={() => c.setForma(m)}
                  className={cn(
                    // Celular: ícone sobre o texto ("Por telefone" quebrava a 400 px), como na agenda.
                    'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-[13px] leading-tight transition-colors sm:flex-row sm:gap-1.5 sm:text-sm',
                    c.forma === m
                      ? 'border-brand-700 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-700 dark:border-brand-400 dark:bg-brand-900/20 dark:text-brand-200 dark:ring-brand-400'
                      : 'border-input hover:bg-muted',
                  )}
                >
                  <Icone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {MODALIDADE_LABEL[m]}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* Por onde o advogado chega ao filiado — dito antes de marcar, enquanto dá para pedir o número. */}
      {c.contato && (
        <div
          className={cn(
            'flex items-start gap-1.5 rounded-md px-2.5 py-2 text-xs',
            c.contato.falta
              ? 'border border-amber-300 bg-amber-50/70 text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200'
              : 'bg-muted/60 text-muted-foreground',
          )}
        >
          {c.contato.falta
            ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            : <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span className="min-w-0">
            {c.contato.texto}
            {/* Sem celular no cadastro: o link para o filiado informar, ali mesmo (30/11/2026). */}
            {c.contato.pedirOLink && (
              <BotaoDoLinkDeRecadastro filiadoId={c.filiadoId} nome={c.filiadoNome} className="mt-2 flex" />
            )}
          </span>
        </div>
      )}

      {c.forma === 'VIDEO' && (
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-sm font-medium" htmlFor={`${idBase}-link`}>
            <Link2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Link da chamada <span className="font-normal text-muted-foreground">(cole agora ou depois)</span>
          </label>
          <Input
            id={`${idBase}-link`}
            inputMode="url"
            maxLength={2000}
            value={c.link}
            onChange={(e) => c.setLink(e.target.value)}
            placeholder="meet.google.com/abc-defg-hij"
            aria-invalid={!!erroDoLink}
            aria-describedby={`${idBase}-link-ajuda`}
          />
          <p
            id={`${idBase}-link-ajuda`}
            className={cn('break-all text-xs', erroDoLink ? 'text-amber-800 dark:text-amber-300' : 'text-muted-foreground')}
          >
            {erroDoLink
              ?? (c.linkConferido?.ok
                ? `${c.linkConferido.provedor}: ${c.linkConferido.url}`
                : 'Pode colar o convite inteiro: o sistema pega o link de dentro dele.')}
          </p>
        </div>
      )}

      {/* 1. QUANDO */}
      <fieldset className="space-y-1.5">
        <legend className="mb-1.5 text-sm font-medium">1. Dia e hora *</legend>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.5rem)] gap-2">
          <Input
            id={`${idBase}-dia`}
            type="date"
            aria-label="Dia da consulta"
            min={hoje}
            value={c.dia}
            onChange={(e) => c.setDia(e.target.value)}
          />
          <Input
            id={`${idBase}-hora`}
            type="time"
            aria-label="Hora da consulta"
            value={c.hora}
            onChange={(e) => c.setHora(e.target.value)}
          />
        </div>
        {dataJaPassou(c.inicioLocal) && (
          <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50/70 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Esse dia e hora já passaram. Assim a consulta entra na agenda como algo que ficou para trás. Confira se não é engano de digitação.
          </p>
        )}
      </fieldset>

      {/* 2. QUEM */}
      <div className="space-y-2" role="group" aria-labelledby={`${idBase}-quem`}>
        <div className="flex items-center justify-between gap-2">
          <p id={`${idBase}-quem`} className="text-sm font-medium">
            2. Quem atende *
            {c.dia && (
              <span className="font-normal text-muted-foreground">
                {' '}· escala de {c.dia === hoje ? 'hoje' : rotuloDoDia(c.dia)}{c.hora ? `, às ${c.hora}` : ''}
              </span>
            )}
          </p>
          {!(semEscalaNoDia || c.escala.isError) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 shrink-0 px-2 md:h-9"
              aria-expanded={c.foraDaEscala}
              onClick={() => c.setForaDaEscala((v) => !v)}
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {c.foraDaEscala ? 'Só a escala' : 'Fora da escala'}
            </Button>
          )}
        </div>

        {!c.dia ? (
          <p className="rounded-md border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
            Escolha o dia para ver quem está na escala.
          </p>
        ) : c.escala.isError ? (
          <ErroComNovaTentativa texto="Não deu para carregar a escala deste dia." onTentar={() => c.escala.refetch()} />
        ) : c.escala.isLoading ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Conferindo a escala…
          </p>
        ) : semEscalaNoDia ? (
          <p className="text-xs text-muted-foreground">Ninguém na escala neste dia. Escolha na equipe abaixo — ou troque o dia.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {c.plantao.map((item) => {
                const nome = item.advogado.nomeExibicao || item.advogado.nome;
                const sel = idsEscolhidos.has(item.advogado.id);
                const noHorario = !!c.hora && turnoCobre(item, c.hora);
                const foraDoHorario = !!c.hora && !noHorario;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => (sel ? c.tirar(item.advogado.id) : c.escolher(item.advogado.id, nome))}
                    title={
                      !c.hora
                        ? `Na escala das ${item.horaInicio} às ${item.horaFim}`
                        : noHorario
                          ? `Na escala às ${c.hora}`
                          : `Na escala neste dia, mas não às ${c.hora}`
                    }
                    className={cn(
                      'inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition-colors',
                      sel
                        ? 'border-brand-700 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-700 dark:border-brand-400 dark:bg-brand-900/20 dark:text-brand-200 dark:ring-brand-400'
                        : foraDoHorario
                          ? 'border-dashed border-input text-muted-foreground hover:bg-muted'
                          : 'border-input text-foreground hover:bg-muted',
                    )}
                  >
                    <AvatarPessoa nome={nome} url={item.advogado.avatarUrl} tamanho="md" className={cn(foraDoHorario && !sel && 'opacity-60')} />
                    <span className="min-w-0 truncate">{nome}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.horaInicio}–{item.horaFim}</span>
                    {sel && <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-700 dark:text-brand-300" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {ninguem ? (
              /*
                NINGUÉM ÀS 23:20 — dito com as três saídas. A tela do outro sistema
                parava num aviso; aqui o aviso já traz o que fazer.
              */
              <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50/70 p-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                <p className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Ninguém da escala às {c.hora}. Troque a hora, escolha um dos escalados no dia ou alguém fora da escala.
                </p>
                {aoDeixarNaFila && (
                  <Button type="button" variant="outline" size="sm" className="h-11 bg-background md:h-9" onClick={aoDeixarNaFila}>
                    <Inbox className="h-4 w-4" aria-hidden="true" /> Deixar na fila, sem consulta
                  </Button>
                )}
              </div>
            ) : (
              c.hora && c.plantao.some((p) => !turnoCobre(p, c.hora)) && (
                <p className="text-[11px] text-muted-foreground">Os tracejados estão na escala neste dia, mas não às {c.hora}.</p>
              )
            )}
          </>
        )}

        {mostraEquipe && (
          c.padrao.isError ? (
            <ErroComNovaTentativa texto="Não deu para carregar a equipe." onTentar={() => c.padrao.refetch()} />
          ) : (
            <select
              id={`${idBase}-equipe`}
              aria-label="Escolher alguém da equipe"
              className={inputCls}
              value=""
              disabled={c.padrao.isLoading}
              onChange={(e) => {
                const a = (c.padrao.data?.advogados ?? []).find((x) => x.id === e.target.value);
                if (a) c.escolher(a.id, a.nomeExibicao || a.nome);
              }}
            >
              <option value="">{c.padrao.isLoading ? 'Carregando a equipe…' : 'Escolher alguém da equipe…'}</option>
              {c.equipe.advogados.length > 0 && c.equipe.outros.length > 0 ? (
                <>
                  <optgroup label="Advogados">
                    {c.equipe.advogados.filter((a) => !idsEscolhidos.has(a.id)).map((a) => (
                      <option key={a.id} value={a.id}>{a.nomeExibicao || a.nome}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Outros da equipe">
                    {c.equipe.outros.filter((a) => !idsEscolhidos.has(a.id)).map((a) => (
                      <option key={a.id} value={a.id}>{a.nomeExibicao || a.nome}</option>
                    ))}
                  </optgroup>
                </>
              ) : (
                [...c.equipe.advogados, ...c.equipe.outros].filter((a) => !idsEscolhidos.has(a.id)).map((a) => (
                  <option key={a.id} value={a.id}>{a.nomeExibicao || a.nome}</option>
                ))
              )}
            </select>
          )
        )}

        {escolhidosFora.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {escolhidosFora.map((s) => (
              <span key={s.id} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-brand-100 pl-3 text-sm font-medium text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
                {s.nome}
                <span className="text-xs font-normal opacity-80">· fora da escala</span>
                <button
                  type="button"
                  onClick={() => c.tirar(s.id)}
                  aria-label={`Tirar ${s.nome}`}
                  className="flex h-11 w-10 items-center justify-center rounded-full hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </span>
            ))}
          </div>
        )}
        {c.pessoas.length > 1 && (
          <p className="text-xs text-muted-foreground">
            {c.pessoas[0].nome} responde pela consulta; {c.pessoas.length === 2 ? 'a outra pessoa entra' : 'as outras entram'} como participante{c.pessoas.length === 2 ? '' : 's'}.
          </p>
        )}

        {/* Choque de horário: avisa, não bloqueia. */}
        {choquesVisiveis.length > 0 && (
          <div className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50/70 p-2.5 dark:border-amber-900 dark:bg-amber-950/20">
            {choquesVisiveis.map(({ pessoa, q }) => (
              q.isError ? (
                <p key={pessoa.id} className="text-xs text-muted-foreground">
                  Não deu para conferir a agenda de {pessoa.nome}.
                </p>
              ) : (
                <div key={pessoa.id} className="space-y-0.5">
                  {(q.data ?? []).map((ch) => (
                    <p key={ch.id} className="flex items-start gap-1.5 text-xs text-amber-900 dark:text-amber-200">
                      <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">
                        {pessoa.nome} já tem {ch.titulo}, das {horaBR(ch.inicio)} às {horaBR(ch.fim)}
                      </span>
                    </p>
                  ))}
                </div>
              )
            ))}
            <p className="text-[11px] text-muted-foreground">Dá para marcar assim mesmo. Só confira se não é engano.</p>
          </div>
        )}
      </div>

      {/*
        "É SOBRE UM PROCESSO?" — no lugar do par "Tipo de encaminhamento" +
        "Processo existente". Sem processo, é consulta nova; com ele, andamento.
        Só aparece quando o filiado tem processo para escolher.
      */}
      {listaDeProcessos.length > 0 && (
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor={`${idBase}-processo`}>
            É sobre um processo? <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <select
            id={`${idBase}-processo`}
            className={inputCls}
            value={c.processoId}
            onChange={(e) => c.setProcessoId(e.target.value)}
          >
            <option value="">Não — é consulta nova</option>
            {listaDeProcessos.map((p) => (
              <option key={p.id} value={p.id}>{formatNPU(p.numeroCNJ)}{p.classeProcessual ? ` — ${p.classeProcessual}` : ''}</option>
            ))}
          </select>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        A consulta entra na agenda de quem atende{c.forma === 'VIDEO' ? ', por vídeo' : c.forma === 'TELEFONE' ? ', por telefone' : ', na sede'}.
        {' '}O atendimento se fecha sozinho quando a consulta for registrada.
      </p>
    </div>
  );
}

export function ErroComNovaTentativa({ texto, onTentar }: { texto: string; onTentar: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
      <span className="flex items-center gap-1.5">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {texto}
      </span>
      <Button type="button" size="sm" variant="ghost" className="h-11 md:h-9" onClick={onTentar}>
        <RotateCw className="h-3.5 w-3.5" /> Tentar de novo
      </Button>
    </div>
  );
}

/**
 * DEPOIS DE MARCAR — o que ficou gravado, lido da resposta do servidor.
 *
 * A frase sai do `encaminhamento` que a API calculou (e não do que foi
 * digitado). O WhatsApp fica desabilitado, com o motivo, quando o cadastro não
 * tem celular nem no telefone principal nem no secundário.
 */
export function ConfirmacaoDaConsulta({ dossie, onFechar }: { dossie: AtendimentoDossie; onFechar: () => void }) {
  const { user } = useAuth();
  const podeVerAgenda = podeVer(user?.role, user?.permissoes, 'agenda');
  const at = dossie.atendimento;
  const ultimaConsulta = (at.consultas ?? at.compromissos ?? []).filter((c) => !c.origemDesfechoId).slice(-1)[0];
  /** A atividade que acabou de nascer — para abri-la na agenda sem procurar. */
  const compromissoId = at.encaminhamento?.compromissoId ?? ultimaConsulta?.id ?? null;
  const consulta = at.encaminhamento
    ? {
        responsavel: at.encaminhamento.responsavel,
        inicio: at.encaminhamento.inicio,
        local: at.encaminhamento.local,
        linkReuniao: at.encaminhamento.linkReuniao,
      }
    : ultimaConsulta
      ? {
          responsavel: ultimaConsulta.responsavel,
          inicio: ultimaConsulta.inicio,
          local: ultimaConsulta.local ?? null,
          linkReuniao: ultimaConsulta.linkReuniao ?? null,
        }
      : null;

  const celular = celularParaWhatsApp(at.filiado.telefonePrincipal, at.filiado.telefoneSecundario);
  const quem = nomeDeQuemAtende(consulta?.responsavel);

  function enviar() {
    if (!celular || !consulta) return;
    const texto = mensagemDaConsulta({
      nomeFiliado: at.filiado.nomeCompleto,
      responsavel: consulta.responsavel,
      inicio: consulta.inicio,
      local: consulta.local,
      linkReuniao: consulta.linkReuniao,
    });
    window.open(linkDoWhatsApp(celular, texto), '_blank', 'noopener,noreferrer');
  }

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <div className="flex items-start gap-3">
          <div className="shrink-0 rounded-xl bg-emerald-100 p-2 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="font-semibold leading-snug" data-confirmacao>
              {consulta ? confirmacaoDoEncaminhamento(consulta) : 'Encaminhamento registrado'}
            </p>
            <p className="text-sm text-muted-foreground">
              {quem
                ? `A consulta já está na agenda e no painel ${deQuem(quem)}. Ninguém recebe aviso fora do sistema.`
                : 'A consulta já está na agenda. Ninguém recebe aviso fora do sistema.'}
            </p>
            {consulta?.linkReuniao && (
              <p className="flex items-center gap-1.5 break-all text-sm">
                <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {provedorDoLink(consulta.linkReuniao)}: {consulta.linkReuniao}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Button
            type="button"
            className="w-full bg-[#25D366] text-white hover:bg-[#20bd5a]"
            disabled={!celular || !consulta}
            onClick={enviar}
          >
            <WhatsAppIcon className="h-4 w-4" /> Enviar ao filiado pelo WhatsApp
          </Button>
          {!celular && (
            <p className="text-xs text-muted-foreground">
              O cadastro não tem celular, nem no telefone principal nem no secundário. Avise o {V.filiado} por outro meio.
            </p>
          )}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t bg-muted/30 p-4">
        {/*
          VER NA AGENDA (28/11/2026): a consulta que acabou de nascer, aberta no
          mesmo dia e com a gaveta dela — o `?compromisso=` da faixa e do painel.
          Some para quem não vê a agenda, em vez de levar a um "sem permissão".
        */}
        {podeVerAgenda && compromissoId && (
          <Link href={`/agenda?compromisso=${compromissoId}`} className={cn(buttonVariants({ variant: 'outline' }))}>
            <CalendarDays className="h-4 w-4" aria-hidden="true" /> Ver na agenda
          </Link>
        )}
        <Button onClick={onFechar}>Fechar</Button>
      </div>
    </>
  );
}

'use client';

import { useEffect, useRef } from 'react';

import {
  Clock, MapPin, Pencil, Trash2, History, Timer,
  Play, CalendarClock, CheckCircle2, RotateCcw, Ban, FileSearch, Bot, PenLine, Gavel, Video, Paperclip, Quote,
} from 'lucide-react';
import { abrirChamada } from '@/lib/link-reuniao';
import { cn } from '@/lib/utils';
import { IdentidadeDoProcesso } from '@/components/agenda/identidade-do-processo';
import { AvatarPessoa } from '@/components/ui/avatar-pessoa';
import { SeloUrgente } from '@/components/ui/selo-urgente';
import {
  Compromisso, StatusCompromisso, rotuloTipo, corDeTipo, ehReserva,
  formatData, formatHora, estaAtrasado, estaFechado, acaoPrincipalDoCartao,
  quandoTerminou, diferencaDoDiaMarcado, resumoDeAnexos,
  duracaoEntre, estadoDoPrazo, horaBRDe, diaBRDe, rotuloCurtoDoDia,
  DESFECHO_LABEL, corDesfecho,
  rotuloDesfecho, CATEGORIA_CANCELAMENTO_LABEL, comoVaiSerAtividade, localEhSoAForma,
} from '@/lib/agenda';
import { SeloModalidade } from '@/components/ui/selo-modalidade';
import { Cronometro } from '@/components/agenda/cronometro';
import { useTiposEvento } from '@/lib/use-tipos-evento';
import { V } from '@/lib/vocabulario';

/**
 * AÇÃO PRINCIPAL — o único passo que faz sentido dar agora, em destaque.
 * O quadro tinha 4 botões do mesmo tamanho e peso, e nenhum dizia qual era "o"
 * próximo passo. Aqui a hierarquia é explícita: um botão cheio + secundários
 * discretos.
 *
 * LARGURA TOTAL SÓ NO CELULAR (15/09/2026). Na lista do computador o cartão tem
 * ~1.000 px, e o `flex-1` esticava "Concluir" pela linha inteira (captura da
 * produção): parecia uma faixa, não um botão. A partir de `sm` fica do tamanho
 * do texto; no celular continua ocupando a linha, que é o alvo fácil do dedo.
 */
export const CLASSE_ACAO_PRIMARIA =
  'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md bg-brand-800 px-2.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-900 sm:min-h-0 sm:flex-none sm:px-3';

function AcaoPrimaria({
  onClick, children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={CLASSE_ACAO_PRIMARIA}
    >
      {children}
    </button>
  );
}

function AcaoBtn({
  onClick, children, tom = 'neutro', titulo,
}: {
  onClick: () => void;
  children: React.ReactNode;
  tom?: 'neutro' | 'perigo' | 'aviso';
  titulo?: string;
}) {
  const cor = {
    neutro: 'border-input text-muted-foreground hover:bg-muted hover:text-foreground',
    perigo: 'border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/40 dark:hover:bg-red-950/30',
    aviso: 'border-amber-300 text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/20',
  }[tom];
  return (
    <button
      type="button"
      onClick={onClick}
      title={titulo}
      aria-label={titulo}
      className={cn(
        'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border px-2 py-2 text-xs font-medium transition-colors sm:min-h-0 sm:min-w-0',
        cor,
      )}
    >
      {children}
    </button>
  );
}

export function CompromissoCard({
  c, onAbrir, onEditar, onVerTriagem, onAcao, onConcluir, onCancelar, onRemarcar,
  onExcluir, podeExcluir, podeEditar = false, draggable, onDragStart, apontado, minha,
  modoLista = false, mostrarData = false,
}: {
  /**
   * LINHA DA LISTA POR DIA (14/09/2026). O dia já está no cabeçalho do grupo,
   * então a linha "data, hora" sai e a hora vai para uma coluna à esquerda:
   * "09:30" em quem tem hora marcada, "No dia" em tarefa (a mesma régua D7 do
   * botão cheio). É este mesmo cartão, com as mesmas ações — nunca um segundo.
   */
  modoLista?: boolean;
  /** No grupo "Ficaram para trás" os dias se misturam: a data continua na linha. */
  mostrarData?: boolean;
  c: Compromisso;
  onAbrir: (c: Compromisso) => void;
  onEditar: (c: Compromisso) => void;
  onVerTriagem: (atendimentoId: string) => void;
  onAcao: (c: Compromisso, status: StatusCompromisso) => void;
  onConcluir: (c: Compromisso) => void;
  onCancelar: (c: Compromisso) => void;
  onRemarcar: (c: Compromisso) => void;
  onExcluir?: (c: Compromisso) => void;
  podeExcluir?: boolean;
  /**
   * Agenda EDITAR. Sem ela, nenhum botão de ação: a API recusaria cada um com
   * 403, e o cartão ensinaria a pessoa a tocar em coisas que não funcionam.
   */
  podeEditar?: boolean;
  draggable?: boolean;
  onDragStart?: () => void;
  /**
   * A NAVEGAÇÃO APONTOU PARA ESTE.
   *
   * Vindo de fora (uma publicação no painel, um alerta), a gaveta abria por
   * cima de um quadro que não tinha relação nenhuma com ela — nada dizia qual
   * cartão era aquele. O anel responde "o que eu cliquei" quando a gaveta
   * fecha.
   */
  apontado?: boolean;
  /**
   * ESTA É SUA — mas só vem preenchido quando o quadro mostra o trabalho de
   * mais gente. Marcar tudo num quadro filtrado em uma pessoa não distinguiria
   * nada, só repetiria a mesma etiqueta em toda linha.
   */
  minha?: boolean;
}) {
  const { tipos } = useTiposEvento();
  const cor = corDeTipo(c.tipo, tipos);
  const atrasado = estaAtrasado(c);
  /** D7: Concluir é o botão cheio de tarefa; Iniciar, de quem tem hora marcada. */
  const principal = acaoPrincipalDoCartao(c);
  const como = comoVaiSerAtividade(c);
  // A API devolve a equipe com o responsável primeiro; aqui interessa o resto.
  const participantes = (c.equipe ?? []).filter((e) => !e.principal);
  /*
    FECHADA EM OUTRO DIA — nulo quando é o mesmo, que é a maioria (64%).
    Serve às duas colunas terminais: concluída e cancelada.
  */
  const desvio = diferencaDoDiaMarcado(c.inicio, quandoTerminou(c));
  /* Arquivos desta atividade E os que a triagem juntou — ver `resumoDeAnexos`. */
  const anexos = resumoDeAnexos(c);

  /*
    O ANEL NÃO SERVE DE NADA FORA DA TELA.
    Num quadro com dezenas de cartões, o que a navegação apontou pode estar
    quinhentos pixels abaixo — marcar sem rolar é marcar para ninguém.
  */
  const alvo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (apontado) alvo.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [apontado]);

  return (
    <div
      ref={alvo}
      draggable={draggable}
      /*
        O `setData` NÃO É ENFEITE. O Firefox só inicia um arrasto depois que
        alguém escreve alguma coisa no `dataTransfer`; sem isso o `dragstart`
        dispara e o `drop` nunca chega, e o cartão volta para o lugar como se
        nada tivesse acontecido. O Chrome perdoa, e foi por isso que passou.
        O id vai junto porque é dado de verdade e custa zero.
      */
      onDragStart={(e) => {
        e.dataTransfer?.setData('text/plain', c.id);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        onDragStart?.();
      }}
      className={cn(
        'rounded-lg border border-l-4 bg-card p-3 shadow-sm transition-shadow',
        cor.borda,
        draggable && 'cursor-grab active:cursor-grabbing',
        apontado && 'ring-2 ring-brand-500 ring-offset-1 ring-offset-background',
        // Fechadas do dia continuam à vista, esmaecidas: o selo de desfecho diz como terminou.
        modoLista && estaFechado(c.status) && 'opacity-75',
      )}
    >
      {/* Cabeçalho: (hora na lista) + tipo + ações de edição */}
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/*
            A HORA É O PRIMEIRO ITEM DA LINHA DO TIPO (15/09/2026). Era uma coluna
            à esquerda com recuo no cartão inteiro: ~64 px vazios na altura toda,
            e a 400 px sobravam ~280 px para o título. Como prefixo, a hora abre a
            linha e o resto do cartão usa a largura inteira.
          */}
          {modoLista && (
            principal === 'CONCLUIR' ? (
              <span className="mr-0.5 text-xs font-medium text-muted-foreground">No dia</span>
            ) : (
              <span className="mr-0.5 text-sm font-semibold tabular-nums">{horaBRDe(c.inicio)}</span>
            )
          )}
          <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', cor.badge)}>
            <Gavel className="h-3 w-3" /> {rotuloTipo(c.tipo, tipos)}
          </span>
          {/* Presencial ou remota, de relance — só em quem tem hora marcada (ver `comoVaiSerAtividade`). */}
          {como && <SeloModalidade forma={como} />}
          {c.urgente && <SeloUrgente motivo={c.urgenteMotivo} desde={c.urgenteEm} />}
          {c.origemAutomatica && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-900/40 dark:text-sky-300"
              title="Criado pelo robô a partir de um ato do tribunal — a ficha diz qual"
            >
              <Bot className="h-3 w-3" /> Criado pelo Sistema
            </span>
          )}
        </div>
        {/* No celular, editar e excluir moram no cabeçalho da gaveta, com alvo de 44px. */}
        <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
          {podeEditar && (
            <button type="button" onClick={() => onEditar(c)} title="Editar" aria-label="Editar" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {podeExcluir && onExcluir && (
            <button type="button" onClick={() => onExcluir(c)} title="Excluir" className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Corpo clicável — abre o detalhe do compromisso */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onAbrir(c)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAbrir(c); } }}
        className="-mx-1 cursor-pointer rounded px-1 transition-colors hover:bg-muted/40"
        title="Ver detalhes"
      >
        <p className="line-clamp-2 text-sm font-semibold leading-tight">{c.titulo}</p>

        {/*
          DE QUAL PROCESSO É — logo abaixo do título, porque é identidade.

          O título diz o QUE fazer ("Verificação de Intimação / Prazo") e é uma
          categoria: dois cartões da mesma categoria ficavam idênticos, mesmo
          sendo de processos diferentes. Esta linha diz SOBRE O QUÊ, que é o que
          faltava para distinguir um do outro num relance.
        */}
        <IdentidadeDoProcesso processo={c.processo} className="mt-0.5" />

        {c.status === 'EM_ANDAMENTO' && c.iniciadoEm && (
          <div className="mt-1"><Cronometro desde={c.iniciadoEm} fimPrevisto={c.fim} tipo={c.origemAutomatica ? null : c.tipo} /></div>
        )}

        <div className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
          {/* Ficou para trás é âmbar, como no painel e na faixa — nunca vermelho. */}
          {!modoLista ? (
            <p className={cn('flex flex-wrap items-center gap-1', atrasado && 'font-medium text-amber-700 dark:text-amber-400')}>
              <Clock className="h-3 w-3 shrink-0" /> {formatData(c.inicio)}, {formatHora(c.inicio)}
              {atrasado && <span className="font-normal">· ficou para trás</span>}
            </p>
          ) : mostrarData ? (
            /* No grupo "Ficaram para trás": o dia original, em âmbar ("qui, 10/09"). */
            <p className={cn('flex flex-wrap items-center gap-1', atrasado && 'font-medium text-amber-700 dark:text-amber-400')}>
              <Clock className="h-3 w-3 shrink-0" /> {rotuloCurtoDoDia(diaBRDe(c.inicio), diaBRDe(Date.now()))}
              {atrasado && <span className="font-normal">· ficou para trás</span>}
            </p>
          ) : atrasado ? (
            <p className="font-medium text-amber-700 dark:text-amber-400">Ficou para trás</p>
          ) : estadoDoPrazo(c) === 'PASSOU_DA_HORA' ? (
            /* Aberta de hoje com a hora passada: informação, não alarme — cinza. */
            <p>Passou da hora</p>
          ) : null}
          {c.local && !(como && localEhSoAForma(c.local)) && (
            <p className="flex items-center gap-1 truncate"><MapPin className="h-3 w-3 shrink-0" /> {c.local}</p>
          )}
          {/*
            A CHAMADA A UM TOQUE. O corpo do cartão já é clicável (abre a
            gaveta), então aqui é um botão que abre a aba nova sozinho — um
            link dentro da área clicável daria clique duplo.
          */}
          {c.linkReuniao && !estaFechado(c.status) && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); abrirChamada(c.linkReuniao); }}
              onKeyDown={(e) => e.stopPropagation()}
              title="Abre a chamada numa aba nova"
              className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded px-1 font-medium text-brand-800 hover:underline dark:text-brand-400 sm:min-h-0 sm:py-0.5"
            >
              <Video className="h-3.5 w-3.5 shrink-0" /> Entrar na chamada
            </button>
          )}
          {c.filiado && <p className="truncate">{V.Filiado}: <span className="text-foreground">{c.filiado.nomeCompleto}</span></p>}
        </div>

        {/* Quem responde e quem registrou — os dois com foto */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <AvatarPessoa
              nome={c.responsavel.nomeExibicao || c.responsavel.nome}
              url={c.responsavel.avatarUrl}
              titulo={`Responsável: ${c.responsavel.nomeExibicao || c.responsavel.nome}`}
            />
            <span className="truncate text-xs text-muted-foreground">
              {c.responsavel.nomeExibicao || c.responsavel.nome}
            </span>
            {/*
              A MARCA DE "É SUA" é UMA PALAVRA, e fica junto de quem responde.

              A borda esquerda do cartão já tem dono: ela diz o TIPO da
              atividade, que é informação mais útil. E um cartão inteiro
              colorido para dizer "é seu" num quadro onde metade é sua vira
              ruído — o que se pede aqui é reconhecer, não alarmar.
            */}
            {minha && (
              <span className="shrink-0 rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-semibold text-brand-900 dark:bg-brand-900/40 dark:text-brand-300">
                você
              </span>
            )}
            {/*
              QUEM MAIS ATUA — avatares empilhados ao lado de quem responde.

              Só aparece quando há alguém: uma atividade de uma pessoa continua
              exatamente como era. A ordem é a da API (responsável primeiro),
              então basta pular o principal. Sem isto, uma audiência com três
              advogados apareceria no quadro como se fosse de um.
            */}
            {participantes.length > 0 && (
              <span
                className="flex items-center -space-x-1.5"
                title={`Também atuam: ${participantes
                  .map((e) =>
                    // Quem é reserva do robô não combinou de atuar — o cartão não
                    // pode dar a entender que combinou.
                    `${e.usuario.nomeExibicao || e.usuario.nome}${ehReserva(e) ? ' (reserva)' : ''}`,
                  )
                  .join(', ')}`}
              >
                {participantes.slice(0, 3).map((e) => (
                  <span key={e.usuario.id} className="rounded-full ring-2 ring-background">
                    <AvatarPessoa
                      nome={e.usuario.nomeExibicao || e.usuario.nome}
                      url={e.usuario.avatarUrl}
                      titulo={e.usuario.nomeExibicao || e.usuario.nome}
                    />
                  </span>
                ))}
                {participantes.length > 3 && (
                  <span className="ml-2 text-[11px] font-medium text-muted-foreground">
                    +{participantes.length - 3}
                  </span>
                )}
              </span>
            )}
          </span>

          {/* Criador: só quando difere do responsável — repetir a mesma foto
              duas vezes lado a lado não informa nada. */}
          {c.criador && c.criador.id !== c.responsavel.id && (
            <span className="flex min-w-0 items-center gap-1.5">
              <PenLine className="h-3 w-3 shrink-0 text-muted-foreground/60" />
              <AvatarPessoa
                nome={c.criador.nomeExibicao || c.criador.nome}
                url={c.criador.avatarUrl}
                titulo={`Registrado por ${c.criador.nomeExibicao || c.criador.nome}`}
              />
              <span className="truncate text-[11px] text-muted-foreground/80">
                {c.criador.nomeExibicao || c.criador.nome}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Desfecho registrado — o card conta como a demanda terminou */}
      {c.status === 'CONCLUIDO' && (
        <div className="mt-2">
          {/* Os dois selos dividem a linha; a observação continua embaixo. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {c.desfecho ? (
            <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', corDesfecho(c.desfecho))}>
              <CheckCircle2 className="h-3 w-3" /> {rotuloDesfecho(c.desfecho)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              Desfecho não informado
            </span>
          )}
          {/*
            QUANTO LEVOU, ao lado do desfecho — a mesma linha responde "como
            terminou" e "em quanto tempo".

            Só aparece quando a atividade foi CRONOMETRADA de ponta a ponta. Das
            25 concluídas na produção, nove foram concluídas sem nunca terem
            sido iniciadas; para essas o único cálculo possível seria da criação
            até a conclusão, e uma tarefa criada há três semanas apareceria como
            "concluída em 23 dias". Ver `duracaoEntre`.
          */}
          {duracaoEntre(c.iniciadoEm, c.concluidoEm) && (
            <span
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
              title="Tempo entre clicar em Iniciar e clicar em Concluir."
            >
              {/*
                "LEVOU 2H15", E NÃO "CONCLUÍDA EM 2H15" (28/09/2026).

                Quando a atividade também fechou em outro dia, o cartão passava
                a ter duas linhas abrindo com a MESMA palavra e querendo dizer
                coisas diferentes: "Concluída em 2h15" (quanto durou) e
                "Concluída em 28/09/2026" (que dia). Ler as duas juntas obriga a
                reparar no tipo do valor para saber do que se fala — o defeito
                que já custou caro em `ultimaMovimentacao.data`.

                "Levou" não pode ser confundido com data.
              */}
              <Timer className="h-3 w-3 shrink-0" />
              Levou {duracaoEntre(c.iniciadoEm, c.concluidoEm)}
            </span>
          )}
          </div>
          {/*
            EM QUE DIA FOI FEITA — quando não é o dia do compromisso.

            O cartão mostrava UMA data, a do compromisso, debaixo de uma coluna
            chamada "Concluído": quem lê entende aquela data como a da
            conclusão. Medido em 28/09/2026, das 86 concluídas na produção, 31
            (36%) foram fechadas em OUTRO dia — 21 depois e 10 antes.

            O cartão NÃO muda de dia, e isso é decisão: a agenda é calendário de
            compromissos, e mover o cartão apagaria a única coisa que um prazo
            tem a dizer — se foi cumprido a tempo. Ver `diferencaDoDiaMarcado`.

            Sem cor. Fechar antes é boa notícia e fechar depois já aconteceu:
            nenhum dos dois pede alguém, e âmbar aqui gastaria o alarme à toa.
          */}
          {desvio && (
            <p className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
              <CheckCircle2 className="h-3 w-3 shrink-0 opacity-70" />
              Concluída em {formatData(c.concluidoEm)}
              <span className="opacity-80">· {desvio.texto}</span>
            </p>
          )}
          {c.desfechoObs && (
            <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{c.desfechoObs}</p>
          )}
        </div>
      )}

      {/*
        Por que caiu: a categoria explica; o texto, quando existe, complementa.
        Neutro desde 15/09/2026: o fundo vermelho dizia "erro" sobre um
        cancelamento que a equipe fez de propósito.
      */}
      {c.status === 'CANCELADO' && (c.canceladoCategoria || c.canceladoMotivo) && (
        <p className="mt-2 flex items-start gap-1 rounded bg-muted px-2 py-1 text-[11px] text-muted-foreground">
          <Ban className="mt-0.5 h-3 w-3 shrink-0" />
          <span className="min-w-0">
            {c.canceladoCategoria && (
              <strong className="font-semibold text-foreground">
                {CATEGORIA_CANCELAMENTO_LABEL[c.canceladoCategoria] ?? 'Cancelada'}
              </strong>
            )}
            {c.canceladoCategoria && c.canceladoMotivo ? ' · ' : ''}
            {c.canceladoMotivo}
            {/*
              O DIA DO CANCELAMENTO, pelo mesmo motivo do da conclusão: o cartão
              fica no dia do compromisso, e sem esta linha a data visível é lida
              como a do cancelamento. "Cancelada 3 dias antes" e "cancelada no
              dia" são histórias diferentes para quem confere depois.
            */}
            {desvio && c.canceladoEm && (
              <span className="block opacity-80">
                Cancelada em {formatData(c.canceladoEm)} · {desvio.texto}
              </span>
            )}
          </span>
        </p>
      )}

      {c.dataOriginal && (
        <p className="mt-2 flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
          <History className="h-3 w-3 shrink-0" />
          Remarcado {c.remarcacoes > 1 ? `${c.remarcacoes}×` : ''} · original: {formatData(c.dataOriginal)}
        </p>
      )}

      {/*
        O QUE O FILIADO PEDIU, NO CARTÃO — 21/09/2026.

        "Existe alguma maneira de (...) mostrar diretamente o que foi escrito
        pela triagem? (...) Ou pode haver até previews nos cartões da atividade."

        A demanda é a razão de a consulta existir e vivia a dois cliques: abrir a
        gaveta, rolar até "Triagem de origem". Duas linhas aqui respondem "do que
        se trata" sem abrir nada — e o link para a triagem inteira continua logo
        abaixo, para quem precisa do resto.

        `line-clamp-2` e não `truncate`: a demanda é frase, não rótulo, e uma
        linha só corta no meio da primeira ideia ("Olá! Sou técnica de
        enfermagem e atualmente…").
      */}
      {c.atendimento?.descricao && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md bg-muted/60 px-2 py-1.5 text-[11px] leading-snug text-muted-foreground">
          <Quote className="mt-0.5 h-3 w-3 shrink-0 opacity-70" />
          <span className="line-clamp-2 min-w-0">{c.atendimento.descricao}</span>
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {c.atendimentoId && (
          <button type="button" onClick={() => onVerTriagem(c.atendimentoId!)} className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline dark:text-brand-400">
            <FileSearch className="h-3 w-3" /> Ver triagem de origem
          </button>
        )}
        {/*
          O CLIPE. Quem tem documento anexado não tem como saber disso sem abrir
          e rolar — e é justamente a informação que muda o que a pessoa faz a
          seguir (baixar a peça antes de começar). Não é botão: abrir a gaveta
          já é o caminho, e um segundo alvo de toque aqui competiria com ele.

          E CONTA OS DA TRIAGEM TAMBÉM (02/10/2026). Ele contava só os da
          própria atividade, e a consulta que nasce da triagem costuma ter ZERO
          próprios: a da VIVIAN tem cinco documentos no atendimento e nenhum
          nela. Ver `resumoDeAnexos`.
        */}
        {anexos && (
          <span
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground"
            title={anexos.titulo}
          >
            <Paperclip className="h-3 w-3" />
            {anexos.texto}
          </span>
        )}
      </div>

      {/*
        AÇÕES POR ETAPA — uma ação PRINCIPAL em destaque + as secundárias como
        ícones. Remarcar e cancelar viram gestos rápidos, mas cada um com o seu
        diálogo (data nova / categoria) em vez de mudar o status no escuro.

        QUAL É O CHEIO (D7): numa TAREFA (prazo, acompanhamento, contato, tudo
        do robô) é Concluir — medido em 12/09, PRAZO passou por Iniciar em 4 de
        12 conclusões. Em quem tem HORA MARCADA (consulta, reunião, audiência,
        perícia) é Iniciar — 18 de 22 consultas passaram por ele. Iniciar da
        tarefa continua na gaveta.
      */}
      {podeEditar && (
        <div className="mt-2.5 flex items-center gap-1.5 border-t pt-2.5">
          {c.status === 'PENDENTE' && principal === 'INICIAR' && (
            <>
              <AcaoPrimaria onClick={() => onAcao(c, 'EM_ANDAMENTO')}>
                <Play className="h-3.5 w-3.5" /> Iniciar
              </AcaoPrimaria>
              <AcaoBtn onClick={() => onConcluir(c)} titulo="Concluir com desfecho">
                <CheckCircle2 className="h-3.5 w-3.5" /> Concluir
              </AcaoBtn>
            </>
          )}
          {(c.status === 'EM_ANDAMENTO' || (c.status === 'PENDENTE' && principal === 'CONCLUIR')) && (
            <AcaoPrimaria onClick={() => onConcluir(c)}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Concluir
            </AcaoPrimaria>
          )}
          {c.status === 'EM_ANDAMENTO' && (
            <AcaoBtn onClick={() => onAcao(c, 'PENDENTE')} titulo="Voltar para pendente">
              <RotateCcw className="h-3.5 w-3.5" />
            </AcaoBtn>
          )}
          {!estaFechado(c.status) && (
            <>
              <AcaoBtn onClick={() => onRemarcar(c)} tom="aviso" titulo="Remarcar">
                <CalendarClock className="h-3.5 w-3.5" />
              </AcaoBtn>
              <AcaoBtn onClick={() => onCancelar(c)} tom="perigo" titulo="Cancelar">
                <Ban className="h-3.5 w-3.5" />
              </AcaoBtn>
            </>
          )}
          {estaFechado(c.status) && (
            <AcaoBtn onClick={() => onAcao(c, 'PENDENTE')} tom="aviso" titulo="Reabrir a atividade">
              <RotateCcw className="h-3.5 w-3.5" /> Reabrir
            </AcaoBtn>
          )}
        </div>
      )}
    </div>
  );
}

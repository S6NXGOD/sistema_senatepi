'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Loader2, Search, Plus, Headset, ChevronLeft, ChevronRight, Inbox, MoreVertical,
  Eye, Gavel, CheckCircle2, XCircle, RotateCcw, Trash2, AlertTriangle, RotateCw, X, Clock, Flame,
  Paperclip, ListFilter,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Carregando, Esqueleto, EsqueletoLinhas } from '@/components/ui/esqueleto';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { nivelEfetivo, podeExcluir, podeVer } from '@/lib/permissoes';
import { useAbrirPorUrl, useFiltroPorUrl } from '@/lib/use-abrir-por-url';
import { NovoAtendimentoDrawer } from '@/components/atendimentos/novo-atendimento-drawer';
import { AtendimentoDrawer } from '@/components/atendimentos/atendimento-drawer';
import { RegistrarDesfechoModal, AtendimentoParaDesfecho } from '@/components/atendimentos/registrar-desfecho-modal';
import { ChipEncaminhamento } from '@/components/atendimentos/estado-do-encaminhamento';
import { FecharAtendimentoModal, ReabrirAtendimentoDialog } from '@/components/atendimentos/fechar-atendimento-modal';
import {
  listarAtendimentos, contarAtendimentos, concluirAtendimento, excluirAtendimento,
  CanalAtendimento, DesfechoAtendimento, StatusAtendimento, AtendimentoLista, FiltroDaUrl, AcaoDeFechar,
  CANAIS, CANAL_LABEL, DESFECHO_LABEL, DESFECHO_COR, atalhosDaTriagem, formatDataHora,
  MODALIDADES_ATENDIMENTO, MODALIDADE_ATENDIMENTO_LABEL, type ModalidadeAtendimento,
  corDoStatus, faltaConcluir, filtroDaUrl, filtroDoSeletorDeStatus, mensagemDaFalha, rotuloDoAssunto, DIAS_PARA_A_TRIAGEM_PARADA,
  oSeloDeSituacaoAcrescenta, tempoDoAtendimento, estadoDoTempoNaListagem, nomeDeQuemAtende, quemFezASituacao,
  rotuloDoConcluirNoMenu, rotuloDoInstante, rotuloDoStatus, urlTemFiltro, valorDoSeletorDeStatus, vazioDaLista,
  type FilaDoAtendimento,
} from '@/lib/atendimentos';
import { ASSUNTO_LABEL, ASSUNTOS } from '@/lib/relatorios';
import { diasDeAtraso, formatData, formatHora } from '@/lib/agenda';
import { AvatarPessoa } from '@/components/ui/avatar-pessoa';
import { SeloModalidade } from '@/components/ui/selo-modalidade';
import { primeiroNomeCurto } from '@/lib/iniciais';
import { V } from '@/lib/vocabulario';

const PAGE_SIZE = 20;
const inputCls = 'h-12 w-full rounded-md border border-input bg-background px-3 text-base sm:h-10 sm:w-auto sm:text-sm';

/** Suspense obrigatório por causa do `useSearchParams` (ver useAbrirPorUrl). */
export default function AtendimentosPage() {
  return (
    <Suspense fallback={<EsqueletoDaLista />}>
      <ListaAtendimentos />
    </Suspense>
  );
}

function EsqueletoDaLista() {
  return (
    <Carregando texto="Carregando os atendimentos">
      <div className="space-y-3 md:hidden">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2 rounded-xl border bg-card p-4">
            <Esqueleto className="h-4 w-1/2" />
            <Esqueleto className="h-3 w-4/5" />
            <Esqueleto className="h-5 w-2/3" />
          </div>
        ))}
      </div>
      <Card className="hidden overflow-hidden p-0 md:block">
        <EsqueletoLinhas quantidade={8} altura={57} />
      </Card>
    </Carregando>
  );
}

function ListaAtendimentos() {
  const qc = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  /**
   * A API agora barra de verdade (`@Modulo` em todo controller). Mostrar o
   * botão a quem só tem leitura faria a pessoa preencher o formulário
   * inteiro para levar 403 no fim — o gate da tela existe para isso, não
   * para segurança.
   */
  const podeEditar = nivelEfetivo(user?.role, user?.permissoes, 'atendimentos') === 'EDITAR';
  const ehAdmin = podeExcluir(user?.role);
  /** A data da consulta vira link para a agenda só para quem pode abri-la. */
  const veAgenda = podeVer(user?.role, user?.permissoes, 'agenda');

  /*
    O RECORTE VEM DA URL — `?assunto=OUTRO&dataInicio=…&dataFim=…`.
    Um número (do relatório, do painel) só pode virar link se a lista abrir o
    MESMO recorte que contou. O estado nasce já com o filtro (sem mostrar a
    lista inteira por um instante) e a URL é limpa em seguida, como nos outros
    atalhos do sistema.
  */
  const inicial = filtroDaUrl(searchParams);
  const [busca, setBusca] = useState('');
  const [buscaDeb, setBuscaDeb] = useState('');
  const [status, setStatus] = useState<'' | StatusAtendimento>(inicial.status);
  const [fila, setFila] = useState<'' | FilaDoAtendimento>(inicial.fila);
  const [desfecho, setDesfecho] = useState<'' | DesfechoAtendimento>(inicial.desfecho);
  const [canal, setCanal] = useState<'' | CanalAtendimento>(inicial.canal);
  /** Presencial ou remoto (28/11/2026) — mais um recorte, junto do canal. */
  const [modalidade, setModalidade] = useState<'' | ModalidadeAtendimento>(inicial.modalidade);
  const [assunto, setAssunto] = useState(inicial.assunto);
  const [dataInicio, setDataInicio] = useState(inicial.dataInicio);
  const [dataFim, setDataFim] = useState(inicial.dataFim);
  /**
   * "Só os meus" (15/09/2026): chega pelo "Comigo, com a triagem" do painel,
   * que conta só os registrados pela pessoa. A URL é limpa, então o recorte
   * fica no estado e aparece como chip removível.
   */
  const [atendente, setAtendente] = useState<'' | 'me'>(inicial.atendente);
  const [page, setPage] = useState(1);
  /** Celular: os filtros secundários moram numa gaveta, como na Agenda. */
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  function aplicarFiltro(f: FiltroDaUrl) {
    setBusca(''); setBuscaDeb('');
    setStatus(f.status); setFila(f.fila); setDesfecho(f.desfecho); setCanal(f.canal); setModalidade(f.modalidade);
    setAssunto(f.assunto); setDataInicio(f.dataInicio); setDataFim(f.dataFim); setAtendente(f.atendente);
  }

  useEffect(() => {
    if (!urlTemFiltro(searchParams)) return;
    aplicarFiltro(filtroDaUrl(searchParams));
    router.replace('/atendimentos', { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, router]);

  const [novo, setNovo] = useState(false);
  // `?novo=1` abre a gaveta direto — é o atalho "Novo atendimento" do painel,
  // que é a ação mais repetida do balcão.
  useFiltroPorUrl('novo', () => setNovo(true), '/atendimentos');
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [desfechoAlvo, setDesfechoAlvo] = useState<AtendimentoParaDesfecho | null>(null);
  const [promptConcluir, setPromptConcluir] = useState<{ id: string } | null>(null);
  const [menu, setMenu] = useState<{ a: AtendimentoLista; top: number; left: number } | null>(null);
  const [excluirAlvo, setExcluirAlvo] = useState<AtendimentoLista | null>(null);
  /*
    CONCLUIR, CANCELAR E REABRIR DA LISTA ABREM O MESMO DIÁLOGO DA GAVETA
    (14/09/2026). Eram toques únicos no cartão, na tabela e no menu; o #9 foi
    de cancelado a concluído seis vezes em quatro minutos.
  */
  const [fecharAlvo, setFecharAlvo] = useState<{ id: string; acao: AcaoDeFechar } | null>(null);
  const [reabrirAlvo, setReabrirAlvo] = useState<AtendimentoLista | null>(null);

  /** `?atendimento=<id>` abre a triagem direto — mesmo padrão da agenda. */
  useAbrirPorUrl('atendimento', setDetalheId, '/atendimentos');

  useEffect(() => {
    const t = setTimeout(() => { setBuscaDeb(busca.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [busca]);
  useEffect(() => { setPage(1); }, [status, fila, desfecho, canal, modalidade, assunto, dataInicio, dataFim, atendente]);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['atendimentos', buscaDeb, status, fila, desfecho, canal, modalidade, assunto, dataInicio, dataFim, atendente, page],
    queryFn: () => listarAtendimentos({
      busca: buscaDeb || undefined, status: status || undefined, fila: fila || undefined, desfecho: desfecho || undefined,
      atendente: atendente || undefined, canal: canal || undefined, modalidade: modalidade || undefined, assunto: assunto || undefined,
      dataInicio: dataInicio || undefined, dataFim: dataFim || undefined,
      page, pageSize: PAGE_SIZE,
    }),
  });

  /*
    OS NÚMEROS DOS ATALHOS (28/11/2026) — o mesmo recorte da lista, menos a
    situação, que é o que cada atalho escolhe. A chave começa por
    'atendimentos', então tudo que já invalida a lista invalida o número junto.
    Contra a API de antes a rota não existe: sem `retry`, os atalhos aparecem
    sem número em vez de piscar tentando.
  */
  const { data: contagem } = useQuery({
    queryKey: ['atendimentos', 'contagem', buscaDeb, desfecho, canal, modalidade, assunto, dataInicio, dataFim, atendente],
    queryFn: () => contarAtendimentos({
      busca: buscaDeb || undefined, desfecho: desfecho || undefined, atendente: atendente || undefined,
      canal: canal || undefined, modalidade: modalidade || undefined, assunto: assunto || undefined,
      dataInicio: dataInicio || undefined, dataFim: dataFim || undefined,
    }),
    retry: false,
    staleTime: 15_000,
  });

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['atendimentos'] });
    qc.invalidateQueries({ queryKey: ['dashboard-resumo'] });
  };

  /**
   * QUAL LINHA ACABOU DE MUDAR (18/09/2026).
   *
   * Concluir ou cancelar sai de um menu no fim da linha, o modal cobre a tela, e
   * quando ele fecha a lista simplesmente re-renderiza. Numa tabela de dezessete
   * linhas parecidas, o olho perde de vista QUAL delas mudou — e a conferência
   * vira rolar de novo à procura do nome.
   *
   * O realce é o mínimo que resolve: a linha mexida fica com fundo da marca por
   * dois segundos e volta sozinha, desbotando pela transição que a linha já tem.
   * Sem keyframe novo, sem piscar, sem nada para fechar — quem não estava
   * olhando não perde nada, e quem estava vê o resultado do próprio clique.
   */
  const [mexido, setMexido] = useState<string | null>(null);
  useEffect(() => {
    if (!mexido) return;
    const t = setTimeout(() => setMexido(null), 2000);
    return () => clearTimeout(t);
  }, [mexido]);

  /** Invalida e aponta a linha — usado por tudo que fecha, reabre ou conclui. */
  const invalidarApontando = (id: string) => {
    invalidar();
    setMexido(id);
  };
  const itens = data?.items ?? [];
  const totalPaginas = data?.totalPaginas ?? 1;
  const filtrando = !!(buscaDeb || status || fila || desfecho || canal || modalidade || assunto || dataInicio || dataFim || atendente);
  const vazio = vazioDaLista({ status, fila, atendente, filtrando });
  /** Os filtros que moram atrás do botão no celular — o número dele. */
  const filtrosNoBotao = [assunto, canal, modalidade, desfecho, dataInicio || dataFim, atendente].filter(Boolean).length;
  const situacaoAtiva = valorDoSeletorDeStatus(status, fila);

  /**
   * O "Concluir agora?" logo depois do resolvido no ato: a rota nova, sem nota.
   * Resolvido no ato não tem consulta, e o plano não pede decisão nem nota.
   */
  const concluirAgora = useMutation({
    mutationFn: (id: string) => concluirAtendimento(id, {}),
    onSuccess: (_r, id) => {
      invalidar();
      qc.invalidateQueries({ queryKey: ['atendimento', id] });
      toast.success('Atendimento concluído.');
      setPromptConcluir(null);
    },
    onError: (e: any) => {
      toast.error(mensagemDaFalha(e, 'Não foi possível concluir.'));
      setPromptConcluir(null);
    },
  });
  const excluir = useMutation({
    mutationFn: (id: string) => excluirAtendimento(id),
    onSuccess: () => { toast.success('Atendimento excluído.'); setExcluirAlvo(null); invalidar(); },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? 'Não foi possível excluir.'),
  });

  function paraDesfecho(a: {
    id: string; numero: number; descricao: string; assunto?: string | null; assuntoOutro?: string | null;
    modalidade?: ModalidadeAtendimento | null;
    filiado: { id: string; nomeCompleto: string; telefonePrincipal?: string | null; telefoneSecundario?: string | null };
  }): AtendimentoParaDesfecho {
    return {
      id: a.id, numero: a.numero, descricao: a.descricao,
      assunto: a.assunto ?? null, assuntoOutro: a.assuntoOutro ?? null,
      // A consulta abre com a forma que a triagem classificou.
      modalidade: a.modalidade ?? null,
      filiado: { id: a.filiado.id, nomeCompleto: a.filiado.nomeCompleto },
      // Por telefone ou vídeo, a tela de encaminhar diz por onde o advogado chega.
      telefones: { telefonePrincipal: a.filiado.telefonePrincipal, telefoneSecundario: a.filiado.telefoneSecundario },
    };
  }
  function abrirDesfecho(a: AtendimentoLista) {
    setMenu(null);
    setDesfechoAlvo(paraDesfecho(a));
  }
  function abrirMenu(e: React.MouseEvent, a: AtendimentoLista) {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const altura = 260;
    const top = r.bottom + altura > window.innerHeight ? Math.max(8, r.top - altura) : r.bottom + 4;
    setMenu({ a, top, left: Math.max(8, Math.min(r.right - 224, window.innerWidth - 232)) });
  }
  function limparFiltros() {
    setBusca('');
    aplicarFiltro({ status: '', fila: '', desfecho: '', canal: '', modalidade: '', assunto: '', dataInicio: '', dataFim: '', atendente: '' });
  }

  /**
   * A DATA DA TRIAGEM — *"não seria interessante também ter a data da triagem
   * na listagem?"* (22/09/2026).
   *
   * Tinha razão de novo: a coluna só mostrava o dia do registro quando o
   * atendimento já estava FECHADO. Nos dois casos em que a pergunta mais
   * aparece — "quando essa pessoa procurou o sindicato?" — a data estava
   * escondida: com consulta marcada a coluna mostrava a data DELA, e com a
   * triagem a coluna mostrava "há 4 dias", que é a mesma data em outra língua,
   * mas não serve para dizer à filiada *"a senhora veio no dia 12"*.
   *
   * Agora a data é a ÂNCORA da coluna, sempre, em todos os estados. Embaixo
   * dela fica só o que ela não diz.
   */
  /*
    OS ARQUIVOS QUE VIERAM COM O ATENDIMENTO (24/09/2026).

    "A atividade inclusive tinha 17 anexos, mas não tá avisando no card. E nem
    na triagem." Medido: o atendimento #23 tem DEZESSETE arquivos e a linha
    dele era igual à de um atendimento sem nenhum.

    Só aparece quando existe: clipe com "0" seria ruído em 99% das linhas —
    dos atendimentos da produção, só dois têm arquivo.
  */
  const AnexosCel = ({ a }: { a: AtendimentoLista }) => {
    const n = a._count?.anexos ?? 0;
    if (!n) return null;
    return (
      <span
        className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground"
        title={n === 1 ? '1 arquivo anexado' : `${n} arquivos anexados`}
      >
        <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="tabular-nums">{n}</span>
      </span>
    );
  };

  /*
    A HORA ENTROU NA LINHA (07/10/2026).

    "Como sei que horas foi feita a triagem nessa listagem?" Ela estava só no
    `title` — invisível no celular, onde não há mouse, e invisível também para
    quem só passa os olhos. E não é detalhe: medido na produção, **8 dias têm
    mais de uma triagem**, e todas acontecem entre 8h e 13h. Sem a hora, duas
    linhas do mesmo dia são indistinguíveis e a ordem da fila some.
  */
  const DataDaTriagemCel = ({ a }: { a: AtendimentoLista }) => (
    <span
      className="tabular-nums text-xs text-muted-foreground"
      title={`Triagem registrada em ${formatDataHora(a.createdAt)}.`}
    >
      {formatData(a.createdAt)} {formatHora(a.createdAt)}
    </span>
  );

  /**
   * QUEM REGISTROU A TRIAGEM — a outra metade da pergunta.
   *
   * "...e até mesmo quem foi que realizou? Não tenho essa informação nem mesmo
   * no detalhamento." A gaveta TEM, no rodapé, em cinza de 12px, a três telas
   * de distância do horário que fica no topo — duas metades do mesmo fato nas
   * pontas opostas. A listagem não tinha nada, embora a API já mandasse.
   *
   * Medido: 35 triagens, DUAS pessoas (Julian Helton 30, Ivo Ramos 5), nenhuma
   * sem atendente. Com dois nomes, a foto resolve num relance e o primeiro
   * nome cabe na fileira de pastilhas do celular.
   *
   * O NOME CURTO É O MESMO DA LINHA DE QUEM FEZ (29/11/2026): `primeiroNomeCurto`
   * mantém o "Dra." e tira a caixa alta. O corte de antes devolvia só "Dra."
   * quando quem registrava a triagem era uma advogada.
   */
  const QuemTriouCel = ({ a }: { a: AtendimentoLista }) => {
    if (!a.atendente) return null;
    const nome = a.atendente.nomeExibicao || a.atendente.nome;
    return (
      <span
        className="inline-flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
        title={`Triagem registrada por ${a.atendente.nome} em ${formatDataHora(a.createdAt)}.`}
      >
        <AvatarPessoa nome={nome} url={a.atendente.avatarUrl} tamanho="xs" />
        <span className="truncate">{primeiroNomeCurto(nome)}</span>
      </span>
    );
  };

  /**
   * QUEM FEZ E QUANDO, EMBAIXO DA SITUAÇÃO (29/11/2026).
   *
   * "Em consulta marcada ou consulta atendida até outras modalidades, é
   * interessante mostrar quem fez e com a fotinha. E que horas que fez e
   * quando." A regra de qual pessoa e de qual hora é uma só
   * (`quemFezASituacao`), a mesma que escreve a frase da gaveta — a linha e a
   * ficha não podem discordar sobre quem atendeu.
   *
   * SEM VERBO NA LINHA: o chip logo acima já diz o que aconteceu, e "Consulta
   * atendida · Dra. Ana · qui, 27/11 às 16:45" se lê sozinho. A frase inteira
   * fica na dica do mouse e no leitor de tela. Neutra, sem cor: ninguém
   * precisa agir por causa dela.
   *
   * QUANDO O FATO É DA CONSULTA, A LINHA LEVA À AGENDA. A data da consulta
   * marcada morava na coluna da triagem, sozinha; mudou para cá, junto de quem
   * atende, e continua sendo o caminho para a consulta — para quem vê a
   * agenda. Para quem não vê, é só texto.
   */
  const QuemFezCel = ({ a }: { a: AtendimentoLista }) => {
    const q = quemFezASituacao(a);
    if (!q) return null;
    const nome = q.pessoa ? nomeDeQuemAtende(q.pessoa) : '';
    const conteudo = (
      <>
        {q.pessoa && (
          <span aria-hidden="true" className="shrink-0">
            <AvatarPessoa nome={nome} url={q.pessoa.avatarUrl} tamanho="xs" titulo={q.frase} />
          </span>
        )}
        <span aria-hidden="true" className="min-w-0 truncate">
          {nome && `${primeiroNomeCurto(nome)} · `}
          <span className="tabular-nums">{rotuloDoInstante(q.quando)}</span>
        </span>
        <span className="sr-only">{q.frase}</span>
      </>
    );
    /*
      `relative` NÃO É ENFEITE (30/11/2026). O `sr-only` é `position: absolute`:
      sem um ancestral posicionado, ele se posiciona pela PÁGINA, escapa do
      <main> que rola e estica a página inteira — uma frase por linha, a última
      lá embaixo. Foi o "vão branco enorme" da triagem: 353 px no computador e
      1.704 px no celular, medidos com doze linhas.
    */
    const classe = 'relative inline-flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap text-xs text-muted-foreground';
    return veAgenda && q.compromissoId ? (
      <Link
        href={`/agenda?compromisso=${q.compromissoId}`}
        onClick={(ev) => ev.stopPropagation()}
        title={`${q.frase} Toque para abrir na agenda.`}
        data-quem-fez
        className={cn(classe, 'min-h-6 underline-offset-2 hover:text-foreground hover:underline')}
      >
        {conteudo}
      </Link>
    ) : (
      <span className={classe} title={q.frase} data-quem-fez>
        {conteudo}
      </span>
    );
  };

  /**
   * A COLUNA DO TEMPO — e de quem é a espera (21/09/2026, correção de rota).
   *
   * Eu criei esta coluna na véspera contando os dias desde o registro para TODO
   * atendimento pendente. O dono viu o resultado: "por que fica essa espera há
   * 4 dias sendo que não é problema da triagem? A triagem já fez a parte dela
   * direcionando" — e "dá a impressão que a triagem está atrasando".
   *
   * Tinha razão. Cobrar de quem já entregou é o jeito mais rápido de a coluna
   * virar paisagem. Ver `tempoDoAtendimento`: só há espera quando a bola é
   * desta tela.
   *
   * Com consulta marcada, esta coluna não mostra mais nada embaixo da data da
   * triagem (29/11/2026): a data da consulta foi para a situação, ao lado de
   * quem atende, e continua levando à agenda — ver `QuemFezCel`.
   */
  const EsperaCel = ({ a }: { a: AtendimentoLista }) => {
    const t = tempoDoAtendimento(a);
    const e = estadoDoTempoNaListagem(t, t.tipo === 'ESPERA' ? diasDeAtraso(t.desde) : 0);

    if (e.tipo === 'NADA') return null;

    return (
      <span
        title={
          e.desdeA === 'CONSULTA'
            ? `A consulta de ${formatDataHora(e.desde)} não foi registrada — a contagem é desde ela, e não desde a triagem.`
            : `Aguardando a triagem desde ${formatDataHora(a.createdAt)}.`
        }
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
          e.dias >= 7
            ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
            // O mesmo número que faz o lembrete sonoro tocar: a cor e o som não discordam.
            : e.dias >= DIAS_PARA_A_TRIAGEM_PARADA
              ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300'
              : 'text-muted-foreground',
        )}
      >
        <Clock className="h-3 w-3 shrink-0" />
        {e.dias === 1 ? 'há 1 dia' : `há ${e.dias} dias`}
      </span>
    );
  };

  /** Resultado: o estado do encaminhamento vale mais que o "Encaminhado" genérico. */
  const ResultadoCel = ({ a }: { a: AtendimentoLista }) =>
    a.encaminhamento ? (
      <ChipEncaminhamento encaminhamento={a.encaminhamento} statusAtendimento={a.status} fila={a.fila} />
    ) : a.desfecho ? (
      <Badge className={DESFECHO_COR[a.desfecho]}>{DESFECHO_LABEL[a.desfecho]}</Badge>
    ) : (
      <span className="text-sm italic text-muted-foreground">Sem desfecho</span>
    );

  const menuItem = 'flex min-h-11 w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm hover:bg-muted';

  /**
   * Os filtros secundários — em linha no computador, numa gaveta no celular.
   * Um JSX só para os dois lugares: duas cópias divergiriam na primeira opção nova.
   */
  const controles = (
    <>
      <select className={inputCls} value={assunto} onChange={(e) => setAssunto(e.target.value)} aria-label="Assunto">
        <option value="">Todos os assuntos</option>
        {ASSUNTOS.map((a) => <option key={a} value={a}>{ASSUNTO_LABEL[a]}</option>)}
      </select>
      <select className={inputCls} value={canal} onChange={(e) => setCanal(e.target.value as any)} aria-label="Canal">
        <option value="">Todos os canais</option>
        {CANAIS.map((c) => <option key={c} value={c}>{CANAL_LABEL[c]}</option>)}
      </select>
      <select className={inputCls} value={modalidade} onChange={(e) => setModalidade(e.target.value as any)} aria-label="Presencial ou remoto">
        <option value="">Presencial e remoto</option>
        {MODALIDADES_ATENDIMENTO.map((m) => <option key={m} value={m}>{MODALIDADE_ATENDIMENTO_LABEL[m]}</option>)}
      </select>
      <select className={inputCls} value={desfecho} onChange={(e) => setDesfecho(e.target.value as any)} aria-label="Desfecho">
        <option value="">Todos os desfechos</option>
        <option value="RESOLVIDO_ATO">{DESFECHO_LABEL.RESOLVIDO_ATO}</option>
        <option value="ENCAMINHADO">{DESFECHO_LABEL.ENCAMINHADO}</option>
      </select>
      {/*
        AS DUAS DATAS SÃO UM PAR, e quebram juntas. Soltas, a linha do
        computador quebrava entre elas: o "até" descia sozinho para baixo.
        No celular ficam lado a lado.
      */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-1">
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-1">
          De
          <input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} className={inputCls} />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-1">
          até
          <input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} className={inputCls} />
        </label>
      </div>
      {atendente === 'me' && (
        <Button variant="outline" className="sm:h-10" onClick={() => setAtendente('')} aria-label="Tirar o filtro Só os meus">
          Só os meus <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
    </>
  );

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/30">
            <Headset className="h-5 w-5 text-brand-800 dark:text-brand-400" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Triagem / Atendimento</h2>
            <p className="text-sm text-muted-foreground">Registre e acompanhe os atendimentos realizados</p>
          </div>
        </div>
        {podeEditar && (
          <Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Novo atendimento</Button>
        )}
      </div>

      {/*
        ATALHOS POR SITUAÇÃO NO LUGAR DO SELECT DE STATUS (28/11/2026).

        O select escondia as opções atrás de um toque e não dizia quantos havia
        em cada uma. Agora é o mesmo gesto e o mesmo desenho das abas da Agenda:
        o número de cada recorte à vista, e um toque troca. "Com a triagem" é o
        único que ganha cor quando passa de zero — é o que pede alguém desta
        tela; os outros só informam.
      */}
      <div className="space-y-3">
        <div role="group" aria-label="Situação" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {atalhosDaTriagem(situacaoAtiva).map((at) => {
            const n = contagem?.[at.conta];
            const ativo = situacaoAtiva === at.valor;
            return (
              <button
                key={at.valor || 'todos'}
                type="button"
                aria-pressed={ativo}
                onClick={() => {
                  const f = filtroDoSeletorDeStatus(at.valor);
                  setStatus(f.status);
                  setFila(f.fila);
                }}
                className={cn(
                  'flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors sm:h-9',
                  ativo ? 'bg-brand-800 text-white shadow-sm' : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {at.rotulo}
                {n !== undefined && (
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                      ativo
                        ? 'bg-white/20 text-white'
                        : at.pedeAlguem && n > 0
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                          : 'bg-muted text-foreground',
                    )}
                  >
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex gap-2 sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-[16rem]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            {/* Curto para caber nos 400 px; a busca também acha pela demanda, e o rótulo de leitura diz isso. */}
            <Input className="pl-9" placeholder="Nome, CPF, matrícula…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar por nome, CPF, matrícula ou demanda" />
            {isFetching && !isLoading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
          </div>

          {/* Celular: um botão só no lugar de cinco controles empilhados — o padrão da Agenda. */}
          <button
            type="button"
            onClick={() => setFiltrosAbertos(true)}
            className={cn(
              'flex h-12 shrink-0 items-center gap-2 rounded-md border px-3 text-sm font-medium sm:hidden',
              filtrosNoBotao > 0
                ? 'border-brand-500 bg-brand-50 text-brand-900 dark:bg-brand-900/20 dark:text-brand-300'
                : 'border-input bg-background text-muted-foreground',
            )}
          >
            <ListFilter className="h-4 w-4" aria-hidden="true" />
            Filtros{filtrosNoBotao > 0 ? ` (${filtrosNoBotao})` : ''}
          </button>

          <div className="hidden sm:contents">
            {controles}
            {filtrando && (
              <Button variant="ghost" className="sm:h-10" onClick={limparFiltros}>
                <X className="h-4 w-4" /> Limpar filtros
              </Button>
            )}
          </div>
        </div>
      </div>

      {isError ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <AlertTriangle className="h-8 w-8 text-amber-600" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">Não deu para carregar os atendimentos.</p>
            <Button variant="outline" onClick={() => refetch()}><RotateCw className="h-4 w-4" /> Tentar de novo</Button>
          </CardContent>
        </Card>
      ) : isLoading ? (
        <EsqueletoDaLista />
      ) : itens.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-20 text-center text-muted-foreground">
            <Inbox className="h-8 w-8 opacity-40" aria-hidden="true" />
            <p className="font-medium text-foreground/80">{vazio.titulo}</p>
            {vazio.detalhe && <p className="max-w-sm text-sm">{vazio.detalhe}</p>}
            {vazio.acao && (
              <Button variant="outline" className="mt-2" onClick={() => setFila(vazio.acao!.fila)}>
                {vazio.acao.rotulo}
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile: cards */}
          <div className="space-y-3 md:hidden">
            {itens.map((a) => {
              const rotulo = rotuloDoAssunto(a.assunto, a.assuntoOutro);
              return (
                <div
                  key={a.id}
                  className={cn(
                    'rounded-xl border bg-card p-4 transition-colors duration-700',
                    mexido === a.id && 'border-brand-200 bg-brand-50 dark:border-brand-900 dark:bg-brand-950/30',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => setDetalheId(a.id)} className="min-w-0 flex-1 text-left">
                      <p className="flex items-center gap-1.5 truncate font-semibold">
                        {a.urgente && (
                          <Flame
                            className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400"
                            aria-label={a.urgenteMotivo ? `Urgente: ${a.urgenteMotivo}` : 'Urgente'}
                          >
                            <title>{a.urgenteMotivo ?? 'Urgente'}</title>
                          </Flame>
                        )}
                        <span className="truncate">{a.filiado.nomeCompleto}</span>
                      </p>
                      {/*
                        O CANAL E O PRESENCIAL/REMOTO SOB O NOME, como na tabela
                        (29/11/2026). Moravam no fim da linha da triagem, que
                        cresceu com o rótulo "Triagem" e passou a quebrar a 400 px
                        com um "· WhatsApp" solto no começo da fileira de baixo.
                      */}
                      <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        {rotulo && <span className="min-w-0 truncate">{rotulo} ·</span>}
                        <span className="shrink-0">{CANAL_LABEL[a.canal]}</span>
                        {a.modalidade && <SeloModalidade forma={a.modalidade} />}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{a.descricao}</p>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => abrirMenu(e, a)}
                      aria-label={`Ações do atendimento de ${a.filiado.nomeCompleto}`}
                      className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </div>
                  {/*
                    NO CELULAR A MESMA PODA (21/09/2026): quatro pastilhas numa
                    linha de 368px quebravam em duas fileiras, e duas delas
                    diziam o mesmo. Fica o resultado, o selo que acrescenta, a
                    espera — e o canal em texto, sem pastilha, porque ele é
                    contexto e não estado (desde 29/11/2026, sob o nome).

                    DUAS LINHAS, DUAS PESSOAS (29/11/2026). Com quem fez a
                    situação ao lado do chip, o cartão passou a ter dois rostos:
                    o de quem atendeu e o de quem registrou a triagem. Numa
                    fileira só, os dois nomes e as duas horas se misturavam. Em
                    cima, a situação e quem fez — a coluna "Situação" do
                    computador; embaixo, a triagem, com o nome dela escrito,
                    porque aqui não há cabeçalho de coluna que o diga.
                  */}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <ResultadoCel a={a} />
                    {oSeloDeSituacaoAcrescenta(a) && (
                      <Badge className={corDoStatus(a)}>{rotuloDoStatus(a)}</Badge>
                    )}
                    <QuemFezCel a={a} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-medium">Triagem</span>
                    <DataDaTriagemCel a={a} />
                    <QuemTriouCel a={a} />
                    <EsperaCel a={a} />
                    <AnexosCel a={a} />
                  </div>
                  {podeEditar && faltaConcluir(a) && (
                    <Button
                      variant="outline"
                      className="mt-3 w-full"
                      onClick={() => setFecharAlvo({ id: a.id, acao: 'CONCLUIR' })}
                    >
                      <CheckCircle2 className="h-4 w-4" /> Concluir atendimento
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop: tabela */}
          <Card className="hidden overflow-hidden p-0 md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    {/*
                      QUATRO COLUNAS, E NÃO SEIS (21/09/2026).

                      CANAL saiu: nas onze linhas do print, dez diziam
                      "WhatsApp" — uma coluna inteira sem variação, ocupando
                      largura que a demanda precisava. Virou um ícone ao lado do
                      nome, onde informa sem custar coluna.

                      RESULTADO e STATUS viraram SITUAÇÃO: as duas diziam o
                      mesmo fato ("Consulta marcada" × "Aguardando a consulta").
                      Ver `oSeloDeSituacaoAcrescenta`.

                      DATA virou ESPERA: "21/09/2026, 09:52" é preciso e não
                      responde a pergunta de quem abre esta tela, que é "faz
                      quanto tempo que ninguém mexe nisto?".
                    */}
                    <th className="px-4 py-3 font-medium">{V.Filiado}</th>
                    <th className="px-4 py-3 font-medium">Situação</th>
                    <th className="px-4 py-3 font-medium">Demanda</th>
                    <th className="px-4 py-3 font-medium">Triagem</th>
                    <th className="px-4 py-3"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {itens.map((a) => {
                    const rotulo = rotuloDoAssunto(a.assunto, a.assuntoOutro);
                    return (
                      <tr
                        key={a.id}
                        onClick={() => setDetalheId(a.id)}
                        className={cn(
                          'cursor-pointer transition-colors duration-700 hover:bg-muted/40',
                          // Volta sozinho: some o estado, a transição desbota.
                          mexido === a.id && 'bg-brand-50 dark:bg-brand-950/30',
                        )}
                      >
                        <td className="px-4 py-3">
                          <span className="flex items-center gap-1.5 font-medium">
                            {a.urgente && (
                              <Flame
                                className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400"
                                aria-label={a.urgenteMotivo ? `Urgente: ${a.urgenteMotivo}` : 'Urgente'}
                              >
                                <title>{a.urgenteMotivo ?? 'Urgente'}</title>
                              </Flame>
                            )}
                            {a.filiado.nomeCompleto}
                          </span>
                          {/*
                            O CANAL E A MODALIDADE JUNTOS, sob o nome: por onde
                            chegou, em texto, e como vai ser atendido, no selo —
                            o "remoto" é o que a triagem procura de relance para
                            saber quem espera ligação.
                          */}
                          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                            {CANAL_LABEL[a.canal]}
                            {a.modalidade && <SeloModalidade forma={a.modalidade} />}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {/* O que aconteceu, e embaixo quem fez e quando — com a foto (29/11/2026). */}
                          <div className="flex flex-col items-start gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <ResultadoCel a={a} />
                              {oSeloDeSituacaoAcrescenta(a) && (
                                <Badge className={`whitespace-nowrap ${corDoStatus(a)}`}>{rotuloDoStatus(a)}</Badge>
                              )}
                            </div>
                            <QuemFezCel a={a} />
                          </div>
                        </td>
                        <td className="max-w-[360px] px-4 py-3">
                          <span className="flex items-center gap-2">
                            {rotulo && <span className="min-w-0 truncate text-xs font-medium text-foreground/80">{rotulo}</span>}
                            <AnexosCel a={a} />
                          </span>
                          <span className="line-clamp-2 text-muted-foreground">{a.descricao}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <DataDaTriagemCel a={a} />
                            <QuemTriouCel a={a} />
                            <EsperaCel a={a} />
                          </div>
                        </td>
                        <td className="px-4 py-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {/* 44 px também no computador (15/09/2026): o `sm` tinha 36. */}
                            {podeEditar && faltaConcluir(a) && (
                              <Button
                                variant="outline"
                                className="md:h-11"
                                onClick={(e) => { e.stopPropagation(); setFecharAlvo({ id: a.id, acao: 'CONCLUIR' }); }}
                              >
                                <CheckCircle2 className="h-4 w-4" /> Concluir
                              </Button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => abrirMenu(e, a)}
                              aria-label={`Ações do atendimento de ${a.filiado.nomeCompleto}`}
                              className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-sm text-muted-foreground">{data?.total ?? 0} atendimento(s) · página {data?.page ?? 1} de {totalPaginas}</p>
            <div className="flex gap-2">
              <Button variant="outline" className="md:h-9" disabled={page <= 1 || isFetching} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft className="h-4 w-4" /> Anterior</Button>
              <Button variant="outline" className="md:h-9" disabled={page >= totalPaginas || isFetching} onClick={() => setPage((p) => Math.min(totalPaginas, p + 1))}>Próxima <ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </>
      )}

      {/* Menu de ações (…) */}
      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} />
          <div
            role="menu"
            className="fixed z-50 w-56 animate-surgir-leve overflow-hidden rounded-lg border bg-card py-1 shadow-xl"
            style={{ top: menu.top, left: menu.left }}
          >
            <button type="button" role="menuitem" onClick={() => { setDetalheId(menu.a.id); setMenu(null); }} className={menuItem}><Eye className="h-4 w-4 text-muted-foreground" /> Ver detalhes</button>
            {podeEditar && (
              <>
                {!menu.a.desfecho && (
                  <button type="button" role="menuitem" onClick={() => abrirDesfecho(menu.a)} className={menuItem}><Gavel className="h-4 w-4 text-brand-700 dark:text-brand-400" /> Registrar desfecho</button>
                )}
                {menu.a.desfecho && menu.a.status === 'PENDENTE' && (
                  <button type="button" role="menuitem" onClick={() => { setFecharAlvo({ id: menu.a.id, acao: 'CONCLUIR' }); setMenu(null); }} className={menuItem}><CheckCircle2 className="h-4 w-4 text-emerald-600" /> {rotuloDoConcluirNoMenu(menu.a)}</button>
                )}
                {menu.a.status !== 'PENDENTE' && (
                  <button type="button" role="menuitem" onClick={() => { setReabrirAlvo(menu.a); setMenu(null); }} className={menuItem}><RotateCcw className="h-4 w-4 text-muted-foreground" /> Reabrir</button>
                )}
                {/* Concluído não vira cancelado direto: reabre antes. */}
                {menu.a.status === 'PENDENTE' && (
                  <button type="button" role="menuitem" onClick={() => { setFecharAlvo({ id: menu.a.id, acao: 'CANCELAR' }); setMenu(null); }} className={`${menuItem} text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/20`}><XCircle className="h-4 w-4" /> Cancelar atendimento</button>
                )}
              </>
            )}
            {ehAdmin && (
              <button type="button" role="menuitem" onClick={() => { setExcluirAlvo(menu.a); setMenu(null); }} className={`${menuItem} border-t text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30`}><Trash2 className="h-4 w-4" /> Excluir atendimento</button>
            )}
          </div>
        </>
      )}

      {/* Filtros no celular — a mesma gaveta da Agenda */}
      <Sheet open={filtrosAbertos} onClose={() => setFiltrosAbertos(false)} side="bottom" className="sm:hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-semibold">Filtros</p>
          <button
            type="button"
            onClick={() => setFiltrosAbertos(false)}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
            aria-label="Fechar filtros"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">{controles}</div>
        <div className="flex gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {filtrosNoBotao > 0 && (
            <Button variant="outline" className="flex-1" onClick={limparFiltros}>
              Limpar
            </Button>
          )}
          <Button className="flex-1" onClick={() => setFiltrosAbertos(false)}>
            Ver {data?.total ?? 0} atendimento{data?.total === 1 ? '' : 's'}
          </Button>
        </div>
      </Sheet>

      {/* Modais / gavetas */}
      <NovoAtendimentoDrawer open={novo} onClose={() => setNovo(false)} onCriado={invalidar} />
      <AtendimentoDrawer
        atendimentoId={detalheId}
        open={!!detalheId}
        onClose={() => setDetalheId(null)}
        onMudou={invalidar}
        onRegistrarDesfecho={(a) => { setDetalheId(null); setDesfechoAlvo(a); }}
      />
      <RegistrarDesfechoModal
        open={!!desfechoAlvo}
        atendimento={desfechoAlvo}
        onClose={() => setDesfechoAlvo(null)}
        onRegistrado={(resultado) => {
          invalidar();
          /*
            SÓ O RESOLVIDO NO ATO PERGUNTA "CONCLUIR AGORA?". O encaminhado ainda
            não terminou: a demanda acaba quando a consulta for registrada, e
            desde 15/09/2026 o atendimento fecha junto com ela.
          */
          if (desfechoAlvo && resultado === 'RESOLVIDO_ATO') setPromptConcluir({ id: desfechoAlvo.id });
        }}
      />

      {/* Prompt: concluir agora? */}
      <ConfirmDialog
        open={!!promptConcluir}
        title="Desfecho registrado"
        icon={<CheckCircle2 className="h-6 w-6" />}
        description={
          <>O atendimento foi resolvido no ato. Quer marcar como <strong>concluído</strong> agora? Se ainda falta algo, deixe pendente.</>
        }
        confirmLabel="Concluir agora"
        cancelLabel="Deixar pendente"
        loading={concluirAgora.isPending}
        onConfirm={() => { if (promptConcluir) concluirAgora.mutate(promptConcluir.id); }}
        onClose={() => setPromptConcluir(null)}
      />

      <FecharAtendimentoModal
        atendimentoId={fecharAlvo?.id ?? null}
        acao={fecharAlvo?.acao ?? null}
        onClose={() => setFecharAlvo(null)}
        onFechado={() => { if (fecharAlvo) invalidarApontando(fecharAlvo.id); }}
      />
      <ReabrirAtendimentoDialog
        alvo={reabrirAlvo ? { id: reabrirAlvo.id, numero: reabrirAlvo.numero, status: reabrirAlvo.status } : null}
        onClose={() => setReabrirAlvo(null)}
        onReaberto={() => { if (reabrirAlvo) invalidarApontando(reabrirAlvo.id); }}
      />

      {/* Excluir atendimento (Administrador) */}
      <ConfirmDialog
        open={!!excluirAlvo}
        variant="destructive"
        title="Excluir atendimento"
        icon={<Trash2 className="h-6 w-6" />}
        description={
          <>
            Excluir o atendimento <strong>#{excluirAlvo?.numero}</strong> de <strong>{excluirAlvo?.filiado.nomeCompleto}</strong>?
            Os <strong>anexos</strong> serão removidos; eventuais <strong>consultas já criadas na Agenda</strong> permanecem
            (apenas perdem o vínculo com esta triagem). Esta ação é <strong>irreversível</strong>.
          </>
        }
        confirmLabel="Excluir atendimento"
        loading={excluir.isPending}
        onConfirm={() => excluirAlvo && excluir.mutate(excluirAlvo.id)}
        onClose={() => setExcluirAlvo(null)}
      />
    </div>
  );
}

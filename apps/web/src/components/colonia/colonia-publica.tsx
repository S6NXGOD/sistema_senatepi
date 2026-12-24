'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ticket, Phone, AlertTriangle, Sun, Waves,
  UserCheck, UserX, ArrowRight, ArrowLeft, CalendarCheck2, CalendarX2, Clock, Ban, Sparkles,
  MapPin, Clock3, Instagram, X, Navigation, Eye, Check, Info, CalendarRange,
} from 'lucide-react';
import { toast } from 'sonner';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { Card, CardContent } from '@/components/ui/card';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  getDisponibilidade, getPrevia, lotesComSorteio, lotesPorExtenso, partesData, SECRETARIA, AVISO_NOSHOW_24H,
  vagaDoSorteioDe, ApresentacaoTemporada, Disponibilidade, LocalTemporada, LoteDisp, QuartoDisp,
} from '@/lib/colonia';
import {
  acomodacaoDe, contar, noitesEntre, opcoesDeAcomodacao, palavrasDaTemporada, rotuloNoites, tituloDoSorteio,
  vagasDeSorteio, type OpcaoDeAcomodacao,
} from '@/lib/colonia-temporada';
import { CheckoutModal, TipoCheckout } from '@/components/colonia/checkout-modal';
import { ChipsDeComodidades, LinhaDasCamas, iconeDaComodidade, iconeDoTipo } from '@/components/colonia/comodidades';
import { tenant } from '@/tenant.config';
import { V } from '@/lib/vocabulario';

const WHATSAPP_MSG = `Olá! Gostaria de saber mais informações sobre como me filiar ao ${tenant.sigla}.`;
const WHATSAPP_URL = `https://wa.me/${SECRETARIA.whatsappNumero}?text=${encodeURIComponent(WHATSAPP_MSG)}`;

export type Opcao = OpcaoDeAcomodacao<QuartoDisp>;

/** As opções que o filiado escolhe num lote ("Chalé com ar"), na ordem do menor número. */
export function opcoesDoLote(quartos: QuartoDisp[], temporada: ApresentacaoTemporada): Opcao[] {
  return opcoesDeAcomodacao(quartos, (q) => acomodacaoDe(q, temporada));
}

// Puras, na biblioteca (o teste não carrega a página): a vaga do sorteio e
// em quantos lotes há sorteio. Reexportadas para quem já as importava daqui.
export { lotesComSorteio, vagaDoSorteioDe };

/** O que o filiado tocou num lote: a opção a reservar (ou a fila do sorteio). */
export interface Escolha {
  lote: LoteDisp['lote'];
  tipo: TipoCheckout;
  quarto?: QuartoDisp;
  opcao?: Opcao;
  quartosDoLote: QuartoDisp[];
}

/** Glifo oficial do WhatsApp (inline para respeitar CSP e permitir cor via currentColor). */
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.002-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

/**
 * A página pública da colônia — e, com `previa`, a MESMA página para a
 * diretoria conferir uma temporada antes de abrir o link (23/12/2026): sem a
 * pergunta de filiado, com uma faixa dizendo que é prévia e sem reservar.
 */
export function ColoniaPublica({ slug, previa }: { slug?: string; previa?: string }) {
  const qc = useQueryClient();
  const [etapa, setEtapa] = useState<'gate' | 'vitrine'>(previa ? 'vitrine' : 'gate');
  const [naoFiliado, setNaoFiliado] = useState(false);
  const [checkout, setCheckout] = useState<Escolha | null>(null);

  const { data, isLoading, error } = useQuery({
    // Cabeça literal: a prévia é a mesma vitrine, só muda de onde vem.
    queryKey: ['colonia-disponibilidade', previa ? `previa:${previa}` : slug ?? 'ativa'],
    queryFn: () => (previa ? getPrevia(previa) : getDisponibilidade(slug)),
    enabled: etapa === 'vitrine',
    retry: false,
  });

  const status = (error as any)?.response?.status;
  const indisponivel = status === 403 || status === 404;
  const temporada = data?.temporada;

  function escolher(e: Escolha) {
    if (previa) {
      toast.info('Isto é a prévia: as reservas abrem quando o link da temporada for ativado.');
      return;
    }
    setCheckout(e);
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50/60 via-background to-background dark:from-brand-900/10">
      <CabecalhoDaColonia />

      {previa && (
        <div className="border-b border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/60 dark:text-amber-200">
          <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2 text-sm">
            <Eye className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <strong>Prévia</strong> — é assim que o filiado verá.{' '}
              {temporada ? (temporada.status === 'ATIVA' ? 'O link está aberto.' : 'O link ainda está fechado.') : ''}
            </span>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
        {/* ETAPA 1 — GATEKEEPER */}
        {etapa === 'gate' && (
          <div className="mx-auto max-w-lg animate-fade-in">
            <Card className="overflow-hidden">
              {/* Banner com vibe de férias */}
              <div className="relative isolate overflow-hidden bg-gradient-to-br from-brand-800 to-brand-600 px-8 py-10 text-center text-white">
                <Sun className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 text-white/10" />
                <Waves className="pointer-events-none absolute -bottom-8 -left-6 h-28 w-28 text-white/10" />
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
                  <Sun className="h-9 w-9" />
                </div>
                <h1 className="text-2xl font-bold sm:text-3xl">Colônia de Férias {tenant.sigla}</h1>
                <p className="mt-2 text-sm text-white/90 sm:text-base">
                  Descanso, lazer e boas memórias para você e sua família.
                </p>
              </div>

              <CardContent className="space-y-5 p-8 text-center">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">Você é filiado ativo do {tenant.sigla}?</h2>
                  <p className="text-sm text-muted-foreground">As reservas são exclusivas para {V.filiados} ativos.</p>
                </div>
                <div className="flex flex-col gap-3">
                  <Button size="lg" className="h-12 text-base" onClick={() => setEtapa('vitrine')}>
                    <UserCheck className="h-5 w-5" /> Sou {V.Filiado} Ativo <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button size="lg" variant="outline" className="h-12 text-base" onClick={() => setNaoFiliado(true)}>
                    <UserX className="h-5 w-5" /> Ainda não sou filiado
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  A condição de filiado ativo é verificada no momento do check-in.
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ETAPA 2 — VITRINE */}
        {etapa === 'vitrine' && (
          <div className="animate-fade-in space-y-6 pb-28 sm:pb-6">
            {isLoading && (
              <Carregando texto="Carregando as vagas…" className="space-y-4">
                <Esqueleto className="h-28 w-full rounded-xl" />
                <Esqueleto className="h-48 w-full rounded-xl" />
                <Esqueleto className="h-48 w-full rounded-xl" />
              </Carregando>
            )}

            {indisponivel && (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
                  <AlertTriangle className="h-10 w-10 text-amber-500" />
                  <p className="text-lg font-semibold">Reservas indisponíveis</p>
                  <p className="max-w-md text-sm text-muted-foreground">
                    Não há campanha aberta no momento. Acompanhe os canais oficiais do {tenant.sigla} para a próxima temporada.
                  </p>
                  {!previa && (
                    <Button variant="outline" className="mt-2" onClick={() => setEtapa('gate')}>
                      <ArrowLeft className="h-4 w-4" /> Voltar ao início
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {data && (
              <VitrineDaColonia
                data={data}
                onEscolher={escolher}
                onVoltar={previa ? undefined : () => setEtapa('gate')}
              />
            )}
          </div>
        )}
      </main>

      {/* Overlay bloqueante — não filiado (conversão via WhatsApp) */}
      {naoFiliado && (
        <div
          className="fixed inset-0 z-50 flex animate-overlay-entrar items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setNaoFiliado(false)}
        >
          <Card className="w-full max-w-md animate-dialogo-entrar" onClick={(e) => e.stopPropagation()}>
            <CardContent className="p-6 text-center sm:p-8">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand-50 dark:bg-brand-900/30">
                <Sparkles className="h-8 w-8 text-brand-800 dark:text-brand-400" />
              </div>
              <h3 className="text-xl font-bold">Que tal fazer parte do {tenant.sigla}?</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                As reservas da Colônia são um dos muitos benefícios exclusivos para filiados ativos. Fale com a nossa
                secretaria e descubra como se filiar — é rápido e acolhedor!
              </p>

              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 flex items-center justify-center gap-3 rounded-xl bg-[#25D366] px-5 py-3.5 font-semibold text-white shadow-sm transition-transform hover:scale-[1.02] hover:bg-[#20bd5a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/50"
              >
                <WhatsAppIcon className="h-6 w-6" /> Falar no WhatsApp
              </a>

              <a
                href={SECRETARIA.telefoneHref}
                className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-input px-5 py-3 font-semibold hover:bg-muted"
              >
                <Phone className="h-5 w-5 text-brand-800 dark:text-brand-400" /> Ligar para a Secretaria
              </a>

              {/* Endereço + horário de atendimento */}
              <div className="mt-4 space-y-2 rounded-xl bg-muted/50 p-4 text-left text-sm">
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-800 dark:text-brand-400" />
                  <span>{SECRETARIA.endereco}</span>
                </p>
                <p className="flex items-start gap-2">
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-brand-800 dark:text-brand-400" />
                  <span>{SECRETARIA.horario}</span>
                </p>
                <p className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-brand-800 dark:text-brand-400" />
                  <span>{SECRETARIA.telefone}</span>
                </p>
              </div>

              <Button variant="ghost" className="mt-4 w-full" onClick={() => setNaoFiliado(false)}>
                Voltar
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modal de checkout */}
      {checkout && data && (
        <CheckoutModal
          slug={data.temporada.slug}
          campanha={data.temporada.nome}
          temporada={data.temporada}
          vagaDoSorteio={vagaDoSorteioDe(data, checkout.lote.id)}
          variosSorteios={lotesComSorteio(data) > 1}
          lote={checkout.lote}
          tipo={checkout.tipo}
          quarto={checkout.quarto}
          opcao={checkout.opcao}
          quartosDoLote={checkout.quartosDoLote}
          onClose={() => setCheckout(null)}
          onReservado={() => qc.invalidateQueries({ queryKey: ['colonia-disponibilidade'] })}
        />
      )}
    </div>
  );
}

/** O topo da página da colônia: a logo da casa e o claro/escuro. */
export function CabecalhoDaColonia() {
  return (
    <header className="sticky top-0 z-30 border-b bg-card/80 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <Logo orientation="horizontal" variant="auto" className="h-9" />
          <span className="hidden text-sm font-medium text-muted-foreground sm:inline">· Colônia de Férias</span>
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}

/**
 * A VITRINE — o que o filiado vê depois de dizer que é filiado: o nome da
 * temporada, onde fica, as acomodações, o "Bom saber", os lotes e o sorteio.
 * A MESMA peça para a página real, para a prévia de uma temporada salva e
 * para a prévia AO VIVO da configuração (24/12/2026) — "prévia lê a mesma
 * regra": a diretoria confere exatamente o que vai ao ar.
 */
export function VitrineDaColonia({ data, onEscolher, onVoltar, semDatas = false }: {
  data: Disponibilidade;
  onEscolher: (e: Escolha) => void;
  onVoltar?: () => void;
  /** Prévia ao vivo antes de escolher o 1º check-in: os lotes ainda não existem. */
  semDatas?: boolean;
}) {
  const temporada = data.temporada;
  // A lista de acomodações é a mesma em todos os lotes: a de um lote de
  // SEMPRE descreve a temporada (no lote só de sorteio todas são sorteadas, e
  // a página diria "por sorteio" de todas). Só há lotes de sorteio? Ele mesmo.
  const descreve = data.lotes.find((l) => !l.lote.sorteio) ?? data.lotes[0];
  const opcoes = opcoesDoLote(descreve?.quartos ?? [], temporada);
  // "seu chalé" quando todas são chalés; "sua acomodação" quando os tipos se misturam.
  const palavras = palavrasDaTemporada(opcoes.map((o) => o.tipo));
  // Os lotes só de sorteio (o fim de semana) e as vagas de sorteio dos outros
  // (julho: o quarto 6). Nenhum dos dois → sem sorteio na página.
  const lotesDeSorteio = data.lotes.filter((l) => l.lote.sorteio).map((l) => l.lote.numero);
  const vagas = vagasDeSorteio(data.lotes.filter((l) => !l.lote.sorteio).flatMap((l) => l.quartos), (q) => acomodacaoDe(q, temporada));
  const tituloSorteio = lotesDeSorteio.length ? `Sorteio ${lotesPorExtenso(lotesDeSorteio)}` : tituloDoSorteio(vagas);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {onVoltar && (
            <Button variant="ghost" size="icon" onClick={onVoltar} aria-label="Voltar" title="Voltar">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <div className="min-w-0">
            <h1 className="break-words text-xl font-bold sm:text-2xl">{temporada.nome || 'Nova temporada'}</h1>
            <p className="text-sm text-muted-foreground">Escolha um lote e reserve {palavras.seu} {palavras.singular}</p>
          </div>
        </div>
        {temporada.status !== 'INATIVA' && (
          <Badge className="bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-400">
            Reservas abertas
          </Badge>
        )}
      </div>

      {/* Onde fica: foto, cidade, o que tem por perto e o mapa — da temporada */}
      <LocalizacaoCard local={temporada.local} />

      {/* As acomodações: o que cada opção tem, antes de escolher o lote */}
      <AcomodacoesCard opcoes={opcoes} />

      {/* Bom saber antes de ir — o que a diretoria escreveu (24/12/2026) */}
      <BomSaberCard avisos={temporada.avisos ?? []} />

      {/* Aviso do prazo de cancelamento (Termo de No-Show) */}
      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
        <Clock className="mt-0.5 h-4 w-4 shrink-0" />
        <span><strong>Importante:</strong> {AVISO_NOSHOW_24H}</span>
      </div>

      {semDatas ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <CalendarRange className="h-6 w-6" />
          <p>Os lotes aparecem aqui quando você escolher o dia do primeiro check-in.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.lotes.map((l) => (
            <LoteCard
              key={l.lote.id}
              l={l}
              temporada={temporada}
              onEscolher={(tipo, quarto, opcao) => onEscolher({ lote: l.lote, tipo, quarto, opcao, quartosDoLote: l.quartos })}
            />
          ))}
        </div>
      )}

      {/* Sorteio — float fechável no rodapé (some após a data; só se a temporada tem sorteio) */}
      {tituloSorteio && (
        <SorteioFloat titulo={tituloSorteio} dataSorteio={temporada.dataSorteio} porLote={lotesDeSorteio.length > 0} />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Card de Lote — DATA/HORÁRIO em destaque máximo
// ---------------------------------------------------------------------------

function LoteCard({ l, temporada, onEscolher }: {
  l: LoteDisp;
  temporada: ApresentacaoTemporada;
  onEscolher: (tipo: TipoCheckout, quarto?: QuartoDisp, opcao?: Opcao) => void;
}) {
  const ini = partesData(l.lote.dataInicio);
  const fim = partesData(l.lote.dataFim);
  const vagasDiretas = l.quartos.filter((q) => q.disponivel).length;
  // Lote só de sorteio (24/12/2026): não há reserva direta para esgotar.
  const soSorteio = !!l.lote.sorteio;
  const livresNoSorteio = l.sorteioLivres ?? l.quartos.filter((q) => q.modoReserva === 'SORTEIO_OU_MANUAL').length;
  // Um botão por opção que se reserva direto. Opção só de sorteio não tem
  // botão — o sorteio tem o dele. "Esgotado" é só para o que acabou.
  const opcoes = opcoesDoLote(l.quartos, temporada).filter((o) => o.unidades.some((q) => q.modoReserva === 'RESERVA_DIRETA'));
  const noites = noitesEntre(l.lote.dataInicio, l.lote.dataFim);

  return (
    <Card className={`flex flex-col overflow-hidden ${soSorteio ? 'border-amber-300 dark:border-amber-900/60' : ''}`}>
      {/* Faixa: número do lote + status */}
      <div className={`flex items-center justify-between border-b px-4 py-2.5 ${soSorteio ? 'bg-amber-50 dark:bg-amber-950/30' : 'bg-muted/40'}`}>
        <span className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Lote {l.lote.numero}</span>
        <StatusBadge l={l} />
      </div>

      {/* HERO — Check-in / Check-out em destaque */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1 px-3 py-5">
        <DataBloco rotulo="Check-in" Icon={CalendarCheck2} partes={ini} />
        <div className="flex flex-col items-center gap-1 self-center text-muted-foreground">
          <ArrowRight className="h-5 w-5" />
          <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">{rotuloNoites(noites)}</span>
        </div>
        <DataBloco rotulo="Check-out" Icon={CalendarX2} partes={fim} />
      </div>

      {/* Vagas disponíveis */}
      <div className="px-4 pb-1 text-center text-xs font-semibold">
        {l.esgotado ? (
          <span className="text-muted-foreground">{soSorteio ? 'Vagas do sorteio preenchidas' : 'Sem vagas disponíveis'}</span>
        ) : soSorteio ? (
          <span className="text-amber-700 dark:text-amber-400">
            {livresNoSorteio} {livresNoSorteio === 1 ? 'vaga' : 'vagas'} por sorteio
          </span>
        ) : vagasDiretas > 0 ? (
          <span className="text-brand-800 dark:text-brand-400">
            {vagasDiretas} {vagasDiretas === 1 ? 'vaga disponível' : 'vagas disponíveis'}
          </span>
        ) : l.sorteioHabilitado ? (
          <span className="text-amber-600 dark:text-amber-400">Vagas diretas esgotadas — sorteio aberto</span>
        ) : null}
      </div>

      {/* Ações */}
      <CardContent className="mt-auto space-y-2 border-t bg-muted/20 p-4">
        {l.esgotado ? (
          <div className="flex h-12 items-center justify-center gap-2 rounded-lg bg-muted text-sm font-semibold text-muted-foreground">
            <Ban className="h-4 w-4" /> Lote Esgotado
          </div>
        ) : (
          <>
            {opcoes.map((o, i) => {
              // A primeira livre da opção; se outra pessoa a tomar no mesmo
              // segundo, o servidor dá a próxima igual.
              const livre = o.unidades.find((q) => q.modoReserva === 'RESERVA_DIRETA' && q.disponivel);
              const Icone = o.destaque ? iconeDaComodidade(o.destaque) : iconeDoTipo(o.tipo);
              return livre ? (
                <AcaoBtn
                  key={o.chave}
                  Icon={Icone}
                  texto={`Reservar ${o.titulo}`}
                  variant={i === 0 ? 'default' : 'secondary'}
                  onClick={() => onEscolher('RESERVA', livre, o)}
                />
              ) : (
                <LinhaEsgotada key={o.chave} Icon={Icone} texto={`${o.titulo} — esgotado`} />
              );
            })}

            {l.sorteioHabilitado && (
              <AcaoBtn
                Icon={Ticket}
                texto="Entrar no Sorteio"
                className="bg-amber-500 text-white shadow hover:bg-amber-600"
                onClick={() => onEscolher('SORTEIO')}
              />
            )}
            {soSorteio && l.sorteioHabilitado && (
              <p className="text-center text-[11px] leading-snug text-muted-foreground">
                Este lote não tem reserva direta: concorre quem se inscrever.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function DataBloco({ rotulo, Icon, partes }: { rotulo: string; Icon: any; partes: ReturnType<typeof partesData> }) {
  return (
    <div className="text-center">
      <div className="mb-1 flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {rotulo}
      </div>
      <div className="text-4xl font-extrabold leading-none tracking-tight text-foreground">{partes.dia}</div>
      <div className="text-sm font-bold uppercase text-brand-800 dark:text-brand-400">{partes.mes}</div>
      <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-900 dark:bg-brand-900/40 dark:text-brand-400">
        <Clock className="h-3 w-3" /> {partes.hora}
      </div>
      <div className="mt-1 text-[11px] text-muted-foreground">{partes.diaSemana}</div>
    </div>
  );
}

function AcaoBtn({
  Icon, texto, onClick, variant, className,
}: {
  Icon: any; texto: string; onClick: () => void;
  variant?: 'default' | 'secondary'; className?: string;
}) {
  return (
    <Button
      variant={variant}
      onClick={onClick}
      className={`h-12 w-full !whitespace-normal px-2 text-center text-sm font-semibold leading-tight ${className ?? ''}`}
    >
      <Icon className="h-4 w-4 shrink-0" /> {texto}
    </Button>
  );
}

function LinhaEsgotada({ Icon, texto }: { Icon: any; texto: string }) {
  return (
    <div className="flex h-12 w-full items-center justify-center gap-2 rounded-md border border-dashed border-border text-xs font-medium text-muted-foreground">
      <Icon className="h-3.5 w-3.5" /> {texto}
    </div>
  );
}

function StatusBadge({ l }: { l: LoteDisp }) {
  if (l.esgotado) return <Badge className="bg-muted text-muted-foreground">Esgotado</Badge>;
  if (l.lote.sorteio)
    return (
      <Badge className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        <Ticket className="h-3 w-3" /> Por sorteio
      </Badge>
    );
  if (l.sorteioHabilitado)
    return <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">Sorteio aberto</Badge>;
  return <Badge className="bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-400">Disponível</Badge>;
}

// ---------------------------------------------------------------------------
// As acomodações (24/12/2026): o que cada opção tem, uma vez só, no alto —
// e não repetido em cada lote. Antes era uma frase ("Estrutura do Quarto…")
// igual para todos; com quartos, apartamentos e chalés juntos, cada opção diz
// o que tem, quantas pessoas cabem e as camas.
// ---------------------------------------------------------------------------

function AcomodacoesCard({ opcoes }: { opcoes: Opcao[] }) {
  if (opcoes.length === 0) return null;
  return (
    <section aria-labelledby="titulo-acomodacoes" className="space-y-3">
      <h2 id="titulo-acomodacoes" className="text-lg font-bold">
        {opcoes.length === 1 ? 'A acomodação' : 'As acomodações'}
      </h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {opcoes.map((o) => {
          const Icone = iconeDoTipo(o.tipo);
          const n = o.unidades.length;
          const palavras = palavrasDaTemporada([o.tipo]);
          return (
            <li key={o.chave} className="flex flex-col gap-2.5 rounded-xl border bg-card p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-400">
                  <Icone className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-semibold leading-tight">{o.titulo}</h3>
                  <p className="text-xs text-muted-foreground">
                    {contar(n, palavras)} em cada lote
                    {o.sorteio > 0 && (o.sorteio === n ? ', por sorteio' : `, ${o.sorteio} por sorteio`)}
                  </p>
                </div>
              </div>
              <ChipsDeComodidades comodidades={o.comodidades} pequeno />
              <LinhaDasCamas d={o} />
              {o.detalhe && <p className="text-xs italic text-foreground/80">{o.detalhe}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Bom saber antes de ir (24/12/2026): as regras e dicas da temporada, que
// antes iam por WhatsApp depois da reserva ("leve roupa de cama"). Também
// saem no comprovante.
// ---------------------------------------------------------------------------

function BomSaberCard({ avisos }: { avisos: readonly string[] }) {
  if (avisos.length === 0) return null;
  return (
    <section aria-labelledby="titulo-bom-saber" className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 id="titulo-bom-saber" className="flex items-center gap-2 text-lg font-bold">
        <Info className="h-5 w-5 text-brand-700 dark:text-brand-400" /> Bom saber antes de ir
      </h2>
      <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {avisos.map((a) => (
          <li key={a} className="flex items-start gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" />
            <span>{a}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Onde fica (topo): foto, cidade, o que tem por perto e o link do mapa.
// Da TEMPORADA desde 23/12/2026 — antes, Luís Correia estava escrito aqui.
// ---------------------------------------------------------------------------

function LocalizacaoCard({ local }: { local?: LocalTemporada }) {
  // API anterior (janela de troca) ou temporada sem nada do lugar: sem card.
  if (!local || (!local.cidade && !local.fotoUrl && !local.mapaUrl && local.destaques.length === 0)) return null;
  return (
    <Card className="overflow-hidden">
      <div className={local.fotoUrl ? 'grid sm:grid-cols-2' : ''}>
        {local.fotoUrl && (
          <div className="relative min-h-[12rem] sm:min-h-full">
            <img src={local.fotoUrl} alt={local.nome} className="absolute inset-0 h-full w-full object-cover" />
            {local.cidade && (
              <span className="absolute left-3 top-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur">
                <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{local.cidade}</span>
              </span>
            )}
          </div>
        )}
        <CardContent className="flex flex-col gap-3 p-5">
          <div>
            <h2 className="text-lg font-bold">Onde você vai ficar</h2>
            <p className="text-sm text-muted-foreground">
              {local.nome}
              {!local.fotoUrl && local.cidade ? ` · ${local.cidade}` : ''}
            </p>
          </div>
          {local.destaques.length > 0 && (
            <ul className="space-y-2 text-sm">
              {local.destaques.map((d) => (
                <li key={d} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" />
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          )}
          {local.mapaUrl && (
            <a
              href={local.mapaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-800 font-semibold text-white transition-colors hover:bg-brand-700"
            >
              <Navigation className="h-4 w-4" /> Abrir no mapa
            </a>
          )}
        </CardContent>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Sorteio: float fechável no rodapé (some após a data do sorteio)
// ---------------------------------------------------------------------------

const INSTAGRAM_URL = 'https://instagram.com/senatepienfermagem';

function SorteioFloat({ titulo, dataSorteio, porLote }: {
  titulo: string;
  dataSorteio?: string | null;
  /** Há lotes só de sorteio (o fim de semana): o texto explica a inscrição, não o "esgotou". */
  porLote?: boolean;
}) {
  const [aberto, setAberto] = useState(true);

  // Após a data anunciada, o sorteio já aconteceu → não exibir mais o aviso.
  if (dataSorteio && new Date(dataSorteio).getTime() < Date.now()) return null;

  let dataFmt: string | null = null;
  if (dataSorteio) {
    const d = new Date(dataSorteio);
    const tz = { timeZone: 'America/Fortaleza' } as const;
    const semana = d.toLocaleDateString('pt-BR', { ...tz, weekday: 'long' });
    const dia = d.toLocaleDateString('pt-BR', { ...tz, day: '2-digit', month: '2-digit' });
    const hora = d.toLocaleTimeString('pt-BR', { ...tz, hour: '2-digit', minute: '2-digit' });
    dataFmt = `${semana.charAt(0).toUpperCase() + semana.slice(1)}, ${dia} às ${hora}h`;
  }

  // Recolhido: botão flutuante para reabrir o aviso.
  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-amber-500 px-4 py-3 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-105"
      >
        <Ticket className="h-4 w-4" /> Sorteio
      </button>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 p-3 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:p-0">
      <div className="mx-auto max-w-md rounded-2xl border border-amber-300 bg-amber-50 shadow-2xl dark:border-amber-900/50 dark:bg-amber-950/40 sm:max-w-sm">
        <div className="flex items-start gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/50">
            <Ticket className="h-5 w-5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="min-w-0 flex-1 text-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-amber-900 dark:text-amber-200">{titulo}</p>
              <button
                type="button"
                onClick={() => setAberto(false)}
                aria-label="Fechar aviso do sorteio"
                className="-mr-1 -mt-1 rounded-md p-1 text-amber-700/70 hover:bg-amber-100 hover:text-amber-900 dark:text-amber-300/70 dark:hover:bg-amber-900/50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {dataFmt && (
              <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                <strong>{dataFmt}</strong> — ao vivo no Instagram{' '}
                <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold underline">
                  <Instagram className="h-3.5 w-3.5" /> @senatepienfermagem
                </a>.
              </p>
            )}
            {porLote ? (
              <p className="mt-1 text-amber-800/90 dark:text-amber-300/90">
                Nesses lotes não há reserva direta: <strong>inscreva-se</strong> e concorra. Dá para se inscrever em
                mais de um sorteio — quem é sorteado em um sai das outras filas.
              </p>
            ) : (
              <p className="mt-1 text-amber-800/90 dark:text-amber-300/90">
                Vagas diretas esgotadas? <strong>Entre na fila</strong> do sorteio. Quem for sorteado é
                contatado pela equipe — se não confirmar, o próximo suplente assume.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

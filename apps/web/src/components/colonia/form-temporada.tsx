'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  CalendarRange, MapPin, BedDouble, Link2, Snowflake, Fan, Ticket, Lock, Plus, Trash2,
  ImagePlus, Loader2, Minus, RotateCcw, Navigation, Camera, Eraser, ArrowLeft, PencilLine, type LucideIcon,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { tenant } from '@/tenant.config';
import type { TemporadaPayload } from '@/lib/colonia';
import {
  NOMES_DE_UNIDADE, PeriodoConfig, RegraDePeriodos, UnidadeConfig,
  gerarPeriodos, isoTeresina, momentoCurto, noitesEntre, nomeSugerido, partesTeresina,
  plural, problemasDosPeriodos, renumerar, resumoDasUnidades, rotuloDoPeriodo, rotuloNoites, slugDoNome,
  slugValido, somarDias,
} from '@/lib/colonia-temporada';

/**
 * O FORMULÁRIO DA TEMPORADA (23/12/2026) — o mesmo para criar e para editar.
 *
 * Quatro perguntas, na ordem em que a diretoria pensa: QUANDO (escolhe o
 * primeiro check-in e os períodos saem sozinhos), ONDE (lugar, foto, mapa),
 * COMO (chalés ou quartos, com ar ou ventilador, de reserva ou de sorteio) e,
 * por último, o NOME e o LINK — que se preenchem sozinhos a partir da data.
 *
 * O que já tem reserva chega TRAVADO (o servidor recusa de novo se alguém
 * tentar): dá para acrescentar período e acomodação, nunca mudar o que um
 * filiado já reservou. Quarto, Chalé e Apartamento são masculinos — os textos
 * usam "o"/"do" sem medo.
 */

export interface EstadoInicial {
  nome: string;
  slug: string;
  localNome: string;
  localCidade: string;
  localDestaques: string;
  localMapaUrl: string;
  unidadeNome: string;
  estruturaUnidade: string;
  unidades: UnidadeConfig[];
  periodos: PeriodoConfig[];
  regra: RegraDePeriodos;
  fotoUrl: string | null;
}

export type AcaoDaFoto =
  | { tipo: 'manter' }
  | { tipo: 'nova'; arquivo: Blob }
  | { tipo: 'remover' };

export function FormTemporada({
  modo,
  inicial,
  slugTravado = false,
  uso,
  legendaDaFoto,
  salvando,
  cancelarHref,
  onSalvar,
}: {
  modo: 'nova' | 'editar';
  inicial: EstadoInicial;
  slugTravado?: boolean;
  /** O que já foi registrado na temporada (só na edição). */
  uso?: { reservas: number; inscricoes: number };
  /** "Foto da Colônia de Julho 2026" quando a foto veio da temporada anterior. */
  legendaDaFoto?: string | null;
  salvando: boolean;
  cancelarHref: string;
  onSalvar: (payload: TemporadaPayload, foto: AcaoDaFoto) => void;
}) {
  const [nome, setNome] = useState(inicial.nome);
  const [nomeTocado, setNomeTocado] = useState(modo === 'editar');
  const [slug, setSlug] = useState(inicial.slug);
  const [slugTocado, setSlugTocado] = useState(modo === 'editar');

  const [localNome, setLocalNome] = useState(inicial.localNome);
  const [localCidade, setLocalCidade] = useState(inicial.localCidade);
  const [localDestaques, setLocalDestaques] = useState(inicial.localDestaques);
  const [localMapaUrl, setLocalMapaUrl] = useState(inicial.localMapaUrl);

  const [unidadeNome, setUnidadeNome] = useState(inicial.unidadeNome);
  const [estrutura, setEstrutura] = useState(inicial.estruturaUnidade);
  const [unidades, setUnidades] = useState<UnidadeConfig[]>(inicial.unidades);

  const [periodos, setPeriodos] = useState<PeriodoConfig[]>(inicial.periodos);
  const [regra, setRegra] = useState<RegraDePeriodos>(inicial.regra);
  // Na criação o gerador manda; na edição ele só aparece se pedirem.
  const [mostrarGerador, setMostrarGerador] = useState(modo === 'nova');
  // Ajustou um período à mão? Então mexer na regra não refaz a lista sozinho.
  const [ajustados, setAjustados] = useState(false);

  const [foto, setFoto] = useState<AcaoDaFoto>({ tipo: 'manter' });
  const [fotoPrevia, setFotoPrevia] = useState<string | null>(inicial.fotoUrl);
  const inputFoto = useRef<HTMLInputElement>(null);
  const [tentouSalvar, setTentouSalvar] = useState(false);

  const algumPeriodoTravado = periodos.some((p) => p.travado);
  const unidade = unidadeNome || 'Quarto';
  const unidadeMin = unidade.toLowerCase();
  const problemas = useMemo(() => problemasDosPeriodos(periodos), [periodos]);
  const temFoto = !!fotoPrevia && foto.tipo !== 'remover';

  // QUANDO → a lista sai da regra enquanto ninguém ajustou à mão. Na edição de
  // um rascunho, os períodos refeitos herdam os ids pela posição (o servidor
  // atualiza em vez de apagar e criar de novo).
  useEffect(() => {
    if (!mostrarGerador || ajustados || algumPeriodoTravado) return;
    setPeriodos((atual) => gerarPeriodos(regra).map((p, i) => (atual[i]?.id ? { ...p, id: atual[i].id } : p)));
  }, [regra, mostrarGerador, ajustados, algumPeriodoTravado]);

  // O nome e o link seguem a data enquanto ninguém os escreveu.
  useEffect(() => {
    if (nomeTocado || !regra.primeiroCheckin) return;
    setNome(nomeSugerido(regra.primeiroCheckin));
  }, [regra.primeiroCheckin, nomeTocado]);
  useEffect(() => {
    if (slugTocado || slugTravado) return;
    setSlug(slugDoNome(nome));
  }, [nome, slugTocado, slugTravado]);

  // A URL temporária da foto escolhida não pode vazar memória.
  useEffect(() => () => { if (fotoPrevia?.startsWith('blob:')) URL.revokeObjectURL(fotoPrevia); }, [fotoPrevia]);

  function mudarRegra(parcial: Partial<RegraDePeriodos>) {
    setRegra((r) => ({ ...r, ...parcial }));
  }

  function refazerPeriodos() {
    setMostrarGerador(true);
    setAjustados(false);
  }

  function mudarPeriodo(i: number, campo: 'inicio' | 'fim', parte: 'data' | 'hora', valor: string) {
    setAjustados(true);
    setPeriodos((lista) => lista.map((p, k) => {
      if (k !== i) return p;
      const iso = campo === 'inicio' ? p.dataInicio : p.dataFim;
      const atual = iso ? partesTeresina(iso) : { data: '', hora: campo === 'inicio' ? regra.horaCheckin : regra.horaCheckout };
      const novo = { ...atual, [parte]: valor };
      if (!novo.data || !novo.hora) return p;
      const isoNovo = isoTeresina(novo.data, novo.hora);
      return campo === 'inicio' ? { ...p, dataInicio: isoNovo } : { ...p, dataFim: isoNovo };
    }));
  }

  function adicionarPeriodo() {
    setAjustados(true);
    setPeriodos((lista) => {
      // O novo entra no dia em que o último sai, com a mesma duração da regra.
      const ultimo = lista
        .filter((p) => !Number.isNaN(Date.parse(p.dataFim)))
        .sort((a, b) => Date.parse(a.dataFim) - Date.parse(b.dataFim))
        .at(-1);
      const entra = ultimo ? partesTeresina(ultimo.dataFim).data : regra.primeiroCheckin;
      if (!entra) return [...lista, { dataInicio: '', dataFim: '' }];
      const sai = somarDias(entra, regra.noites);
      return [...lista, { dataInicio: isoTeresina(entra, regra.horaCheckin), dataFim: isoTeresina(sai, regra.horaCheckout) }];
    });
  }

  function removerPeriodo(i: number) {
    setAjustados(true);
    setPeriodos((lista) => lista.filter((_, k) => k !== i));
  }

  function mudarUnidade(i: number, parcial: Partial<UnidadeConfig>) {
    setUnidades((lista) => lista.map((u, k) => (k === i ? { ...u, ...parcial } : u)));
  }

  function adicionarUnidade() {
    setUnidades((lista) => {
      // A nova repete a climatização da última — quem acrescenta chalé costuma acrescentar igual.
      const clima = lista.at(-1)?.climatizacao ?? 'AR_CONDICIONADO';
      return renumerar([...lista, { numero: 0, climatizacao: clima, modoReserva: 'RESERVA_DIRETA', travada: false }]);
    });
  }

  function removerUnidade(i: number) {
    setUnidades((lista) => renumerar(lista.filter((_, k) => k !== i)));
  }

  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) {
      toast.error('Escolha uma imagem (JPG, PNG ou WebP).');
      return;
    }
    const reduzida = await reduzirFoto(arquivo).catch(() => arquivo);
    if (reduzida.size > 10 * 1024 * 1024) {
      toast.error('A foto passa de 10 MB. Escolha uma menor.');
      return;
    }
    setFoto({ tipo: 'nova', arquivo: reduzida });
    setFotoPrevia(URL.createObjectURL(reduzida));
  }

  function tirarFoto() {
    setFoto({ tipo: 'remover' });
    setFotoPrevia(null);
  }

  function limparLocal() {
    setLocalNome('');
    setLocalCidade('');
    setLocalDestaques('');
    setLocalMapaUrl('');
    tirarFoto();
  }

  function errosDoFormulario(): string[] {
    const erros: string[] = [];
    if (periodos.length === 0)
      erros.push(regra.primeiroCheckin ? 'Informe ao menos um lote.' : 'Escolha a data do primeiro check-in.');
    if (problemas.size) {
      const [i, frase] = [...problemas.entries()][0];
      erros.push(`Confira o ${rotuloDoPeriodo(periodos[i], i, algumPeriodoTravado).toLowerCase()}: ${frase}`);
    }
    if (unidades.length === 0) erros.push(`Informe ao menos um ${unidadeMin}.`);
    if (nome.trim().length < 3) erros.push('Dê um nome à temporada.');
    if (!slugValido(slug)) erros.push('O link público usa letras minúsculas sem acento, números e hífen (ex.: janeiro-2027).');
    if (localMapaUrl.trim() && !/^https?:\/\//i.test(localMapaUrl.trim()))
      erros.push('O link do mapa precisa começar com https:// (copie do Google Maps).');
    return erros;
  }

  function salvar() {
    setTentouSalvar(true);
    const erros = errosDoFormulario();
    if (erros.length) {
      toast.error(erros[0]);
      return;
    }
    const texto = (v: string) => v.trim() || null;
    onSalvar(
      {
        nome: nome.trim(),
        slug,
        localNome: texto(localNome),
        localCidade: texto(localCidade),
        localDestaques: texto(localDestaques),
        localMapaUrl: texto(localMapaUrl),
        unidadeNome,
        estruturaUnidade: texto(estrutura),
        periodos: periodos.map((p) => ({ ...(p.id ? { id: p.id } : {}), dataInicio: p.dataInicio, dataFim: p.dataFim })),
        unidades: unidades.map((u) => ({ numero: u.numero, climatizacao: u.climatizacao, modoReserva: u.modoReserva })),
      },
      foto,
    );
  }

  const erroVisivel = tentouSalvar ? errosDoFormulario()[0] : null;
  const temSorteio = unidades.some((u) => u.modoReserva === 'SORTEIO_OU_MANUAL');
  const localPreenchido = !!(localNome || localCidade || localDestaques || localMapaUrl || temFoto);

  return (
    <div className="space-y-5 pb-32 md:pb-0">
      {modo === 'editar' && uso && uso.reservas + uso.inscricoes > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Esta temporada já tem{' '}
            <strong className="text-foreground">
              {uso.reservas > 0
                ? `${uso.reservas} ${uso.reservas === 1 ? 'reserva' : 'reservas'}`
                : `${uso.inscricoes} ${uso.inscricoes === 1 ? 'inscrição' : 'inscrições'} no sorteio`}
            </strong>.
            O que tem reserva fica travado: dá para <strong className="text-foreground">acrescentar</strong> lotes e {plural(unidade, 2)},
            não para mudar o que já foi reservado. Lugar, foto e textos mudam à vontade.
          </span>
        </div>
      )}

      {/* ---------------- 1. QUANDO ---------------- */}
      <Secao numero={1} Icon={CalendarRange} titulo="Quando" subtitulo="Cada lote é um período de hospedagem, do check-in ao check-out, no horário de Teresina.">
        {mostrarGerador && !algumPeriodoTravado && (
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3 lg:grid-cols-5">
            <Campo rotulo="Primeiro check-in" className="col-span-2 lg:col-span-1">
              <Input type="date" value={regra.primeiroCheckin} onChange={(e) => mudarRegra({ primeiroCheckin: e.target.value })} />
            </Campo>
            <Campo rotulo="Lotes" grupo>
              <Contador rotulo="lotes" valor={regra.quantidade} min={1} max={30} onChange={(v) => mudarRegra({ quantidade: v })} />
            </Campo>
            <Campo rotulo="Noites em cada" grupo>
              <Contador rotulo="noites" valor={regra.noites} min={1} max={14} onChange={(v) => mudarRegra({ noites: v })} />
            </Campo>
            <Campo rotulo="Entrada">
              <Input type="time" value={regra.horaCheckin} onChange={(e) => e.target.value && mudarRegra({ horaCheckin: e.target.value })} />
            </Campo>
            <Campo rotulo="Saída">
              <Input type="time" value={regra.horaCheckout} onChange={(e) => e.target.value && mudarRegra({ horaCheckout: e.target.value })} />
            </Campo>
            {ajustados && regra.primeiroCheckin && (
              <div className="col-span-2 lg:col-span-5">
                <button type="button" onClick={refazerPeriodos} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-800 hover:underline dark:text-brand-400">
                  <RotateCcw className="h-3.5 w-3.5" /> Refazer a lista com estas regras (desfaz os ajustes à mão)
                </button>
              </div>
            )}
          </div>
        )}

        {periodos.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            {regra.primeiroCheckin ? 'Nenhum lote.' : 'Escolha a data do primeiro check-in: os lotes aparecem aqui, um atrás do outro.'}
          </p>
        ) : (
          <ol className="space-y-2">
            {periodos.map((p, i) => (
              <LinhaPeriodo
                key={p.id ?? `novo-${i}`}
                rotulo={rotuloDoPeriodo(p, i, algumPeriodoTravado)}
                periodo={p}
                problema={problemas.get(i)}
                onMudar={(campo, parte, valor) => mudarPeriodo(i, campo, parte, valor)}
                onRemover={periodos.length > 1 ? () => removerPeriodo(i) : undefined}
              />
            ))}
          </ol>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="button" variant="outline" size="sm" onClick={adicionarPeriodo} disabled={!regra.primeiroCheckin && periodos.length === 0}>
            <Plus className="h-4 w-4" /> Adicionar lote
          </Button>
          {!mostrarGerador && !algumPeriodoTravado && (
            <button type="button" onClick={refazerPeriodos} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-800 hover:underline dark:text-brand-400">
              <RotateCcw className="h-3.5 w-3.5" /> Refazer todos a partir de uma data
            </button>
          )}
        </div>
      </Secao>

      {/* ---------------- 2. ONDE ---------------- */}
      <Secao
        numero={2}
        Icon={MapPin}
        titulo="Onde"
        subtitulo="O que o filiado vê no alto da página da colônia."
        acao={modo === 'nova' && localPreenchido ? (
          <button type="button" onClick={limparLocal} className="inline-flex shrink-0 items-center gap-1 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
            <Eraser className="h-3.5 w-3.5" /> Outro lugar? Limpar
          </button>
        ) : undefined}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Foto */}
          <div className="space-y-2">
            <div className="relative aspect-[16/10] overflow-hidden rounded-xl border bg-muted">
              {temFoto ? (
                <>
                  <img src={fotoPrevia!} alt="Foto do lugar" className="absolute inset-0 h-full w-full object-cover" />
                  {legendaDaFoto && foto.tipo === 'manter' && (
                    <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white">
                      {legendaDaFoto}
                    </span>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => inputFoto.current?.click()}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/70"
                >
                  <ImagePlus className="h-8 w-8" />
                  <span className="font-medium text-foreground">Adicionar uma foto do lugar</span>
                  <span className="text-xs">A fachada, a piscina, a vista: o que der vontade de ir.</span>
                </button>
              )}
            </div>
            <input
              ref={inputFoto}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => { void escolherFoto(e.target.files?.[0]); e.target.value = ''; }}
            />
            {temFoto && (
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" className="flex-1" onClick={() => inputFoto.current?.click()}>
                  <Camera className="h-4 w-4" /> Trocar foto
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={tirarFoto}>Tirar foto</Button>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <Campo rotulo="Nome do lugar" dica={`Em branco, a página mostra "Colônia de Férias do ${tenant.sigla}".`}>
              <Input value={localNome} maxLength={120} placeholder={`Colônia de Férias do ${tenant.sigla}`} onChange={(e) => setLocalNome(e.target.value)} />
            </Campo>
            <Campo rotulo="Cidade">
              <Input value={localCidade} maxLength={80} placeholder="Luís Correia · PI" onChange={(e) => setLocalCidade(e.target.value)} />
            </Campo>
            <Campo rotulo="O que tem por perto" dica="Uma coisa por linha. Cada linha vira um item com ✓ na página.">
              <textarea
                value={localDestaques}
                maxLength={1000}
                rows={3}
                placeholder={'A 200 metros da praia\nDá para ir a pé até o centro'}
                onChange={(e) => setLocalDestaques(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
              />
            </Campo>
            <Campo rotulo="Link do mapa" dica="No Google Maps: Compartilhar → Copiar link.">
              <div className="flex gap-2">
                <Input value={localMapaUrl} maxLength={500} inputMode="url" placeholder="https://maps.app.goo.gl/…" onChange={(e) => setLocalMapaUrl(e.target.value)} />
                {/^https?:\/\//i.test(localMapaUrl.trim()) && (
                  <a href={localMapaUrl.trim()} target="_blank" rel="noopener noreferrer" title="Abrir o mapa para conferir"
                    className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-input text-muted-foreground hover:bg-muted md:h-10 md:w-10">
                    <Navigation className="h-4 w-4" />
                  </a>
                )}
              </div>
            </Campo>
          </div>
        </div>
      </Secao>

      {/* ---------------- 3. ACOMODAÇÕES ---------------- */}
      <Secao numero={3} Icon={BedDouble} titulo="Acomodações" subtitulo="As mesmas em todos os lotes.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:items-end">
          <Campo rotulo="Tipo de acomodação" grupo>
            <div className="inline-flex rounded-lg border border-input bg-card p-1">
              {NOMES_DE_UNIDADE.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={unidadeNome === n}
                  onClick={() => setUnidadeNome(n)}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    unidadeNome === n ? 'bg-brand-800 text-white shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </Campo>
          <Campo rotulo={`O que tem em cada ${unidadeMin}`}>
            <Input value={estrutura} maxLength={300} placeholder="2 camas de casal, 1 de solteiro e suporte para redes" onChange={(e) => setEstrutura(e.target.value)} />
          </Campo>
        </div>

        <ul className="space-y-2">
          {unidades.map((u, i) => {
            const acao = u.travada ? (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Tem reserva: não muda nem sai">
                <Lock className="h-3.5 w-3.5" /> tem reserva
              </span>
            ) : (
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 md:h-9 md:w-9" aria-label={`Tirar o ${unidadeMin} ${u.numero}`}
                title={`Tirar o ${unidadeMin} ${u.numero}`} disabled={unidades.length === 1} onClick={() => removerUnidade(i)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            );
            return (
              <li key={`${u.numero}-${i}`} className={cn('rounded-xl border p-3 sm:flex sm:items-center sm:gap-3 sm:py-2', u.travada && 'bg-muted/40')}>
                <div className="flex items-center justify-between gap-2 sm:w-28 sm:shrink-0">
                  <span className="font-semibold">{unidade} {u.numero}</span>
                  <span className="sm:hidden">{acao}</span>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:mt-0 sm:flex-1 sm:grid-cols-2">
                  <Alternador
                    rotulo={`Climatização do ${unidadeMin} ${u.numero}`}
                    desabilitado={u.travada}
                    valor={u.climatizacao}
                    opcoes={[
                      { valor: 'AR_CONDICIONADO', rotulo: 'Ar-condicionado', Icon: Snowflake },
                      { valor: 'VENTILADOR', rotulo: 'Ventilador', Icon: Fan },
                    ]}
                    onChange={(v) => mudarUnidade(i, { climatizacao: v as UnidadeConfig['climatizacao'] })}
                  />
                  <Alternador
                    rotulo={`Como se reserva o ${unidadeMin} ${u.numero}`}
                    desabilitado={u.travada}
                    valor={u.modoReserva}
                    opcoes={[
                      { valor: 'RESERVA_DIRETA', rotulo: 'Reserva direta', Icon: BedDouble },
                      { valor: 'SORTEIO_OU_MANUAL', rotulo: 'Sorteio', Icon: Ticket },
                    ]}
                    onChange={(v) => mudarUnidade(i, { modoReserva: v as UnidadeConfig['modoReserva'] })}
                  />
                </div>
                <span className="hidden sm:block">{acao}</span>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="button" variant="outline" size="sm" onClick={adicionarUnidade} disabled={unidades.length >= 60}>
            <Plus className="h-4 w-4" /> Adicionar {unidadeMin}
          </Button>
          <p className="text-sm text-muted-foreground">{resumoDasUnidades(unidades, unidade)}</p>
        </div>
        {temSorteio && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <Ticket className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Os de <strong>sorteio</strong> funcionam como em julho: a fila do sorteio de um lote só abre quando
              os de reserva direta dele acabam, e a diretoria também pode alocar alguém direto.
            </span>
          </p>
        )}
      </Secao>

      {/* ---------------- 4. NOME E LINK ---------------- */}
      <Secao numero={4} Icon={Link2} titulo="Nome e link" subtitulo="Saem da data. Mude se quiser.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Campo rotulo="Nome da temporada">
            <Input value={nome} maxLength={80} placeholder="Colônia de Janeiro 2027"
              onChange={(e) => { setNome(e.target.value); setNomeTocado(true); }} />
          </Campo>
          <Campo rotulo="Link público" dica={slugTravado ? 'Já recebeu reservas: o link divulgado não muda mais.' : undefined}>
            <div className="flex items-stretch">
              <span className="inline-flex shrink-0 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">/colonia/</span>
              <Input value={slug} maxLength={60} disabled={slugTravado} className="min-w-0 rounded-l-none"
                onChange={(e) => { setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); setSlugTocado(true); }} />
            </div>
          </Campo>
        </div>
      </Secao>

      {/* ---------------- Rodapé: salvar (fixo no celular) ---------------- */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:static md:z-auto md:rounded-xl md:border md:bg-card md:p-4">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
          <p className={cn('text-xs', erroVisivel ? 'font-medium text-red-600 dark:text-red-400' : 'text-muted-foreground')}>
            {erroVisivel ?? (modo === 'nova'
              ? <>A temporada nasce com o link <strong className="text-foreground">fechado</strong>. Você confere a prévia e abre quando estiver tudo certo.</>
              : 'O que mudar aparece na página da colônia assim que salvar.')}
          </p>
          <div className="flex shrink-0 gap-2">
            <Link href={cancelarHref} className="flex-1 md:flex-none">
              <Button type="button" variant="outline" className="w-full">Cancelar</Button>
            </Link>
            <Button type="button" className="flex-[2] md:flex-none" disabled={salvando} onClick={salvar}>
              {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
              {modo === 'nova' ? 'Criar temporada' : 'Salvar alterações'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Partes que as duas páginas (Nova e Configurar) usam
// ---------------------------------------------------------------------------

/** A frase que o servidor mandou (as do DTO e as das travas já são humanas). */
export function mensagemDaApi(e: unknown, padrao: string): string {
  const msg = (e as { response?: { data?: { message?: string | string[] } } } | null)?.response?.data?.message;
  return (Array.isArray(msg) ? msg[0] : msg) || padrao;
}

export function CabecalhoDaTemporada({ voltarHref, migalha, titulo, subtitulo }: {
  voltarHref: string; migalha: string; titulo: string; subtitulo?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <Link href={voltarHref}>
        <Button variant="ghost" size="icon" aria-label={`Voltar para ${migalha}`} title="Voltar"><ArrowLeft className="h-5 w-5" /></Button>
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={voltarHref} className="text-xs text-muted-foreground hover:underline">{migalha}</Link>
        <h2 className="truncate text-2xl font-bold">{titulo}</h2>
        {subtitulo && <p className="text-sm text-muted-foreground">{subtitulo}</p>}
      </div>
    </div>
  );
}

export function SemPermissao({ voltarHref }: { voltarHref: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-14 text-center text-sm text-muted-foreground">
        <Lock className="h-6 w-6" />
        <p>Você vê a colônia, mas montar temporada é para quem tem permissão de <strong className="text-foreground">editar</strong> a colônia.</p>
        <Link href={voltarHref}><Button variant="outline"><ArrowLeft className="h-4 w-4" /> Voltar</Button></Link>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

function Secao({ numero, Icon, titulo, subtitulo, acao, children }: {
  numero: number; Icon: LucideIcon; titulo: string; subtitulo: string; acao?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-900 dark:bg-brand-900/30 dark:text-brand-400">
            {numero}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 font-semibold"><Icon className="h-4 w-4 text-muted-foreground" /> {titulo}</h3>
            <p className="text-xs text-muted-foreground">{subtitulo}</p>
          </div>
          {acao && <div className="w-full pl-11 sm:w-auto sm:pl-0">{acao}</div>}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

/**
 * Rótulo + campo. `grupo` para controles feitos de BOTÕES (contador, abas):
 * dentro de um <label>, um clique no texto aciona o primeiro botão — e o
 * "Períodos" diminuiria sozinho.
 */
function Campo({ rotulo, dica, className, grupo = false, children }: {
  rotulo: string; dica?: string; className?: string; grupo?: boolean; children: React.ReactNode;
}) {
  const conteudo = (
    <>
      <span className="block text-xs font-medium text-muted-foreground">{rotulo}</span>
      {children}
      {dica && <span className="block text-[11px] leading-snug text-muted-foreground">{dica}</span>}
    </>
  );
  return grupo ? (
    <div role="group" aria-label={rotulo} className={cn('block min-w-0 space-y-1', className)}>
      {conteudo}
    </div>
  ) : (
    <label className={cn('block min-w-0 space-y-1', className)}>{conteudo}</label>
  );
}

function Contador({ rotulo, valor, min, max, onChange }: {
  rotulo: string; valor: number; min: number; max: number; onChange: (v: number) => void;
}) {
  return (
    <div className="flex h-12 items-center rounded-md border border-input bg-background md:h-10">
      <button type="button" aria-label={`Menos ${rotulo}`} disabled={valor <= min} onClick={() => onChange(Math.max(min, valor - 1))}
        className="flex h-full w-11 items-center justify-center rounded-l-md text-muted-foreground hover:bg-muted disabled:opacity-30">
        <Minus className="h-4 w-4" />
      </button>
      <span className="flex-1 text-center font-semibold tabular-nums" aria-live="polite">{valor}</span>
      <button type="button" aria-label={`Mais ${rotulo}`} disabled={valor >= max} onClick={() => onChange(Math.min(max, valor + 1))}
        className="flex h-full w-11 items-center justify-center rounded-r-md text-muted-foreground hover:bg-muted disabled:opacity-30">
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function Alternador({ rotulo, valor, opcoes, desabilitado, onChange }: {
  rotulo: string;
  valor: string;
  opcoes: { valor: string; rotulo: string; Icon: LucideIcon }[];
  desabilitado?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={rotulo} className={cn('grid grid-cols-2 rounded-lg border border-input p-0.5', desabilitado && 'opacity-60')}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          disabled={desabilitado}
          onClick={() => onChange(o.valor)}
          className={cn(
            'flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors md:py-1.5',
            valor === o.valor ? 'bg-brand-800 text-white' : 'text-muted-foreground hover:bg-muted',
            desabilitado && 'cursor-not-allowed',
          )}
        >
          <o.Icon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{o.rotulo}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Um lote da lista. Na maioria das vezes ninguém mexe lote a lote (o gerador
 * acerta), então ele aparece como UMA linha de resumo; "Ajustar" abre os
 * campos. Lote com problema ou incompleto já vem aberto.
 */
function LinhaPeriodo({ rotulo, periodo, problema, onMudar, onRemover }: {
  rotulo: string;
  periodo: PeriodoConfig;
  problema?: string;
  onMudar: (campo: 'inicio' | 'fim', parte: 'data' | 'hora', valor: string) => void;
  onRemover?: () => void;
}) {
  const [ajustando, setAjustando] = useState(false);
  const ini = periodo.dataInicio ? partesTeresina(periodo.dataInicio) : { data: '', hora: '' };
  const fim = periodo.dataFim ? partesTeresina(periodo.dataFim) : { data: '', hora: '' };
  const incompleto = !periodo.dataInicio || !periodo.dataFim;
  const noites = incompleto ? 0 : noitesEntre(periodo.dataInicio, periodo.dataFim);
  const abertos = !periodo.travado && (ajustando || !!problema || incompleto);
  const daqui = rotulo.toLowerCase();

  return (
    <li className={cn('relative rounded-xl border px-3 py-2.5', periodo.travado && 'bg-muted/40', problema && 'border-red-300 dark:border-red-900/60')}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {rotulo}
            {noites > 0 && <span className="ml-1.5 font-normal text-muted-foreground">· {rotuloNoites(noites)}</span>}
          </p>
          {!abertos && !incompleto && (
            <p className="text-[13px] text-muted-foreground sm:text-sm">
              <span className="whitespace-nowrap">{momentoCurto(periodo.dataInicio)}</span>{' '}
              <span aria-hidden>→</span><span className="sr-only">até</span>{' '}
              <span className="whitespace-nowrap">{momentoCurto(periodo.dataFim)}</span>
            </p>
          )}
        </div>
        {periodo.travado ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground" title="Tem reserva: não muda nem sai">
            <Lock className="h-3.5 w-3.5" /> tem reserva
          </span>
        ) : (
          <div className="flex shrink-0 items-center">
            {!abertos && (
              <Button type="button" variant="ghost" size="sm" aria-label={`Ajustar o ${daqui}`} onClick={() => setAjustando(true)}>
                <PencilLine className="h-4 w-4" /> <span className="hidden sm:inline">Ajustar</span>
              </Button>
            )}
            {abertos && ajustando && !problema && !incompleto && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setAjustando(false)}>Pronto</Button>
            )}
            {onRemover && (
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 md:h-9 md:w-9" aria-label={`Tirar o ${daqui}`} title="Tirar este lote" onClick={onRemover}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>
      {abertos && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Entra</span>
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
              <Input type="date" aria-label={`Dia do check-in do ${daqui}`} value={ini.data} onChange={(e) => onMudar('inicio', 'data', e.target.value)} />
              <Input type="time" aria-label={`Hora do check-in do ${daqui}`} value={ini.hora} onChange={(e) => onMudar('inicio', 'hora', e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Sai</span>
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
              <Input type="date" aria-label={`Dia do check-out do ${daqui}`} value={fim.data} onChange={(e) => onMudar('fim', 'data', e.target.value)} />
              <Input type="time" aria-label={`Hora do check-out do ${daqui}`} value={fim.hora} onChange={(e) => onMudar('fim', 'hora', e.target.value)} />
            </div>
          </div>
        </div>
      )}
      {problema && <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{problema}</p>}
    </li>
  );
}

/**
 * Foto de celular tem 4–12 MB; a página usa 800 px. Reduz no aparelho antes
 * de mandar (o servidor reduz de novo, mas o 4G da secretaria agradece).
 */
async function reduzirFoto(arquivo: File): Promise<Blob> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * escala);
    canvas.height = Math.round(img.naturalHeight * escala);
    const ctx = canvas.getContext('2d');
    if (!ctx) return arquivo;
    ctx.fillStyle = '#fff'; // PNG transparente não vira fundo preto no JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    return blob && blob.size < arquivo.size ? blob : arquivo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

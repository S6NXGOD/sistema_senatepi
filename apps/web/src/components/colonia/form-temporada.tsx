'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  CalendarRange, MapPin, BedDouble, Link2, Lock, ClipboardList, FileText, Eye,
  ImagePlus, Loader2, Navigation, Camera, Eraser, ArrowLeft, type LucideIcon,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { tenant } from '@/tenant.config';
import type { TemporadaPayload } from '@/lib/colonia';
import {
  PeriodoConfig, UnidadeConfig,
  agruparEmCartoes, fraseDosLotes, nomeRepetido, nomeSugeridoDosLotes, padraoDosLotes, palavrasDaTemporada,
  periodosParaSalvar, problemasDosPeriodos, rotuloDoPeriodo, slugDoNome, slugValido, unidadesParaSalvar,
} from '@/lib/colonia-temporada';
import {
  ehFormularioPadrao, formularioParaSalvar, problemasDoFormulario, type FormularioDaTemporada,
} from '@/lib/colonia-formulario';
import { linhasDoTexto, rascunhoDaPrevia, type AbaDaPrevia } from '@/lib/colonia-previa';
import { Campo } from './campos-temporada';
import { QuandoDaTemporada } from './quando-temporada';
import { AcomodacoesDaTemporada } from './acomodacoes-temporada';
import { FormularioDaReserva } from './formulario-temporada';
import { PreviaDaTemporada, usePreviaAoLado } from './previa-da-temporada';

/**
 * O FORMULÁRIO DA TEMPORADA (23/12/2026) — o mesmo para criar e para editar.
 *
 * Seis perguntas, na ordem em que a diretoria pensa: QUANDO (escolhe o
 * primeiro check-in e os lotes da anterior andam juntos — ver
 * `quando-temporada.tsx`), ONDE (lugar, foto, mapa), COMO SÃO AS ACOMODAÇÕES
 * (quartos, apartamentos e chalés, o que cada um tem, de reserva ou de
 * sorteio — ver `acomodacoes-temporada.tsx`), O QUE O FILIADO PREENCHE (o
 * formulário da reserva — `formulario-temporada.tsx`), O QUE ELE PRECISA
 * SABER (o "Bom saber antes de ir", que vai na página e no comprovante) e,
 * por último, o NOME e o LINK, que se preenchem sozinhos a partir da data.
 *
 * Ao lado (ou por cima, no celular), a PRÉVIA AO VIVO: a página, o
 * formulário e o comprovante como vão ficar — antes de salvar.
 *
 * O que já tem reserva chega TRAVADO (o servidor recusa de novo se alguém
 * tentar): dá para acrescentar período e acomodação, nunca mudar o que um
 * filiado já reservou.
 */

export interface EstadoInicial {
  nome: string;
  slug: string;
  localNome: string;
  localCidade: string;
  localDestaques: string;
  localMapaUrl: string;
  /**
   * Os campos de acomodação da TEMPORADA — de antes de 24/12/2026. A tela não
   * os edita mais (cada acomodação diz o que é), mas eles seguem iguais no
   * salvar: as acomodações de julho de 2026 leem o tipo e as camas deles.
   */
  unidadeNome: string;
  estruturaUnidade: string;
  unidades: UnidadeConfig[];
  /** Na criação: os lotes da temporada anterior, que andam para o dia escolhido. */
  periodos: PeriodoConfig[];
  /** "Colônia de Julho 2026" quando os lotes vieram dela (só na criação). */
  origemDosLotes?: string | null;
  fotoUrl: string | null;
  /** "Bom saber antes de ir", um por linha ('' = nada). */
  avisos: string;
  /** O formulário da reserva (o padrão, se a temporada não mexeu). */
  formulario: FormularioDaTemporada;
  /** Para o aviso do sorteio da prévia. */
  dataSorteio?: string | null;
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

  // Em cartões: as iguais juntas (julho vira "com ar" e "com ventilador").
  const [unidades, setUnidades] = useState<UnidadeConfig[]>(() => agruparEmCartoes(inicial.unidades));

  const [periodos, setPeriodos] = useState<PeriodoConfig[]>(inicial.periodos);
  // Na criação, os lotes que vieram da anterior ainda estão nas datas DELA:
  // nada aparece (nem vai para o servidor) antes de escolher o 1º check-in.
  const [dataEscolhida, setDataEscolhida] = useState(modo === 'editar');

  const [foto, setFoto] = useState<AcaoDaFoto>({ tipo: 'manter' });
  const [fotoPrevia, setFotoPrevia] = useState<string | null>(inicial.fotoUrl);
  const inputFoto = useRef<HTMLInputElement>(null);
  const [tentouSalvar, setTentouSalvar] = useState(false);

  const [avisos, setAvisos] = useState(inicial.avisos);
  const [formulario, setFormulario] = useState<FormularioDaTemporada>(inicial.formulario);

  // A prévia: a aba à mostra e, abaixo de 1280 px, se está aberta por cima.
  const [abaDaPrevia, setAbaDaPrevia] = useState<AbaDaPrevia>('pagina');
  const [previaAberta, setPreviaAberta] = useState(false);
  const previaAoLado = usePreviaAoLado();
  function verNaPrevia(aba: AbaDaPrevia) {
    setAbaDaPrevia(aba);
    if (!previaAoLado) setPreviaAberta(true);
  }

  const algumPeriodoTravado = periodos.some((p) => p.travado);
  // "chalé" quando todas são chalés; "acomodação" quando há tipos misturados.
  const palavras = useMemo(() => palavrasDaTemporada(unidades.map((u) => u.tipo)), [unidades]);
  const problemas = useMemo(() => problemasDosPeriodos(periodos), [periodos]);
  const temFoto = !!fotoPrevia && foto.tipo !== 'remover';
  const origem = useMemo(
    () => (inicial.origemDosLotes ? { nome: inicial.origemDosLotes, frase: fraseDosLotes(padraoDosLotes(inicial.periodos)) } : null),
    [inicial],
  );

  // O nome e o link seguem as datas enquanto ninguém os escreveu.
  const nomeDasDatas = dataEscolhida ? nomeSugeridoDosLotes(periodos) : '';
  useEffect(() => {
    if (nomeTocado || !nomeDasDatas) return;
    setNome(nomeDasDatas);
  }, [nomeDasDatas, nomeTocado]);
  useEffect(() => {
    if (slugTocado || slugTravado) return;
    setSlug(slugDoNome(nome));
  }, [nome, slugTocado, slugTravado]);

  // O que a página pública receberia se salvasse agora — a prévia desenha isto.
  const rascunho = useMemo(
    () => rascunhoDaPrevia({
      nome, slug, localNome, localCidade, localDestaques, localMapaUrl,
      fotoUrl: temFoto ? fotoPrevia : null,
      unidades, periodos, dataEscolhida, avisos, formulario,
      dataSorteio: inicial.dataSorteio ?? null,
      unidadeNome: inicial.unidadeNome,
      estrutura: inicial.estruturaUnidade,
      nomePadraoDoLugar: `Colônia de Férias do ${tenant.sigla}`,
    }),
    [nome, slug, localNome, localCidade, localDestaques, localMapaUrl, temFoto, fotoPrevia, unidades, periodos,
      dataEscolhida, avisos, formulario, inicial.dataSorteio, inicial.unidadeNome, inicial.estruturaUnidade],
  );

  // A URL temporária da foto escolhida não pode vazar memória.
  useEffect(() => () => { if (fotoPrevia?.startsWith('blob:')) URL.revokeObjectURL(fotoPrevia); }, [fotoPrevia]);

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
    if (!dataEscolhida) erros.push('Escolha o dia do primeiro check-in.');
    else if (periodos.length === 0) erros.push('Informe ao menos um lote.');
    if (problemas.size) {
      const [i, frase] = [...problemas.entries()][0];
      erros.push(`Confira o ${rotuloDoPeriodo(periodos[i], i, algumPeriodoTravado).toLowerCase()}: ${frase}`);
    }
    if (unidades.length === 0) erros.push('Informe ao menos uma acomodação.');
    const repetido = nomeRepetido(unidades);
    if (repetido) erros.push(`Duas acomodações se chamam ${repetido}: cada uma precisa de um nome só dela.`);
    if (nome.trim().length < 3) erros.push('Dê um nome à temporada.');
    if (!slugValido(slug)) erros.push('O link público usa letras minúsculas sem acento, números e hífen (ex.: janeiro-2027).');
    if (localMapaUrl.trim() && !/^https?:\/\//i.test(localMapaUrl.trim()))
      erros.push('O link do mapa precisa começar com https:// (copie do Google Maps).');
    erros.push(...problemasDoFormulario(formulario));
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
    // Os campos de 24/12/2026 só vão quando há o que dizer — ou o que apagar.
    // Ausente = "fica como está", e a API anterior (na janela de troca do
    // deploy) recusa campo que não conhece.
    const avisosNovos = texto(avisos);
    const formularioNovo = formularioParaSalvar(formulario);
    const mandarAvisos = avisosNovos !== null || !!inicial.avisos.trim();
    const mandarFormulario = formularioNovo !== null || !ehFormularioPadrao(inicial.formulario);
    onSalvar(
      {
        nome: nome.trim(),
        slug,
        localNome: texto(localNome),
        localCidade: texto(localCidade),
        localDestaques: texto(localDestaques),
        localMapaUrl: texto(localMapaUrl),
        // Iguais ao que veio: julho de 2026 lê o tipo e as camas daqui.
        unidadeNome: inicial.unidadeNome || 'Quarto',
        estruturaUnidade: texto(inicial.estruturaUnidade),
        ...(mandarAvisos ? { avisos: avisosNovos } : {}),
        ...(mandarFormulario ? { formulario: formularioNovo } : {}),
        // `sorteio` só quando é sorteio ou deixou de ser: ausente = fica como está.
        periodos: periodosParaSalvar(periodos, inicial.periodos),
        unidades: unidadesParaSalvar(unidades).map((u) => {
          const detalhe = (u.detalhe ?? '').replace(/\s+/g, ' ').trim();
          return {
            numero: u.numero,
            nome: u.nome,
            tipo: u.tipo,
            comodidades: u.comodidades,
            capacidade: u.capacidade,
            camas: texto(u.camas),
            // Ausente = sem detalhe (o servidor grava nulo).
            ...(detalhe ? { detalhe } : {}),
            modoReserva: u.modoReserva,
          };
        }),
      },
      foto,
    );
  }

  const erroVisivel = tentouSalvar ? errosDoFormulario()[0] : null;
  const localPreenchido = !!(localNome || localCidade || localDestaques || localMapaUrl || temFoto);
  const temRespostas = !!uso && uso.reservas + uso.inscricoes > 0;
  const nAvisos = linhasDoTexto(avisos).length;
  const verComoFica = (aba: AbaDaPrevia) => (
    <button type="button" onClick={() => verNaPrevia(aba)}
      className="inline-flex shrink-0 items-center gap-1 py-1 text-xs font-semibold text-brand-800 hover:underline dark:text-brand-400">
      <Eye className="h-3.5 w-3.5" /> Ver como fica
    </button>
  );

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start xl:gap-6">
    <div className="min-w-0 space-y-5 pb-32 md:pb-0">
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
            O que tem reserva fica travado: dá para <strong className="text-foreground">acrescentar</strong> lotes e {palavras.plural},
            não para mudar o que já foi reservado. Lugar, foto e textos mudam à vontade.
          </span>
        </div>
      )}

      {/* ---------------- 1. QUANDO ---------------- */}
      <Secao
        numero={1}
        Icon={CalendarRange}
        titulo="Quando"
        subtitulo={`Cada lote é uma turma: entra e sai junto. Em cada lote, cada ${palavras.singular} é uma reserva separada, de um filiado. Horário de Teresina.`}
      >
        <QuandoDaTemporada
          periodos={periodos}
          setPeriodos={setPeriodos}
          dataEscolhida={dataEscolhida}
          setDataEscolhida={setDataEscolhida}
          origem={origem}
          unidades={unidades}
          palavras={palavras}
        />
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
      <Secao
        numero={3}
        Icon={BedDouble}
        titulo="Acomodações"
        subtitulo="Quartos, apartamentos e chalés — juntos, se for o caso. As mesmas em todos os lotes; em cada lote, cada uma é reservada por um filiado."
        acao={verComoFica('pagina')}
      >
        <AcomodacoesDaTemporada unidades={unidades} setUnidades={setUnidades} />
      </Secao>

      {/* ---------------- 4. FORMULÁRIO DA RESERVA ---------------- */}
      <Secao
        numero={4}
        Icon={ClipboardList}
        titulo="Formulário da reserva"
        subtitulo="O que o filiado preenche para reservar. Já vem o de sempre; mude o que quiser."
        acao={verComoFica('formulario')}
      >
        <FormularioDaReserva formulario={formulario} setFormulario={setFormulario} temRespostas={temRespostas} />
      </Secao>

      {/* ---------------- 5. AVISOS E COMPROVANTE ---------------- */}
      <Secao
        numero={5}
        Icon={FileText}
        titulo="Avisos e comprovante"
        subtitulo="O que o filiado precisa saber antes de ir — na página e no comprovante."
        acao={verComoFica('comprovante')}
      >
        <Campo
          rotulo="Bom saber antes de ir"
          dica={nAvisos > 0
            ? `${nAvisos === 1 ? '1 aviso' : `${nAvisos} avisos`}. Uma coisa por linha: cada linha vira um item com ✓.`
            : 'Uma coisa por linha: cada linha vira um item com ✓. Em branco, a página e o comprovante não mostram esta parte.'}
        >
          <textarea
            value={avisos}
            maxLength={1500}
            rows={4}
            placeholder={'Leve roupa de cama e toalha\nNão é permitido som alto depois das 22h\nAnimais de estimação não são permitidos'}
            onChange={(e) => setAvisos(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
          />
        </Campo>
        <div className="rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
          <p className="mb-1 font-semibold text-foreground">O comprovante leva</p>
          A logo do {tenant.sigla} · um protocolo curto, fácil de ditar · o lote, o check-in e o check-out com dia e hora ·
          a acomodação, o que ela tem e as camas · nome e CPF de quem reservou · onde fica, com o mapa · as respostas
          às perguntas da temporada · estes avisos · até quando dá para cancelar sem penalidade · os contatos da secretaria.
        </div>
      </Secao>

      {/* ---------------- 6. NOME E LINK ---------------- */}
      <Secao numero={6} Icon={Link2} titulo="Nome e link" subtitulo="Saem da data. Mude se quiser.">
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
            {!previaAoLado && (
              <Button type="button" variant="outline" className="flex-1 md:flex-none" onClick={() => verNaPrevia(abaDaPrevia)}>
                <Eye className="h-4 w-4" /> Prévia
              </Button>
            )}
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

    <PreviaDaTemporada
      rascunho={rascunho}
      aba={abaDaPrevia}
      setAba={setAbaDaPrevia}
      aberta={previaAberta}
      setAberta={setPreviaAberta}
    />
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

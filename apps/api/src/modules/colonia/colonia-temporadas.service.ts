import { ImageService } from '@core/infra';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AcaoAuditoria, Prisma, StatusReserva, StatusSorteioInscricao, StatusTemporada } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { ColoniaService } from './colonia.service';
import {
  EstruturaAtual,
  PeriodoPedido,
  UnidadePedida,
  anoDaTemporada,
  anoEmTeresina,
  climatizacaoDe,
  descricaoDaUnidade,
  ehFormularioPadrao,
  errosDoFormulario,
  formularioDaTemporada,
  guardadaNaTemporada,
  limparComodidades,
  modoNoLote,
  planejarEstrutura,
  slugValido,
  urlDeMapaValida,
} from './colonia-regras';
import { AtualizarTemporadaDto, ConfigTemporadaDto, CriarTemporadaDto } from './dto/temporada.dto';

/** A foto do lugar é o fundo do cartão do link (1200 px): guardada até 1600 px de largura. */
export const LARGURA_DA_FOTO_DO_LUGAR = 1600;

type Tx = Prisma.TransactionClient;

interface Ctx {
  ip?: string;
  userAgent?: string;
  userId?: string;
}

/** Texto opcional: espaço em branco é "não informado". */
const limpo = (v: string | null | undefined) => (v ?? '').trim() || null;

/**
 * A TEMPORADA DA COLÔNIA CONFIGURADA PELA TELA (23/12/2026).
 *
 * Antes, a temporada de julho de 2026 nasceu de um seed no código e a tela só
 * sabia abrir/fechar o link e marcar a data do sorteio. Esta é a parte que
 * cria a temporada seguinte e muda lugar, foto, períodos e acomodações — sem
 * nunca tocar no que já foi reservado (ver `planejarEstrutura`).
 */
@Injectable()
export class ColoniaTemporadasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly image: ImageService,
    private readonly colonia: ColoniaService,
  ) {}

  /** Lock pessimista por chave (liberado no fim da transação). */
  private async lock(tx: Tx, chave: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${chave}, 0))`;
  }

  private async buscar(id: string) {
    const t = await this.prisma.coloniaTemporada.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Temporada não encontrada.');
    return t;
  }

  /**
   * O retrato da estrutura com o histórico de cada peça — é o que decide o
   * que a tela pode mudar. Histórico conta reserva em QUALQUER status: a
   * cancelada também é registro (e apagar o lote a levaria junto).
   */
  private async estruturaAtual(db: Tx, temporadaId: string): Promise<EstruturaAtual> {
    const [temporada, lotes, reservasPorLote, inscricoesPorLote, reservasPorUnidade, filaDoSorteio] = await Promise.all([
      // O tipo e as camas das acomodações de julho de 2026 vêm da temporada.
      db.coloniaTemporada.findUnique({
        where: { id: temporadaId },
        select: { unidadeNome: true, estruturaUnidade: true },
      }),
      db.coloniaLote.findMany({
        where: { temporadaId },
        orderBy: { numero: 'asc' },
        include: { quartos: { orderBy: { numero: 'asc' } } },
      }),
      db.coloniaReserva.groupBy({ by: ['loteId'], where: { temporadaId }, _count: { _all: true } }),
      db.coloniaSorteioInscricao.groupBy({ by: ['loteId'], where: { temporadaId }, _count: { _all: true } }),
      db.coloniaReserva.findMany({
        where: { temporadaId },
        select: { status: true, quartoId: true, quarto: { select: { numero: true } } },
      }),
      db.coloniaSorteioInscricao.count({
        where: {
          temporadaId,
          OR: [
            { status: StatusSorteioInscricao.INSCRITO },
            { status: StatusSorteioInscricao.NAO_SORTEADO, posicaoSuplente: { not: null }, reservaId: null },
          ],
        },
      }),
    ]);
    const contagem = (lista: { loteId: string; _count: { _all: number } }[], id: string) =>
      lista.find((x) => x.loteId === id)?._count._all ?? 0;

    // A lista de acomodações é a mesma em todos os lotes; a união por número
    // cobre um lote que tenha ficado diferente (não deveria, mas não some).
    // O jeito de reservar de cada uma vem de um lote de SEMPRE: no lote só de
    // sorteio todas são sorteadas, e isso não diz nada sobre ela. Sem nenhum
    // lote de sempre, ela é direta — o que vale quando um lote assim nascer.
    const unidades = new Map<number, EstruturaAtual['unidades'][number]>();
    const deSempreAntes = [...lotes].sort((a, b) => Number(a.soSorteio) - Number(b.soSorteio));
    for (const l of deSempreAntes)
      for (const q of l.quartos)
        if (!unidades.has(q.numero))
          unidades.set(q.numero, {
            numero: q.numero,
            climatizacao: q.climatizacao,
            modoReserva: l.soSorteio ? 'RESERVA_DIRETA' : q.modoReserva,
            descricao: descricaoDaUnidade(q, temporada ?? {}),
            historico: 0,
          });
    for (const r of reservasPorUnidade) {
      const u = unidades.get(r.quarto.numero);
      if (u) u.historico += 1;
    }

    // O quarto reserva da diretoria: em que lotes, e se é a regra da temporada.
    const comGente = new Set(reservasPorUnidade.filter((r) => r.status === StatusReserva.CONFIRMADA).map((r) => r.quartoId));
    for (const u of unidades.values()) {
      const porLote = lotes.flatMap((l) =>
        l.quartos
          .filter((q) => q.numero === u.numero)
          .map((q) => ({ lote: l.numero, guardado: q.guardado, ocupado: comGente.has(q.id) })),
      );
      u.guardadaNos = porLote.filter((q) => q.guardado).map((q) => q.lote);
      u.guardada = guardadaNaTemporada(porLote);
    }

    return {
      lotes: lotes.map((l) => ({
        id: l.id,
        numero: l.numero,
        dataInicio: l.dataInicio,
        dataFim: l.dataFim,
        historico: contagem(reservasPorLote, l.id) + contagem(inscricoesPorLote, l.id),
        sorteio: l.soSorteio,
      })),
      unidades: [...unidades.values()].sort((a, b) => a.numero - b.numero),
      filaDoSorteio,
    };
  }

  /** O que a tela de configuração precisa: os campos + o que está travado. */
  async configuracao(id: string) {
    const t = await this.buscar(id);
    const atual = await this.estruturaAtual(this.prisma, id);
    const [reservas, inscricoes] = await Promise.all([
      this.prisma.coloniaReserva.count({ where: { temporadaId: id } }),
      this.prisma.coloniaSorteioInscricao.count({ where: { temporadaId: id } }),
    ]);
    return {
      temporada: {
        id: t.id,
        nome: t.nome,
        slug: t.slug,
        ano: t.ano,
        status: t.status,
        dataSorteio: t.dataSorteio,
        localNome: t.localNome,
        localCidade: t.localCidade,
        localDestaques: t.localDestaques,
        localMapaUrl: t.localMapaUrl,
        fotoUrl: await this.colonia.urlDaFoto(t.localFoto),
        unidadeNome: t.unidadeNome || 'Quarto',
        estruturaUnidade: t.estruturaUnidade,
        // O "Bom saber antes de ir" (texto, um por linha) e o formulário da reserva.
        avisos: t.avisos,
        formulario: formularioDaTemporada(t.formulario),
      },
      periodos: atual.lotes.map((l) => ({
        id: l.id,
        numero: l.numero,
        dataInicio: l.dataInicio,
        dataFim: l.dataFim,
        travado: l.historico > 0,
        // Só de sorteio (o fim de semana) — desde 24/12/2026.
        sorteio: l.sorteio === true,
      })),
      unidades: atual.unidades.map((u) => ({
        numero: u.numero,
        // A tela anterior lê o ar/ventilador (janela de troca do deploy).
        climatizacao: u.climatizacao,
        modoReserva: u.modoReserva,
        ...u.descricao,
        travada: u.historico > 0 || (u.modoReserva === 'SORTEIO_OU_MANUAL' && atual.filaDoSorteio > 0),
        // O quarto reserva: os lotes em que está guardado e se o lote novo o copia.
        guardadaNos: u.guardadaNos ?? [],
        guardada: u.guardada === true,
      })),
      totais: { reservas, inscricoes, filaDoSorteio: atual.filaDoSorteio },
      // O link já foi divulgado quando alguém reservou por ele.
      slugTravado: reservas + inscricoes > 0,
    };
  }

  /** Validações que não cabem no DTO (cruzam campos ou dependem do banco). */
  private async validarTextos(dto: ConfigTemporadaDto, idAtual?: string) {
    const slug = dto.slug.trim().toLowerCase();
    if (!slugValido(slug))
      throw new BadRequestException(
        'O link público usa só letras minúsculas sem acento, números e hífen (ex.: janeiro-2027), com 3 a 60 caracteres.',
      );
    const mapa = limpo(dto.localMapaUrl);
    if (mapa && !urlDeMapaValida(mapa))
      throw new BadRequestException('O link do mapa precisa começar com https:// (copie o link do Google Maps).');
    const errosForm = dto.formulario ? errosDoFormulario(dto.formulario) : [];
    if (errosForm.length) throw new BadRequestException(errosForm);
    const outra = await this.prisma.coloniaTemporada.findUnique({ where: { slug }, select: { id: true, nome: true } });
    if (outra && outra.id !== idAtual)
      throw new ConflictException(`O link /colonia/${slug} já é da temporada "${outra.nome}". Escolha outro.`);
    return { slug, mapa };
  }

  private camposDeTexto(dto: ConfigTemporadaDto, slug: string, mapa: string | null) {
    return {
      nome: dto.nome.trim(),
      slug,
      localNome: limpo(dto.localNome),
      localCidade: limpo(dto.localCidade),
      localDestaques: limpo(dto.localDestaques),
      localMapaUrl: mapa,
      unidadeNome: dto.unidadeNome || 'Quarto',
      estruturaUnidade: limpo(dto.estruturaUnidade),
      // Ausente (a tela anterior, na janela de troca) = fica como está.
      ...(dto.avisos !== undefined ? { avisos: limpo(dto.avisos) } : {}),
      ...(dto.formulario !== undefined ? { formulario: this.colunaDoFormulario(dto.formulario) } : {}),
    };
  }

  /** O formulário que vai para o banco: o padrão fica como coluna vazia (vazio = o de sempre). */
  private colunaDoFormulario(pedido: ConfigTemporadaDto['formulario']) {
    if (!pedido) return Prisma.DbNull;
    const formulario = formularioDaTemporada(pedido);
    return ehFormularioPadrao(formulario) ? Prisma.DbNull : (formulario as unknown as Prisma.InputJsonValue);
  }

  private pedidoDe(dto: ConfigTemporadaDto): { periodos: PeriodoPedido[]; unidades: UnidadePedida[] } {
    return {
      periodos: dto.periodos.map((p) => ({
        id: p.id || undefined,
        dataInicio: new Date(p.dataInicio),
        dataFim: new Date(p.dataFim),
        sorteio: p.sorteio,
      })),
      unidades: dto.unidades.map((u): UnidadePedida => {
        // Sem `tipo`, é a tela anterior (só ar/ventilador e o modo).
        if (!u.tipo) return { numero: u.numero, climatizacao: u.climatizacao ?? 'VENTILADOR', modoReserva: u.modoReserva };
        const comodidades = limparComodidades(u.comodidades);
        return {
          numero: u.numero,
          // A coluna antiga sai do "o que tem" — nunca do que a tela mandar.
          climatizacao: climatizacaoDe(comodidades),
          modoReserva: u.modoReserva,
          ...(u.guardada ? { guardada: true } : {}),
          descricao: {
            tipo: u.tipo,
            nome: (u.nome ?? '').replace(/\s+/g, ' ').trim() || `${u.tipo} ${u.numero}`,
            comodidades,
            capacidade: u.capacidade ?? null,
            camas: limpo(u.camas),
            detalhe: limpo(u.detalhe),
          },
        };
      }),
    };
  }

  /** As colunas de uma acomodação — as novas só quando a tela as mandou. */
  private colunasDaUnidade(u: UnidadePedida) {
    const base = { climatizacao: u.climatizacao, modoReserva: u.modoReserva };
    if (!u.descricao) return base;
    const d = u.descricao;
    return {
      ...base, tipo: d.tipo, nome: d.nome, comodidades: d.comodidades, capacidade: d.capacidade, camas: d.camas, detalhe: d.detalhe,
    };
  }

  /**
   * Aplica o plano dentro da transação. Os lotes são travados com FOR UPDATE
   * antes de recontar o histórico: uma reserva pública chegando no mesmo
   * instante segura o lote (a chave estrangeira pede FOR KEY SHARE) — ou ela
   * entra antes e a recontagem a vê, ou espera e falha no lote apagado.
   * Nunca as duas coisas: a reserva gravada e o lote apagado por baixo dela.
   */
  private async aplicarEstrutura(
    tx: Tx, temporadaId: string, pedido: ReturnType<ColoniaTemporadasService['pedidoDe']>, ctx: Ctx,
  ) {
    await this.lock(tx, `colonia-config:${temporadaId}`);
    await tx.$queryRaw`SELECT id FROM "colonia_lotes" WHERE "temporada_id" = ${temporadaId} FOR UPDATE`;
    const atual = await this.estruturaAtual(tx, temporadaId);
    const resultado = planejarEstrutura(atual, pedido);
    if (!resultado.plano) throw new BadRequestException(resultado.erros);
    const plano = resultado.plano;

    if (plano.lotesRemover.length) {
      // Recontagem DENTRO do lock, imediatamente antes de apagar (cascata!).
      const comHistorico = await tx.coloniaReserva.count({ where: { loteId: { in: plano.lotesRemover } } })
        + await tx.coloniaSorteioInscricao.count({ where: { loteId: { in: plano.lotesRemover } } });
      if (comHistorico > 0)
        throw new ConflictException('Um lote recebeu reserva enquanto você editava. Recarregue a página.');
      await tx.coloniaLote.deleteMany({ where: { id: { in: plano.lotesRemover }, temporadaId } });
    }
    for (const a of plano.lotesAtualizar)
      await tx.coloniaLote.update({
        where: { id: a.id },
        data: { dataInicio: a.dataInicio, dataFim: a.dataFim, soSorteio: a.sorteio },
      });

    // Numeração: tira todo mundo do caminho do índice único (temporada,
    // número) antes de gravar os números finais.
    const criadosIds: string[] = [];
    const ficam = await tx.coloniaLote.findMany({ where: { temporadaId }, select: { id: true } });
    if (ficam.length)
      await tx.$executeRaw`UPDATE "colonia_lotes" SET "numero" = "numero" + 100000 WHERE "temporada_id" = ${temporadaId}`;
    for (let i = 0; i < plano.lotesCriar.length; i++) {
      const c = plano.lotesCriar[i];
      const lote = await tx.coloniaLote.create({
        data: {
          id: randomUUID(), temporadaId, numero: 200000 + i, dataInicio: c.dataInicio, dataFim: c.dataFim, soSorteio: c.sorteio,
        },
      });
      criadosIds.push(lote.id);
    }
    for (const n of plano.numeracao) {
      const id = 'id' in n.ref ? n.ref.id : criadosIds[n.ref.novo];
      await tx.coloniaLote.update({ where: { id }, data: { numero: n.numero } });
    }

    // Acomodações: a mesma lista em todos os lotes.
    if (plano.unidadesRemover.length) {
      const usadas = await tx.coloniaReserva.count({
        where: { temporadaId, quarto: { numero: { in: plano.unidadesRemover } } },
      });
      if (usadas > 0)
        throw new ConflictException('Uma acomodação recebeu reserva enquanto você editava. Recarregue a página.');
      await tx.coloniaQuarto.deleteMany({
        where: { lote: { temporadaId }, numero: { in: plano.unidadesRemover } },
      });
    }
    // No lote só de sorteio a acomodação muda o que é, mas segue sorteada.
    for (const u of plano.unidadesAtualizar)
      for (const soSorteio of [false, true])
        await tx.coloniaQuarto.updateMany({
          where: { lote: { temporadaId, soSorteio }, numero: u.numero },
          data: { ...this.colunasDaUnidade(u), modoReserva: modoNoLote(soSorteio, u.modoReserva) },
        });

    // Cada lote termina com TODAS as acomodações pedidas — inclusive os lotes
    // novos (que nasceram sem nenhuma) e as acomodações novas nos lotes antigos.
    const lotes = await tx.coloniaLote.findMany({
      where: { temporadaId },
      include: { quartos: { select: { numero: true } } },
    });
    const faltando: Prisma.ColoniaQuartoCreateManyInput[] = [];
    for (const l of lotes) {
      const tem = new Set(l.quartos.map((q) => q.numero));
      for (const u of pedido.unidades)
        if (!tem.has(u.numero))
          faltando.push({
            id: randomUUID(), loteId: l.id, numero: u.numero,
            ...this.colunasDaUnidade(u), modoReserva: modoNoLote(l.soSorteio, u.modoReserva),
            // Já nasce guardado: com o link aberto, criar para guardar depois
            // seria uma corrida com quem está reservando (26/12/2026).
            ...(u.guardada ? { guardado: true, guardadoEm: new Date(), guardadoPor: ctx.userId ?? null } : {}),
          });
    }
    if (faltando.length) await tx.coloniaQuarto.createMany({ data: faltando });

    // O lote que trocou de jeito (direto ⇄ só sorteio) refaz o jeito de cada
    // acomodação dele. Só lote SEM histórico chega aqui (planejarEstrutura).
    for (const loteId of plano.lotesRemodelar) {
      const lote = lotes.find((l) => l.id === loteId);
      if (!lote) continue;
      for (const modo of ['RESERVA_DIRETA', 'SORTEIO_OU_MANUAL'] as const) {
        const numeros = pedido.unidades.filter((u) => modoNoLote(lote.soSorteio, u.modoReserva) === modo).map((u) => u.numero);
        if (numeros.length)
          await tx.coloniaQuarto.updateMany({ where: { loteId, numero: { in: numeros } }, data: { modoReserva: modo } });
      }
    }

    return { ...plano, nasceramGuardados: faltando.filter((q) => q.guardado).length };
  }

  /** Cria a temporada FECHADA (rascunho): o link só abre quando a diretoria ativar. */
  async criar(dto: CriarTemporadaDto, ctx: Ctx) {
    const { slug, mapa } = await this.validarTextos(dto);
    const pedido = this.pedidoDe(dto);
    const ano = anoDaTemporada(pedido.periodos) ?? anoEmTeresina(new Date());

    let localFoto: string | null = null;
    if (dto.copiarFotoDe) {
      const origem = await this.prisma.coloniaTemporada.findUnique({
        where: { id: dto.copiarFotoDe },
        select: { localFoto: true },
      });
      // Mesma chave nas duas temporadas: a foto nunca é apagada do storage
      // ao ser trocada, justamente para a temporada anterior não ficar sem.
      localFoto = origem?.localFoto ?? null;
    }

    const { criada, guardados } = await this.prisma.$transaction(async (tx) => {
      const t = await tx.coloniaTemporada.create({
        data: {
          ...this.camposDeTexto(dto, slug, mapa),
          ano,
          status: StatusTemporada.INATIVA,
          localFoto,
        },
      });
      const plano = await this.aplicarEstrutura(tx, t.id, pedido, ctx);
      return { criada: t, guardados: plano.nasceramGuardados };
    }).catch((e) => { throw this.traduzir(e); });

    await this.audit.registrar({
      userId: ctx.userId ?? null,
      acao: AcaoAuditoria.CREATE,
      entidade: 'ColoniaTemporada',
      entidadeId: criada.id,
      ip: ctx.ip,
      descricao: `Temporada "${criada.nome}" criada (${pedido.periodos.length} lote(s) × ${pedido.unidades.length} acomodação(ões)${guardados ? `, ${guardados} guardada(s) para a diretoria` : ''}) — link fechado.`,
    });
    return { id: criada.id, slug: criada.slug };
  }

  /** Salva a configuração. O que tem reserva fica como está (ver o plano). */
  async atualizar(id: string, dto: AtualizarTemporadaDto, ctx: Ctx) {
    const t = await this.buscar(id);
    const { slug, mapa } = await this.validarTextos(dto, id);
    const pedido = this.pedidoDe(dto);

    if (slug !== t.slug) {
      const usos = await this.prisma.coloniaReserva.count({ where: { temporadaId: id } })
        + await this.prisma.coloniaSorteioInscricao.count({ where: { temporadaId: id } });
      if (usos > 0)
        throw new BadRequestException(
          `O link /colonia/${t.slug} já recebeu reservas — trocar agora quebraria o link que foi divulgado.`,
        );
    }

    const plano = await this.prisma.$transaction(async (tx) => {
      const p = await this.aplicarEstrutura(tx, id, pedido, ctx);
      await tx.coloniaTemporada.update({
        where: { id },
        data: {
          ...this.camposDeTexto(dto, slug, mapa),
          ano: anoDaTemporada(pedido.periodos) ?? t.ano,
          ...(dto.removerFoto ? { localFoto: null } : {}),
        },
      });
      return p;
    }).catch((e) => { throw this.traduzir(e); });

    const mudancas = [
      plano.lotesCriar.length && `${plano.lotesCriar.length} lote(s) novo(s)`,
      plano.lotesAtualizar.length && `${plano.lotesAtualizar.length} lote(s) alterado(s)`,
      plano.lotesRemodelar.length && `${plano.lotesRemodelar.length} lote(s) trocado(s) entre reserva direta e sorteio`,
      plano.lotesRemover.length && `${plano.lotesRemover.length} lote(s) removido(s)`,
      plano.unidadesCriar.length && `${plano.unidadesCriar.length} acomodação(ões) nova(s)`,
      plano.nasceramGuardados && `${plano.nasceramGuardados} quarto(s) já guardado(s) para a diretoria`,
      plano.unidadesAtualizar.length && `${plano.unidadesAtualizar.length} acomodação(ões) alterada(s)`,
      plano.unidadesRemover.length && `${plano.unidadesRemover.length} acomodação(ões) removida(s)`,
      dto.removerFoto && 'foto removida',
    ].filter(Boolean);
    await this.audit.registrar({
      userId: ctx.userId ?? null,
      acao: AcaoAuditoria.UPDATE,
      entidade: 'ColoniaTemporada',
      entidadeId: id,
      ip: ctx.ip,
      descricao: `Configuração da temporada "${dto.nome.trim()}" salva${mudancas.length ? ` — ${mudancas.join(', ')}` : ''}.`,
    });
    return { id, slug };
  }

  /**
   * Foto do lugar: redimensionada e convertida pelo mesmo serviço das fotos
   * de filiado. A anterior NÃO é apagada do storage — pode ser a mesma chave
   * da temporada passada (a nova começa copiando a foto dela).
   *
   * Até 1600 px de largura (a de pessoa fica em 800): ela é o fundo do cartão
   * do link no WhatsApp, que tem 1200 px — a 800 sairia esticada e borrada.
   */
  async enviarFoto(id: string, arquivo: Buffer, ctx: Ctx) {
    const t = await this.buscar(id);
    const { fotoKey } = await this.image.processarFoto(arquivo, `colonia/${id}`, LARGURA_DA_FOTO_DO_LUGAR);
    await this.prisma.coloniaTemporada.update({ where: { id }, data: { localFoto: fotoKey } });
    await this.audit.registrar({
      userId: ctx.userId ?? null,
      acao: AcaoAuditoria.UPDATE,
      entidade: 'ColoniaTemporada',
      entidadeId: id,
      ip: ctx.ip,
      descricao: `Foto do lugar da temporada "${t.nome}" trocada.`,
    });
    return { fotoUrl: await this.colonia.urlDaFoto(fotoKey) };
  }

  /** A página pública desta temporada, exatamente como o filiado verá — aberta ou não. */
  async previa(id: string) {
    const t = await this.buscar(id);
    return this.colonia.vitrine(t);
  }

  private traduzir(e: unknown): Error {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      return new ConflictException('Esse link público já está em uso por outra temporada. Escolha outro.');
    return e as Error;
  }
}


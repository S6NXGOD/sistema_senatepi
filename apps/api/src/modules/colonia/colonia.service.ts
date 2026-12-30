import { StorageService, dataCalendarioOuNulo, mascararCpf } from '@core/infra';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AcaoAuditoria,
  ColoniaReserva,
  ColoniaTemporada,
  FormacaoColonia,
  FormacaoProfissional,
  OrigemReserva,
  Prisma,
  SituacaoFiliado,
  StatusReserva,
  StatusSorteioInscricao,
  StatusTemporada,
  TipoHistoricoFiliado,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { fraseDaAlteracao } from '../../common/audit/audit.diff';

import {
  AlocacaoManualDto,
  CancelarReservaDto,
  CheckoutDto,
  CreateReservaDiretaDto,
  EntrarSorteioDto,
  GuardarQuartosDto,
  RetirarDoSorteioDto,
} from './dto/colonia.dto';
import {
  FormularioDaTemporada, PessoaDaColonia, RespostaGravada, colunasDasPerguntas, cruzarComOSorteio, descricaoDaUnidade,
  destaquesDoTexto, emLotes, embaralhar, estadoDoLote, faltaNoCheckout, formularioDaTemporada, mesmaPessoa,
  motivoParaNaoGuardar, outraDaMesmaOpcao, respostasDoCheckout, respostasGravadas, valoresDoCheckout,
} from './colonia-regras';
import { cpfValido } from '../importacao/mapeamento.util';
import { tenant } from '../../tenant/tenant.config';

type Tx = Prisma.TransactionClient;

/**
 * A acomodação pedida acabou de ser tomada por outra pessoa — ou guardada pela
 * diretoria. Dentro da reserva direta vira "tente a próxima igual"; fora dela,
 * a mensagem.
 */
class VagaTomada extends ConflictException {
  constructor(mensagem = 'Esta acomodação acabou de ser reservada por outra pessoa neste lote. Atualize a página e escolha outra.') {
    super(mensagem);
  }
}

/**
 * A pessoa reserva direto mas está esperando um sorteio. Reservar a tira da
 * fila — a tela mostra isto, pergunta, e reenvia com `sairDasFilas` se ela
 * quiser. `codigo` e `lotes` são o que a tela lê; `message`, o texto de sempre.
 */
export class EmFilaDeSorteio extends ConflictException {
  constructor(lotes: number[]) {
    const quais = lotes.length === 1 ? `do Lote ${lotes[0]}` : `dos Lotes ${lotes.slice(0, -1).join(', ')} e ${lotes[lotes.length - 1]}`;
    super({
      statusCode: 409,
      codigo: 'EM_FILA_DE_SORTEIO',
      lotes,
      message: `Você está na fila do sorteio ${quais}. Se reservar esta vaga, sai ${lotes.length === 1 ? 'dessa fila' : 'dessas filas'}.`,
    });
  }
}

/**
 * Quem tem reserva não participa do sorteio (26/12/2026): seria segurar uma
 * vaga e concorrer a outra. Nem reserva de novo (30/12/2026). A secretaria
 * resolve as exceções — quem quer trocar, e o engano. `codigo` é o que a tela lê.
 */
export class JaTemReserva extends ConflictException {
  constructor(tentando: 'SORTEIO' | 'RESERVA') {
    super({
      statusCode: 409,
      codigo: 'JA_TEM_RESERVA',
      message: tentando === 'SORTEIO'
        ? 'Você já tem uma reserva nesta temporada, e quem tem reserva não participa do sorteio: é uma vaga por pessoa. ' +
          'Se prefere trocar a reserva pelo sorteio, ou se isto é um engano, fale com a secretaria.'
        : 'Você já tem uma reserva nesta temporada: é uma vaga por pessoa. ' +
          'Se quer trocar de lote ou de acomodação, ou se isto é um engano, fale com a secretaria.',
    });
  }
}

/** O que identifica alguém numa reserva ou inscrição (o que `mesmaPessoa` compara). */
const DADOS_DA_PESSOA = {
  cpf: true, nomeCompleto: true, dataNascimento: true, telefone: true, coren: true, formacao: true, email: true,
} as const;

/** Ainda espera uma vaga de sorteio: inscrito antes dele, ou suplente depois. */
const ESPERANDO_SORTEIO: Prisma.ColoniaSorteioInscricaoWhereInput[] = [
  { status: StatusSorteioInscricao.INSCRITO },
  { status: StatusSorteioInscricao.NAO_SORTEADO, posicaoSuplente: { not: null }, reservaId: null },
];

/** Uma inscrição que ainda espera, e o lote dela. */
type Fila = { id: string; lote: { numero: number } };

/** Os lotes das filas, uma vez cada: com dois CPFs dá para estar duas vezes na mesma. */
const lotesDas = (filas: readonly Fila[]) => [...new Set(filas.map((f) => f.lote.numero))];

/** Quantas vezes a reserva troca de acomodação (da mesma opção) antes de desistir. */
const TROCAS_NA_DISPUTA = 6;

interface Ctx {
  ip?: string;
  userAgent?: string;
  userId?: string;
}

/** Uma vaga: este quarto, neste lote, nesta temporada. */
type VagaDoLote = Pick<ColoniaReserva, 'temporadaId' | 'loteId' | 'quartoId'>;

@Injectable()
export class ColoniaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  // ==========================================================================
  // Helpers
  // ==========================================================================

  /** Temporada ATIVA (controle de acesso público). 403 se não houver. */
  private async temporadaAtiva(db: Tx | PrismaService = this.prisma): Promise<ColoniaTemporada> {
    const t = await db.coloniaTemporada.findFirst({
      where: { status: StatusTemporada.ATIVA },
      orderBy: { createdAt: 'desc' },
    });
    if (!t) throw new ForbiddenException('As reservas estão encerradas');
    return t;
  }

  /**
   * Campanha por slug (link público). Exige que exista E esteja ATIVA — usado
   * no checkout público para blindar reservas em campanhas encerradas/inexistentes.
   */
  private async temporadaAtivaPorSlug(
    slug: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<ColoniaTemporada> {
    const t = await db.coloniaTemporada.findUnique({ where: { slug } });
    if (!t) throw new NotFoundException('Campanha não encontrada.');
    if (t.status !== StatusTemporada.ATIVA)
      throw new ForbiddenException('As reservas desta campanha estão encerradas.');
    return t;
  }

  /** Lock pessimista por chave (liberado no fim da transação). */
  private async lock(tx: Tx, chave: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${chave}, 0))`;
  }

  /**
   * Uma VAGA por pessoa na temporada, na alocação da diretoria: no máx. 1
   * reserva CONFIRMADA por CPF (a reserva pelo link confere a PESSOA —
   * `reservasDaTemporada`). Verificado dentro da transação (o índice único
   * parcial das reservas é o backstop final).
   *
   * Até 24/12/2026 a mesma trava barrava também quem estava em QUALQUER fila
   * de sorteio. Agora a pessoa concorre em vários sorteios (um por lote — o
   * índice da fila é por lote) e, ao ganhar uma vaga, sai das outras filas
   * (`sairDasFilas`).
   */
  private async garantirSemVaga(tx: Tx, temporadaId: string, cpf: string): Promise<void> {
    const reserva = await tx.coloniaReserva.findFirst({
      where: { temporadaId, cpf, status: StatusReserva.CONFIRMADA },
      select: { id: true },
    });
    if (reserva) throw new ConflictException('Este CPF já possui uma reserva ativa nesta temporada.');
  }

  /**
   * A reserva de pé desta PESSOA na temporada — com o CPF dela ou com outro
   * (26/12/2026). Só a certeza conta (`mesmaPessoa`): o casal que divide o
   * telefone são duas pessoas, e o painel mostra para a diretoria decidir.
   */
  private async reservasDaTemporada(tx: Tx, temporadaId: string) {
    const reservas = await tx.coloniaReserva.findMany({
      where: { temporadaId, status: StatusReserva.CONFIRMADA },
      select: { ...DADOS_DA_PESSOA, lote: { select: { numero: true } } },
    });
    return { de: (p: PessoaDaColonia) => reservas.find((r) => mesmaPessoa(r, p)?.certeza) ?? null };
  }

  /**
   * O CPF digitado existe? Sem isto a recusa por CPF não segurava ninguém:
   * bastava trocar um número e enviar de novo (26/12/2026).
   */
  private conferirCpf(cpf: string): void {
    if (cpf.length !== 11 || !cpfValido(cpf))
      throw new BadRequestException('Este CPF não parece certo. Confira os números.');
  }

  /**
   * Serializa tudo o que dá ou tira vaga/fila de UMA pessoa na temporada —
   * sem ela, entrar no sorteio do lote 5 no mesmo instante em que o lote 1
   * a sorteia deixaria a inscrição do lote 5 viva com a vaga já ganha.
   * Sempre a ÚLTIMA trava da transação (as outras vêm antes): sem ciclo.
   */
  private lockDoCpf(tx: Tx, temporadaId: string, cpf: string) {
    return this.lock(tx, `colonia-cpf:${temporadaId}:${cpf}`);
  }

  /**
   * As travas de quem muda o DESTINO de uma vaga — cancelar, guardar para a
   * diretoria, liberar (26/12/2026): a dos sorteios da temporada, a da fila do
   * lote e a do quarto, na ordem em que o sorteio as pega. Com elas na mão
   * ninguém sorteia, se inscreve, reserva ou é alocado enquanto a vaga troca
   * de dono. Depois delas, leia tudo DE NOVO: o que se leu antes já pode ter
   * mudado.
   */
  private async travarVaga(tx: Tx, v: VagaDoLote): Promise<void> {
    await this.lock(tx, `colonia-sorteios:${v.temporadaId}`);
    await this.lock(tx, `sorteio:${v.loteId}`);
    await this.lock(tx, `reserva:${v.loteId}:${v.quartoId}`);
  }

  /**
   * As filas de sorteio em que o CPF está esperando — inscrito antes do
   * sorteio ou suplente depois dele —, em ordem de lote.
   */
  private filasDoCpf(tx: Tx, temporadaId: string, cpf: string, excetoLoteId?: string) {
    return tx.coloniaSorteioInscricao.findMany({
      where: {
        temporadaId,
        cpf,
        ...(excetoLoteId ? { loteId: { not: excetoLoteId } } : {}),
        OR: ESPERANDO_SORTEIO,
      },
      select: { id: true, loteId: true, lote: { select: { numero: true } } },
      orderBy: { lote: { numero: 'asc' } },
    });
  }

  /**
   * As filas em que esta PESSOA está esperando — com o CPF dela ou com outro
   * (30/12/2026): quem entrou no sorteio e reservava com o CPF de um parente
   * ficava nos dois. Só a certeza conta, como em `reservasDaTemporada`.
   */
  private async filasDaPessoa(tx: Tx, temporadaId: string, pessoa: PessoaDaColonia) {
    const esperando = await tx.coloniaSorteioInscricao.findMany({
      where: { temporadaId, OR: ESPERANDO_SORTEIO },
      select: { ...DADOS_DA_PESSOA, id: true, lote: { select: { numero: true } } },
      orderBy: { lote: { numero: 'asc' } },
    });
    return esperando.filter((i) => mesmaPessoa(i, pessoa)?.certeza);
  }

  /**
   * Quem ganhou uma vaga sai das outras filas — "o usuário pode participar
   * dos dois sorteios, mas se ganhar em um, automaticamente é apagado"
   * (24/12/2026). Apagar seria perder o registro: a inscrição fica, CANCELADO
   * e com o motivo. Devolve os números dos lotes de que saiu.
   */
  private async sairDasFilas(tx: Tx, filas: readonly Fila[], motivo: string) {
    if (filas.length === 0) return [];
    await tx.coloniaSorteioInscricao.updateMany({
      // Só quem ainda espera: a inscrição de outro CPF não está sob a trava
      // desta pessoa, e um sorteio pode tê-la contemplado neste instante.
      where: { id: { in: filas.map((f) => f.id) }, OR: ESPERANDO_SORTEIO },
      data: { status: StatusSorteioInscricao.CANCELADO, motivoSaida: motivo },
    });
    return lotesDas(filas);
  }

  /**
   * Regra de bloqueio: um filiado DESFILIADO não pode se inscrever na Colônia de
   * Férias (benefício exclusivo de associados ativos). O checkout é público e
   * aceita não-filiados normalmente; o bloqueio (403) só dispara quando o CPF
   * pertence a um cadastro cuja situação é DESFILIADO.
   */
  private async garantirFiliadoNaoDesfiliado(tx: Tx, cpf: string): Promise<void> {
    const filiado = await tx.filiado.findUnique({
      where: { cpf },
      select: { situacao: true },
    });
    if (filiado && filiado.situacao === SituacaoFiliado.DESFILIADO)
      throw new ForbiddenException(
        'Este CPF pertence a um filiado DESFILIADO e não pode se inscrever na Colônia de Férias.',
      );
  }

  private validarConsentimento(dto: CheckoutDto): void {
    if (!dto.aceiteTermoNoShow)
      throw new BadRequestException('É necessário aceitar o Termo de No-Show.');
    if (!dto.consentimentoLgpd)
      throw new BadRequestException('É necessário o consentimento de tratamento de dados (LGPD).');
  }

  /**
   * As colunas da reserva/inscrição. `formulario` é o da temporada no
   * checkout público (o que ela não pergunta não é gravado); a alocação da
   * diretoria passa null e grava o que vier.
   */
  private dadosCheckout(dto: CheckoutDto & { dataNascimento?: string }, ctx: Ctx, formulario: FormularioDaTemporada | null) {
    const v = valoresDoCheckout(formulario, dto);
    return {
      nomeCompleto: dto.nomeCompleto.trim(),
      cpf: dto.cpf.replace(/\D/g, ''),
      dataNascimento: dataCalendarioOuNulo(v.dataNascimento ?? undefined) ?? null,
      telefone: dto.telefone,
      coren: v.coren,
      email: v.email,
      formacao: dto.formacao as FormacaoColonia,
      localTrabalho1: v.localTrabalho1,
      localTrabalho2: v.localTrabalho2,
      cidade: v.cidade,
      estado: v.estado,
      aceiteTermoNoShow: dto.aceiteTermoNoShow,
      termoVersao: dto.termoVersao,
      consentimentoLgpd: dto.consentimentoLgpd,
      consentimentoEm: new Date(),
    };
  }

  /**
   * O formulário da temporada aplicado ao checkout PÚBLICO: o que falta (pelo
   * que a temporada pede) e as respostas às perguntas dela, conferidas. O
   * DTO deixou os campos ajustáveis opcionais — a obrigação mora aqui.
   */
  private conferirFormulario(temporada: ColoniaTemporada, dto: CheckoutDto & { dataNascimento?: string }) {
    const formulario = formularioDaTemporada(temporada.formulario);
    const falta = faltaNoCheckout(formulario, dto);
    if (falta) throw new BadRequestException(falta);
    const r = respostasDoCheckout(formulario, dto.respostas);
    if (r.erro !== null) throw new BadRequestException(r.erro);
    return { formulario, respostas: r.respostas };
  }

  /** Respostas para gravar: vazio fica vazio (coluna nula), nunca uma lista vazia. */
  private colunaDasRespostas(respostas: readonly RespostaGravada[] | Prisma.JsonValue | null | undefined) {
    const lista = Array.isArray(respostas) ? respostas : [];
    return lista.length ? { respostas: lista as unknown as Prisma.InputJsonValue } : {};
  }

  /** Auditoria de toda TENTATIVA de reserva (Marco Civil: data/hora + IP). */
  private async auditar(
    acao: AcaoAuditoria,
    descricao: string,
    ctx: Ctx,
    metadata: Prisma.InputJsonValue,
  ) {
    await this.audit.registrar({
      userId: ctx.userId ?? null,
      acao,
      entidade: 'ColoniaReserva',
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      descricao,
      metadata,
    });
  }

  /** Converte erros de banco em exceções HTTP claras. */
  private traduzir(e: unknown): Error {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002')
        return new ConflictException(
          'A vaga acabou de ser ocupada por outra pessoa (ou já existe registro ativo para este CPF). Tente novamente.',
        );
      if (e.code === 'P2034')
        return new ConflictException('Conflito de concorrência. Tente novamente.');
    }
    return e as Error;
  }

  // ==========================================================================
  // Público — disponibilidade
  // ==========================================================================

  async disponibilidade(slug?: string) {
    // Se um slug for informado, a vitrine é a daquela campanha (deve estar ATIVA);
    // senão, a campanha ativa corrente.
    const temporada = slug
      ? await this.temporadaAtivaPorSlug(slug)
      : await this.temporadaAtiva();
    return this.vitrine(temporada);
  }

  /**
   * O endereço da foto do lugar. Caminho que começa com "/" é arquivo estático
   * do web (a foto de julho de 2026, "/lc.png"); o resto é chave do storage e
   * vira URL assinada — renovada a cada visita à página.
   */
  async urlDaFoto(localFoto: string | null | undefined): Promise<string | null> {
    if (!localFoto) return null;
    if (localFoto.startsWith('/')) return localFoto;
    return this.storage.getSignedUrl(localFoto, 6 * 3600).catch(() => null);
  }

  /** O que a página pública mostra da temporada: nome, lugar e acomodação. */
  async apresentacao(t: ColoniaTemporada) {
    return {
      id: t.id,
      nome: t.nome,
      ano: t.ano,
      slug: t.slug,
      status: t.status,
      dataSorteio: t.dataSorteio,
      unidadeNome: t.unidadeNome || 'Quarto',
      estrutura: t.estruturaUnidade || null,
      // "Bom saber antes de ir" e o formulário da reserva (24/12/2026).
      avisos: destaquesDoTexto(t.avisos),
      formulario: formularioDaTemporada(t.formulario),
      local: {
        nome: t.localNome || `Colônia de Férias do ${tenant.sigla}`,
        cidade: t.localCidade || null,
        destaques: destaquesDoTexto(t.localDestaques),
        mapaUrl: t.localMapaUrl || null,
        fotoUrl: await this.urlDaFoto(t.localFoto),
      },
    };
  }

  /**
   * A vitrine de uma temporada — a MESMA para a página pública (temporada
   * ATIVA) e para a prévia da diretoria (qualquer status). Duas cópias desta
   * conta já divergiram uma vez neste módulo; uma só não diverge.
   *
   * O quarto guardado pela diretoria NEM SAI DAQUI (26/12/2026): para o link, o
   * lote de 6 com 1 guardado tem 5 — nas vagas, no sorteio e no "um dos 5
   * quartos" do comprovante. Mandá-lo marcado como indisponível deixaria a
   * conta para cada tela fazer, e contaria a quem visita o que é da diretoria.
   */
  async vitrine(temporada: ColoniaTemporada) {
    // Acomodações são POR LOTE — trazidas junto de cada lote.
    const lotes = await this.prisma.coloniaLote.findMany({
      where: { temporadaId: temporada.id },
      orderBy: { numero: 'asc' },
      include: { quartos: { where: { ativo: true, guardado: false }, orderBy: { numero: 'asc' } } },
    });
    const reservas = await this.prisma.coloniaReserva.findMany({
      where: { temporadaId: temporada.id, status: StatusReserva.CONFIRMADA, quarto: { guardado: false } },
      select: { loteId: true, quartoId: true, alocacaoManual: true, quarto: { select: { numero: true, modoReserva: true } } },
    });

    const data = lotes.map((lote) => {
      const doLote = reservas.filter((r) => r.loteId === lote.id);
      const ocupados = new Set(doLote.map((r) => r.quartoId));
      const estado = estadoDoLote(lote.quartos, ocupados);

      const quartosLote = lote.quartos.map((q) => ({
        id: q.id,
        numero: q.numero,
        climatizacao: q.climatizacao,
        modoReserva: q.modoReserva,
        // O que ela é: tipo, nome, o que tem, lotação e camas (24/12/2026).
        ...descricaoDaUnidade(q, temporada),
        disponivel: q.modoReserva === 'RESERVA_DIRETA' && !ocupados.has(q.id),
      }));
      const arDisponivel = quartosLote.some((q) => q.climatizacao === 'AR_CONDICIONADO' && q.disponivel);
      const ventiladorDiretoDisponivel = quartosLote.some((q) => q.climatizacao === 'VENTILADOR' && q.modoReserva === 'RESERVA_DIRETA' && q.disponivel);

      return {
        // `sorteio`: lote só de sorteio (o fim de semana) — 24/12/2026.
        lote: { id: lote.id, numero: lote.numero, dataInicio: lote.dataInicio, dataFim: lote.dataFim, sorteio: lote.soSorteio },
        quartos: quartosLote,
        arDisponivel,
        ventiladorDiretoDisponivel,
        // Sorteio abre quando as diretas esgotam E há vaga de sorteio livre.
        sorteioHabilitado: estado.sorteioHabilitado,
        // Esgotado: diretas cheias e nenhuma vaga de sorteio livre (inclui a
        // vaga de sorteio ocupada por alocação manual).
        esgotado: estado.esgotado,
        sorteioTotal: estado.sorteioTotal,
        sorteioLivres: estado.sorteioLivres,
        // Nome antigo mantido: a tela anterior lê este campo na janela de troca.
        quarto6AlocadoManualmente: doLote.some((r) => r.quarto.modoReserva === 'SORTEIO_OU_MANUAL' && r.alocacaoManual),
      };
    });

    return { temporada: await this.apresentacao(temporada), lotes: data };
  }

  // ==========================================================================
  // Público — reserva direta (atômica)
  // ==========================================================================

  /**
   * Reserva direta. O filiado escolhe uma OPÇÃO ("Chalé com ar") e a tela
   * manda a primeira acomodação livre dela. Na abertura, muita gente toca o
   * mesmo botão no mesmo segundo — todos pedindo a mesma acomodação. Antes,
   * só um ficava e os outros recebiam "acabou de ser reservada" com outras
   * iguais livres no lote. Agora quem perde a disputa fica com a próxima
   * livre da MESMA opção; a resposta diz qual (`quartoId`).
   */
  async criarReservaDireta(dto: CreateReservaDiretaDto, ctx: Ctx) {
    this.validarConsentimento(dto);
    const cpf = dto.cpf.replace(/\D/g, '');
    let quartoId = dto.quartoId;
    try {
      this.conferirCpf(cpf);
      const tentadas = new Set<string>();
      let reserva: ColoniaReserva | null = null;
      let saiuDasFilas: number[] = [];
      let outrosCpfs: string[] = [];
      for (let troca = 0; !reserva; troca++) {
        tentadas.add(quartoId);
        try {
          ({ reserva, saiuDasFilas, outrosCpfs } = await this.reservarAcomodacao(dto, quartoId, cpf, ctx));
        } catch (e) {
          if (!(e instanceof VagaTomada) || troca >= TROCAS_NA_DISPUTA) throw e;
          const outra = await this.outraLivreDaMesmaOpcao(dto.loteId, dto.quartoId, tentadas);
          if (!outra) throw e;
          quartoId = outra;
        }
      }

      // Marco Civil (Lei 12.965/2014): registro de data/hora + IP da requisição.
      await this.auditar(AcaoAuditoria.CREATE, `Reserva direta CONFIRMADA (lote ${dto.loteId})`, ctx, {
        ok: true, reservaId: reserva.id, loteId: dto.loteId, quartoId: reserva.quartoId, cpf,
        ...(reserva.quartoId !== dto.quartoId ? { quartoPedido: dto.quartoId } : {}),
        ...(saiuDasFilas.length ? { saiuDasFilasDosLotes: saiuDasFilas } : {}),
        // Só na auditoria: a página pública não diz com que outro CPF ela estava.
        ...(outrosCpfs.length ? { estavaNaFilaComOutroCpf: outrosCpfs } : {}),
        ip: ctx.ip, em: new Date().toISOString(), marcoCivil: 'Lei 12.965/2014',
      });
      return { ...reserva, saiuDasFilas };
    } catch (e) {
      const err = this.traduzir(e);
      await this.auditar(AcaoAuditoria.CREATE, `Reserva direta NEGADA: ${err.message}`, ctx, {
        ok: false, loteId: dto.loteId, quartoId: dto.quartoId, cpf,
        ...(quartoId !== dto.quartoId ? { ultimaTentada: quartoId } : {}),
      });
      throw err;
    }
  }

  /** Uma tentativa: esta acomodação, numa transação, com a trava DELA. */
  private reservarAcomodacao(dto: CreateReservaDiretaDto, quartoId: string, cpf: string, ctx: Ctx) {
    return this.prisma.$transaction(async (tx) => {
      // Campanha precisa existir e estar ATIVA (validação do slug).
      const temporada = await this.temporadaAtivaPorSlug(dto.slug, tx);
      // Serializa concorrentes para ESTA vaga (lote+quarto). Uma trava por
      // transação: trocar de acomodação é OUTRA transação, sem chance de
      // duas reservas esperarem uma pela outra.
      await this.lock(tx, `reserva:${dto.loteId}:${quartoId}`);

      const lote = await tx.coloniaLote.findFirst({ where: { id: dto.loteId, temporadaId: temporada.id } });
      if (!lote) throw new NotFoundException('Lote não encontrado nesta temporada.');
      const quarto = await tx.coloniaQuarto.findUnique({ where: { id: quartoId } });
      if (!quarto || !quarto.ativo) throw new NotFoundException('Acomodação não encontrada.');
      if (quarto.loteId !== dto.loteId)
        throw new BadRequestException('Esta acomodação não pertence ao lote informado.');
      if (quarto.modoReserva !== 'RESERVA_DIRETA')
        throw new BadRequestException('Esta acomodação só é liberada por sorteio ou alocação da diretoria.');
      // Guardado enquanto a pessoa preenchia o formulário: ela fica com outro
      // igual, se houver — como quem perde a disputa.
      if (quarto.guardado)
        throw new VagaTomada('Esta acomodação não está mais disponível neste lote. Atualize a página e escolha outra.');

      const { formulario, respostas } = this.conferirFormulario(temporada, dto);
      const pessoa = this.dadosCheckout(dto, ctx, formulario);
      await this.lockDoCpf(tx, temporada.id, cpf);
      // Uma vaga por PESSOA: com outro CPF também não dá (30/12/2026).
      if ((await this.reservasDaTemporada(tx, temporada.id)).de(pessoa)) throw new JaTemReserva('RESERVA');
      await this.garantirFiliadoNaoDesfiliado(tx, cpf);

      // Quem espera um sorteio e reserva direto fica com a vaga certa e sai
      // da fila — mas só depois de saber disso: a tela pergunta e reenvia
      // com `sairDasFilas` (24/12/2026).
      const filas = await this.filasDaPessoa(tx, temporada.id, pessoa);
      if (filas.length && !dto.sairDasFilas) throw new EmFilaDeSorteio(lotesDas(filas));

      const jaOcupado = await tx.coloniaReserva.findFirst({
        where: { loteId: dto.loteId, quartoId, status: StatusReserva.CONFIRMADA },
        select: { id: true },
      });
      if (jaOcupado) throw new VagaTomada();

      const reserva = await tx.coloniaReserva.create({
        data: {
          temporadaId: temporada.id,
          loteId: dto.loteId,
          quartoId,
          origem: OrigemReserva.RESERVA_DIRETA,
          ...pessoa,
          ...this.colunaDasRespostas(respostas),
          ipConsentimento: ctx.ip,
        },
      });
      const saiuDasFilas = await this.sairDasFilas(tx, filas, `Reservou direto no Lote ${lote.numero}`);
      const outrosCpfs = [...new Set(filas.map((f) => f.cpf))].filter((c) => c !== cpf);
      return { reserva, saiuDasFilas, outrosCpfs };
    });
  }

  /** A próxima livre da mesma opção da pedida, no mesmo lote (ou null). */
  private async outraLivreDaMesmaOpcao(loteId: string, pedidaId: string, tentadas: ReadonlySet<string>) {
    const lote = await this.prisma.coloniaLote.findUnique({
      where: { id: loteId },
      include: {
        temporada: { select: { unidadeNome: true, estruturaUnidade: true } },
        quartos: { where: { ativo: true } },
      },
    });
    if (!lote) return null;
    const ocupadas = await this.prisma.coloniaReserva.findMany({
      where: { loteId, status: StatusReserva.CONFIRMADA },
      select: { quartoId: true },
    });
    const outra = outraDaMesmaOpcao(
      lote.quartos, pedidaId, new Set(ocupadas.map((o) => o.quartoId)), tentadas, lote.temporada,
    );
    return outra?.id ?? null;
  }

  // ==========================================================================
  // Público — fila de sorteio (vagas de sorteio do lote)
  // ==========================================================================

  /**
   * O lote AGORA, dentro da transação — a mesma `estadoDoLote` da vitrine. A
   * fila do sorteio aceita inscrição quando as vagas de reserva direta
   * acabaram e há vaga de sorteio livre (não alocada pela diretoria, não
   * guardada por ela nem já sorteada).
   */
  private async loteAgora(tx: Tx, loteId: string) {
    const unidades = await tx.coloniaQuarto.findMany({
      where: { loteId, ativo: true },
      select: { id: true, modoReserva: true, guardado: true },
    });
    const reservas = await tx.coloniaReserva.findMany({
      where: { loteId, status: StatusReserva.CONFIRMADA },
      select: { quartoId: true },
    });
    const ocupados = new Set(reservas.map((r) => r.quartoId));
    return { ...estadoDoLote(unidades, ocupados), ocupados };
  }

  async entrarNoSorteio(dto: EntrarSorteioDto, ctx: Ctx) {
    this.validarConsentimento(dto);
    const cpf = dto.cpf.replace(/\D/g, '');
    try {
      this.conferirCpf(cpf);
      const inscricao = await this.prisma.$transaction(async (tx) => {
        // Campanha precisa existir e estar ATIVA (validação do slug).
        const temporada = await this.temporadaAtivaPorSlug(dto.slug, tx);
        await this.lock(tx, `sorteio:${dto.loteId}`);

        const lote = await tx.coloniaLote.findFirst({ where: { id: dto.loteId, temporadaId: temporada.id } });
        if (!lote) throw new NotFoundException('Lote não encontrado nesta temporada.');
        if (!(await this.loteAgora(tx, dto.loteId)).sorteioHabilitado)
          throw new BadRequestException(
            lote.soSorteio
              ? 'As vagas do sorteio deste lote já foram preenchidas.'
              : 'O sorteio deste lote ainda não abriu: ele abre quando as vagas de reserva direta acabam e ainda há vaga de sorteio livre.',
          );

        const { formulario, respostas } = this.conferirFormulario(temporada, dto);
        const pessoa = this.dadosCheckout(dto, ctx, formulario);
        await this.lockDoCpf(tx, temporada.id, cpf);
        // Quem tem reserva não concorre, com este CPF ou com outro.
        if ((await this.reservasDaTemporada(tx, temporada.id)).de(pessoa)) throw new JaTemReserva('SORTEIO');
        // Um sorteio por lote; em lotes diferentes, quantos quiser.
        const filas = await this.filasDoCpf(tx, temporada.id, cpf);
        if (filas.some((f) => f.loteId === dto.loteId))
          throw new ConflictException('Este CPF já está na fila do sorteio deste lote.');
        await this.garantirFiliadoNaoDesfiliado(tx, cpf);

        const criada = await tx.coloniaSorteioInscricao.create({
          data: {
            temporadaId: temporada.id,
            loteId: dto.loteId,
            ...pessoa,
            ...this.colunaDasRespostas(respostas),
            ipInscricao: ctx.ip,
          },
        });
        // O comprovante lembra: "você também concorre no Lote 5".
        return { ...criada, outrasFilas: filas.map((f) => f.lote.numero) };
      });

      // Marco Civil (Lei 12.965/2014): registro de data/hora + IP da requisição.
      await this.auditar(AcaoAuditoria.CREATE, `Inscrição no sorteio (lote ${dto.loteId})`, ctx, {
        ok: true, inscricaoId: inscricao.id, loteId: dto.loteId, cpf,
        ...(inscricao.outrasFilas.length ? { tambemNasFilasDosLotes: inscricao.outrasFilas } : {}),
        ip: ctx.ip, em: new Date().toISOString(), marcoCivil: 'Lei 12.965/2014',
      });
      return inscricao;
    } catch (e) {
      const err = this.traduzir(e);
      await this.auditar(AcaoAuditoria.CREATE, `Inscrição no sorteio NEGADA: ${err.message}`, ctx, {
        ok: false, loteId: dto.loteId, cpf,
      });
      throw err;
    }
  }

  // ==========================================================================
  // Admin — alocação manual, cancelamento, sorteio
  // ==========================================================================

  async alocacaoManual(dto: AlocacaoManualDto, ctx: Ctx) {
    this.validarConsentimento(dto);
    const cpf = dto.cpf.replace(/\D/g, '');
    const reserva = await this.prisma.$transaction(async (tx) => {
      const lote = await tx.coloniaLote.findUnique({ where: { id: dto.loteId } });
      if (!lote) throw new NotFoundException('Lote não encontrado.');
      // Sem acomodação escolhida: a primeira vaga de SORTEIO livre do lote
      // (é para ela que a alocação da diretoria existe).
      const quartoId = dto.quartoId ?? (await this.primeiraVagaDeSorteioLivre(tx, lote.id))?.id;
      if (!quartoId) throw new NotFoundException('Escolha a acomodação da alocação.');

      await this.lock(tx, `reserva:${lote.id}:${quartoId}`);
      // Lido DEPOIS da trava: se alguém acabou de liberar este quarto, ele já
      // é do sorteio de novo e a regra da fila vale para ele.
      const quarto = await tx.coloniaQuarto.findUnique({ where: { id: quartoId } });
      if (!quarto || !quarto.ativo) throw new NotFoundException('Escolha a acomodação da alocação.');
      if (quarto.loteId !== lote.id)
        throw new BadRequestException('Esta acomodação não pertence ao lote informado.');

      // A vaga de SORTEIO é do sorteio público: se já há gente inscrita
      // aguardando, a alocação manual não pode "furar a fila". Realize o sorteio.
      // O quarto GUARDADO não está no sorteio — ninguém na fila concorre a ele
      // —, então a diretoria aloca nele com ou sem inscritos (26/12/2026).
      if (quarto.modoReserva === 'SORTEIO_OU_MANUAL' && !quarto.guardado) {
        const inscritosSorteio = await tx.coloniaSorteioInscricao.count({
          where: { loteId: lote.id, status: StatusSorteioInscricao.INSCRITO },
        });
        if (inscritosSorteio > 0)
          throw new ConflictException(
            'Há inscritos no sorteio deste lote. Realize o sorteio para definir quem fica com a vaga — a alocação manual não pode furar a fila.',
          );
      }

      await this.lockDoCpf(tx, lote.temporadaId, cpf);
      await this.garantirSemVaga(tx, lote.temporadaId, cpf);
      await this.garantirFiliadoNaoDesfiliado(tx, cpf);

      const ocupado = await tx.coloniaReserva.findFirst({
        where: { loteId: lote.id, quartoId: quarto.id, status: StatusReserva.CONFIRMADA },
        select: { id: true },
      });
      if (ocupado) throw new ConflictException('Esta vaga já está reservada neste lote.');

      const criada = await tx.coloniaReserva.create({
        data: {
          temporadaId: lote.temporadaId,
          loteId: lote.id,
          quartoId: quarto.id,
          origem: OrigemReserva.ALOCACAO_MANUAL,
          alocacaoManual: true,
          // Ato da diretoria: grava o que vier, sem o formulário público.
          ...this.dadosCheckout(dto, ctx, null),
          ipConsentimento: ctx.ip,
          criadaPor: ctx.userId,
        },
      });
      // Com a vaga dada pela diretoria, a pessoa sai das filas em que esperava.
      const filas = await this.filasDoCpf(tx, lote.temporadaId, cpf);
      const saiuDasFilas = await this.sairDasFilas(tx, filas, `Alocado(a) pela diretoria no Lote ${lote.numero}`);
      return { ...criada, saiuDasFilas };
    }).catch((e) => { throw this.traduzir(e); });

    await this.auditar(AcaoAuditoria.CREATE, `Alocação manual pela diretoria (reserva ${reserva.id})`, ctx, {
      ok: true, reservaId: reserva.id, cpf,
      ...(reserva.saiuDasFilas.length ? { saiuDasFilasDosLotes: reserva.saiuDasFilas } : {}),
    });
    return reserva;
  }

  /**
   * Promove o próximo da FILA DE SUPLENTES para o quarto liberado (respeitando a
   * ordem `posicaoSuplente`). Pula suplentes que já conseguiram uma reserva
   * CONFIRMADA por outro meio. Retorna o suplente promovido ou null se a fila
   * estiver vazia. Executado dentro da transação que abriu a vaga — o
   * cancelamento ou, desde 26/12/2026, a liberação de um quarto guardado.
   */
  private async promoverProximoSuplente(tx: Tx, vaga: VagaDoLote, ctx: Ctx) {
    // A mesma trava do sorteio: a promoção também tira a pessoa de outras
    // filas, e as travas de CPF daqui não seguem a ordem das de lá.
    await this.lock(tx, `colonia-sorteios:${vaga.temporadaId}`);
    const suplentes = await tx.coloniaSorteioInscricao.findMany({
      where: {
        loteId: vaga.loteId,
        status: StatusSorteioInscricao.NAO_SORTEADO,
        posicaoSuplente: { not: null },
        reservaId: null,
      },
      orderBy: { posicaoSuplente: 'asc' },
    });

    const lote = await tx.coloniaLote.findUnique({ where: { id: vaga.loteId }, select: { numero: true } });
    const reservas = await this.reservasDaTemporada(tx, vaga.temporadaId);
    for (const s of suplentes) {
      await this.lockDoCpf(tx, vaga.temporadaId, s.cpf);
      // Suplente já pode ter conseguido vaga por outro meio: pula, mantém a
      // fila. (Desde 24/12/2026 quem ganha vaga sai das filas — isto é rede.)
      // A de outro CPF também conta (26/12/2026); a do próprio CPF é lida de
      // novo, agora com a trava dele na mão.
      const jaTemReserva = await tx.coloniaReserva.findFirst({
        where: { temporadaId: vaga.temporadaId, cpf: s.cpf, status: StatusReserva.CONFIRMADA },
        select: { id: true },
      });
      if (jaTemReserva || reservas.de(s)) continue;

      const nova = await tx.coloniaReserva.create({
        data: {
          temporadaId: vaga.temporadaId,
          loteId: vaga.loteId,
          quartoId: vaga.quartoId,
          origem: OrigemReserva.SORTEIO,
          nomeCompleto: s.nomeCompleto,
          cpf: s.cpf,
          dataNascimento: s.dataNascimento,
          telefone: s.telefone,
          coren: s.coren,
          email: s.email,
          formacao: s.formacao,
          localTrabalho1: s.localTrabalho1,
          localTrabalho2: s.localTrabalho2,
          cidade: s.cidade,
          estado: s.estado,
          aceiteTermoNoShow: s.aceiteTermoNoShow,
          consentimentoLgpd: s.consentimentoLgpd,
          consentimentoEm: s.consentimentoEm,
          ipConsentimento: s.ipInscricao,
          // O que respondeu ao se inscrever vai junto (24/12/2026).
          ...this.colunaDasRespostas(s.respostas),
          criadaPor: ctx.userId,
        },
      });
      await tx.coloniaSorteioInscricao.update({
        where: { id: s.id },
        data: { status: StatusSorteioInscricao.SORTEADO, reservaId: nova.id },
      });
      const filas = await this.filasDoCpf(tx, vaga.temporadaId, s.cpf, vaga.loteId);
      const saiuDasFilas = await this.sairDasFilas(tx, filas, `Ficou com a vaga no Lote ${lote?.numero ?? '?'}`);
      return {
        reservaId: nova.id,
        nomeCompleto: s.nomeCompleto,
        cpf: s.cpf,
        posicaoSuplente: s.posicaoSuplente,
        saiuDasFilas,
      };
    }
    return null;
  }

  /**
   * Cancelamento pela diretoria: soft-delete que devolve a vaga ao público na
   * hora. Se a vaga é de SORTEIO, o próximo suplente da fila entra
   * automaticamente no lugar (fila de suplentes respeitada).
   *
   * Duas exceções, desde 26/12/2026: o quarto GUARDADO volta à diretoria (nem
   * link nem suplente), e com `guardar` a vaga que abre agora já fica guardada
   * — é como o lote que esgotou antes ganha o quarto reserva dele: ninguém
   * sai, mas quando alguém desiste o link não a leva no mesmo segundo.
   */
  async cancelarReserva(id: string, dto: CancelarReservaDto, ctx: Ctx) {
    const { motivo } = dto;
    const { atualizada, promovido, quarto, guardou } = await this.prisma
      .$transaction(async (tx) => {
        const alvo = await tx.coloniaReserva.findUnique({
          where: { id },
          select: { temporadaId: true, loteId: true, quartoId: true },
        });
        if (!alvo) throw new NotFoundException('Reserva não encontrada.');
        await this.travarVaga(tx, alvo);

        const reserva = await tx.coloniaReserva.findUnique({ where: { id }, include: { quarto: true } });
        if (!reserva) throw new NotFoundException('Reserva não encontrada.');
        if (reserva.status === StatusReserva.CANCELADA_ADMIN)
          throw new BadRequestException('Reserva já está cancelada.');

        const atualizada = await tx.coloniaReserva.update({
          where: { id },
          data: {
            status: StatusReserva.CANCELADA_ADMIN,
            canceladaEm: new Date(),
            canceladaPor: ctx.userId,
            motivoCancelamento: motivo,
          },
        });

        const guardou = dto.guardar === true && !reserva.quarto.guardado;
        if (guardou)
          await tx.coloniaQuarto.update({
            where: { id: reserva.quartoId },
            data: this.marcaDeGuardado(dto.motivoGuardado, ctx),
          });

        // Ao liberar uma vaga de SORTEIO, o próximo da FILA DE SUPLENTES
        // assume automaticamente — não importa se a reserva cancelada veio do
        // sorteio ou de alocação manual. As vagas de reserva direta
        // simplesmente voltam a ficar disponíveis ao público. A do quarto
        // guardado não abriu: é da diretoria.
        const promovido =
          reserva.quarto.modoReserva === 'SORTEIO_OU_MANUAL' && !reserva.quarto.guardado && !guardou
            ? await this.promoverProximoSuplente(tx, reserva, ctx)
            : null;

        return { atualizada, promovido, quarto: reserva.quarto, guardou };
      })
      .catch((e) => {
        throw this.traduzir(e);
      });

    const destino = guardou ? 'quarto guardado para a diretoria' : quarto.guardado ? 'o quarto segue guardado' : 'vaga liberada';
    await this.auditar(AcaoAuditoria.DELETE, `Reserva cancelada pela diretoria (${destino})`, ctx, {
      reservaId: id, motivo, suplentePromovido: promovido?.reservaId ?? null,
      ...(guardou ? { quartoGuardado: quarto.id, motivoGuardado: dto.motivoGuardado ?? null } : {}),
      ...(promovido?.saiuDasFilas.length ? { suplenteSaiuDasFilasDosLotes: promovido.saiuDasFilas } : {}),
    });
    if (promovido) await this.auditarPromocao(promovido, 'cancelamento-sorteio', ctx);

    return { ...atualizada, suplentePromovido: promovido, quartoGuardado: guardou || quarto.guardado };
  }

  /** Quem entrou no lugar, e por qual porta: o cancelamento ou a liberação de um quarto guardado. */
  private auditarPromocao(
    promovido: { reservaId: string; cpf: string; posicaoSuplente: number | null },
    origem: string,
    ctx: Ctx,
  ) {
    return this.auditar(
      AcaoAuditoria.CREATE,
      `Suplente promovido automaticamente (posição ${promovido.posicaoSuplente})`,
      ctx,
      { reservaId: promovido.reservaId, cpf: promovido.cpf, origem },
    );
  }

  // ==========================================================================
  // Admin — o quarto reserva da diretoria (26/12/2026)
  // ==========================================================================
  //
  // "Queria poder deixar no sistema 1 quarto reserva, que ele não entra no
  // sorteio e nem fica disponível para reservar no lote." Guardar é por LOTE —
  // o que esgotou fica como está, ninguém sai — e vale até alguém liberar: a
  // diretoria aloca quem quiser nele e, se essa reserva for cancelada, o
  // quarto volta para ela, não para o link.

  private marcaDeGuardado(motivo: string | undefined, ctx: Ctx) {
    return {
      guardado: true,
      guardadoMotivo: (motivo ?? '').replace(/\s+/g, ' ').trim() || null,
      guardadoEm: new Date(),
      guardadoPor: ctx.userId ?? null,
    };
  }

  /** O quarto com o lote e o nome que a tela usa ("Quarto 6"). */
  private async quartoDoLote(tx: Tx, quartoId: string) {
    const q = await tx.coloniaQuarto.findUnique({
      where: { id: quartoId },
      include: {
        lote: {
          select: {
            numero: true,
            temporadaId: true,
            temporada: { select: { unidadeNome: true, estruturaUnidade: true } },
          },
        },
      },
    });
    if (!q || !q.ativo) throw new NotFoundException('Acomodação não encontrada — recarregue a página.');
    return { ...q, nome: descricaoDaUnidade(q, q.lote.temporada).nome };
  }

  private auditarQuarto(quartoId: string, descricao: string, ctx: Ctx) {
    return this.audit.registrar({
      userId: ctx.userId ?? null,
      acao: AcaoAuditoria.UPDATE,
      entidade: 'ColoniaQuarto',
      entidadeId: quartoId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      descricao,
    });
  }

  /**
   * Guarda quartos para a diretoria — em geral um por lote, vários de uma vez.
   * Cada um na SUA transação: o lote em que não dá (alguém acabou de reservar
   * o quarto, ou ele saiu da temporada com a tela aberta) volta com o motivo e
   * não segura os outros. Guardar o que já está guardado não é erro nem muda
   * quem guardou.
   */
  async guardarQuartos(dto: GuardarQuartosDto, ctx: Ctx) {
    type Guardado = { quartoId: string; nome: string; lote: number };
    type Desfecho = { motivo: string } | { motivo: null; quem: Guardado; novo: boolean };
    const guardados: Guardado[] = [];
    const recusados: { quartoId: string; motivo: string }[] = [];
    for (const quartoId of new Set(dto.quartoIds)) {
      const r = await this.prisma
        .$transaction(async (tx): Promise<Desfecho> => {
          const antes = await this.quartoDoLote(tx, quartoId);
          // Antes das outras, a trava de quem salva a configuração: sem ela a
          // temporada poderia tirar a acomodação no instante em que é guardada.
          await this.lock(tx, `colonia-config:${antes.lote.temporadaId}`);
          await this.travarVaga(tx, { temporadaId: antes.lote.temporadaId, loteId: antes.loteId, quartoId });

          const q = await this.quartoDoLote(tx, quartoId);
          const quem = { quartoId, nome: q.nome, lote: q.lote.numero };
          if (q.guardado) return { motivo: null, quem, novo: false };
          const { ocupados, sorteioLivres } = await this.loteAgora(tx, q.loteId);
          const naFila = await tx.coloniaSorteioInscricao.count({
            where: { loteId: q.loteId, status: StatusSorteioInscricao.INSCRITO },
          });
          const motivo = motivoParaNaoGuardar({
            nome: q.nome, lote: q.lote.numero, ocupado: ocupados.has(quartoId), modoReserva: q.modoReserva, sorteioLivres, naFila,
          });
          if (motivo) return { motivo };
          await tx.coloniaQuarto.update({ where: { id: quartoId }, data: this.marcaDeGuardado(dto.motivo, ctx) });
          return { motivo: null, quem, novo: true };
        })
        .catch((e): Desfecho => {
          if (e instanceof NotFoundException) return { motivo: e.message };
          throw this.traduzir(e);
        });

      if (r.motivo !== null) {
        recusados.push({ quartoId, motivo: r.motivo });
        continue;
      }
      guardados.push(r.quem);
      if (r.novo) {
        const porque = (dto.motivo ?? '').trim();
        await this.auditarQuarto(
          quartoId, `${r.quem.nome} do Lote ${r.quem.lote} guardado para a diretoria${porque ? ` — ${porque}` : ''}`, ctx,
        );
      }
    }
    return { guardados, recusados };
  }

  /**
   * Libera um quarto guardado: o de reserva direta volta ao link na hora; o de
   * sorteio volta ao sorteio — ou, se o sorteio já aconteceu, é do próximo
   * suplente. A mesma porta do cancelamento: ninguém na fila é pulado.
   */
  async liberarQuarto(quartoId: string, ctx: Ctx) {
    const { quem, promovido } = await this.prisma
      .$transaction(async (tx) => {
        const antes = await this.quartoDoLote(tx, quartoId);
        const vaga = { temporadaId: antes.lote.temporadaId, loteId: antes.loteId, quartoId };
        await this.travarVaga(tx, vaga);

        const q = await this.quartoDoLote(tx, quartoId);
        if (!q.guardado) throw new BadRequestException(`${q.nome} do Lote ${q.lote.numero} já não está guardado.`);
        const { ocupados } = await this.loteAgora(tx, q.loteId);

        // A promoção vem ANTES de mexer no quarto: criar a reserva pede a
        // linha do LOTE, e quem salva a configuração trava o lote e depois as
        // acomodações. Na ordem contrária, um esperaria pelo outro.
        const promovido =
          q.modoReserva === 'SORTEIO_OU_MANUAL' && !ocupados.has(quartoId)
            ? await this.promoverProximoSuplente(tx, vaga, ctx)
            : null;
        await tx.coloniaQuarto.update({
          where: { id: quartoId },
          data: { guardado: false, guardadoMotivo: null, guardadoEm: null, guardadoPor: null },
        });
        return { quem: { quartoId, nome: q.nome, lote: q.lote.numero }, promovido };
      })
      .catch((e) => { throw this.traduzir(e); });

    await this.auditarQuarto(quartoId, `${quem.nome} do Lote ${quem.lote} liberado — deixou de ser o quarto da diretoria`, ctx);
    if (promovido) await this.auditarPromocao(promovido, 'quarto-liberado', ctx);
    return { ...quem, suplentePromovido: promovido };
  }

  /** A primeira vaga de SORTEIO livre do lote (por número), ou null. A guardada não é do sorteio. */
  private async primeiraVagaDeSorteioLivre(tx: Tx, loteId: string) {
    const vagas = await tx.coloniaQuarto.findMany({
      where: { loteId, ativo: true, guardado: false, modoReserva: 'SORTEIO_OU_MANUAL' },
      orderBy: { numero: 'asc' },
    });
    const ocupadas = await tx.coloniaReserva.findMany({
      where: { loteId, status: StatusReserva.CONFIRMADA, quartoId: { in: vagas.map((v) => v.id) } },
      select: { quartoId: true },
    });
    const tomadas = new Set(ocupadas.map((o) => o.quartoId));
    return vagas.find((v) => !tomadas.has(v.id)) ?? null;
  }

  /**
   * Sorteio auditável das vagas de sorteio de um lote.
   *
   * Uma ordem aleatória (Fisher–Yates, sorteio criptográfico) decide tudo de
   * uma vez: os primeiros ficam com as vagas de sorteio livres, na ordem do
   * número da acomodação; os demais viram a fila de suplentes (1º, 2º…), que
   * é promovida sozinha quando uma dessas vagas é cancelada. Em julho de 2026
   * era UMA vaga (o quarto 6) — a conta é a mesma com uma ou com várias.
   *
   * O quarto guardado pela diretoria não é vaga: nem sorteado, nem contado.
   */
  async realizarSorteio(loteId: string, ctx: Ctx) {
    const { reservas, vencedores, suplentes, saidas, jaTinham } = await this.prisma.$transaction(async (tx) => {
      const lote = await tx.coloniaLote.findUnique({ where: { id: loteId } });
      if (!lote) throw new NotFoundException('Lote não encontrado.');
      // Um sorteio por vez na temporada: os contemplados de um saem das filas
      // dos outros, e dois sorteios ao mesmo tempo disputariam as mesmas pessoas.
      await this.lock(tx, `colonia-sorteios:${lote.temporadaId}`);
      await this.lock(tx, `sorteio:${loteId}`);

      const vagas = await tx.coloniaQuarto.findMany({
        where: { loteId, ativo: true, guardado: false, modoReserva: 'SORTEIO_OU_MANUAL' },
        orderBy: { numero: 'asc' },
      });
      if (vagas.length === 0)
        throw new BadRequestException('Este lote não tem vaga de sorteio. Se há quarto guardado, libere um para sortear.');
      for (const v of vagas) await this.lock(tx, `reserva:${loteId}:${v.id}`);

      const ocupadas = await tx.coloniaReserva.findMany({
        where: { loteId, status: StatusReserva.CONFIRMADA, quartoId: { in: vagas.map((v) => v.id) } },
        select: { quartoId: true },
      });
      const tomadas = new Set(ocupadas.map((o) => o.quartoId));
      const livres = vagas.filter((v) => !tomadas.has(v.id));
      if (livres.length === 0) throw new ConflictException('As vagas de sorteio deste lote já estão ocupadas.');

      const naFila = await tx.coloniaSorteioInscricao.findMany({
        where: { loteId, status: StatusSorteioInscricao.INSCRITO },
        orderBy: { createdAt: 'asc' },
      });
      if (naFila.length === 0) throw new BadRequestException('Não há inscritos na fila de sorteio deste lote.');

      // As travas das pessoas, em ordem fixa (duas transações nunca as pegam
      // em ordens trocadas). Quem já tem reserva na temporada não concorre,
      // tenha entrado antes da regra ou com outro CPF (26/12/2026).
      for (const cpf of [...new Set(naFila.map((i) => i.cpf))].sort()) await this.lockDoCpf(tx, lote.temporadaId, cpf);
      const reservas = await this.reservasDaTemporada(tx, lote.temporadaId);
      const inscritos = naFila.filter((i) => !reservas.de(i));
      if (inscritos.length === 0)
        throw new BadRequestException('Ninguém na fila deste lote pode concorrer: todos já têm reserva nesta temporada.');
      const jaTinham = naFila.flatMap((i) => {
        const r = reservas.de(i);
        return r ? [{ id: i.id, cpf: i.cpf, lote: r.lote.numero }] : [];
      });
      for (const x of jaTinham)
        await tx.coloniaSorteioInscricao.update({
          where: { id: x.id },
          data: { status: StatusSorteioInscricao.CANCELADO, motivoSaida: `Não concorreu: já tinha reserva no Lote ${x.lote}` },
        });

      const ordem = embaralhar(inscritos);
      const escolhidos = ordem.slice(0, livres.length);
      const restantes = ordem.slice(livres.length);

      const temporada = await tx.coloniaTemporada.findUnique({
        where: { id: lote.temporadaId },
        select: { unidadeNome: true, estruturaUnidade: true },
      });
      const criadas: { reserva: ColoniaReserva; quartoNumero: number; quartoNome: string }[] = [];
      const saidas: { nomeCompleto: string; cpf: string; lotes: number[] }[] = [];
      for (let i = 0; i < escolhidos.length; i++) {
        const escolhido = escolhidos[i];
        const vaga = livres[i];
        const novaReserva = await tx.coloniaReserva.create({
          data: {
            temporadaId: lote.temporadaId,
            loteId,
            quartoId: vaga.id,
            origem: OrigemReserva.SORTEIO,
            nomeCompleto: escolhido.nomeCompleto,
            cpf: escolhido.cpf,
            dataNascimento: escolhido.dataNascimento,
            telefone: escolhido.telefone,
            coren: escolhido.coren,
            email: escolhido.email,
            formacao: escolhido.formacao,
            localTrabalho1: escolhido.localTrabalho1,
            localTrabalho2: escolhido.localTrabalho2,
            cidade: escolhido.cidade,
            estado: escolhido.estado,
            aceiteTermoNoShow: escolhido.aceiteTermoNoShow,
            consentimentoLgpd: escolhido.consentimentoLgpd,
            consentimentoEm: escolhido.consentimentoEm,
            ipConsentimento: escolhido.ipInscricao,
            // O que respondeu ao se inscrever vai junto (24/12/2026).
            ...this.colunaDasRespostas(escolhido.respostas),
            criadaPor: ctx.userId,
          },
        });
        await tx.coloniaSorteioInscricao.update({
          where: { id: escolhido.id },
          data: { status: StatusSorteioInscricao.SORTEADO, reservaId: novaReserva.id },
        });
        // Ganhou aqui: sai das filas dos outros lotes (inscrita ou suplente).
        const filas = await this.filasDoCpf(tx, lote.temporadaId, escolhido.cpf, loteId);
        const lotes = await this.sairDasFilas(tx, filas, `Sorteado(a) no Lote ${lote.numero}`);
        if (lotes.length) saidas.push({ nomeCompleto: escolhido.nomeCompleto, cpf: escolhido.cpf, lotes });
        criadas.push({
          reserva: novaReserva,
          quartoNumero: vaga.numero,
          quartoNome: descricaoDaUnidade(vaga, temporada ?? {}).nome,
        });
      }
      // Persiste a FILA DE SUPLENTES em ordem (posicaoSuplente 1..n): status
      // NAO_SORTEADO, mas ordenados para promoção automática caso a reserva de
      // um contemplado seja cancelada. A ordem é a mesma exibida ao público.
      for (let i = 0; i < restantes.length; i++) {
        await tx.coloniaSorteioInscricao.update({
          where: { id: restantes[i].id },
          data: {
            status: StatusSorteioInscricao.NAO_SORTEADO,
            posicaoSuplente: i + 1,
          },
        });
      }
      return { reservas: criadas, vencedores: escolhidos, suplentes: restantes, saidas, jaTinham };
    }).catch((e) => { throw this.traduzir(e); });

    await this.auditar(AcaoAuditoria.CREATE, `Sorteio auditável realizado (reserva ${reservas[0].reserva.id})`, ctx, {
      ok: true, loteId,
      // `reservaId`/`cpfVencedor`: os nomes de antes (um contemplado só), para
      // quem consulta a auditoria antiga e a nova pela mesma chave.
      reservaId: reservas[0].reserva.id,
      cpfVencedor: vencedores[0].cpf,
      reservaIds: reservas.map((r) => r.reserva.id),
      cpfVencedores: vencedores.map((v) => v.cpf),
      totalInscritos: suplentes.length + vencedores.length,
      ...(saidas.length ? { saidasDeOutrasFilas: saidas.map((x) => ({ cpf: x.cpf, lotes: x.lotes })) } : {}),
      ...(jaTinham.length ? { naoConcorreramPorReserva: jaTinham.map((x) => ({ cpf: x.cpf, loteDaReserva: x.lote })) } : {}),
    });
    const contemplados = vencedores.map((v, i) => ({
      nomeCompleto: v.nomeCompleto, cpf: v.cpf, coren: v.coren, formacao: v.formacao,
      reservaId: reservas[i].reserva.id, quartoNumero: reservas[i].quartoNumero, quartoNome: reservas[i].quartoNome,
    }));
    return {
      // `vencedor` (o primeiro) fica para a tela anterior na janela de troca.
      vencedor: contemplados[0],
      vencedores: contemplados,
      suplentes: suplentes.map((s, i) => ({ posicao: i + 1, nomeCompleto: s.nomeCompleto, cpf: s.cpf, coren: s.coren, formacao: s.formacao })),
      // Contemplados que estavam em outras filas e saíram delas.
      saidas,
    };
  }

  // ==========================================================================
  // Admin — quem tem reserva e está no sorteio (26/12/2026)
  // ==========================================================================

  /**
   * Tira do sorteio quem já tem reserva — todas as filas da pessoa de uma vez.
   * Só serve para isso: sem nada em comum entre a reserva e a inscrição, é
   * recusado. A inscrição não se apaga; fica com o motivo, como as outras saídas.
   */
  async retirarDoSorteio(dto: RetirarDoSorteioDto, ctx: Ctx) {
    const r = await this.prisma
      .$transaction(async (tx) => {
        const alvo = await tx.coloniaReserva.findUnique({ where: { id: dto.reservaId }, select: { temporadaId: true } });
        if (!alvo) throw new NotFoundException('Reserva não encontrada — recarregue a página.');
        // Nenhum sorteio, cancelamento ou promoção corre enquanto isto decide.
        await this.lock(tx, `colonia-sorteios:${alvo.temporadaId}`);

        const reserva = await tx.coloniaReserva.findUnique({
          where: { id: dto.reservaId },
          select: { ...DADOS_DA_PESSOA, status: true, lote: { select: { numero: true } } },
        });
        if (!reserva || reserva.status !== StatusReserva.CONFIRMADA)
          throw new ConflictException('Esta reserva foi cancelada: a pessoa pode concorrer no sorteio.');
        const inscricoes = await tx.coloniaSorteioInscricao.findMany({
          where: { id: { in: dto.inscricaoIds }, temporadaId: alvo.temporadaId, OR: ESPERANDO_SORTEIO },
          select: { id: true, ...DADOS_DA_PESSOA, lote: { select: { numero: true } } },
        });
        if (inscricoes.length === 0) throw new ConflictException('Esta pessoa já não está no sorteio — recarregue a página.');
        const comparadas = inscricoes.map((i) => ({ ...i, semelhanca: mesmaPessoa(reserva, i) }));
        if (comparadas.some((i) => !i.semelhanca))
          throw new BadRequestException('A inscrição não tem nada em comum com esta reserva — recarregue a página.');

        await tx.coloniaSorteioInscricao.updateMany({
          where: { id: { in: inscricoes.map((i) => i.id) }, OR: ESPERANDO_SORTEIO },
          data: {
            status: StatusSorteioInscricao.CANCELADO,
            motivoSaida: `Retirado(a) pela diretoria: já tinha reserva no Lote ${reserva.lote.numero}`,
          },
        });
        return { reserva, comparadas, lotes: [...new Set(inscricoes.map((i) => i.lote.numero))].sort((a, b) => a - b) };
      })
      .catch((e) => { throw this.traduzir(e); });

    await this.auditar(
      AcaoAuditoria.UPDATE,
      `${r.reserva.nomeCompleto} saiu do sorteio (${emLotes(r.lotes)}): já tinha reserva no Lote ${r.reserva.lote.numero}`,
      ctx,
      {
        reservaId: dto.reservaId, cpf: r.reserva.cpf,
        inscricoes: r.comparadas.map((i) => ({
          id: i.id, lote: i.lote.numero, nome: i.nomeCompleto, cpf: i.cpf, iguais: i.semelhanca?.sinais ?? [],
        })),
      },
    );
    return { nome: r.reserva.nomeCompleto, lotes: r.lotes };
  }

  /** Quantas pessoas com reserva estão num sorteio — o número do cartão da campanha. */
  private async comReservaNoSorteio(temporadaId: string): Promise<number> {
    const inscricoes = await this.prisma.coloniaSorteioInscricao.findMany({
      where: { temporadaId, lote: { dataFim: { gte: new Date() } }, OR: ESPERANDO_SORTEIO },
      select: { id: true, ...DADOS_DA_PESSOA },
    });
    if (inscricoes.length === 0) return 0;
    const reservas = await this.prisma.coloniaReserva.findMany({
      where: { temporadaId, status: StatusReserva.CONFIRMADA },
      select: { id: true, ...DADOS_DA_PESSOA },
    });
    return new Set(cruzarComOSorteio(reservas, inscricoes).filter((c) => c.certeza).map((c) => c.reservaId)).size;
  }

  async listarReservas(temporadaId?: string) {
    return this.prisma.coloniaReserva.findMany({
      where: { temporadaId },
      orderBy: { createdAt: 'desc' },
      include: { lote: { select: { numero: true } }, quarto: { select: { numero: true, climatizacao: true } } },
    });
  }

  // ==========================================================================
  // Admin — gestão de temporadas e painel
  // ==========================================================================

  /** Lista de campanhas para o dashboard mestre: link, status e vagas totais/ocupadas. */
  async listarTemporadas() {
    const temporadas = await this.prisma.coloniaTemporada.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { lotes: true } } },
    });
    return Promise.all(
      temporadas.map(async (t) => {
        const [totalVagas, ocupadas, guardadas, comReservaNoSorteio, datas] = await Promise.all([
          this.prisma.coloniaQuarto.count({ where: { ativo: true, lote: { temporadaId: t.id } } }),
          this.prisma.coloniaReserva.count({ where: { temporadaId: t.id, status: StatusReserva.CONFIRMADA } }),
          // Guardadas e ainda sem ninguém: a que a diretoria já ocupou conta como ocupada.
          this.prisma.coloniaQuarto.count({
            where: {
              ativo: true, guardado: true, lote: { temporadaId: t.id },
              reservas: { none: { status: StatusReserva.CONFIRMADA } },
            },
          }),
          this.comReservaNoSorteio(t.id),
          this.prisma.coloniaLote.aggregate({
            where: { temporadaId: t.id },
            _min: { dataInicio: true },
            _max: { dataFim: true },
          }),
        ]);
        return {
          id: t.id,
          nome: t.nome,
          slug: t.slug,
          ano: t.ano,
          status: t.status,
          createdAt: t.createdAt,
          totalLotes: t._count.lotes,
          totalVagas,
          ocupadas,
          guardadas,
          comReservaNoSorteio,
          // Quando e onde — para o card dizer de que temporada se trata.
          inicio: datas._min.dataInicio,
          fim: datas._max.dataFim,
          localCidade: t.localCidade,
          unidadeNome: t.unidadeNome || 'Quarto',
        };
      }),
    );
  }

  /** Ativa/desativa o link público da temporada. Ativar deixa apenas 1 ativa. */
  async definirStatusTemporada(id: string, status: StatusTemporada, ctx: Ctx) {
    const t = await this.prisma.coloniaTemporada.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Temporada não encontrada.');
    let fechadas: string[] = [];
    if (status === StatusTemporada.ATIVA) {
      // Link aberto para uma temporada sem período ou sem acomodação é uma
      // página pública vazia — o filiado acha que o sistema quebrou.
      const [periodos, acomodacoes] = await Promise.all([
        this.prisma.coloniaLote.count({ where: { temporadaId: id } }),
        this.prisma.coloniaQuarto.count({ where: { ativo: true, lote: { temporadaId: id } } }),
      ]);
      if (periodos === 0 || acomodacoes === 0)
        throw new BadRequestException(
          'Antes de abrir o link, configure ao menos um lote e uma acomodação (botão "Configurar").',
        );
      const abertas = await this.prisma.coloniaTemporada.findMany({
        where: { id: { not: id }, status: StatusTemporada.ATIVA },
        select: { nome: true },
      });
      fechadas = abertas.map((a) => a.nome);
      await this.prisma.coloniaTemporada.updateMany({
        where: { id: { not: id }, status: StatusTemporada.ATIVA },
        data: { status: StatusTemporada.INATIVA },
      });
    }
    const atualizada = await this.prisma.coloniaTemporada.update({ where: { id }, data: { status } });
    await this.audit.registrar({
      userId: ctx.userId ?? null,
      acao: AcaoAuditoria.UPDATE,
      entidade: 'ColoniaTemporada',
      entidadeId: id,
      ip: ctx.ip,
      descricao: `Temporada "${t.nome}" ${status === StatusTemporada.ATIVA ? 'ATIVADA' : 'DESATIVADA'} (link público).`,
    });
    // Só uma temporada fica aberta: a tela avisa qual fechou junto.
    return { ...atualizada, fechadas };
  }

  /** Define (ou limpa) a data/hora do sorteio público da temporada. */
  async definirDataSorteio(id: string, dataSorteio: string | null | undefined, ctx: Ctx) {
    const t = await this.prisma.coloniaTemporada.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Temporada não encontrada.');
    const atualizada = await this.prisma.coloniaTemporada.update({
      where: { id },
      data: { dataSorteio: dataSorteio ? new Date(dataSorteio) : null },
    });
    await this.audit.registrar({
      userId: ctx.userId ?? null,
      acao: AcaoAuditoria.UPDATE,
      entidade: 'ColoniaTemporada',
      entidadeId: id,
      ip: ctx.ip,
      descricao: `Data do sorteio público ${dataSorteio ? 'definida' : 'removida'} — "${t.nome}".`,
    });
    return atualizada;
  }

  // Formação da Colônia (ENF/TEC/AUX) → cadastro + sufixo do COREN + rótulo.
  private mapFormacaoColonia(f: FormacaoColonia) {
    const M: Record<FormacaoColonia, { formacao: FormacaoProfissional; suf: string; label: string }> = {
      ENFERMEIRO: { formacao: FormacaoProfissional.ENFERMEIRO, suf: 'ENF', label: 'Enfermeiro(a)' },
      TECNICO: { formacao: FormacaoProfissional.TECNICO_ENFERMAGEM, suf: 'TEC', label: 'Técnico(a) em Enfermagem' },
      AUXILIAR: { formacao: FormacaoProfissional.AUXILIAR_ENFERMAGEM, suf: 'AUX', label: 'Auxiliar de Enfermagem' },
    };
    return M[f];
  }

  /**
   * Carrega o registro da Colônia e resolve o Filiado correspondente:
   *  1) por `filiadoId` explícito (escolhido pela diretoria); senão
   *  2) por CPF; senão
   *  3) por NOME exatamente igual (case-insensitive) — só quando houver UM único.
   * Retorna o filiado possivelmente nulo (o chamador decide se é obrigatório).
   */
  private async carregarParaSync(fonte: 'reserva' | 'inscricao', id: string, filiadoId?: string) {
    const dados =
      fonte === 'reserva'
        ? await this.prisma.coloniaReserva.findUnique({ where: { id } })
        : await this.prisma.coloniaSorteioInscricao.findUnique({ where: { id } });
    if (!dados) throw new NotFoundException('Registro não encontrado.');

    const cpf = dados.cpf.replace(/\D/g, '');
    const inc = { vinculos: { orderBy: { ordem: 'asc' as const } } };

    let filiado = filiadoId
      ? await this.prisma.filiado.findUnique({ where: { id: filiadoId }, include: inc })
      : await this.prisma.filiado.findUnique({ where: { cpf }, include: inc });

    // Fallback por nome exatamente igual (apenas quando há um único correspondente).
    if (!filiado && !filiadoId) {
      const porNome = await this.prisma.filiado.findMany({
        where: { nomeCompleto: { equals: dados.nomeCompleto.trim(), mode: 'insensitive' } },
        include: inc,
        take: 2,
      });
      if (porNome.length === 1) filiado = porNome[0];
    }
    return { dados, filiado, cpf };
  }

  /** Filiados com NOME exatamente igual ao do registro (para o seletor de comparação). */
  async candidatosPorNome(fonte: 'reserva' | 'inscricao', id: string) {
    const dados =
      fonte === 'reserva'
        ? await this.prisma.coloniaReserva.findUnique({ where: { id }, select: { nomeCompleto: true } })
        : await this.prisma.coloniaSorteioInscricao.findUnique({ where: { id }, select: { nomeCompleto: true } });
    if (!dados) throw new NotFoundException('Registro não encontrado.');
    const filiados = await this.prisma.filiado.findMany({
      where: { nomeCompleto: { equals: dados.nomeCompleto.trim(), mode: 'insensitive' } },
      select: { id: true, nomeCompleto: true, cpf: true, matricula: true, cidade: true, estado: true },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    return filiados.map((f) => ({
      id: f.id,
      nome: f.nomeCompleto,
      cpfMascarado: f.cpf ? mascararCpf(f.cpf) : null,
      matricula: f.matricula,
      cidade: f.cidade,
      estado: f.estado,
    }));
  }

  /**
   * Monta a comparação campo a campo (valor ATUAL no cadastro × valor NOVO da
   * Colônia). Só inclui campos em que a Colônia tem valor (evita sobrescrever
   * com vazio). `diferente` pré-seleciona no front apenas o que mudou.
   */
  private construirCampos(
    dados: {
      nomeCompleto: string; cpf: string; dataNascimento: Date | null; telefone: string; email: string | null; coren: string | null;
      formacao: FormacaoColonia; localTrabalho1: string; localTrabalho2: string | null;
      cidade: string; estado: string;
    },
    filiado: { nomeCompleto: string; cpf: string | null; dataNascimento: Date | null; telefonePrincipal: string | null; email: string | null;
      numeroCoren: string | null; formacao: FormacaoProfissional | null; cidade: string | null;
      estado: string | null; vinculos: { empresa: string; ordem: number }[] },
  ) {
    const LABEL_FORM: Record<string, string> = {
      ENFERMEIRO: 'Enfermeiro(a)', TECNICO_ENFERMAGEM: 'Técnico(a) em Enfermagem',
      AUXILIAR_ENFERMAGEM: 'Auxiliar de Enfermagem', OUTRO: 'Outro',
    };
    const m = this.mapFormacaoColonia(dados.formacao);
    const corenDigitos = (dados.coren ?? '').replace(/\D/g, '').slice(0, 6);
    const corenNovo = corenDigitos ? `COREN-PI ${corenDigitos}-${m.suf}` : null;
    const fmtCpf = (v?: string | null) => {
      const d = (v ?? '').replace(/\D/g, '');
      return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : v ?? null;
    };
    // Data de nascimento é gravada em UTC (meia-noite) — formata pelos componentes
    // UTC p/ evitar deslocamento de fuso (ex.: virar o dia anterior em UTC-3).
    const fmtData = (v?: Date | null) => {
      if (!v) return null;
      const d = new Date(v);
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    };
    const v1 = filiado.vinculos[0];
    const v2 = filiado.vinculos[1];
    const norm = (v: unknown) => (v == null ? '' : String(v).trim());
    const campo = (chave: string, label: string, atual?: string | null, novo?: string | null) => ({
      campo: chave,
      label,
      atual: atual ?? null,
      novo: novo ?? null,
      diferente: norm(atual) !== norm(novo),
    });

    const lista = [
      campo('nomeCompleto', 'Nome completo', filiado.nomeCompleto, dados.nomeCompleto),
      campo('cpf', 'CPF', fmtCpf(filiado.cpf), fmtCpf(dados.cpf)),
      campo('dataNascimento', 'Data de nascimento', fmtData(filiado.dataNascimento), fmtData(dados.dataNascimento)),
      campo('telefonePrincipal', 'Telefone', filiado.telefonePrincipal, dados.telefone),
      campo('email', 'E-mail', filiado.email, dados.email),
      campo('numeroCoren', 'COREN', filiado.numeroCoren, corenNovo),
      campo('formacao', 'Formação', filiado.formacao ? LABEL_FORM[filiado.formacao] ?? filiado.formacao : null, m.label),
      campo('cidade', 'Cidade', filiado.cidade, dados.cidade),
      campo('estado', 'UF', filiado.estado, dados.estado),
      campo('localTrabalho1', 'Local de trabalho 1', v1?.empresa, dados.localTrabalho1),
      campo('localTrabalho2', 'Local de trabalho 2', v2?.empresa, dados.localTrabalho2),
    ];
    // Só oferece campos em que a Colônia trouxe um valor.
    return lista.filter((c) => norm(c.novo) !== '');
  }

  /** Prévia (antes/depois) do que a Colônia pode subir para o cadastro do filiado. */
  async preverSincronizacao(fonte: 'reserva' | 'inscricao', id: string, filiadoId?: string) {
    const { dados, filiado, cpf } = await this.carregarParaSync(fonte, id, filiadoId);

    // Já sincronizado → apenas consulta (usa o filiado registrado; não recompara).
    if (dados.filiadoSincronizadoEm) {
      const alvo =
        filiado ??
        (dados.filiadoSincronizadoId
          ? await this.prisma.filiado.findUnique({
              where: { id: dados.filiadoSincronizadoId },
              select: { id: true, nomeCompleto: true, matricula: true },
            })
          : null);
      return {
        filiadoId: alvo?.id ?? null,
        filiadoNome: alvo?.nomeCompleto ?? null,
        matricula: alvo?.matricula ?? null,
        cpf,
        sincronizadoEm: dados.filiadoSincronizadoEm,
        sincronizacao: dados.filiadoSincronizacao,
        campos: [],
      };
    }

    if (!filiado)
      throw new NotFoundException('Nenhum filiado correspondente para atualizar o cadastro.');
    return {
      filiadoId: filiado.id,
      filiadoNome: filiado.nomeCompleto,
      matricula: filiado.matricula,
      cpf,
      sincronizadoEm: null,
      sincronizacao: null,
      campos: this.construirCampos(dados, filiado),
    };
  }

  /**
   * Aplica no cadastro do filiado APENAS os campos escolhidos pela diretoria
   * (`campos`). Inclui os locais de trabalho (vínculos), preservando cargo e
   * matrícula. A situação do filiado NÃO é alterada. Registra o histórico.
   */
  async sincronizarFiliado(
    fonte: 'reserva' | 'inscricao',
    id: string,
    campos: string[],
    ctx: Ctx,
    autor?: string,
    filiadoId?: string,
  ) {
    const { dados, filiado } = await this.carregarParaSync(fonte, id, filiadoId);
    // Trava: cada registro só sincroniza UMA vez (depois é apenas consulta).
    if (dados.filiadoSincronizadoEm)
      throw new ConflictException('Este cadastro já foi atualizado a partir deste registro.');
    if (!filiado)
      throw new NotFoundException('Nenhum filiado correspondente para atualizar o cadastro.');

    const disponiveis = this.construirCampos(dados, filiado);
    const validos = new Set(disponiveis.map((c) => c.campo));
    const sel = new Set((campos ?? []).filter((c) => validos.has(c)));
    if (sel.size === 0)
      throw new BadRequestException('Selecione ao menos um campo para atualizar.');

    // Snapshot do que será atualizado (antes → depois), para consulta futura.
    const snapshot = disponiveis
      .filter((c) => sel.has(c.campo))
      .map((c) => ({ campo: c.campo, label: c.label, de: c.atual, para: c.novo }));

    const m = this.mapFormacaoColonia(dados.formacao);
    const corenDigitos = (dados.coren ?? '').replace(/\D/g, '').slice(0, 6);

    const cpfDigitos = (dados.cpf ?? '').replace(/\D/g, '');

    const data: Prisma.FiliadoUpdateInput = {};
    if (sel.has('nomeCompleto')) data.nomeCompleto = dados.nomeCompleto;
    if (sel.has('cpf') && cpfDigitos) data.cpf = cpfDigitos;
    if (sel.has('dataNascimento') && dados.dataNascimento) data.dataNascimento = dados.dataNascimento;
    if (sel.has('telefonePrincipal')) data.telefonePrincipal = dados.telefone;
    if (sel.has('email') && dados.email) data.email = dados.email;
    if (sel.has('numeroCoren') && corenDigitos) data.numeroCoren = `COREN-PI ${corenDigitos}-${m.suf}`;
    if (sel.has('formacao')) data.formacao = m.formacao;
    if (sel.has('cidade')) data.cidade = dados.cidade;
    if (sel.has('estado')) data.estado = dados.estado;

    await this.prisma.$transaction(async (tx) => {
      // CPF é único: bloqueia (com mensagem clara) se já for de outro filiado.
      if (data.cpf) {
        const colisao = await tx.filiado.findFirst({
          where: { cpf: cpfDigitos, id: { not: filiado.id } },
          select: { nomeCompleto: true, matricula: true },
        });
        if (colisao)
          throw new ConflictException(
            `O CPF informado já pertence a outro filiado: ${colisao.nomeCompleto} (matrícula ${colisao.matricula}).`,
          );
      }
      if (Object.keys(data).length > 0)
        await tx.filiado.update({ where: { id: filiado.id }, data });

      // Locais de trabalho → vínculos (preserva cargo/matrícula do vínculo).
      const aplicarVinculo = async (ordem: number, empresa: string) => {
        const existente = filiado.vinculos.find((v) => v.ordem === ordem) ?? filiado.vinculos[ordem - 1];
        if (existente)
          await tx.vinculoProfissional.update({ where: { id: existente.id }, data: { empresa } });
        else await tx.vinculoProfissional.create({ data: { filiadoId: filiado.id, empresa, ordem } });
      };
      if (sel.has('localTrabalho1') && dados.localTrabalho1) await aplicarVinculo(1, dados.localTrabalho1);
      if (sel.has('localTrabalho2') && dados.localTrabalho2) await aplicarVinculo(2, dados.localTrabalho2);

      await tx.filiadoHistorico.create({
        data: {
          filiadoId: filiado.id,
          tipo: TipoHistoricoFiliado.ALTERACAO,
          descricao: `Cadastro atualizado a partir da Colônia de Férias (${fonte}). Campos: ${[...sel].join(', ')}.`,
          autor,
          metadata: { origem: 'colonia', fonte, campos: [...sel] },
        },
      });

      // Marca o registro da Colônia como sincronizado (trava + snapshot p/ consulta).
      const marca = {
        filiadoSincronizadoEm: new Date(),
        filiadoSincronizacao: snapshot as Prisma.InputJsonValue,
        filiadoSincronizadoId: filiado.id,
      };
      if (fonte === 'reserva') await tx.coloniaReserva.update({ where: { id }, data: marca });
      else await tx.coloniaSorteioInscricao.update({ where: { id }, data: marca });
    });

    // É edição de ficha: a Auditoria diz de quem, o quê e de onde veio. Sem isto
    // ficava a frase genérica da rota ("Mexeu numa reserva da colônia").
    await this.audit.registrar({
      userId: ctx.userId ?? null,
      acao: AcaoAuditoria.UPDATE,
      entidade: 'Filiado',
      entidadeId: filiado.id,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      descricao: fraseDaAlteracao(
        `Cadastro de ${filiado.nomeCompleto} atualizado com os dados da ${fonte === 'reserva' ? 'reserva' : 'inscrição no sorteio'} da Colônia de Férias`,
        snapshot,
      ),
      metadata: { origem: 'colonia', fonte, registroId: id, alteracoes: snapshot },
    });

    return { filiadoId: filiado.id, nome: filiado.nomeCompleto, alterados: [...sel] };
  }

  /** Painel completo por temporada: lotes, ocupantes (checkout), inscritos e flags. */
  async painelAdmin(temporadaId?: string) {
    const temporadas = await this.prisma.coloniaTemporada.findMany({ orderBy: { createdAt: 'desc' } });
    const temporada = temporadaId
      ? temporadas.find((t) => t.id === temporadaId)
      : temporadas.find((t) => t.status === StatusTemporada.ATIVA) ?? temporadas[0];
    if (!temporada) return { temporadas, temporada: null, lotes: [] };

    const [lotes, reservas, inscritos, suplentes, saidas] = await Promise.all([
      this.prisma.coloniaLote.findMany({
        where: { temporadaId: temporada.id },
        orderBy: { numero: 'asc' },
        include: { quartos: { where: { ativo: true }, orderBy: { numero: 'asc' } } },
      }),
      this.prisma.coloniaReserva.findMany({
        where: { temporadaId: temporada.id, status: StatusReserva.CONFIRMADA },
        include: { quarto: true },
      }),
      this.prisma.coloniaSorteioInscricao.findMany({
        where: { temporadaId: temporada.id, status: StatusSorteioInscricao.INSCRITO },
        orderBy: { createdAt: 'asc' },
      }),
      // Fila de suplentes já sorteada (aguardando promoção), em ordem.
      this.prisma.coloniaSorteioInscricao.findMany({
        where: {
          temporadaId: temporada.id,
          status: StatusSorteioInscricao.NAO_SORTEADO,
          posicaoSuplente: { not: null },
          reservaId: null,
        },
        orderBy: { posicaoSuplente: 'asc' },
      }),
      // Quem saiu da fila: ganhou vaga em outro lote ou já tinha reserva.
      this.prisma.coloniaSorteioInscricao.findMany({
        where: { temporadaId: temporada.id, status: StatusSorteioInscricao.CANCELADO },
        select: { id: true, loteId: true, nomeCompleto: true, cpf: true, motivoSaida: true, posicaoSuplente: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    // Cruzamento com o cadastro de Filiados por CPF: permite "subir" os dados do
    // checkout para o cadastro (atualização de informações). Uma consulta só.
    const cpfs = Array.from(
      new Set([
        ...reservas.map((r) => r.cpf),
        ...inscritos.map((i) => i.cpf),
        ...suplentes.map((s) => s.cpf),
      ].filter(Boolean)),
    );
    const filiados = cpfs.length
      ? await this.prisma.filiado.findMany({
          where: { cpf: { in: cpfs } },
          select: { id: true, cpf: true },
        })
      : [];
    const filiadoPorCpf = new Map(filiados.map((f) => [f.cpf, f.id]));

    // Fallback por NOME exatamente igual, apenas para quem não casou por CPF.
    const norm = (s: string) => s.trim().toLowerCase();
    const semCpf = [...reservas, ...inscritos, ...suplentes].filter((x) => !filiadoPorCpf.has(x.cpf));
    const nomes = Array.from(new Set(semCpf.map((x) => x.nomeCompleto.trim()).filter(Boolean)));
    const porNome = nomes.length
      ? await this.prisma.filiado.findMany({
          where: { OR: nomes.map((n) => ({ nomeCompleto: { equals: n, mode: 'insensitive' as const } })) },
          select: { id: true, nomeCompleto: true },
        })
      : [];
    const filiadosPorNome = new Map<string, string[]>();
    for (const f of porNome) {
      const k = norm(f.nomeCompleto);
      filiadosPorNome.set(k, [...(filiadosPorNome.get(k) ?? []), f.id]);
    }
    // Resolve o match de um registro: CPF > nome único > (vários) candidatos.
    const resolver = (cpf: string, nome: string): { filiadoId: string | null; filiadoCandidatos: number } => {
      const porCpf = filiadoPorCpf.get(cpf);
      if (porCpf) return { filiadoId: porCpf, filiadoCandidatos: 0 };
      const ids = filiadosPorNome.get(norm(nome)) ?? [];
      if (ids.length === 1) return { filiadoId: ids[0], filiadoCandidatos: 1 };
      return { filiadoId: null, filiadoCandidatos: ids.length };
    };

    // Quem guardou cada quarto reserva — a diretoria é mais de uma pessoa.
    const idsDeQuemGuardou = [
      ...new Set(lotes.flatMap((l) => l.quartos.flatMap((q) => (q.guardado && q.guardadoPor ? [q.guardadoPor] : [])))),
    ];
    const quemGuardou = new Map(
      (idsDeQuemGuardou.length
        ? await this.prisma.user.findMany({
            where: { id: { in: idsDeQuemGuardou } },
            select: { id: true, nome: true, nomeExibicao: true },
          })
        : []
      ).map((u) => [u.id, u.nomeExibicao || u.nome]),
    );

    const data = lotes.map((lote) => {
      const rLote = reservas.filter((r) => r.loteId === lote.id);
      const ocupados = new Set(rLote.map((r) => r.quartoId));
      const estado = estadoDoLote(lote.quartos, ocupados);
      const sorteioManual = rLote.some((r) => r.quarto.modoReserva === 'SORTEIO_OU_MANUAL' && r.alocacaoManual);

      return {
        lote: { id: lote.id, numero: lote.numero, dataInicio: lote.dataInicio, dataFim: lote.dataFim, sorteio: lote.soSorteio },
        quartos: lote.quartos.map((q) => ({
          id: q.id, numero: q.numero, climatizacao: q.climatizacao, modoReserva: q.modoReserva,
          ...descricaoDaUnidade(q, temporada),
          ocupado: ocupados.has(q.id),
          // O quarto reserva da diretoria: para quem, desde quando e por quem.
          guardado: q.guardado
            ? { motivo: q.guardadoMotivo, em: q.guardadoEm, por: (q.guardadoPor && quemGuardou.get(q.guardadoPor)) || null }
            : null,
        })),
        ocupacao: rLote
          .sort((a, b) => a.quarto.numero - b.quarto.numero)
          .map((r) => ({
            reservaId: r.id,
            quartoNumero: r.quarto.numero,
            climatizacao: r.quarto.climatizacao,
            // "Chalé 2 — Ar-condicionado, TV": o que a reserva ocupa (24/12/2026).
            acomodacao: descricaoDaUnidade(r.quarto, temporada),
            origem: r.origem,
            alocacaoManual: r.alocacaoManual,
            nomeCompleto: r.nomeCompleto,
            cpf: r.cpf,
            coren: r.coren,
            formacao: r.formacao,
            telefone: r.telefone,
            email: r.email,
            localTrabalho1: r.localTrabalho1,
            localTrabalho2: r.localTrabalho2,
            cidade: r.cidade,
            estado: r.estado,
            createdAt: r.createdAt,
            respostas: respostasGravadas(r.respostas),
            // Cadastro de filiado correspondente (CPF > nome único > candidatos).
            ...resolver(r.cpf, r.nomeCompleto),
            // Já sincronizou este registro com o cadastro? (trava re-atualização)
            sincronizadoEm: r.filiadoSincronizadoEm,
          })),
        inscritos: inscritos
          .filter((i) => i.loteId === lote.id)
          .map((i) => ({
            id: i.id, nomeCompleto: i.nomeCompleto, cpf: i.cpf, coren: i.coren,
            formacao: i.formacao, telefone: i.telefone, email: i.email,
            localTrabalho1: i.localTrabalho1, localTrabalho2: i.localTrabalho2,
            cidade: i.cidade, estado: i.estado, createdAt: i.createdAt,
            respostas: respostasGravadas(i.respostas),
            ...resolver(i.cpf, i.nomeCompleto),
            sincronizadoEm: i.filiadoSincronizadoEm,
          })),
        // Fila de suplentes (ordem de promoção), com match de filiado.
        suplentes: suplentes
          .filter((s) => s.loteId === lote.id)
          .map((s) => ({
            id: s.id, posicao: s.posicaoSuplente, nomeCompleto: s.nomeCompleto, cpf: s.cpf,
            coren: s.coren, formacao: s.formacao, telefone: s.telefone, email: s.email,
            localTrabalho1: s.localTrabalho1, localTrabalho2: s.localTrabalho2,
            cidade: s.cidade, estado: s.estado, createdAt: s.createdAt,
            respostas: respostasGravadas(s.respostas),
            ...resolver(s.cpf, s.nomeCompleto),
            sincronizadoEm: s.filiadoSincronizadoEm,
          })),
        // Saíram desta fila, cada um com o motivo: o registro fica à vista.
        saidas: saidas
          .filter((x) => x.loteId === lote.id)
          .map((x) => ({
            id: x.id, nomeCompleto: x.nomeCompleto, cpf: x.cpf, motivo: x.motivoSaida, posicao: x.posicaoSuplente,
          })),
        sorteioHabilitado: estado.sorteioHabilitado,
        esgotado: estado.esgotado,
        sorteioTotal: estado.sorteioTotal,
        sorteioLivres: estado.sorteioLivres,
        // Nome antigo mantido: a tela anterior lê este campo na janela de troca.
        quarto6AlocadoManualmente: sorteioManual,
      };
    });

    // Quem tem reserva e está no sorteio (26/12/2026): a tela junta por pessoa
    // e mostra a prova. Lote que já terminou não tem mais o que conferir.
    const agora = new Date();
    const emAberto = new Set(lotes.filter((l) => l.dataFim >= agora).map((l) => l.id));
    const conferencia = cruzarComOSorteio(reservas, [...inscritos, ...suplentes].filter((i) => emAberto.has(i.loteId)));

    return {
      temporadas: temporadas.map((t) => ({ id: t.id, nome: t.nome, slug: t.slug, ano: t.ano, status: t.status })),
      // Os campos de sempre + lugar e acomodação (o comprovante e os textos
      // dizem "Chalé 3", não "Quarto 3", quando a temporada é de chalés).
      temporada: await this.apresentacao(temporada),
      lotes: data,
      conferencia,
    };
  }

  /** CSV com toda a base coletada nos checkouts da temporada (reservas + inscrições). */
  async relatorioCsv(temporadaId?: string): Promise<{ nome: string; conteudo: string }> {
    const temporada = temporadaId
      ? await this.prisma.coloniaTemporada.findUnique({ where: { id: temporadaId } })
      : await this.prisma.coloniaTemporada.findFirst({ where: { status: StatusTemporada.ATIVA }, orderBy: { createdAt: 'desc' } });
    if (!temporada) throw new NotFoundException('Temporada não encontrada.');

    const [reservas, inscritos] = await Promise.all([
      this.prisma.coloniaReserva.findMany({
        where: { temporadaId: temporada.id },
        orderBy: [{ lote: { numero: 'asc' } }, { createdAt: 'asc' }],
        include: { lote: { select: { numero: true } }, quarto: true },
      }),
      this.prisma.coloniaSorteioInscricao.findMany({
        where: { temporadaId: temporada.id },
        orderBy: [{ lote: { numero: 'asc' } }, { createdAt: 'asc' }],
        include: {
          lote: {
            select: {
              numero: true,
              quartos: { where: { modoReserva: 'SORTEIO_OU_MANUAL', guardado: false } },
            },
          },
        },
      }),
    ]);

    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    // "Acomodacao" é o nome que a recepção usa ("Quarto 6", "Chalé 2") e
    // "OQueTem" o que ela tem ("Ar-condicionado, TV") — antes, o número e
    // AR_CONDICIONADO/VENTILADOR, que só o sistema entendia.
    const cols = [
      'Tipo', 'Lote', 'Acomodacao', 'TipoAcomodacao', 'OQueTem', 'Origem', 'Status', 'Nome', 'CPF', 'DataNascimento', 'COREN', 'Formacao',
      'Telefone', 'Email', 'LocalTrabalho1', 'LocalTrabalho2', 'Cidade', 'Estado',
      'AceiteTermoNoShow', 'ConsentimentoLGPD', 'ConsentimentoEm', 'IP', 'CriadoEm',
      // Por que a inscrição saiu da fila (CANCELADO): "Sorteado(a) no Lote 1".
      'SaiuDaFila',
    ];
    // As perguntas da temporada, uma coluna cada, no FIM: quem já tem a
    // planilha montada pela posição das colunas de sempre não perde nada.
    const respostasDe = (x: { respostas: Prisma.JsonValue | null }) => respostasGravadas(x.respostas);
    const perguntas = colunasDasPerguntas(
      formularioDaTemporada(temporada.formulario),
      [...reservas, ...inscritos].map(respostasDe),
    );
    const colunasDasRespostas = (x: { respostas: Prisma.JsonValue | null }) => {
      const lista = respostasDe(x);
      return perguntas.map((p) => lista.find((r) => r.id === p.id)?.resposta ?? '');
    };
    cols.push(...perguntas.map((p) => p.titulo));
    // Data de nascimento gravada em UTC (meia-noite) → exporta só a parte da data.
    const fmtNasc = (v?: Date | null) => (v ? v.toISOString().slice(0, 10) : '');
    const linhas: string[] = [cols.map(esc).join(';')];

    const acomodacao = (q: Parameters<typeof descricaoDaUnidade>[0]) => descricaoDaUnidade(q, temporada);
    for (const r of reservas) {
      const a = acomodacao(r.quarto);
      linhas.push([
        'RESERVA', r.lote.numero, a.nome, a.tipo, a.comodidades.join(', '), r.origem, r.status,
        r.nomeCompleto, r.cpf, fmtNasc(r.dataNascimento), r.coren, r.formacao, r.telefone, r.email, r.localTrabalho1, r.localTrabalho2,
        r.cidade, r.estado, r.aceiteTermoNoShow ? 'Sim' : 'Nao', r.consentimentoLgpd ? 'Sim' : 'Nao',
        r.consentimentoEm?.toISOString() ?? '', r.ipConsentimento, r.createdAt.toISOString(), '',
        ...colunasDasRespostas(r),
      ].map(esc).join(';'));
    }
    for (const i of inscritos) {
      // Uma vaga de sorteio no lote (julho de 2026: o quarto 6) → ela; mais de
      // uma → a acomodação só se define no sorteio, a coluna fica vazia.
      const vaga = i.lote.quartos.length === 1 ? acomodacao(i.lote.quartos[0]) : null;
      linhas.push([
        'INSCRICAO_SORTEIO', i.lote.numero, vaga?.nome ?? '', vaga?.tipo ?? '', vaga?.comodidades.join(', ') ?? '', 'SORTEIO', i.status,
        i.nomeCompleto, i.cpf, fmtNasc(i.dataNascimento), i.coren, i.formacao, i.telefone, i.email, i.localTrabalho1, i.localTrabalho2,
        i.cidade, i.estado, i.aceiteTermoNoShow ? 'Sim' : 'Nao', i.consentimentoLgpd ? 'Sim' : 'Nao',
        i.consentimentoEm?.toISOString() ?? '', i.ipInscricao, i.createdAt.toISOString(), i.motivoSaida ?? '',
        ...colunasDasRespostas(i),
      ].map(esc).join(';'));
    }

    // BOM para acentos no Excel
    const conteudo = '﻿' + linhas.join('\r\n');
    return { nome: `colonia-${temporada.nome.replace(/\s+/g, '-').toLowerCase()}.csv`, conteudo };
  }
}

import { ImageService, StorageService, chaveDaMini, nomeDeArquivo } from '@core/infra';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AcaoAuditoria, Formulario, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AlteracaoDeCampo, diferencaDeCampos, fraseDaAlteracao } from '../../common/audit/audit.diff';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { formatarDataHoraBR, instanteDoTextoBR } from '../processos/utils/data-br.util';
import { AtualizarFormularioDto, MAX_RESPOSTAS, ResponderFormularioDto, SalvarFormularioDto } from './dto/formularios.dto';
import {
  MAX_DESCRICAO,
  MAX_TITULO,
  Pergunta,
  Respostas,
  colunasDasRespostas,
  conferirRespostas,
  linhaUnica,
  linkValido,
  medidasDaImagem,
  paragrafos,
  pendenciasParaAbrir,
  perguntasDoFormulario,
  respostasGravadas,
  situacaoDoFormulario,
  slugDoTitulo,
  slugValido,
} from './formulario-regras';

interface Ctx {
  ip?: string;
  userAgent?: string;
  userId?: string;
}

interface Conta {
  respostas: number;
  confirmados: number;
  naoVao: number;
  pessoas: number;
  ultimaEm: Date | null;
}

const PASTA = 'formularios';
/** A página pública é aberta e deixada na aba: o endereço da imagem dura 6 horas. */
const VALIDADE_DA_IMAGEM = 6 * 3600;
/** O banco pode estar ocupado com outra coisa: melhor esperar uns segundos que recusar quem está confirmando presença. */
const ESPERA = { maxWait: 10_000, timeout: 20_000 };
const CONTA_VAZIA: Conta = { respostas: 0, confirmados: 0, naoVao: 0, pessoas: 0, ultimaEm: null };

/** Os nomes dos campos no registro de auditoria. */
const NOMES: Record<string, string> = {
  titulo: 'Título', slug: 'Link', descricao: 'Apresentação', cor: 'Cor', arteKey: 'Arte', inicio: 'Começo', fim: 'Término',
  localNome: 'Lugar', localEndereco: 'Endereço', localMapaUrl: 'Mapa', encerraEm: 'Prazo para responder', limite: 'Vagas',
  mensagemFinal: 'Mensagem depois do envio',
};

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const codigoDoBanco = (e: unknown) => (e instanceof Prisma.PrismaClientKnownRequestError ? e.code : null);
const ehRepetido = (e: unknown) => codigoDoBanco(e) === 'P2002';
/** Todas as conexões ocupadas: passa em instantes, e o celular tenta de novo sozinho quando recebe 503. */
const estaCheio = (e: unknown) => ['P2024', 'P2028'].includes(codigoDoBanco(e) ?? '');

/**
 * FORMULÁRIOS PERSONALIZADOS (27/12/2026).
 *
 * A equipe monta as perguntas, põe a arte e abre o link; quem recebe responde
 * sem login. O módulo não sabe o que é festa, assembleia nem camisa — a festa
 * de Parnaíba é só o primeiro formulário feito com ele.
 */
@Injectable()
export class FormulariosService {
  private readonly logger = new Logger(FormulariosService.name);
  /** Por formulário, a última resposta a ser gravada: a próxima começa quando ela termina. */
  private readonly filas = new Map<string, Promise<unknown>>();
  /** As cores de cada arte já aberta: a imagem guardada não muda (a nova ganha outra chave). */
  private readonly cores = new Map<string, string[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly image: ImageService,
    private readonly storage: StorageService,
  ) {}

  // ---------------------------------------------------------------------
  // Equipe — ver
  // ---------------------------------------------------------------------

  async listar() {
    const [formularios, contas] = await Promise.all([
      this.prisma.formulario.findMany({ orderBy: { createdAt: 'desc' } }),
      this.contar(),
    ]);
    const agora = new Date();
    return Promise.all(
      formularios.map(async (f) => {
        const conta = contas.get(f.id) ?? CONTA_VAZIA;
        return {
          id: f.id,
          slug: f.slug,
          titulo: f.titulo,
          situacao: situacaoDoFormulario(f, conta.pessoas, agora),
          cor: f.cor,
          miniaturaUrl: await this.miniatura(f.arteKey),
          inicio: f.inicio,
          localNome: f.localNome,
          encerraEm: f.encerraEm,
          limite: f.limite,
          temPresenca: perguntasDoFormulario(f.perguntas).some((p) => p.tipo === 'presenca'),
          createdAt: f.createdAt,
          ...conta,
        };
      }),
    );
  }

  /** Tudo o que a tela da equipe precisa: os campos do editor e a conta do dia. */
  async obter(id: string) {
    const f = await this.buscar(id);
    const perguntas = perguntasDoFormulario(f.perguntas);
    const [contas, descartadas, nomes, arte, miniaturaUrl, coresDaArte, imagens] = await Promise.all([
      this.contar(id),
      this.prisma.formularioResposta.count({ where: { formularioId: id, descartadaEm: { not: null } } }),
      this.nomes([f.criadoPor]),
      this.imagem(f.arteKey),
      this.miniatura(f.arteKey),
      this.coresDaArte(f.arteKey),
      this.imagensDasPerguntas(perguntas),
    ]);
    const conta = contas.get(id) ?? CONTA_VAZIA;
    return {
      id: f.id,
      slug: f.slug,
      titulo: f.titulo,
      descricao: f.descricao,
      status: f.status,
      situacao: situacaoDoFormulario(f, conta.pessoas, new Date()),
      cor: f.cor,
      arteKey: f.arteKey,
      arte,
      miniaturaUrl,
      coresDaArte,
      inicio: f.inicio,
      fim: f.fim,
      localNome: f.localNome,
      localEndereco: f.localEndereco,
      localMapaUrl: f.localMapaUrl,
      perguntas,
      imagens,
      encerraEm: f.encerraEm,
      limite: f.limite,
      mensagemFinal: f.mensagemFinal,
      criadoPor: nomes.get(f.criadoPor ?? '') ?? null,
      createdAt: f.createdAt,
      updatedAt: f.updatedAt,
      descartadas,
      ...conta,
    };
  }

  /** Todas, as descartadas inclusive: quem descartou por engano precisa achar. */
  async respostas(id: string) {
    await this.buscar(id);
    const linhas = await this.prisma.formularioResposta.findMany({ where: { formularioId: id }, orderBy: { createdAt: 'desc' } });
    const nomes = await this.nomes(linhas.map((r) => r.descartadaPor));
    return linhas.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      identificacao: r.identificacao,
      vai: r.vai,
      pessoas: r.pessoas,
      respostas: respostasGravadas(r.respostas),
      descarte: r.descartadaEm
        ? { em: r.descartadaEm, por: nomes.get(r.descartadaPor ?? '') ?? null, motivo: r.descarteMotivo }
        : null,
    }));
  }

  /** A planilha: uma linha por resposta que vale. As descartadas não entram, para a soma fechar. */
  async planilha(id: string, ctx: Ctx): Promise<{ nome: string; conteudo: string }> {
    const f = await this.buscar(id);
    const linhas = await this.prisma.formularioResposta.findMany({
      where: { formularioId: id, descartadaEm: null },
      orderBy: { createdAt: 'asc' },
    });
    const perguntas = perguntasDoFormulario(f.perguntas);
    const respostas = linhas.map((r) => respostasGravadas(r.respostas));
    const colunas = colunasDasRespostas(perguntas, respostas);
    const contaPessoas = colunas.some((c) => c.tipo === 'presenca' || c.tipo === 'acompanhantes');
    const tabela: string[][] = [
      ['Respondido em', ...colunas.map((c) => c.titulo), ...(contaPessoas ? ['Pessoas'] : [])],
      ...linhas.map((r, i) => [
        formatarDataHoraBR(r.createdAt).replace(',', ''),
        ...colunas.map((c) => respostas[i].find((x) => x.id === c.id)?.texto ?? ''),
        ...(contaPessoas ? [String(r.pessoas)] : []),
      ]),
    ];
    await this.audit.registrar({
      ...this.quem(ctx),
      acao: AcaoAuditoria.EXPORT,
      entidade: 'Formulario',
      entidadeId: id,
      descricao: `Planilha de respostas do formulário "${f.titulo}" baixada — ${plural(linhas.length, 'resposta', 'respostas')}`,
    });
    return {
      nome: nomeDeArquivo(['Respostas', f.titulo], 'csv'),
      // BOM: sem ele o Excel abre "Presença" como "PresenÃ§a".
      conteudo: '\uFEFF' + tabela.map((l) => l.map(celula).join(';')).join('\r\n'),
    };
  }

  // ---------------------------------------------------------------------
  // Equipe — montar
  // ---------------------------------------------------------------------

  async enviarImagem(arquivo: Buffer) {
    const arte = await this.image.processarArte(arquivo, PASTA).catch((e) => {
      this.logger.warn(`Imagem de formulário recusada: ${(e as Error).message}`);
      throw new BadRequestException('Não consegui abrir esta imagem. Envie em JPG, PNG ou WebP.');
    });
    return { ...arte, url: await this.endereco(arte.key) };
  }

  /** Nasce em rascunho: o link só responde depois que alguém da equipe abrir. */
  async criar(dto: SalvarFormularioDto, ctx: Ctx) {
    const dados = this.conferir(dto);
    const f = await this.gravarNovo(dados, dto.slug, ctx);
    await this.audit.registrar({
      ...this.quem(ctx),
      acao: AcaoAuditoria.CREATE,
      entidade: 'Formulario',
      entidadeId: f.id,
      descricao: `Formulário "${f.titulo}" criado com ${plural(dados.perguntas.length, 'pergunta', 'perguntas')} — em rascunho`,
    });
    return { id: f.id, slug: f.slug, updatedAt: f.updatedAt };
  }

  async atualizar(id: string, dto: AtualizarFormularioDto, ctx: Ctx) {
    const atual = await this.buscar(id);
    if (dto.versao && new Date(dto.versao).getTime() !== atual.updatedAt.getTime()) throw this.foiMudado();
    const { perguntas, ...dados } = this.conferir(dto);
    if (atual.status === 'ABERTO') this.exigirPronto({ ...dados, perguntas });

    const slug = dto.slug ? this.slugPedido(dto.slug) : atual.slug;
    if (slug !== atual.slug && (await this.prisma.formularioResposta.count({ where: { formularioId: id } })) > 0)
      throw new BadRequestException(`O link /formulario/${atual.slug} já recebeu respostas. Trocar agora quebraria o que foi divulgado.`);

    const data = { ...dados, slug, perguntas: perguntas as unknown as Prisma.InputJsonValue };
    // A versão vai no `where`: dois salvamentos ao mesmo tempo não se apagam calados.
    const { count } = await this.prisma.formulario
      .updateMany({ where: { id, updatedAt: atual.updatedAt }, data })
      .catch((e) => { throw ehRepetido(e) ? this.linkEmUso(slug) : e; });
    if (count === 0) throw this.foiMudado();

    const alteracoes = this.oQueMudou(atual, { ...dados, slug }, perguntas);
    if (alteracoes.length)
      await this.audit.registrar({
        ...this.quem(ctx),
        acao: AcaoAuditoria.UPDATE,
        entidade: 'Formulario',
        entidadeId: id,
        descricao: fraseDaAlteracao(`Formulário "${dados.titulo}" alterado`, alteracoes),
        metadata: { alteracoes },
      });
    const { updatedAt } = await this.buscar(id);
    return { id, slug, updatedAt };
  }

  async mudarStatus(id: string, status: 'ABERTO' | 'ENCERRADO', ctx: Ctx) {
    const f = await this.buscar(id);
    if (status === 'ABERTO') {
      this.exigirPronto({ ...f, perguntas: perguntasDoFormulario(f.perguntas) });
      if (f.encerraEm && f.encerraEm.getTime() <= Date.now())
        throw new BadRequestException(`O prazo para responder terminou em ${formatarDataHoraBR(f.encerraEm)}. Mude o prazo para abrir.`);
    } else if (f.status === 'RASCUNHO') {
      throw new BadRequestException('Este formulário ainda não foi aberto.');
    }
    if (f.status !== status) {
      await this.prisma.formulario.update({ where: { id }, data: { status } });
      await this.audit.registrar({
        ...this.quem(ctx),
        acao: AcaoAuditoria.UPDATE,
        entidade: 'Formulario',
        entidadeId: id,
        descricao: `Formulário "${f.titulo}" ${status === 'ABERTO' ? `aberto para respostas em /formulario/${f.slug}` : 'encerrado: o link não recebe mais respostas'}`,
      });
    }
    return this.obter(id);
  }

  /**
   * Um rascunho igual, sem as respostas. As imagens são COPIADAS: apagar o
   * original não pode deixar a cópia sem a arte. Data que já passou não vem —
   * a do ano passado, esquecida no convite deste ano, é pior que a em branco.
   */
  async duplicar(id: string, ctx: Ctx) {
    const f = await this.buscar(id);
    const agora = Date.now();
    const vale = (d: Date | null) => (d && d.getTime() > agora ? d : null);
    const perguntas = await Promise.all(
      perguntasDoFormulario(f.perguntas).map(async (p) => ({ ...p, imagemKey: await this.copiarImagem(p.imagemKey) })),
    );
    const titulo = linhaUnica(`Cópia de ${f.titulo}`, MAX_TITULO);
    const inicio = vale(f.inicio);
    const copia = await this.gravarNovo(
      {
        titulo,
        descricao: f.descricao,
        cor: f.cor,
        arteKey: await this.copiarImagem(f.arteKey),
        inicio,
        fim: inicio ? vale(f.fim) : null,
        localNome: f.localNome,
        localEndereco: f.localEndereco,
        localMapaUrl: f.localMapaUrl,
        perguntas,
        encerraEm: vale(f.encerraEm),
        limite: f.limite,
        mensagemFinal: f.mensagemFinal,
      },
      null,
      ctx,
    );
    await this.audit.registrar({
      ...this.quem(ctx),
      acao: AcaoAuditoria.CREATE,
      entidade: 'Formulario',
      entidadeId: copia.id,
      descricao: `Formulário "${titulo}" criado a partir de "${f.titulo}" — em rascunho`,
    });
    return { id: copia.id, slug: copia.slug };
  }

  async descartar(id: string, respostaId: string, motivo: string | undefined, ctx: Ctx) {
    const { formulario, resposta } = await this.resposta(id, respostaId);
    if (resposta.descartadaEm) return { ok: true };
    const porque = linhaUnica(motivo, 200) || null;
    await this.prisma.formularioResposta.update({
      where: { id: respostaId },
      data: { descartadaEm: new Date(), descartadaPor: ctx.userId ?? null, descarteMotivo: porque },
    });
    await this.audit.registrar({
      ...this.quem(ctx),
      acao: AcaoAuditoria.UPDATE,
      entidade: 'FormularioResposta',
      entidadeId: respostaId,
      descricao: `Resposta de ${resposta.identificacao ?? 'alguém sem nome'} descartada no formulário "${formulario.titulo}"${porque ? ` — ${porque}` : ''}`,
    });
    return { ok: true };
  }

  async restaurar(id: string, respostaId: string, ctx: Ctx) {
    const { formulario, resposta } = await this.resposta(id, respostaId);
    if (!resposta.descartadaEm) return { ok: true };
    await this.prisma.formularioResposta.update({
      where: { id: respostaId },
      data: { descartadaEm: null, descartadaPor: null, descarteMotivo: null },
    });
    await this.audit.registrar({
      ...this.quem(ctx),
      acao: AcaoAuditoria.UPDATE,
      entidade: 'FormularioResposta',
      entidadeId: respostaId,
      descricao: `Resposta de ${resposta.identificacao ?? 'alguém sem nome'} voltou a valer no formulário "${formulario.titulo}"`,
    });
    return { ok: true };
  }

  /** `vistas`: quantas respostas a tela disse que seriam apagadas. Chegou mais uma, pergunta de novo. */
  async excluir(id: string, vistas: number, ctx: Ctx) {
    const f = await this.buscar(id);
    const respostas = await this.prisma.formularioResposta.count({ where: { formularioId: id } });
    if (respostas !== vistas)
      throw new ConflictException(`Este formulário agora tem ${plural(respostas, 'resposta', 'respostas')}. Confira antes de apagar.`);
    await this.prisma.formulario.delete({ where: { id } });
    await this.apagarImagens([f.arteKey, ...perguntasDoFormulario(f.perguntas).map((p) => p.imagemKey)]);
    await this.audit.registrar({
      ...this.quem(ctx),
      acao: AcaoAuditoria.DELETE,
      entidade: 'Formulario',
      entidadeId: id,
      descricao: `Formulário "${f.titulo}" apagado com ${plural(respostas, 'resposta', 'respostas')}`,
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------------
  // A página
  // ---------------------------------------------------------------------

  async publico(slug: string) {
    const f = await this.doLink(slug);
    const conta = (await this.contar(f.id)).get(f.id) ?? CONTA_VAZIA;
    return this.pagina(f, conta.pessoas, situacaoDoFormulario(f, conta.pessoas, new Date()));
  }

  /** A mesma página, sempre aberta — e com a mensagem do fim, que só quem responde recebe. */
  async previa(id: string) {
    const f = await this.buscar(id);
    const conta = (await this.contar(id)).get(id) ?? CONTA_VAZIA;
    return { ...(await this.pagina(f, conta.pessoas, 'ABERTO')), mensagemFinal: f.mensagemFinal };
  }

  /** Nem o que a equipe conta, nem quem criou: só o que está escrito na página. */
  private async pagina(f: Formulario, pessoas: number, situacao: ReturnType<typeof situacaoDoFormulario>) {
    const perguntas = situacao === 'ABERTO' ? perguntasDoFormulario(f.perguntas) : [];
    const [arte, imagens] = await Promise.all([this.imagem(f.arteKey), this.imagensDasPerguntas(perguntas)]);
    return {
      slug: f.slug,
      titulo: f.titulo,
      descricao: f.descricao,
      situacao,
      cor: f.cor,
      arte,
      inicio: f.inicio,
      fim: f.fim,
      localNome: f.localNome,
      localEndereco: f.localEndereco,
      localMapaUrl: f.localMapaUrl,
      encerraEm: f.encerraEm,
      restam: f.limite === null ? null : Math.max(0, f.limite - pessoas),
      perguntas: perguntas.map((p) => ({ ...p, imagemKey: null })),
      imagens,
    };
  }

  async responder(slug: string, dto: ResponderFormularioDto, ctx: Ctx) {
    const f = await this.doLink(slug);
    const envio = { formularioId_envioId: { formularioId: f.id, envioId: dto.envioId } };
    // O celular reenvia quando o sinal cai na hora da resposta: o mesmo envio é a mesma resposta.
    const repetido = await this.prisma.formularioResposta.findUnique({ where: envio });
    if (repetido) return this.recibo(f, repetido);

    const c = conferirRespostas(perguntasDoFormulario(f.perguntas), dto.respostas as Respostas);
    if (Object.keys(c.erros).length) throw this.recusa('Confira o que está marcado.', c.erros);
    if (c.gravadas.length === 0) throw this.recusa('Preencha ao menos uma pergunta.');
    return this.naVez(f.id, () => this.gravarResposta(f, dto.envioId, c, ctx));
  }

  /**
   * UMA RESPOSTA POR VEZ, por formulário. O link cai no grupo da categoria e
   * cem pessoas respondem no mesmo minuto: quem espera a vez espera AQUI, e não
   * segurando uma conexão do banco — senão a agenda e os processos param junto.
   */
  private naVez<T>(id: string, gravar: () => Promise<T>): Promise<T> {
    const vez = (this.filas.get(id) ?? Promise.resolve()).then(gravar);
    const acabou = vez.then(() => undefined, () => undefined);
    this.filas.set(id, acabou);
    void acabou.then(() => { if (this.filas.get(id) === acabou) this.filas.delete(id); });
    return vez;
  }

  private async gravarResposta(f: Formulario, envioId: string, c: ReturnType<typeof conferirRespostas>, ctx: Ctx) {
    try {
      const gravada = await this.prisma.$transaction(async (tx) => {
        // No deploy, dois servidores atendem ao mesmo tempo, cada um com a sua fila: a última vaga e o CPF que não se repete pedem uma que valha para os dois.
        if (f.limite !== null || c.unicas.length)
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`formulario:${f.id}`}, 0))`;
        const valem = { formularioId: f.id, descartadaEm: null };
        // Relido aqui dentro: alguém pode ter encerrado, ou mudado as vagas, com a página aberta.
        const agora = await tx.formulario.findUniqueOrThrow({
          where: { id: f.id },
          select: { status: true, encerraEm: true, limite: true },
        });
        if (situacaoDoFormulario({ ...agora, limite: null }, 0, new Date()) !== 'ABERTO')
          throw new ConflictException({ message: 'As respostas deste formulário foram encerradas.', codigo: 'ENCERRADO' });
        if ((await tx.formularioResposta.count({ where: { formularioId: f.id } })) >= MAX_RESPOSTAS)
          throw new ConflictException({ message: 'Este formulário não recebe mais respostas.', codigo: 'ENCERRADO' });
        if (agora.limite !== null && c.pessoas > 0) {
          const ja = (await tx.formularioResposta.aggregate({ where: valem, _sum: { pessoas: true } }))._sum.pessoas ?? 0;
          const restam = Math.max(0, agora.limite - ja);
          if (c.pessoas > restam)
            throw new ConflictException({
              message: restam === 0
                ? 'As vagas acabaram.'
                : `${restam === 1 ? 'Resta só 1 vaga' : `Restam só ${restam} vagas`}, e esta resposta é de ${c.pessoas} pessoas.`,
              codigo: restam === 0 ? 'ESGOTADO' : 'VAGAS',
              restam,
            });
        }
        for (const u of c.unicas) {
          const outra = await tx.formularioResposta.findFirst({
            where: { ...valem, respostas: { array_contains: [{ id: u.id, texto: u.texto }] } },
            select: { id: true },
          });
          if (outra) throw this.recusa('Já recebemos uma resposta sua.', { [u.id]: 'Já recebemos uma resposta com este mesmo dado.' });
        }
        return tx.formularioResposta.create({
          data: {
            formularioId: f.id,
            envioId,
            respostas: c.gravadas as unknown as Prisma.InputJsonValue,
            identificacao: c.identificacao,
            vai: c.vai,
            pessoas: c.pessoas,
            ip: ctx.ip ?? null,
            userAgent: ctx.userAgent?.slice(0, 300) ?? null,
          },
        });
      }, ESPERA);
      return this.recibo(f, gravada);
    } catch (e) {
      const dele = ehRepetido(e)
        ? await this.prisma.formularioResposta.findUnique({ where: { formularioId_envioId: { formularioId: f.id, envioId } } })
        : null;
      if (dele) return this.recibo(f, dele);
      if (estaCheio(e)) throw new ServiceUnavailableException('Muita gente está respondendo agora. Espere um instante e envie de novo.');
      throw e;
    }
  }

  // ---------------------------------------------------------------------
  // Miudezas
  // ---------------------------------------------------------------------

  private recibo(f: Formulario, r: { vai: boolean | null; pessoas: number; respostas: Prisma.JsonValue }) {
    return { ok: true, vai: r.vai, pessoas: r.pessoas, mensagemFinal: f.mensagemFinal, respostas: respostasGravadas(r.respostas) };
  }

  private recusa(message: string, erros: Record<string, string> = {}) {
    return new BadRequestException({ message, erros });
  }

  private quem(ctx: Ctx) {
    return { userId: ctx.userId ?? null, ip: ctx.ip, userAgent: ctx.userAgent };
  }

  private async buscar(id: string) {
    const f = await this.prisma.formulario.findUnique({ where: { id } });
    if (!f) throw new NotFoundException('Formulário não encontrado.');
    return f;
  }

  /** Rascunho responde o mesmo que endereço inventado: o link não conta o que está sendo preparado. */
  private async doLink(slug: string) {
    const f = await this.prisma.formulario.findUnique({ where: { slug } });
    if (!f || f.status === 'RASCUNHO') throw new NotFoundException('Não encontramos este formulário. Confira o link com quem o enviou.');
    return f;
  }

  private async resposta(id: string, respostaId: string) {
    const [formulario, resposta] = await Promise.all([
      this.buscar(id),
      this.prisma.formularioResposta.findFirst({ where: { id: respostaId, formularioId: id } }),
    ]);
    if (!resposta) throw new NotFoundException('Resposta não encontrada.');
    return { formulario, resposta };
  }

  /** Quantas respostas e quantas pessoas, por formulário. As descartadas não contam. */
  private async contar(id?: string): Promise<Map<string, Conta>> {
    const grupos = await this.prisma.formularioResposta.groupBy({
      by: ['formularioId', 'vai'],
      where: { descartadaEm: null, ...(id ? { formularioId: id } : {}) },
      _count: { _all: true },
      _sum: { pessoas: true },
      _max: { createdAt: true },
    });
    const contas = new Map<string, Conta>();
    for (const g of grupos) {
      const c = contas.get(g.formularioId) ?? { ...CONTA_VAZIA };
      c.respostas += g._count._all;
      c.pessoas += g._sum.pessoas ?? 0;
      if (g.vai === true) c.confirmados += g._count._all;
      if (g.vai === false) c.naoVao += g._count._all;
      if (g._max.createdAt && (!c.ultimaEm || g._max.createdAt > c.ultimaEm)) c.ultimaEm = g._max.createdAt;
      contas.set(g.formularioId, c);
    }
    return contas;
  }

  private async nomes(ids: (string | null)[]): Promise<Map<string, string>> {
    const quais = [...new Set(ids.filter((x): x is string => !!x))];
    if (!quais.length) return new Map();
    const gente = await this.prisma.user.findMany({ where: { id: { in: quais } }, select: { id: true, nome: true, nomeExibicao: true } });
    return new Map(gente.map((u) => [u.id, u.nomeExibicao || u.nome]));
  }

  private conferir(dto: SalvarFormularioDto) {
    const perguntas = perguntasDoFormulario(dto.perguntas);
    if (perguntas.length !== dto.perguntas.length)
      throw new BadRequestException('Uma das perguntas não chegou inteira. Recarregue a página e tente de novo.');
    const titulo = linhaUnica(dto.titulo, MAX_TITULO);
    if (!titulo) throw new BadRequestException('Dê um título ao formulário.');
    const localMapaUrl = dto.localMapaUrl?.trim() || null;
    if (localMapaUrl && !linkValido(localMapaUrl)) throw new BadRequestException('O link do mapa precisa ser um endereço da internet, como https://maps.app.goo.gl/…');
    const quando = (v?: string | null) => (v ? instanteDoTextoBR(v) : null);
    return {
      titulo,
      descricao: paragrafos(dto.descricao, MAX_DESCRICAO) || null,
      cor: dto.cor?.toLowerCase() ?? null,
      arteKey: dto.arteKey ?? null,
      inicio: quando(dto.inicio),
      fim: quando(dto.fim),
      localNome: linhaUnica(dto.localNome, 120) || null,
      localEndereco: linhaUnica(dto.localEndereco, 200) || null,
      localMapaUrl,
      perguntas,
      encerraEm: quando(dto.encerraEm),
      limite: dto.limite ?? null,
      mensagemFinal: paragrafos(dto.mensagemFinal, 1000) || null,
    };
  }

  private exigirPronto(f: { titulo: string; inicio: Date | null; fim: Date | null; perguntas: Pergunta[] }) {
    const falta = pendenciasParaAbrir(f);
    if (falta.length) throw new BadRequestException({ message: falta.map((x) => x.mensagem), pendencias: falta });
  }

  private slugPedido(slug: string) {
    const s = slug.trim().toLowerCase();
    if (!slugValido(s)) throw new BadRequestException('O link usa de 3 a 60 letras sem acento, números e hífens — como "festa-de-janeiro".');
    return s;
  }

  private linkEmUso(slug: string) {
    return new ConflictException(`O link /formulario/${slug} já é de outro formulário. Escolha outro.`);
  }

  private foiMudado() {
    return new ConflictException({
      message: 'Este formulário foi mudado em outra tela enquanto você editava. Recarregue para ver como ficou.',
      codigo: 'VERSAO',
    });
  }

  /** Link escolhido é respeitado ou recusado; sem escolha, sai do título, com número se já existir. */
  private async gravarNovo(dados: ReturnType<FormulariosService['conferir']>, pedido: string | null | undefined, ctx: Ctx) {
    const { perguntas, ...resto } = dados;
    const gravar = (slug: string) =>
      this.prisma.formulario.create({
        data: { ...resto, perguntas: perguntas as unknown as Prisma.InputJsonValue, slug, criadoPor: ctx.userId ?? null },
      });
    if (pedido) {
      const slug = this.slugPedido(pedido);
      return gravar(slug).catch((e) => { throw ehRepetido(e) ? this.linkEmUso(slug) : e; });
    }
    const doTitulo = slugDoTitulo(dados.titulo);
    const base = slugValido(doTitulo) ? doTitulo : 'formulario';
    const usados = new Set(
      (await this.prisma.formulario.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((x) => x.slug),
    );
    for (let n = 1; ; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (usados.has(slug)) continue;
      try {
        return await gravar(slug);
      } catch (e) {
        // Alguém pegou este nome entre a leitura e a gravação: o próximo serve.
        if (!ehRepetido(e) || n > 200) throw e;
      }
    }
  }

  private oQueMudou(antes: Formulario, dados: Record<string, unknown>, perguntas: Pergunta[]): AlteracaoDeCampo[] {
    const saida = diferencaDeCampos(antes as unknown as Record<string, unknown>, dados).map((a) => ({
      ...a,
      label: NOMES[a.campo] ?? a.label,
      // A chave do arquivo não diz nada a quem lê o registro.
      ...(a.campo === 'arteKey' ? { de: a.de ? 'com arte' : 'sem arte', para: a.para ? 'com arte nova' : 'sem arte' } : {}),
    }));
    const eram = perguntasDoFormulario(antes.perguntas);
    const textos = (l: Pergunta[]) => l.map((p) => p.rotulo || '(bloco de texto ou imagem)');
    if (JSON.stringify(eram) !== JSON.stringify(perguntas))
      saida.push({ campo: 'perguntas', label: 'Perguntas', de: textos(eram), para: textos(perguntas) });
    return saida;
  }

  // ---- imagens ----

  private endereco(key: string): Promise<string | null> {
    return this.storage.getSignedUrl(key, VALIDADE_DA_IMAGEM).catch(() => null);
  }

  private async miniatura(key: string | null): Promise<string | null> {
    return key ? this.endereco(chaveDaMini(key)) : null;
  }

  private async imagem(key: string | null) {
    const medidas = medidasDaImagem(key);
    const url = key && medidas ? await this.endereco(key) : null;
    return url && medidas ? { url, ...medidas } : null;
  }

  private async imagensDasPerguntas(perguntas: Pergunta[]) {
    const pares = await Promise.all(perguntas.map(async (p) => [p.id, await this.imagem(p.imagemKey)] as const));
    return Object.fromEntries(pares.filter((x): x is [string, NonNullable<(typeof x)[1]>] => x[1] !== null));
  }

  private async coresDaArte(key: string | null): Promise<string[]> {
    const ja = key && this.cores.get(key);
    if (!key || ja) return ja || [];
    const mini = await this.storage.getBuffer(chaveDaMini(key));
    const cores = mini ? await this.image.coresDaArte(mini).catch(() => []) : [];
    if (cores.length) this.cores.set(key, cores);
    return cores;
  }

  /** O mesmo rascunho salvo em duas abas vira dois formulários com a mesma arte: só sai a que ninguém mais usa. */
  private async apagarImagens(chaves: (string | null)[]) {
    for (const k of new Set(chaves.filter((x): x is string => !!x))) {
      const emUso = await this.prisma.formulario.findFirst({
        where: { OR: [{ arteKey: k }, { perguntas: { array_contains: [{ imagemKey: k }] } }] },
        select: { id: true },
      });
      if (emUso) continue;
      await Promise.all(
        [k, chaveDaMini(k)].map((x) =>
          this.storage.delete(x).catch((e) => this.logger.warn(`Imagem ${x} ficou no storage: ${(e as Error).message}`)),
        ),
      );
    }
  }

  private async copiarImagem(key: string | null): Promise<string | null> {
    const medidas = medidasDaImagem(key);
    if (!key || !medidas) return null;
    const [arte, mini] = await Promise.all([this.storage.getBuffer(key), this.storage.getBuffer(chaveDaMini(key))]);
    if (!arte) return null;
    const nova = `${PASTA}/${randomUUID()}/${medidas.largura}x${medidas.altura}.webp`;
    await this.storage.upload(nova, arte, 'image/webp');
    if (mini) await this.storage.upload(chaveDaMini(nova), mini, 'image/webp');
    return nova;
  }
}

/**
 * Uma célula da planilha. Texto que começa com = + - @ é FÓRMULA para o Excel:
 * quem responde o formulário não pode executar nada no computador de quem abre
 * a planilha. O apóstrofo faz o Excel mostrar o texto como foi escrito.
 */
export function celula(v: string): string {
  const seguro = /^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? `'${v}` : v;
  return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

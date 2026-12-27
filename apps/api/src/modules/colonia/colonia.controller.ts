import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { ColoniaService } from './colonia.service';
import { ColoniaTemporadasService } from './colonia-temporadas.service';
import { AtualizarTemporadaDto, CriarTemporadaDto } from './dto/temporada.dto';
import {
  AlocacaoManualDto,
  CancelarReservaDto,
  CreateReservaDiretaDto,
  DataSorteioDto,
  EntrarSorteioDto,
  GuardarQuartosDto,
  RetirarDoSorteioDto,
  SincronizarFiliadoDto,
  StatusTemporadaDto,
} from './dto/colonia.dto';
import { Public } from '../../common/decorators/public.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ModuloTenant } from '../../common/tenant/modulo-tenant.decorator';
import { Modulo } from '../../common/permissions/modulo.decorator';
import { RANK_NIVEL, nivelEfetivo } from '../../common/permissions/permissoes.constants';
import { conteudoDisposto } from '@core/infra';

@ApiTags('colonia')
@ModuloTenant('colonia')
@Modulo('colonia')
@Controller('colonia')
export class ColoniaController {
  constructor(
    private readonly service: ColoniaService,
    private readonly temporadasService: ColoniaTemporadasService,
  ) {}

  private ctx(req: Request, userId?: string) {
    return { ip: req.ip, userAgent: req.headers['user-agent'], userId };
  }

  /**
   * A FICHA É DO MÓDULO FILIADOS, mesmo aberta por aqui (27/12/2026).
   *
   * Estas rotas leem e mudam o CADASTRO DO FILIADO (nome, CPF, telefone,
   * COREN…) a partir de uma reserva. O `@Modulo` da classe confere só a
   * colônia: quem cuidava dela e não tinha Filiados mudava a ficha assim mesmo.
   * Mesmo desenho da audiência, que confere a Agenda antes de criar evento.
   */
  private exigirFiliados(user: AuthUser, nivel: 'VISUALIZAR' | 'EDITAR') {
    if (RANK_NIVEL[nivelEfetivo(user.role, user.permissoes, 'filiados')] >= RANK_NIVEL[nivel]) return;
    throw new ForbiddenException(
      nivel === 'EDITAR'
        ? 'Atualizar o cadastro muda a ficha da pessoa: é preciso ter permissão para editar Filiados.'
        : 'A comparação mostra dados da ficha da pessoa: é preciso ter permissão para ver Filiados.',
    );
  }

  // -------- Público (exige Temporada Ativa) --------

  @Public()
  @Get('disponibilidade')
  disponibilidade(@Query('slug') slug?: string) {
    return this.service.disponibilidade(slug);
  }

  // Rate-limit reforçado nos endpoints públicos de escrita (anti-abuso/spam).
  @Public()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('reservas')
  reservaDireta(@Body() dto: CreateReservaDiretaDto, @Req() req: Request) {
    return this.service.criarReservaDireta(dto, this.ctx(req));
  }

  @Public()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('sorteio/inscricao')
  entrarSorteio(@Body() dto: EntrarSorteioDto, @Req() req: Request) {
    return this.service.entrarNoSorteio(dto, this.ctx(req));
  }

  // -------- Administrativo (Diretoria) --------

  @ApiBearerAuth()
  @Get('admin/temporadas')
  temporadas() {
    return this.service.listarTemporadas();
  }

  // ---- Configuração da temporada pela tela (23/12/2026) ----

  @ApiBearerAuth()
  @Post('admin/temporadas')
  criarTemporada(
    @Body() dto: CriarTemporadaDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.temporadasService.criar(dto, this.ctx(req, userId));
  }

  @ApiBearerAuth()
  @Get('admin/temporadas/:id/configuracao')
  configuracao(@Param('id') id: string) {
    return this.temporadasService.configuracao(id);
  }

  @ApiBearerAuth()
  @Patch('admin/temporadas/:id')
  atualizarTemporada(
    @Param('id') id: string,
    @Body() dto: AtualizarTemporadaDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.temporadasService.atualizar(id, dto, this.ctx(req, userId));
  }

  @ApiBearerAuth()
  @Post('admin/temporadas/:id/foto')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  fotoTemporada(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    if (!file) throw new BadRequestException('Escolha uma foto.');
    if (!file.mimetype.startsWith('image/')) throw new BadRequestException('Envie uma imagem (JPG, PNG ou WebP).');
    return this.temporadasService.enviarFoto(id, file.buffer, this.ctx(req, userId));
  }

  /** A página pública desta temporada como o filiado verá — mesmo com o link fechado. */
  @ApiBearerAuth()
  @Get('admin/temporadas/:id/previa')
  previa(@Param('id') id: string) {
    return this.temporadasService.previa(id);
  }

  @ApiBearerAuth()
  @Patch('admin/temporadas/:id/status')
  statusTemporada(
    @Param('id') id: string,
    @Body() dto: StatusTemporadaDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.definirStatusTemporada(id, dto.status, this.ctx(req, userId));
  }

  @ApiBearerAuth()
  @Patch('admin/temporadas/:id/sorteio')
  dataSorteio(
    @Param('id') id: string,
    @Body() dto: DataSorteioDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.definirDataSorteio(id, dto.dataSorteio, this.ctx(req, userId));
  }

  @ApiBearerAuth()
  @Get('admin/painel')
  painel(@Query('temporadaId') temporadaId?: string) {
    return this.service.painelAdmin(temporadaId);
  }

  // ---- Sincronização de cadastro (Colônia → Filiado) ----
  // Candidatos por nome exatamente igual (para escolher quando há vários).
  @ApiBearerAuth()
  @Get('admin/reservas/:id/candidatos-filiado')
  candidatosReserva(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    this.exigirFiliados(user, 'VISUALIZAR');
    return this.service.candidatosPorNome('reserva', id);
  }

  @ApiBearerAuth()
  @Get('admin/inscricoes/:id/candidatos-filiado')
  candidatosInscricao(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    this.exigirFiliados(user, 'VISUALIZAR');
    return this.service.candidatosPorNome('inscricao', id);
  }

  // Prévia (antes/depois) antes de aplicar. `filiadoId` opcional (candidato escolhido).
  @ApiBearerAuth()
  @Get('admin/reservas/:id/comparar-filiado')
  compararReserva(@Param('id') id: string, @CurrentUser() user: AuthUser, @Query('filiadoId') filiadoId?: string) {
    this.exigirFiliados(user, 'VISUALIZAR');
    return this.service.preverSincronizacao('reserva', id, filiadoId);
  }

  @ApiBearerAuth()
  @Get('admin/inscricoes/:id/comparar-filiado')
  compararInscricao(@Param('id') id: string, @CurrentUser() user: AuthUser, @Query('filiadoId') filiadoId?: string) {
    this.exigirFiliados(user, 'VISUALIZAR');
    return this.service.preverSincronizacao('inscricao', id, filiadoId);
  }

  // Aplica apenas os campos escolhidos.
  @ApiBearerAuth()
  @Patch('admin/reservas/:id/sincronizar-filiado')
  sincronizarReserva(
    @Param('id') id: string,
    @Body() dto: SincronizarFiliadoDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    this.exigirFiliados(user, 'EDITAR');
    return this.service.sincronizarFiliado('reserva', id, dto.campos, this.ctx(req, user.id), user.nome, dto.filiadoId);
  }

  @ApiBearerAuth()
  @Patch('admin/inscricoes/:id/sincronizar-filiado')
  sincronizarInscricao(
    @Param('id') id: string,
    @Body() dto: SincronizarFiliadoDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    this.exigirFiliados(user, 'EDITAR');
    return this.service.sincronizarFiliado('inscricao', id, dto.campos, this.ctx(req, user.id), user.nome, dto.filiadoId);
  }

  @ApiBearerAuth()
  @Get('admin/relatorio.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async relatorioCsv(@Query('temporadaId') temporadaId: string, @Res() res: Response) {
    const { nome, conteudo } = await this.service.relatorioCsv(temporadaId);
    // Interpolar o nome cru no cabeçalho é o vetor de injeção que
    // `conteudoDisposto` fecha — e é ele que também faz o acento sobreviver.
    res.setHeader('Content-Disposition', conteudoDisposto(nome, 'attachment'));
    res.send(conteudo);
  }

  @ApiBearerAuth()
  @Get('admin/reservas')
  listar(@Query('temporadaId') temporadaId?: string) {
    return this.service.listarReservas(temporadaId);
  }

  @ApiBearerAuth()
  @Post('admin/alocacao-manual')
  alocacaoManual(
    @Body() dto: AlocacaoManualDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.alocacaoManual(dto, this.ctx(req, userId));
  }

  @ApiBearerAuth()
  @Patch('admin/reservas/:id/cancelar')
  cancelar(
    @Param('id') id: string,
    @Body() dto: CancelarReservaDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.cancelarReserva(id, dto, this.ctx(req, userId));
  }

  // ---- Quem tem reserva não participa do sorteio (26/12/2026) ----

  @ApiBearerAuth()
  @Post('admin/sorteio/retirar')
  retirarDoSorteio(
    @Body() dto: RetirarDoSorteioDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.retirarDoSorteio(dto, this.ctx(req, userId));
  }

  // ---- O quarto reserva da diretoria: fora do link e do sorteio (26/12/2026) ----

  @ApiBearerAuth()
  @Post('admin/quartos/guardar')
  guardarQuartos(
    @Body() dto: GuardarQuartosDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.guardarQuartos(dto, this.ctx(req, userId));
  }

  @ApiBearerAuth()
  @Post('admin/quartos/:quartoId/liberar')
  liberarQuarto(
    @Param('quartoId') quartoId: string,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.liberarQuarto(quartoId, this.ctx(req, userId));
  }

  @ApiBearerAuth()
  @Post('admin/lotes/:loteId/sorteio/realizar')
  realizarSorteio(
    @Param('loteId') loteId: string,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.realizarSorteio(loteId, this.ctx(req, userId));
  }
}

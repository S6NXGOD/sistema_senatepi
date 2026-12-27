import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { Request, Response } from 'express';
import { conteudoDisposto } from '@core/infra';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Modulo } from '../../common/permissions/modulo.decorator';
import { ModuloTenant } from '../../common/tenant/modulo-tenant.decorator';
import {
  AtualizarFormularioDto,
  DescartarRespostaDto,
  ExcluirFormularioQueryDto,
  SalvarFormularioDto,
  StatusFormularioDto,
} from './dto/formularios.dto';
import { FormulariosService } from './formularios.service';

/** O que o `sharp` abre. SVG fica de fora: é documento, não foto. */
const IMAGENS = /^image\/(jpeg|png|webp|gif|avif|heic|heif)$/;

/**
 * FORMULÁRIOS, lado da equipe — sem `@Roles`: quem pode é o que a matriz
 * disser. Ver exige VISUALIZAR; montar, abrir, encerrar e descartar resposta,
 * EDITAR; apagar, só o Administrador (regra global do `PermissionsGuard`).
 */
@ApiTags('formularios')
@ApiBearerAuth()
@ModuloTenant('formularios')
@Modulo('formularios')
@Controller('formularios')
export class FormulariosController {
  constructor(private readonly service: FormulariosService) {}

  private ctx(req: Request, userId?: string) {
    return { ip: req.ip, userAgent: req.headers['user-agent'], userId };
  }

  @Get()
  listar() {
    return this.service.listar();
  }

  @Post()
  criar(@Body() dto: SalvarFormularioDto, @CurrentUser('id') userId: string, @Req() req: Request) {
    return this.service.criar(dto, this.ctx(req, userId));
  }

  /** A imagem sobe assim que é escolhida, antes de o formulário existir. */
  @Post('imagens')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('imagem', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  enviarImagem(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Escolha uma imagem.');
    if (!IMAGENS.test(file.mimetype)) throw new BadRequestException('Envie uma imagem em JPG, PNG ou WebP.');
    return this.service.enviarImagem(file.buffer);
  }

  @Get(':id')
  obter(@Param('id') id: string) {
    return this.service.obter(id);
  }

  /** A página pública como a pessoa verá — mesmo em rascunho ou encerrada. */
  @Get(':id/previa')
  previa(@Param('id') id: string) {
    return this.service.previa(id);
  }

  @Get(':id/respostas')
  respostas(@Param('id') id: string) {
    return this.service.respostas(id);
  }

  @Get(':id/respostas.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async planilha(@Param('id') id: string, @CurrentUser('id') userId: string, @Req() req: Request, @Res() res: Response) {
    const { nome, conteudo } = await this.service.planilha(id, this.ctx(req, userId));
    res.setHeader('Content-Disposition', conteudoDisposto(nome, 'attachment'));
    res.send(conteudo);
  }

  @Patch(':id')
  atualizar(
    @Param('id') id: string,
    @Body() dto: AtualizarFormularioDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.atualizar(id, dto, this.ctx(req, userId));
  }

  @Patch(':id/status')
  status(
    @Param('id') id: string,
    @Body() dto: StatusFormularioDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.mudarStatus(id, dto.status, this.ctx(req, userId));
  }

  @Post(':id/duplicar')
  duplicar(@Param('id') id: string, @CurrentUser('id') userId: string, @Req() req: Request) {
    return this.service.duplicar(id, this.ctx(req, userId));
  }

  /** Sai da conta e continua à vista: teste, repetida, brincadeira. */
  @Patch(':id/respostas/:respostaId/descartar')
  descartar(
    @Param('id') id: string,
    @Param('respostaId') respostaId: string,
    @Body() dto: DescartarRespostaDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.descartar(id, respostaId, dto.motivo, this.ctx(req, userId));
  }

  @Patch(':id/respostas/:respostaId/restaurar')
  restaurar(
    @Param('id') id: string,
    @Param('respostaId') respostaId: string,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.restaurar(id, respostaId, this.ctx(req, userId));
  }

  /** Leva as respostas junto — por isso a tela diz quantas a pessoa viu. */
  @Delete(':id')
  excluir(
    @Param('id') id: string,
    @Query() q: ExcluirFormularioQueryDto,
    @CurrentUser('id') userId: string,
    @Req() req: Request,
  ) {
    return this.service.excluir(id, q.respostas, this.ctx(req, userId));
  }
}

import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { Modulo } from '../../common/permissions/modulo.decorator';
import { ModuloTenant } from '../../common/tenant/modulo-tenant.decorator';
import { ResponderFormularioDto } from './dto/formularios.dto';
import { FormulariosService } from './formularios.service';

/**
 * O LINK PÚBLICO: ler e responder, mais nada.
 *
 * O limite por IP é MAIOR que o do resto do sistema de propósito: numa
 * assembleia, trezentas pessoas respondem pelo mesmo Wi-Fi e chegam aqui com um
 * endereço só. Quem protege o banco é o teto de respostas por formulário.
 */
@ApiTags('formulario-publico')
@ModuloTenant('formularios')
@Modulo('formularios')
@Controller('formulario-publico')
export class FormularioPublicoController {
  constructor(private readonly service: FormulariosService) {}

  @Public()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Get(':slug')
  abrir(@Param('slug') slug: string) {
    return this.service.publico(slug);
  }

  @Public()
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':slug/respostas')
  responder(@Param('slug') slug: string, @Body() dto: ResponderFormularioDto, @Req() req: Request) {
    return this.service.responder(slug, dto, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }
}

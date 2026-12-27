import { Module } from '@nestjs/common';
import { FormularioPublicoController } from './formulario-publico.controller';
import { FormulariosController } from './formularios.controller';
import { FormulariosService } from './formularios.service';

@Module({
  controllers: [FormulariosController, FormularioPublicoController],
  providers: [FormulariosService],
})
export class FormulariosModule {}

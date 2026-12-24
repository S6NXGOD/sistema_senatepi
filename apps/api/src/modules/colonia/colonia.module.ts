import { Module } from '@nestjs/common';
import { ColoniaController } from './colonia.controller';
import { ColoniaService } from './colonia.service';
import { ColoniaSeedService } from './colonia-seed.service';
import { ColoniaTemporadasService } from './colonia-temporadas.service';

@Module({
  controllers: [ColoniaController],
  providers: [ColoniaService, ColoniaSeedService, ColoniaTemporadasService],
  exports: [ColoniaService],
})
export class ColoniaModule {}

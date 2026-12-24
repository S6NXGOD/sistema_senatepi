import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ClimatizacaoQuarto, ModoReservaQuarto } from '@prisma/client';
import { NOMES_DE_UNIDADE } from '../colonia-regras';

/**
 * A CONFIGURAÇÃO DA TEMPORADA PELA TELA (23/12/2026).
 *
 * O MESMO corpo para criar e para salvar a edição — o "um corpo, duas rotas"
 * deste projeto já deixou um campo de fora do POST por quinze dias. As duas
 * classes só acrescentam o que é exclusivo de cada caminho.
 */

export class PeriodoDto {
  @ApiPropertyOptional({ description: 'Lote que já existe (edição). Ausente = lote novo.' })
  @IsOptional() @IsString()
  id?: string;

  @ApiProperty({ example: '2027-01-08T14:00:00-03:00' })
  @IsISO8601({}, { message: 'Há um lote com data de check-in inválida.' })
  dataInicio: string;

  @ApiProperty({ example: '2027-01-10T12:00:00-03:00' })
  @IsISO8601({}, { message: 'Há um lote com data de check-out inválida.' })
  dataFim: string;
}

export class UnidadeDto {
  @ApiProperty({ example: 1 })
  @IsInt() @Min(1) @Max(999)
  numero: number;

  @ApiProperty({ enum: ClimatizacaoQuarto })
  @IsEnum(ClimatizacaoQuarto)
  climatizacao: ClimatizacaoQuarto;

  @ApiProperty({ enum: ModoReservaQuarto })
  @IsEnum(ModoReservaQuarto)
  modoReserva: ModoReservaQuarto;
}

export class ConfigTemporadaDto {
  @ApiProperty({ example: 'Colônia de Janeiro 2027' })
  @IsString() @Length(3, 80, { message: 'O nome da temporada vai de 3 a 80 letras.' })
  nome: string;

  @ApiProperty({ example: 'janeiro-2027', description: 'Link público: /colonia/<slug>.' })
  @IsString() @MaxLength(60, { message: 'O link público tem no máximo 60 letras.' })
  slug: string;

  @ApiPropertyOptional({ description: 'Nome do lugar. Vazio → "Colônia de Férias do <sigla>".' })
  @IsOptional() @IsString() @MaxLength(120, { message: 'O nome do lugar tem no máximo 120 letras.' })
  localNome?: string | null;

  @ApiPropertyOptional({ example: 'Luís Correia · PI' })
  @IsOptional() @IsString() @MaxLength(80, { message: 'A cidade tem no máximo 80 letras.' })
  localCidade?: string | null;

  @ApiPropertyOptional({ description: 'Um destaque por linha ("A 200 metros da praia").' })
  @IsOptional() @IsString() @MaxLength(1000, { message: 'Os destaques do lugar têm no máximo 1.000 letras.' })
  localDestaques?: string | null;

  @ApiPropertyOptional({ example: 'https://maps.app.goo.gl/…' })
  @IsOptional() @IsString() @MaxLength(500, { message: 'O link do mapa tem no máximo 500 letras.' })
  localMapaUrl?: string | null;

  @ApiPropertyOptional({ enum: NOMES_DE_UNIDADE, default: 'Quarto' })
  @IsOptional() @IsIn([...NOMES_DE_UNIDADE], { message: 'Escolha Quarto, Chalé ou Apartamento.' })
  unidadeNome?: string;

  @ApiPropertyOptional({ example: '2 camas de casal, 1 de solteiro e suporte para redes' })
  @IsOptional() @IsString() @MaxLength(300, { message: 'O que tem em cada acomodação: no máximo 300 letras.' })
  estruturaUnidade?: string | null;

  @ApiProperty({ type: [PeriodoDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe ao menos um lote.' })
  @ArrayMaxSize(30, { message: 'No máximo 30 lotes por temporada.' })
  @ValidateNested({ each: true }) @Type(() => PeriodoDto)
  periodos: PeriodoDto[];

  @ApiProperty({ type: [UnidadeDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe ao menos uma acomodação.' })
  @ArrayMaxSize(60, { message: 'No máximo 60 acomodações por temporada.' })
  @ValidateNested({ each: true }) @Type(() => UnidadeDto)
  unidades: UnidadeDto[];
}

export class CriarTemporadaDto extends ConfigTemporadaDto {
  @ApiPropertyOptional({ description: 'Reaproveita a foto do lugar desta temporada (a anterior).' })
  @IsOptional() @IsString()
  copiarFotoDe?: string;
}

export class AtualizarTemporadaDto extends ConfigTemporadaDto {
  @ApiPropertyOptional({ description: 'Tira a foto do lugar desta temporada.' })
  @IsOptional() @IsBoolean()
  removerFoto?: boolean;
}

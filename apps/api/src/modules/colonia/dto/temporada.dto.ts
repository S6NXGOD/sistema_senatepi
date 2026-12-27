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
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ClimatizacaoQuarto, ModoReservaQuarto } from '@prisma/client';
import {
  MAX_OPCOES, MAX_PERGUNTAS, MODOS_DO_CAMPO, NOMES_DE_UNIDADE, TIPOS_DE_ACOMODACAO, TIPOS_DE_PERGUNTA,
} from '../colonia-regras';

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

  /**
   * Lote só de sorteio — "no fim de semana a modalidade é sorteio"
   * (24/12/2026). Ausente = fica como está; num lote novo, o lote de sempre.
   */
  @ApiPropertyOptional({ description: 'Lote só de sorteio: toda acomodação dele é sorteada.' })
  @IsOptional() @IsBoolean()
  sorteio?: boolean;
}

export class UnidadeDto {
  @ApiProperty({ example: 1, description: 'Identifica a acomodação em todos os lotes (interno; a tela mostra o nome).' })
  @IsInt() @Min(1) @Max(999)
  numero: number;

  /**
   * A tela anterior manda; desde 24/12/2026 o servidor deriva do "o que tem"
   * (com ar-condicionado → AR_CONDICIONADO) sempre que vier o `tipo`.
   */
  @ApiPropertyOptional({ enum: ClimatizacaoQuarto })
  @IsOptional() @IsEnum(ClimatizacaoQuarto)
  climatizacao?: ClimatizacaoQuarto;

  @ApiProperty({ enum: ModoReservaQuarto })
  @IsEnum(ModoReservaQuarto)
  modoReserva: ModoReservaQuarto;

  // ---- O que a acomodação é (24/12/2026). Sem `tipo` = a tela anterior. ----

  @ApiPropertyOptional({ enum: TIPOS_DE_ACOMODACAO, example: 'Chalé' })
  @IsOptional() @IsIn([...TIPOS_DE_ACOMODACAO], { message: 'Cada acomodação é Quarto, Apartamento ou Chalé.' })
  tipo?: string;

  @ApiPropertyOptional({ example: 'Chalé 2', description: 'Como a recepção chama. Vazio → "<tipo> <número>".' })
  @IsOptional() @IsString() @MaxLength(40, { message: 'O nome de cada acomodação tem no máximo 40 letras.' })
  nome?: string;

  @ApiPropertyOptional({ type: [String], example: ['Ar-condicionado', 'TV', 'Frigobar'] })
  @IsOptional() @IsArray()
  @ArrayMaxSize(15, { message: 'No máximo 15 itens no que tem cada acomodação.' })
  @IsString({ each: true })
  @MaxLength(40, { each: true, message: 'Cada item do que tem a acomodação: no máximo 40 letras.' })
  comodidades?: string[];

  @ApiPropertyOptional({ example: 6, description: 'Até quantas pessoas. Vazio = não informado.' })
  @IsOptional() @IsInt({ message: 'A lotação é um número de pessoas.' })
  @Min(1, { message: 'A lotação é de ao menos 1 pessoa.' }) @Max(30, { message: 'A lotação vai até 30 pessoas.' })
  capacidade?: number | null;

  @ApiPropertyOptional({ example: '2 de casal e 1 de solteiro' })
  @IsOptional() @IsString() @MaxLength(200, { message: 'As camas: no máximo 200 letras.' })
  camas?: string | null;

  @ApiPropertyOptional({ example: 'De frente para o mar', description: 'Uma linha do que só ela tem.' })
  @IsOptional() @IsString() @MaxLength(120, { message: 'O detalhe de cada acomodação: no máximo 120 letras.' })
  detalhe?: string | null;

  /**
   * O quarto reserva da diretoria (26/12/2026): os quartos que ESTE salvamento
   * criar a partir dela nascem guardados, sem nunca passar abertos pelo link.
   * Nos que já existem não mexe — guardar e liberar é no painel.
   */
  @ApiPropertyOptional({ description: 'Nasce guardada para a diretoria (temporada, lote ou acomodação nova).' })
  @IsOptional() @IsBoolean()
  guardada?: boolean;
}

// ---- O formulário da reserva (24/12/2026) ----

const MODO_INVALIDO = { message: 'Cada campo do formulário é obrigatório, opcional ou não perguntado.' };

export class CamposDoFormularioDto {
  @ApiPropertyOptional({ enum: MODOS_DO_CAMPO }) @IsOptional() @IsIn([...MODOS_DO_CAMPO], MODO_INVALIDO) dataNascimento?: string;
  @ApiPropertyOptional({ enum: MODOS_DO_CAMPO }) @IsOptional() @IsIn([...MODOS_DO_CAMPO], MODO_INVALIDO) coren?: string;
  @ApiPropertyOptional({ enum: MODOS_DO_CAMPO }) @IsOptional() @IsIn([...MODOS_DO_CAMPO], MODO_INVALIDO) email?: string;
  @ApiPropertyOptional({ enum: MODOS_DO_CAMPO }) @IsOptional() @IsIn([...MODOS_DO_CAMPO], MODO_INVALIDO) localTrabalho?: string;
  @ApiPropertyOptional({ enum: MODOS_DO_CAMPO }) @IsOptional() @IsIn([...MODOS_DO_CAMPO], MODO_INVALIDO) cidade?: string;
}

export class PerguntaDto {
  @ApiProperty({ example: 'p_pet', description: 'Estável: a resposta casa com a pergunta mesmo que o texto mude.' })
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,40}$/, { message: 'Há uma pergunta do formulário sem identificação — recarregue a página.' })
  id: string;

  @ApiProperty({ enum: TIPOS_DE_PERGUNTA })
  @IsIn([...TIPOS_DE_PERGUNTA], { message: 'Cada pergunta é de texto, sim ou não, escolha ou número.' })
  tipo: string;

  @ApiProperty({ example: 'Vai levar animal de estimação?' })
  @IsString() @MaxLength(120, { message: 'O texto de cada pergunta: no máximo 120 letras.' })
  rotulo: string;

  @ApiPropertyOptional({ example: 'Só cães de pequeno porte.' })
  @IsOptional() @IsString() @MaxLength(200, { message: 'A explicação de cada pergunta: no máximo 200 letras.' })
  ajuda?: string | null;

  @ApiPropertyOptional() @IsOptional() @IsBoolean()
  obrigatoria?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['P', 'M', 'G'] })
  @IsOptional() @IsArray()
  @ArrayMaxSize(MAX_OPCOES, { message: `No máximo ${MAX_OPCOES} opções por pergunta.` })
  @IsString({ each: true })
  @MaxLength(60, { each: true, message: 'Cada opção: no máximo 60 letras.' })
  opcoes?: string[];
}

export class FormularioDto {
  @ApiPropertyOptional({ type: CamposDoFormularioDto })
  @IsOptional() @ValidateNested() @Type(() => CamposDoFormularioDto)
  campos?: CamposDoFormularioDto;

  @ApiPropertyOptional({ type: [PerguntaDto] })
  @IsOptional() @IsArray()
  @ArrayMaxSize(MAX_PERGUNTAS, { message: `No máximo ${MAX_PERGUNTAS} perguntas no formulário.` })
  @ValidateNested({ each: true }) @Type(() => PerguntaDto)
  perguntas?: PerguntaDto[];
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

  /**
   * "Bom saber antes de ir" — um por linha. AUSENTE fica como está (a tela de
   * antes não manda); null ou vazio apaga.
   */
  @ApiPropertyOptional({ example: 'Leve roupa de cama e toalha\nNão é permitido animal de estimação' })
  @IsOptional() @IsString() @MaxLength(1500, { message: 'O "Bom saber antes de ir": no máximo 1.500 letras.' })
  avisos?: string | null;

  /** O formulário da reserva. AUSENTE fica como está; null volta ao padrão. */
  @ApiPropertyOptional({ type: FormularioDto })
  @IsOptional() @ValidateNested() @Type(() => FormularioDto)
  formulario?: FormularioDto | null;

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

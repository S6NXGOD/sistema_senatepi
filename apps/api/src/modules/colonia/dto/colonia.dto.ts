import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDataNascimento, IsDataPassada } from '../../../common/validators/data.validators';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { FormacaoColonia, StatusTemporada } from '@prisma/client';
import { IsCorenParaFormacao } from '../../../common/validators/coren.validator';

export class StatusTemporadaDto {
  @ApiProperty({ enum: StatusTemporada })
  @IsEnum(StatusTemporada)
  status: StatusTemporada;
}

/**
 * Dados de checkout comuns à reserva direta, à fila de sorteio e à alocação manual.
 *
 * Desde 24/12/2026 a TEMPORADA diz o que o formulário pede (`formulario`): a
 * data de nascimento, o COREN, o e-mail, o local de trabalho e a cidade podem
 * ser opcionais ou nem perguntados. Por isso são opcionais AQUI — e a
 * obrigação mora em `faltaNoCheckout`, que no formulário padrão continua
 * exigindo os mesmos de sempre. Nome, CPF, telefone e formação ficam fixos.
 */
export class CheckoutDto {
  @ApiProperty() @IsString() @MinLength(3) nomeCompleto: string;
  @ApiProperty() @IsString() cpf: string;
  @ApiProperty() @IsString() telefone: string;
  // COREN, quando vem, no formato correspondente à formação (ex.: 123456-ENF).
  @ApiPropertyOptional({ example: '123456-ENF', description: 'COREN no formato <número (1–6 díg.)>-<ENF|TE|AE>, conforme a formação.' })
  @IsOptional()
  @IsCorenParaFormacao()
  coren?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiProperty({ enum: FormacaoColonia }) @IsEnum(FormacaoColonia) formacao: FormacaoColonia;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) localTrabalho1?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) localTrabalho2?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) cidade?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) estado?: string;

  @ApiPropertyOptional({
    description: 'Respostas às perguntas da temporada: { [id da pergunta]: texto | sim/não | opção | número }.',
    example: { p_pessoas: 4, p_pet: false },
  })
  @IsOptional() @IsObject()
  respostas?: Record<string, unknown>;

  // LGPD (Lei 13.709/2018) — consentimentos obrigatórios
  @ApiProperty({ description: 'Aceite do Termo de No-Show (obrigatório)' })
  @IsBoolean() aceiteTermoNoShow: boolean;
  @ApiProperty({ description: 'Consentimento de tratamento de dados (LGPD) (obrigatório)' })
  @IsBoolean() consentimentoLgpd: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() termoVersao?: string;
}

export class CreateReservaDiretaDto extends CheckoutDto {
  // Data de nascimento (ISO AAAA-MM-DD): obrigatória no formulário padrão — quem decide é `faltaNoCheckout`.
  @ApiPropertyOptional({ example: '1990-05-20', description: 'Data de nascimento (ISO 8601).' })
  @IsOptional() @IsDataNascimento() dataNascimento?: string;
  @ApiProperty({ description: 'Slug (link público) da campanha — deve estar ATIVA.' })
  @IsString() @IsNotEmpty() slug: string;
  @ApiProperty() @IsString() loteId: string;
  @ApiProperty() @IsString() quartoId: string;
  /**
   * A pessoa está na fila de um sorteio e, avisada, quer a vaga direta assim
   * mesmo (sai da fila). Só vai na segunda tentativa, depois do 409
   * EM_FILA_DE_SORTEIO — o servidor anterior nunca o recebe (24/12/2026).
   */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() sairDasFilas?: boolean;
}

export class EntrarSorteioDto extends CheckoutDto {
  // Data de nascimento (ISO AAAA-MM-DD): obrigatória no formulário padrão — quem decide é `faltaNoCheckout`.
  @ApiPropertyOptional({ example: '1990-05-20', description: 'Data de nascimento (ISO 8601).' })
  @IsOptional() @IsDataNascimento() dataNascimento?: string;
  @ApiProperty({ description: 'Slug (link público) da campanha — deve estar ATIVA.' })
  @IsString() @IsNotEmpty() slug: string;
  @ApiProperty() @IsString() loteId: string;
}

export class AlocacaoManualDto extends CheckoutDto {
  // Ato administrativo: a data de nascimento é opcional na alocação manual.
  @ApiPropertyOptional({ example: '1990-05-20', description: 'Data de nascimento (ISO 8601).' })
  @IsOptional() @IsDataNascimento() dataNascimento?: string;
  @ApiProperty() @IsString() loteId: string;
  @ApiPropertyOptional({ description: 'Acomodação a alocar (padrão: a primeira vaga de sorteio livre do período).' })
  @IsOptional() @IsString() quartoId?: string;
}

const PARA_QUEM = { message: 'Para quem ou por quê: no máximo 120 letras.' };

export class CancelarReservaDto {
  @ApiPropertyOptional() @IsOptional() @IsString() motivo?: string;
  /**
   * A vaga que abre fica guardada para a diretoria em vez de voltar ao link ou
   * ao próximo suplente (26/12/2026). A tela só o manda quando marcado.
   */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() guardar?: boolean;
  @ApiPropertyOptional({ description: 'Com `guardar`: para quem ou por quê (só o painel mostra).' })
  @IsOptional() @IsString() @MaxLength(120, PARA_QUEM) motivoGuardado?: string;
}

/**
 * O QUARTO RESERVA DA DIRETORIA (26/12/2026). Os ids são dos quartos DE CADA
 * LOTE: guardar o Quarto 6 em quatro lotes são quatro ids.
 */
export class GuardarQuartosDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty({ message: 'Escolha ao menos um quarto para guardar.' })
  @ArrayMaxSize(100, { message: 'No máximo 100 quartos por vez.' })
  @IsString({ each: true })
  quartoIds: string[];

  @ApiPropertyOptional({ example: 'Diretor de eventos', description: 'Para quem ou por quê — só o painel mostra.' })
  @IsOptional() @IsString() @MaxLength(120, PARA_QUEM)
  motivo?: string;
}

/**
 * Quem tem reserva não participa do sorteio (26/12/2026): a reserva e as
 * inscrições da MESMA pessoa. Uma pessoa pode estar no sorteio de vários lotes.
 */
export class RetirarDoSorteioDto {
  @ApiProperty() @IsString() reservaId: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty({ message: 'Diga de quais sorteios a pessoa sai.' })
  @ArrayMaxSize(100, { message: 'No máximo 100 inscrições por vez.' })
  @IsString({ each: true })
  inscricaoIds: string[];
}

export class SincronizarFiliadoDto {
  @ApiProperty({
    type: [String],
    description: 'Campos escolhidos para atualizar no cadastro (ex.: ["nomeCompleto","telefonePrincipal"]).',
  })
  @IsArray()
  @ArrayNotEmpty({ message: 'Selecione ao menos um campo para atualizar.' })
  @IsString({ each: true })
  campos: string[];

  @ApiPropertyOptional({ description: 'Filiado escolhido para atualizar (quando há vários com o mesmo nome).' })
  @IsOptional() @IsString() filiadoId?: string;
}

export class DataSorteioDto {
  @ApiPropertyOptional({
    description: 'Data/hora do sorteio público (ISO 8601). Envie null para limpar.',
    example: '2026-07-07T19:30:00-03:00',
  })
  @IsOptional()
  @ValidateIf((o) => o.dataSorteio != null)
  @IsDateString()
  dataSorteio?: string | null;
}

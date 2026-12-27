import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CHAVE_DA_IMAGEM, MAX_DESCRICAO, MAX_PERGUNTAS, MAX_TITULO } from '../formulario-regras';

/** Teto de respostas (e de vagas): o que protege o banco de um link que cai na mão errada. */
export const MAX_RESPOSTAS = 20_000;

/**
 * O FORMULÁRIO INTEIRO, a cada salvamento — o mesmo corpo para criar e para
 * salvar. O "um corpo, duas rotas" deste projeto já deixou um campo de fora do
 * POST por quinze dias; aqui a edição só ACRESCENTA a versão que ela leu.
 */
export class SalvarFormularioDto {
  @ApiProperty({ example: 'Festa — Confirmação de presença' })
  @IsString({ message: 'Dê um título ao formulário.' })
  @MaxLength(MAX_TITULO, { message: `O título tem no máximo ${MAX_TITULO} letras.` })
  titulo: string;

  @ApiPropertyOptional({ description: 'O fim do link público. Vazio = sai do título.', example: 'festa-de-janeiro' })
  @IsOptional() @IsString()
  @MaxLength(60, { message: 'O link tem no máximo 60 letras.' })
  slug?: string | null;

  @ApiPropertyOptional({ description: 'Texto livre: quebras de linha, emoji, *negrito*, _itálico_ e links.' })
  @IsOptional() @IsString()
  @MaxLength(MAX_DESCRICAO, { message: `A apresentação tem no máximo ${MAX_DESCRICAO} letras.` })
  descricao?: string | null;

  @ApiPropertyOptional({ example: '#1b7f0a', description: 'Vazia = a cor do sindicato.' })
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'A cor precisa ser uma das oferecidas, ou um código como #1B7F0A.' })
  cor?: string | null;

  @ApiPropertyOptional({ description: 'A chave que o envio da imagem devolveu.' })
  @IsOptional() @Matches(CHAVE_DA_IMAGEM, { message: 'A arte não chegou inteira. Envie a imagem de novo.' })
  arteKey?: string | null;

  @ApiPropertyOptional({ example: '2027-01-15T20:00:00-03:00' })
  @IsOptional() @IsISO8601({ strict: true }, { message: 'Confira a data e a hora de começo.' })
  inicio?: string | null;

  @ApiPropertyOptional({ example: '2027-01-16T02:00:00-03:00' })
  @IsOptional() @IsISO8601({ strict: true }, { message: 'Confira a data e a hora de término.' })
  fim?: string | null;

  @ApiPropertyOptional({ example: 'Clube dos Servidores' })
  @IsOptional() @IsString() @MaxLength(120, { message: 'O nome do lugar tem no máximo 120 letras.' })
  localNome?: string | null;

  @ApiPropertyOptional({ example: 'Av. São Sebastião, 1000 — Parnaíba/PI' })
  @IsOptional() @IsString() @MaxLength(200, { message: 'O endereço tem no máximo 200 letras.' })
  localEndereco?: string | null;

  @ApiPropertyOptional({ example: 'https://maps.app.goo.gl/…' })
  @IsOptional() @IsString() @MaxLength(500, { message: 'O link do mapa está grande demais. Use o "Compartilhar" do Google Maps.' })
  localMapaUrl?: string | null;

  /** Conferidas por `perguntasDoFormulario`, a mesma regra que a tela usa. */
  @ApiProperty({ type: [Object], description: 'As perguntas, na ordem (`Pergunta` em formulario-regras.ts).' })
  @IsArray()
  @ArrayMaxSize(MAX_PERGUNTAS, { message: `Um formulário tem no máximo ${MAX_PERGUNTAS} perguntas.` })
  perguntas: unknown[];

  @ApiPropertyOptional({ example: '2027-01-10T23:59:00-03:00' })
  @IsOptional() @IsISO8601({ strict: true }, { message: 'Confira o prazo para responder.' })
  encerraEm?: string | null;

  @ApiPropertyOptional({ description: 'Vagas, em PESSOAS: quem confirma e os acompanhantes.' })
  @IsOptional() @IsInt({ message: 'As vagas são um número de pessoas.' })
  @Min(1, { message: 'As vagas começam em 1. Sem limite, deixe em branco.' })
  @Max(MAX_RESPOSTAS, { message: `As vagas vão até ${MAX_RESPOSTAS}.` })
  limite?: number | null;

  @ApiPropertyOptional({ description: 'O que a pessoa lê depois de enviar.' })
  @IsOptional() @IsString() @MaxLength(1000, { message: 'A mensagem depois do envio tem no máximo 1000 letras.' })
  mensagemFinal?: string | null;
}

export class AtualizarFormularioDto extends SalvarFormularioDto {
  @ApiPropertyOptional({ description: 'O `updatedAt` que a tela leu: se alguém salvou depois, a gravação é recusada.' })
  @IsOptional() @IsISO8601()
  versao?: string;
}

export class StatusFormularioDto {
  @ApiProperty({ enum: ['ABERTO', 'ENCERRADO'] })
  @IsIn(['ABERTO', 'ENCERRADO'], { message: 'O formulário é aberto ou encerrado.' })
  status: 'ABERTO' | 'ENCERRADO';
}

export class DescartarRespostaDto {
  @ApiPropertyOptional({ example: 'Era um teste' })
  @IsOptional() @IsString() @MaxLength(200, { message: 'O motivo tem no máximo 200 letras.' })
  motivo?: string;
}

export class ExcluirFormularioQueryDto {
  @ApiProperty({ description: 'Quantas respostas a pessoa viu que seriam apagadas.' })
  @Type(() => Number) @IsInt() @Min(0)
  respostas: number;
}

/** O que a página pública envia. */
export class ResponderFormularioDto {
  @ApiProperty({ description: 'Gerado na página: o mesmo envio não entra duas vezes.' })
  @IsUUID(undefined, { message: 'Não reconhecemos este envio. Atualize a página e toque em Enviar de novo.' })
  envioId: string;

  @ApiProperty({ type: Object, description: 'Por id de pergunta: texto, id da opção ou lista.' })
  @IsObject({ message: 'As respostas não chegaram inteiras. Atualize a página e toque em Enviar de novo.' })
  respostas: Record<string, unknown>;
}

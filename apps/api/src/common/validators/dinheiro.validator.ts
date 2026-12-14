import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNumber, IsPositive } from 'class-validator';

/**
 * DINHEIRO QUE CHEGA DO NAVEGADOR — 14/12/2026.
 *
 * "Está dando esse erro quando vamos emitir boleto." A tela fazia 12 × R$ 35,90
 * em ponto flutuante e mandava 430.79999999999995; `maxDecimalPlaces: 2`
 * recusava, e a secretária lia "é um problema nosso". Medido: 31% dos valores de
 * R$ 1 a R$ 200, em 12 parcelas, caíam nisso — os outros passavam, e por isso
 * parecia intermitente.
 *
 * O ruído do binário não é erro de ninguém: some aqui. Uma terceira casa DE
 * VERDADE (49,999) continua recusada — arredondar mudaria o valor da cobrança
 * sem avisar quem digitou.
 */
export function semRuidoDeCentavos(v: unknown): unknown {
  if (typeof v !== 'number' || !Number.isFinite(v)) return v;
  const emCentavos = Math.round(v * 100) / 100;
  return Math.abs(v - emCentavos) < 1e-6 ? emCentavos : v;
}

/** Valor em reais: maior que zero, até os centavos, com frase que a pessoa entende. */
export function ValorEmReais() {
  return applyDecorators(
    Transform(({ value }) => semRuidoDeCentavos(value)),
    IsNumber({ maxDecimalPlaces: 2 }, { message: 'Valor inválido — use no máximo 2 casas decimais.' }),
    IsPositive({ message: 'O valor precisa ser maior que zero.' }),
  );
}

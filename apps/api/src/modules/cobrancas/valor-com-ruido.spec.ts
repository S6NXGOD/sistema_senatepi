import { ValidationPipe } from '@nestjs/common';
import { erroDeValidacao, MENSAGEM_DE_DEFEITO } from '../../common/erro-de-validacao';
import { semRuidoDeCentavos } from '../../common/validators/dinheiro.validator';
import { BaixarParcelaDto, GravarCobrancaDto, SimularCobrancaDto } from './dto/cobrancas.dto';

/**
 * "ESTÁ DANDO ESSE ERRO QUANDO VAMOS EMITIR BOLETO" — 14/12/2026.
 *
 * O mesmo ValidationPipe do `main.ts`, com a mesma fábrica de erro: o que passa
 * aqui passa na produção. Ver `dinheiro.validator.ts`.
 */
const pipe = new ValidationPipe({
  whitelist: true, transform: true, forbidNonWhitelisted: true, exceptionFactory: erroDeValidacao,
});
const passar = (metatype: any, corpo: unknown) => pipe.transform(corpo, { type: 'body', metatype });
const recusa = async (metatype: any, corpo: unknown): Promise<string[]> => {
  try { await passar(metatype, corpo); return []; } catch (e: any) { return e.getResponse().message; }
};
const simulacao = (valorTotal: unknown, quantidadeParcelas: unknown = 12) => ({
  valorTotal, quantidadeParcelas, tipo: 'MENSALIDADE',
  dataCompetenciaInicial: '2026-12-01', dataVencimentoInicial: '2026-12-10',
});
const parcela = (valor: unknown) => ({ numero: 1, dataCompetencia: '2026-12-01', dataVencimento: '2026-12-10', valor });

describe('o ruído do ponto flutuante não recusa cobrança', () => {
  it.each([[35.9, 430.8], [39.9, 478.8], [55.55, 666.6]])('12 × %p vira %p', async (valor, total) => {
    const dto = await passar(SimularCobrancaDto, simulacao(valor * 12));
    expect(dto.valorTotal).toBe(total);
  });

  it('nas parcelas gravadas e na baixa também', async () => {
    const ruim = 35.9 * 12;
    const g = await passar(GravarCobrancaDto, { filiadoId: 'f1', parcelas: [parcela(ruim)] });
    expect(g.parcelas[0].valor).toBe(430.8);
    const b = await passar(BaixarParcelaDto, { valorPago: ruim, contaBancariaId: 'c1' });
    expect(b.valorPago).toBe(430.8);
  });

  it('todo valor de R$ 1 a R$ 200, de 1 a 24 parcelas, fica em centavos exatos', () => {
    const errados: string[] = [];
    for (let c = 100; c <= 20000; c++) {
      for (let q = 1; q <= 24; q++) {
        if (semRuidoDeCentavos((c / 100) * q) !== (c * q) / 100) errados.push(`${c}x${q}`);
      }
    }
    expect(errados).toEqual([]);
  });
});

describe('o que a pessoa digitou errado é dito a ela', () => {
  /** Arredondar 49,999 mudaria a cobrança calado. */
  it('uma terceira casa de verdade continua recusada, com a frase dela', async () => {
    expect(await recusa(SimularCobrancaDto, simulacao(49.999))).toEqual(['Valor inválido — use no máximo 2 casas decimais.']);
    expect(await recusa(GravarCobrancaDto, { filiadoId: 'f1', parcelas: [parcela(49.999)] }))
      .toEqual(['Valor inválido — use no máximo 2 casas decimais.']);
  });

  it('parcela quebrada, zero e valor zero não viram "problema nosso"', async () => {
    for (const corpo of [simulacao(100, 2.5), simulacao(100, 0), simulacao(0), simulacao(-5), simulacao('abc')]) {
      const m = await recusa(SimularCobrancaDto, corpo);
      expect(m.length).toBeGreaterThan(0);
      expect(m).not.toContain(MENSAGEM_DE_DEFEITO);
    }
  });
});

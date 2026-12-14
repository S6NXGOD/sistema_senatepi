import { erroDoValorEmReais, linkWhatsApp, mensagemCobranca, totalDaCobranca } from './cobrancas';

/**
 * O BOTÃO DE COBRANÇA PELO WHATSAPP delega à regra única de `lib/whatsapp.ts`.
 *
 * A montagem antiga aceitava qualquer número de 10 dígitos e tratava o "55" do
 * começo como DDI. Estes casos são os que ela errava.
 */
describe('linkWhatsApp da cobrança', () => {
  it('celular com máscara vira o link com a mensagem', () => {
    expect(linkWhatsApp('(86) 99999-8888', 'Olá')).toBe('https://wa.me/5586999998888?text=Ol%C3%A1');
  });

  it('fixo não gera link (antes abria conversa com quem não tem WhatsApp)', () => {
    expect(linkWhatsApp('(86) 3222-1111', 'Olá')).toBeNull();
  });

  it('DDD 55 sem DDI não perde o 55 do país (antes abria a conversa errada)', () => {
    expect(linkWhatsApp('(55) 99999-8888', 'Olá')).toBe('https://wa.me/5555999998888?text=Ol%C3%A1');
  });

  it('usa o secundário quando o principal não é celular', () => {
    expect(linkWhatsApp('(86) 3222-1111', 'Olá', '86999998888')).toBe('https://wa.me/5586999998888?text=Ol%C3%A1');
  });

  it('sem telefone nenhum: null', () => {
    expect(linkWhatsApp(null, 'Olá')).toBeNull();
    expect(linkWhatsApp(undefined, 'Olá', null)).toBeNull();
  });
});

describe('mensagemCobranca', () => {
  it('sem emoji', () => {
    const m = mensagemCobranca({ nome: 'Maria Silva', vencimento: '2026-09-20', valor: 50, copiaECola: 'PIX123' });
    expect(m).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(m).toContain('20/09/2026');
    expect(m).toContain('PIX123');
  });
});

/**
 * "ESTÁ DANDO ESSE ERRO QUANDO VAMOS EMITIR BOLETO" — 14/12/2026.
 *
 * 12 × 35,90 em ponto flutuante dá 430.79999999999995, e a API recusa mais de
 * duas casas. Acontecia com 31% dos valores em 12 parcelas; os outros passavam.
 */
describe('o total da cobrança', () => {
  it('os valores que falhavam saem em centavos exatos', () => {
    expect(totalDaCobranca(35.9, 12, 'PARCELA')).toBe(430.8);
    expect(totalDaCobranca(39.9, 12, 'PARCELA')).toBe(478.8);
    expect(totalDaCobranca(600, 12, 'TOTAL')).toBe(600);
  });

  it('nenhum valor de R$ 1 a R$ 200, de 1 a 24 parcelas, passa de duas casas', () => {
    const errados: string[] = [];
    for (let c = 100; c <= 20000; c++) {
      for (let q = 1; q <= 24; q++) {
        const casas = String(totalDaCobranca(c / 100, q, 'PARCELA')).split('.')[1]?.length ?? 0;
        if (casas > 2) errados.push(`${c}x${q}`);
      }
    }
    expect(errados).toEqual([]);
  });
});

describe('o valor digitado', () => {
  it('reais e centavos passam', () => {
    for (const v of ['50', '35.9', '35.90', '0.01', '1234.56']) expect(erroDoValorEmReais(v)).toBeNull();
  });

  it('todo valor com dois centavos passa, sem tropeçar no ponto flutuante', () => {
    const recusados: string[] = [];
    for (let c = 1; c <= 100000; c++) {
      const texto = (c / 100).toFixed(2);
      if (erroDoValorEmReais(texto)) recusados.push(texto);
    }
    expect(recusados).toEqual([]);
  });

  it('terceira casa é recusada com a razão, e não arredondada calada', () => {
    expect(erroDoValorEmReais('49.999')).toBe('Use no máximo 2 casas depois da vírgula no valor.');
  });

  it('vazio, zero e negativo pedem um valor', () => {
    for (const v of ['', '  ', '0', '-5', 'abc']) expect(erroDoValorEmReais(v)).toBe('Informe um valor válido.');
  });
});

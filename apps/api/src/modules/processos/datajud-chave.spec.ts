import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A CHAVE PÚBLICA DO DATAJUD — 11/12/2026.
 *
 * O CNJ trocou a chave pública da API. A anterior passou a responder 401
 * ("unable to authenticate"), e a nova, 200 — testadas lado a lado na mesma
 * consulta. Sem `DATAJUD_API_KEY` no ambiente vale o padrão do código, e um
 * padrão revogado deixa o robô dos andamentos parado em silêncio.
 */
const FONTE = readFileSync(join(__dirname, 'datajud.service.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('a chave padrão do DataJud', () => {
  it('é a chave em vigor, e a variável de ambiente continua vencendo', () => {
    expect(FONTE).toContain("'DATAJUD_API_KEY',\n      'TXpyMllLSUJIOW84aDU4bldtY2M6ZnQxaTN0WkxRcENaanQzWU9aRGw2dw==',");
  });

  it('a chave revogada pelo CNJ não volta', () => {
    expect(FONTE).not.toContain('cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw');
  });
});

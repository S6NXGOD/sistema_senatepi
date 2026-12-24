import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';

/**
 * A MIGRAÇÃO DO LOTE DE SORTEIO (24/12/2026) — "de segunda a sexta é direto,
 * no fim de semana é sorteio", e a mesma pessoa em mais de um sorteio.
 *
 * Sem Postgres no teste, o SQL não roda aqui. O que se prova sem ele:
 *   · os dois campos novos do client apontam para as colunas que a migração
 *     cria — `so_sorteio` com padrão `false` (o insert do contêiner antigo não
 *     a menciona e o lote nasce como sempre nasceu) e `motivo_saida` opcional;
 *   · a ÚNICA instrução que não é aditiva é o DROP do índice antigo da fila,
 *     e ela vem DEPOIS do índice novo — nunca há instante sem trava;
 *   · o índice novo é o "um por lote" (lote_id, cpf) dos INSCRITOS, e o da
 *     VAGA por pessoa nas reservas não é tocado;
 *   · nenhuma escrita de linha.
 *
 * O SQL é lido SEM os comentários: a migração explica em prosa o que faz.
 */
const PASTA = join(__dirname, 'migrations');
const NOVA = '20261224210000_colonia_lote_de_sorteio';

function sql(): string {
  return readFileSync(join(PASTA, NOVA, 'migration.sql'), 'utf8')
    .replace(/--.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const instrucoes = () => sql().split(';').map((x) => x.trim()).filter(Boolean);

function campo(modelo: string, nome: string) {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === modelo);
  if (!m) throw new Error(`${modelo} não existe no client gerado`);
  const f = m.fields.find((x) => x.name === nome);
  if (!f) throw new Error(`${modelo}.${nome} não existe no client gerado`);
  return { tabela: m.dbName, coluna: f.dbName ?? f.name, tipo: f.type, obrigatorio: f.isRequired, padrao: f.default };
}

describe('o campo do client aponta para a coluna que a migração cria', () => {
  it('ColoniaLote.soSorteio → colonia_lotes.so_sorteio, falso por padrão', () => {
    const c = campo('ColoniaLote', 'soSorteio');
    expect(c).toMatchObject({ tabela: 'colonia_lotes', coluna: 'so_sorteio', tipo: 'Boolean', padrao: false });
    // NOT NULL só com DEFAULT: as linhas de hoje recebem `false` (o lote de
    // sempre) e o insert do contêiner antigo, que não conhece a coluna, também.
    expect(sql()).toContain('ALTER TABLE "colonia_lotes" ADD COLUMN IF NOT EXISTS "so_sorteio" BOOLEAN NOT NULL DEFAULT false;');
  });

  it('ColoniaSorteioInscricao.motivoSaida → colonia_sorteio_inscricoes.motivo_saida, opcional', () => {
    const c = campo('ColoniaSorteioInscricao', 'motivoSaida');
    expect(c).toMatchObject({ tabela: 'colonia_sorteio_inscricoes', coluna: 'motivo_saida', tipo: 'String', obrigatorio: false });
    expect(sql()).toContain('ALTER TABLE "colonia_sorteio_inscricoes" ADD COLUMN IF NOT EXISTS "motivo_saida" TEXT;');
  });
});

describe('a trava da fila passa de "um por temporada" para "um por lote"', () => {
  it('cria o índice novo antes de tirar o antigo', () => {
    const lista = instrucoes();
    const novo = lista.findIndex((i) => i.includes('"ux_colonia_sorteio_cpf_lote"'));
    const antigo = lista.findIndex((i) => i.includes('"ux_colonia_sorteio_cpf_temporada"'));
    expect(novo).toBeGreaterThanOrEqual(0);
    expect(antigo).toBeGreaterThan(novo);
  });

  it('o índice novo é único, idempotente e só dos INSCRITOS, por (lote, cpf)', () => {
    expect(sql()).toContain(
      `CREATE UNIQUE INDEX IF NOT EXISTS "ux_colonia_sorteio_cpf_lote" ON "colonia_sorteio_inscricoes" ("lote_id", "cpf") WHERE "status" = 'INSCRITO';`,
    );
  });

  it('o único DROP é o do índice antigo da fila, com IF EXISTS', () => {
    const drops = instrucoes().filter((i) => /\bDROP\b/i.test(i));
    expect(drops).toEqual(['DROP INDEX IF EXISTS "ux_colonia_sorteio_cpf_temporada"']);
  });

  it('a trava de UMA VAGA por pessoa (reservas) não é tocada', () => {
    expect(sql()).not.toContain('ux_colonia_reserva_cpf_temporada');
    expect(sql()).not.toMatch(/"colonia_reservas"/);
  });
});

describe('o resto é aditivo', () => {
  it('nada de RENAME, ALTER COLUMN ou ALTER TABLE ... DROP', () => {
    expect(sql()).not.toMatch(/\b(RENAME|ALTER COLUMN|DROP COLUMN|DROP TABLE)\b/i);
  });

  it('nenhuma escrita de linha: os lotes de hoje continuam lotes de sempre', () => {
    expect(sql()).not.toMatch(/\b(UPDATE|INSERT|DELETE)\b/i);
  });

  it('são quatro instruções, nenhuma a mais', () => {
    expect(instrucoes()).toHaveLength(4);
  });

  it('vem depois da migração do formulário', () => {
    const todas = readdirSync(PASTA).filter((n) => /^\d{14}_/.test(n)).sort();
    expect(todas.indexOf(NOVA)).toBeGreaterThan(todas.indexOf('20261224180000_colonia_formulario'));
  });
});

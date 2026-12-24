import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';

/**
 * A MIGRAÇÃO DAS ACOMODAÇÕES (24/12/2026) — cada acomodação diz o que é.
 *
 * Sem Postgres no teste, o SQL não roda aqui. O que se prova sem ele:
 *   · os cinco campos do client apontam para as colunas que a migração cria,
 *     com o tipo certo e OPCIONAIS (o contêiner antigo segue inserindo
 *     acomodação sem conhecer nenhuma delas);
 *   · tudo aditivo e idempotente — nenhum DROP, RENAME, ALTER COLUMN nem
 *     NOT NULL, e nenhuma escrita de linha: julho de 2026 fica com as colunas
 *     vazias e a leitura é que sabe mostrá-lo como antes;
 *   · vem depois da migração da temporada configurável.
 *
 * O SQL é lido SEM os comentários: a migração explica em prosa o que não faz
 * ("SEM BACKFILL"), e uma negativa casaria com a explicação.
 */
const PASTA = join(__dirname, 'migrations');
const NOVA = '20261224120000_colonia_acomodacoes';

function sql(): string {
  return readFileSync(join(PASTA, NOVA, 'migration.sql'), 'utf8')
    .replace(/--.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function campo(nome: string) {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === 'ColoniaQuarto');
  if (!m) throw new Error('ColoniaQuarto não existe no client gerado');
  const f = m.fields.find((x) => x.name === nome);
  if (!f) throw new Error(`ColoniaQuarto.${nome} não existe no client gerado`);
  return { tabela: m.dbName, coluna: f.dbName ?? f.name, tipo: f.type, obrigatorio: f.isRequired, lista: f.isList };
}

const CAMPOS: Array<[string, string, string, string]> = [
  ['tipo', 'tipo', 'String', 'TEXT'],
  ['nome', 'nome', 'String', 'TEXT'],
  ['capacidade', 'capacidade', 'Int', 'INTEGER'],
  ['camas', 'camas', 'String', 'TEXT'],
];

describe('o campo do client aponta para a coluna que a migração cria', () => {
  it.each(CAMPOS)('ColoniaQuarto.%s → %s, opcional', (nome, coluna, tipo, sqlTipo) => {
    const c = campo(nome);
    expect(c.tabela).toBe('colonia_quartos');
    expect(c.coluna).toBe(coluna);
    expect(c.tipo).toBe(tipo);
    expect(c.obrigatorio).toBe(false);
    expect(sql()).toContain(`ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "${coluna}" ${sqlTipo};`);
  });

  it('ColoniaQuarto.comodidades → lista de texto com vazio por padrão (o insert antigo não a menciona)', () => {
    const c = campo('comodidades');
    expect(c.coluna).toBe('comodidades');
    expect(c.tipo).toBe('String');
    expect(c.lista).toBe(true);
    expect(sql()).toContain(
      'ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "comodidades" TEXT[] DEFAULT ARRAY[]::TEXT[];',
    );
  });
});

describe('aditiva e idempotente', () => {
  it('nada de DROP, RENAME, ALTER COLUMN ou NOT NULL', () => {
    expect(sql()).not.toMatch(/\b(DROP|RENAME|ALTER COLUMN|NOT NULL)\b/i);
  });

  it('nenhuma escrita de linha: julho de 2026 fica como está', () => {
    expect(sql()).not.toMatch(/\b(UPDATE|INSERT|DELETE)\b/i);
  });

  it('só toca a tabela das acomodações', () => {
    const tabelas = new Set([...sql().matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1]));
    expect([...tabelas]).toEqual(['colonia_quartos']);
  });

  it('vem depois da migração da temporada configurável', () => {
    const todas = readdirSync(PASTA).filter((n) => /^\d{14}_/.test(n)).sort();
    expect(todas.indexOf(NOVA)).toBeGreaterThan(todas.indexOf('20261223120000_colonia_temporada_configuravel'));
  });
});

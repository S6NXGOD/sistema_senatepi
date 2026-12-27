import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';

/**
 * A MIGRAÇÃO DOS FORMULÁRIOS (27/12/2026).
 *
 * Sem Postgres no teste, o SQL não roda aqui. O que se prova sem ele:
 *   · cada campo do client tem a sua coluna na tabela que a migração cria, com
 *     o mesmo tipo e a mesma obrigatoriedade — nem falta, nem sobra;
 *   · só se cria o que é novo, e dá para rodar duas vezes;
 *   · as travas que o serviço espera do banco (link único, envio único) existem.
 *
 * O SQL é lido SEM os comentários: a migração explica em prosa o que faz.
 */
const PASTA = join(__dirname, 'migrations');
const NOVA = '20261227120000_formularios';
const SQL = readFileSync(join(PASTA, NOVA, 'migration.sql'), 'utf8').replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim();

const TIPO_NO_BANCO: Record<string, string> = {
  String: 'TEXT', Int: 'INTEGER', Boolean: 'BOOLEAN', DateTime: 'TIMESTAMP(3)', Json: 'JSONB', StatusFormulario: '"StatusFormulario"',
};

function colunasDaTabela(tabela: string): Map<string, { tipo: string; obrigatoria: boolean; padrao: boolean }> {
  const corpo = new RegExp(`CREATE TABLE IF NOT EXISTS "${tabela}" \\((.*?), CONSTRAINT`).exec(SQL)?.[1];
  if (!corpo) throw new Error(`a migração não cria ${tabela}`);
  return new Map(
    corpo.split(/, (?=")/).map((linha) => {
      const m = /^"(\w+)" ("\w+"|\w+(?:\(\d\))?)(.*)$/.exec(linha.trim());
      if (!m) throw new Error(`coluna que não entendi: ${linha}`);
      return [m[1], { tipo: m[2], obrigatoria: m[3].includes('NOT NULL'), padrao: m[3].includes('DEFAULT') }];
    }),
  );
}

describe.each([
  ['Formulario', 'formularios'],
  ['FormularioResposta', 'formulario_respostas'],
])('%s ↔ %s', (modelo, tabela) => {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === modelo)!;
  const campos = m.fields.filter((f) => f.kind !== 'object');

  it('a tabela é a que o client procura', () => {
    expect(m.dbName).toBe(tabela);
  });

  it('cada campo tem a sua coluna — nenhuma falta e nenhuma sobra', () => {
    const colunas = colunasDaTabela(tabela);
    expect([...colunas.keys()].sort()).toEqual(campos.map((f) => f.dbName ?? f.name).sort());
  });

  it.each(campos.map((f) => [f.name, f] as const))('%s: mesmo tipo e mesma obrigatoriedade', (_nome, f) => {
    const c = colunasDaTabela(tabela).get(f.dbName ?? f.name)!;
    expect(c).toMatchObject({ tipo: TIPO_NO_BANCO[f.type], obrigatoria: f.isRequired });
  });
});

describe('só acrescenta, e pode rodar duas vezes', () => {
  it('nada que já existe é tocado', () => {
    expect(SQL).not.toMatch(/\b(DROP|RENAME|TRUNCATE|UPDATE "|INSERT|DELETE FROM|ALTER TYPE|ALTER COLUMN)\b/i);
    // O único ALTER é a chave estrangeira da tabela que nasce aqui.
    expect(SQL.match(/ALTER TABLE "(\w+)"/g)).toEqual(['ALTER TABLE "formulario_respostas"']);
  });

  it('tabela e índice com IF NOT EXISTS; tipo e chave estrangeira toleram o que já existe', () => {
    expect(SQL.match(/CREATE TABLE/g)).toHaveLength(SQL.match(/CREATE TABLE IF NOT EXISTS/g)!.length);
    expect(SQL.match(/CREATE (UNIQUE )?INDEX/g)).toHaveLength(SQL.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g)!.length);
    expect(SQL.match(/EXCEPTION WHEN duplicate_object THEN NULL/g)).toHaveLength(2);
  });

  it('é a última: vem depois da do quarto reserva', () => {
    const todas = readdirSync(PASTA).filter((n) => /^\d{14}_/.test(n)).sort();
    expect(todas.indexOf(NOVA)).toBeGreaterThan(todas.indexOf('20261226120000_colonia_quarto_guardado'));
  });
});

describe('as travas que o serviço espera do banco', () => {
  it('um link só no sistema, e um envio só por preenchimento', () => {
    expect(SQL).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "formularios_slug_key" ON "formularios" ("slug")');
    expect(SQL).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "formulario_respostas_formulario_id_envio_id_key" ON "formulario_respostas" ("formulario_id", "envio_id")',
    );
  });

  it('o que existe no tipo é o que o client conhece', () => {
    const noBanco = /CREATE TYPE "StatusFormulario" AS ENUM \(([^)]*)\)/.exec(SQL)![1].split(',').map((x) => x.trim().replace(/'/g, ''));
    expect(noBanco).toEqual(Prisma.dmmf.datamodel.enums.find((e) => e.name === 'StatusFormulario')!.values.map((v) => v.name));
  });
});

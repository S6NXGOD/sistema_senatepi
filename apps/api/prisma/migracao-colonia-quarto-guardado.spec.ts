import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';

/**
 * A MIGRAÇÃO DO QUARTO RESERVA (26/12/2026) — "1 quarto reserva, que ele não
 * entra no sorteio e nem fica disponível para reservar no lote".
 *
 * Sem Postgres no teste, o SQL não roda aqui. O que se prova sem ele:
 *   · os quatro campos novos do client apontam para as colunas que a migração
 *     cria — e só `guardado` é obrigatório, com padrão `false`: os quartos de
 *     hoje e o insert do contêiner anterior continuam oferecidos ao público;
 *   · tudo é aditivo e pode rodar duas vezes;
 *   · nenhuma linha é escrita: quem guarda um quarto é a diretoria, na tela —
 *     nunca a migração, com reservas de gente no ar.
 *
 * O SQL é lido SEM os comentários: a migração explica em prosa o que faz.
 */
const PASTA = join(__dirname, 'migrations');
const NOVA = '20261226120000_colonia_quarto_guardado';

function sql(): string {
  return readFileSync(join(PASTA, NOVA, 'migration.sql'), 'utf8')
    .replace(/--.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const instrucoes = () => sql().split(';').map((x) => x.trim()).filter(Boolean);

function campo(nome: string) {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === 'ColoniaQuarto');
  if (!m) throw new Error('ColoniaQuarto não existe no client gerado');
  const f = m.fields.find((x) => x.name === nome);
  if (!f) throw new Error(`ColoniaQuarto.${nome} não existe no client gerado`);
  return { tabela: m.dbName, coluna: f.dbName ?? f.name, tipo: f.type, obrigatorio: f.isRequired, padrao: f.default };
}

describe('os campos do client apontam para as colunas que a migração cria', () => {
  it('ColoniaQuarto.guardado → colonia_quartos.guardado, falso por padrão', () => {
    expect(campo('guardado')).toMatchObject({ tabela: 'colonia_quartos', coluna: 'guardado', tipo: 'Boolean', padrao: false });
    // NOT NULL só com DEFAULT: os quartos de hoje recebem `false` (oferecidos,
    // como sempre) e o insert do contêiner antigo, que não a menciona, também.
    expect(sql()).toContain('ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "guardado" BOOLEAN NOT NULL DEFAULT false;');
  });

  it.each([
    ['guardadoMotivo', 'guardado_motivo', 'String', 'TEXT'],
    ['guardadoEm', 'guardado_em', 'DateTime', 'TIMESTAMP(3)'],
    ['guardadoPor', 'guardado_por', 'String', 'TEXT'],
  ])('ColoniaQuarto.%s → %s, opcional', (nome, coluna, tipo, tipoSql) => {
    expect(campo(nome)).toMatchObject({ tabela: 'colonia_quartos', coluna, tipo, obrigatorio: false });
    expect(sql()).toContain(`ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "${coluna}" ${tipoSql};`);
  });
});

describe('só acrescenta', () => {
  it('são quatro ADD COLUMN IF NOT EXISTS, nenhuma instrução a mais', () => {
    expect(instrucoes()).toHaveLength(4);
    for (const i of instrucoes()) expect(i).toMatch(/^ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS /);
  });

  it('nenhuma escrita de linha: guardar um quarto é decisão da diretoria, na tela', () => {
    expect(sql()).not.toMatch(/\b(UPDATE|INSERT|DELETE|DROP|RENAME|ALTER COLUMN)\b/i);
  });

  it('vem depois da migração do lote de sorteio', () => {
    const todas = readdirSync(PASTA).filter((n) => /^\d{14}_/.test(n)).sort();
    expect(todas.indexOf(NOVA)).toBeGreaterThan(todas.indexOf('20261224210000_colonia_lote_de_sorteio'));
  });
});

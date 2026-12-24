import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';

/**
 * A MIGRAÇÃO DO FORMULÁRIO DA COLÔNIA (24/12/2026) — o formulário da reserva,
 * o "Bom saber antes de ir", o detalhe de cada acomodação e as respostas.
 *
 * Sem Postgres no teste, o SQL não roda aqui. O que se prova sem ele:
 *   · cada campo novo do client aponta para a coluna que a migração cria, com
 *     o tipo certo e OPCIONAL (o contêiner antigo segue inserindo reserva,
 *     inscrição e acomodação sem conhecer nenhuma delas);
 *   · tudo aditivo e idempotente — nenhum DROP, RENAME, ALTER COLUMN nem
 *     NOT NULL, e nenhuma escrita de linha (formulário vazio = o de sempre);
 *   · vem depois da migração das acomodações.
 *
 * O SQL é lido SEM os comentários: a migração explica em prosa o que não faz.
 */
const PASTA = join(__dirname, 'migrations');
const NOVA = '20261224180000_colonia_formulario';

function sql(): string {
  return readFileSync(join(PASTA, NOVA, 'migration.sql'), 'utf8')
    .replace(/--.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function campo(modelo: string, nome: string) {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === modelo);
  if (!m) throw new Error(`${modelo} não existe no client gerado`);
  const f = m.fields.find((x) => x.name === nome);
  if (!f) throw new Error(`${modelo}.${nome} não existe no client gerado`);
  return { tabela: m.dbName, coluna: f.dbName ?? f.name, tipo: f.type, obrigatorio: f.isRequired };
}

const CAMPOS: Array<[string, string, string, string, string, string]> = [
  ['ColoniaTemporada', 'formulario', 'colonia_temporadas', 'formulario', 'Json', 'JSONB'],
  ['ColoniaTemporada', 'avisos', 'colonia_temporadas', 'avisos', 'String', 'TEXT'],
  ['ColoniaQuarto', 'detalhe', 'colonia_quartos', 'detalhe', 'String', 'TEXT'],
  ['ColoniaReserva', 'respostas', 'colonia_reservas', 'respostas', 'Json', 'JSONB'],
  ['ColoniaSorteioInscricao', 'respostas', 'colonia_sorteio_inscricoes', 'respostas', 'Json', 'JSONB'],
];

describe('o campo do client aponta para a coluna que a migração cria', () => {
  it.each(CAMPOS)('%s.%s → %s.%s, opcional', (modelo, nome, tabela, coluna, tipo, sqlTipo) => {
    const c = campo(modelo, nome);
    expect(c.tabela).toBe(tabela);
    expect(c.coluna).toBe(coluna);
    expect(c.tipo).toBe(tipo);
    expect(c.obrigatorio).toBe(false);
    expect(sql()).toContain(`ALTER TABLE "${tabela}" ADD COLUMN IF NOT EXISTS "${coluna}" ${sqlTipo};`);
  });
});

describe('aditiva e idempotente', () => {
  it('nada de DROP, RENAME, ALTER COLUMN ou NOT NULL', () => {
    expect(sql()).not.toMatch(/\b(DROP|RENAME|ALTER COLUMN|NOT NULL)\b/i);
  });

  it('nenhuma escrita de linha: o formulário vazio é o de sempre', () => {
    expect(sql()).not.toMatch(/\b(UPDATE|INSERT|DELETE)\b/i);
  });

  it('toda instrução é um ADD COLUMN IF NOT EXISTS', () => {
    const instrucoes = sql().split(';').map((x) => x.trim()).filter(Boolean);
    expect(instrucoes).toHaveLength(CAMPOS.length);
    for (const i of instrucoes) expect(i).toMatch(/^ALTER TABLE "\w+" ADD COLUMN IF NOT EXISTS "\w+" (TEXT|JSONB)$/);
  });

  it('vem depois da migração das acomodações', () => {
    const todas = readdirSync(PASTA).filter((n) => /^\d{14}_/.test(n)).sort();
    expect(todas.indexOf(NOVA)).toBeGreaterThan(todas.indexOf('20261224120000_colonia_acomodacoes'));
  });
});

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';

/**
 * A MIGRAÇÃO DA COLÔNIA CONFIGURÁVEL (23/12/2026).
 *
 * Sem Postgres no teste, o SQL não roda aqui. O que se prova sem ele:
 *   · os sete campos do client apontam para as colunas que a migração cria,
 *     todas texto e OPCIONAIS (o contêiner antigo segue inserindo);
 *   · tudo aditivo e idempotente — nenhum DROP, RENAME, ALTER COLUMN nem
 *     NOT NULL;
 *   · a única escrita de linha é a de julho de 2026: pelo id que o seed criou
 *     e só quando os campos ainda estão vazios (rodar de novo não reescreve);
 *   · vem depois da última migração que já está na produção.
 *
 * O SQL é lido SEM os comentários: a migração explica em prosa o que faz e
 * o que não faz, e uma negativa casaria com a explicação.
 */
const PASTA = join(__dirname, 'migrations');
const NOVA = '20261223120000_colonia_temporada_configuravel';

function sql(): string {
  return readFileSync(join(PASTA, NOVA, 'migration.sql'), 'utf8')
    .replace(/--.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function campo(nome: string) {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === 'ColoniaTemporada');
  if (!m) throw new Error('ColoniaTemporada não existe no client gerado');
  const f = m.fields.find((x) => x.name === nome);
  if (!f) throw new Error(`ColoniaTemporada.${nome} não existe no client gerado`);
  return { tabela: m.dbName, coluna: f.dbName ?? f.name, tipo: f.type, obrigatorio: f.isRequired };
}

const CAMPOS: Array<[string, string]> = [
  ['localNome', 'local_nome'],
  ['localCidade', 'local_cidade'],
  ['localDestaques', 'local_destaques'],
  ['localMapaUrl', 'local_mapa_url'],
  ['localFoto', 'local_foto'],
  ['unidadeNome', 'unidade_nome'],
  ['estruturaUnidade', 'estrutura_unidade'],
];

describe('o campo do client aponta para a coluna que a migração cria', () => {
  it.each(CAMPOS)('ColoniaTemporada.%s → %s, texto opcional', (nome, coluna) => {
    const c = campo(nome);
    expect(c.tabela).toBe('colonia_temporadas');
    expect(c.coluna).toBe(coluna);
    expect(c.tipo).toBe('String');
    expect(c.obrigatorio).toBe(false);
    expect(sql()).toContain(`ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "${coluna}" TEXT;`);
  });
});

describe('aditiva e idempotente', () => {
  it('nada de DROP, RENAME, ALTER COLUMN ou NOT NULL', () => {
    expect(sql()).not.toMatch(/\b(DROP|RENAME|ALTER COLUMN|NOT NULL)\b/i);
  });

  it('a única escrita é a de julho de 2026, só por cima de campos vazios', () => {
    const codigo = sql();
    const escritas = codigo.match(/\b(UPDATE|INSERT|DELETE)\b/gi) ?? [];
    expect(escritas).toEqual(['UPDATE']);
    expect(codigo).toContain(`WHERE "id" = 'colonia-julho-2026'`);
    for (const [, coluna] of CAMPOS.filter(([n]) => n !== 'localNome'))
      expect(codigo).toContain(`AND "${coluna}" IS NULL`);
    // A foto de julho é o arquivo estático que a página já usava.
    expect(codigo).toContain(`"local_foto" = '/lc.png'`);
  });

  it('vem depois da última migração que já está na produção', () => {
    const todas = readdirSync(PASTA).filter((n) => /^\d{14}_/.test(n)).sort();
    expect(todas.indexOf(NOVA)).toBeGreaterThan(todas.indexOf('20261128120000_modalidade_do_atendimento'));
  });
});

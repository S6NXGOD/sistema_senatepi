import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../../../tailwind.config';

/**
 * A LINHA DO LOTE DEITA PELA LISTA, NÃO PELA TELA (24/12/2026).
 *
 * Com `sm:` (tela ≥ 640 px) a linha deitada — ~724 px de largura mínima —
 * vazava do cartão: 83 px em 1366 px com a prévia ao lado, 257 px no tablet
 * com a barra lateral. Achado na produção, com julho cheio de "tem reserva";
 * na cópia local, sem reserva e sem prévia, não aparecia. Agora a linha
 * pergunta à LISTA: `lote-largo:` = `@container lotes (min-width: 46rem)`.
 */
const FONTE = readFileSync(join(__dirname, 'quando-temporada.tsx'), 'utf8').replace(/\r\n/g, '\n');

/** Só o código: comentário não é comportamento (e este arquivo explica o `sm:` antigo). */
const semComentarios = (fonte: string) =>
  fonte
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

async function cssDe(classes: string): Promise<string> {
  const r = await postcss([
    tailwind({ ...config, content: [{ raw: `<div class="${classes}"></div>`, extension: 'html' }] }),
  ]).process('@tailwind utilities;', { from: undefined });
  return r.css;
}

describe('a linha do lote deita pela largura da lista, não da tela', () => {
  it('`lote-largo:` vira consulta ao contêiner `lotes` (46rem), não à tela', async () => {
    const css = await cssDe('lote-largo:flex');
    expect(css).toMatch(/@container lotes \(min-width: 46rem\)\s*\{\s*\.lote-largo\\:flex\s*\{\s*display: flex/);
    expect(css).not.toMatch(/@media/);
  });

  it('a lista dos lotes declara o contêiner com o MESMO nome', () => {
    const codigo = semComentarios(FONTE);
    expect(codigo).toMatch(/<ol className="[^"]*\[container-name:lotes\][^"]*\[container-type:inline-size\]/);
  });

  it('deitar ou empilhar não depende mais da tela (`sm:`) na linha do lote', () => {
    const codigo = semComentarios(FONTE);
    const linha = codigo.slice(codigo.indexOf('function LinhaDoLote'), codigo.indexOf('function Momento'));
    expect(linha.length).toBeGreaterThan(500);
    expect(linha).toContain('lote-largo:flex');
    expect(linha).not.toMatch(/\bsm:/);
  });

  it('o dia ganha largura fixa só na linha deitada', () => {
    const codigo = semComentarios(FONTE);
    expect(codigo).toContain('min-w-0 flex-1 lote-largo:w-[8.5rem] lote-largo:flex-none');
    expect(codigo).not.toContain('sm:w-[8.5rem]');
  });
});

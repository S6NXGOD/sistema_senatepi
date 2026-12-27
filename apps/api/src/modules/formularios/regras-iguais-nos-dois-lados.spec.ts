import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A REGRA QUE O SERVIDOR COBRA É A QUE A TELA MOSTRA (27/12/2026).
 *
 * O web confere antes de enviar e desenha a prévia com este mesmo arquivo. Se
 * um lado mudar sozinho, a pessoa preenche tudo certo na tela e o servidor
 * recusa — ou a condição "só aparece se" esconde num lado o que o outro cobra.
 */
it('formulario-regras.ts é o mesmo arquivo na API e no web', () => {
  const ler = (p: string) => readFileSync(join(__dirname, '../../../../..', p), 'utf8').replace(/\r/g, '');
  const api = ler('apps/api/src/modules/formularios/formulario-regras.ts');
  const web = ler('apps/web/src/lib/formulario-regras.ts');
  expect(web).toBe(api);
  // Sem `import`: cada app tem os seus caminhos, e o arquivo não seria mais o mesmo.
  expect(api).not.toMatch(/^\s*import\s/m);
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * O CONTATO DO FILIADO NA GAVETA DA ATIVIDADE — 30/11/2026.
 *
 * "A ideia é chegar bem mastigada ao advogado." A gaveta lia só o telefone
 * PRINCIPAL: quem tem o celular no secundário (a importação gravou centenas de
 * ativos assim) aparecia "sem telefone", e o botão do WhatsApp dava erro —
 * justo na consulta a distância, que depende dele. O detalhe passa a mandar os
 * dois; quem escolhe o celular é `contatoParaQuemAtende`, no web.
 */
describe('o detalhe da atividade manda os dois telefones do filiado', () => {
  it('principal e secundário no select do detalhe', () => {
    const servico = readFileSync(join(__dirname, 'agenda.service.ts'), 'utf8').replace(/\r\n/g, '\n');
    const i = servico.indexOf('// Detalhe expõe mais do filiado (contato)');
    expect(i).toBeGreaterThan(0);
    const trecho = servico.slice(i, servico.indexOf('responsavel:', i));
    expect(trecho).toContain('telefonePrincipal: true, telefoneSecundario: true');
  });
});

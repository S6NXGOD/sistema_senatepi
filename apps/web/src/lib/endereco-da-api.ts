/**
 * O endereço da API — num arquivo só seu para o SERVIDOR do Next também poder
 * lê-lo (o cartão do link da colônia) sem carregar o axios e a sessão do
 * navegador que moram em `api.ts`.
 *
 * `portal-empresa.ts`, `portal-filiado.ts` e `recadastro.ts` ainda repetem a
 * mesma expressão; quem mexer neles pode passar a importar daqui.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3333/api';

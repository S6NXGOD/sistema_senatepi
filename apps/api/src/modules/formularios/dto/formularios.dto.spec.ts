import { ValidationPipe } from '@nestjs/common';
import { erroDeValidacao } from '../../../common/erro-de-validacao';
import { ResponderFormularioDto } from './formularios.dto';

/**
 * O QUE A PESSOA DO LINK LÊ QUANDO O ENVIO É RECUSADO (27/12/2026).
 *
 * A página mostra a mensagem da API como ela vem. Sem texto próprio, a do
 * `class-validator` é em inglês e fala do campo ("envioId must be a UUID") — e
 * esta escapa do filtro de `erroDeValidacao`. Quem está confirmando presença
 * numa festa não tem o que fazer com isso.
 */
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: erroDeValidacao });
const recusa = async (corpo: object) => {
  try {
    await pipe.transform(corpo, { type: 'body', metatype: ResponderFormularioDto });
    return null;
  } catch (e) {
    return (e as { getResponse: () => { message: string[] } }).getResponse().message;
  }
};
const ENVIO = '11111111-1111-4111-8111-111111111111';

describe('o envio pelo link', () => {
  it('o corpo certo passa', async () => {
    expect(await recusa({ envioId: ENVIO, respostas: { nome: 'Ana' } })).toBeNull();
  });

  it.each([
    ['sem identificador', { envioId: '', respostas: {} }],
    ['identificador que não é um', { envioId: 'abc', respostas: {} }],
    ['sem respostas', { envioId: ENVIO }],
    ['respostas em outro formato', { envioId: ENVIO, respostas: 'Ana' }],
  ])('%s: diz em português o que fazer', async (_, corpo) => {
    const mensagens = await recusa(corpo);
    expect(mensagens).toHaveLength(1);
    expect(mensagens![0]).toMatch(/Atualize a página e toque em Enviar de novo\.$/);
  });
});

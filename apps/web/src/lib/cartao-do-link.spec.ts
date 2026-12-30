import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { tenant } from '@/tenant.config';
import { buscarVitrine } from '@/app/colonia/link-da-colonia';
import { lerFormulario } from '@/app/formulario/link-do-formulario';
import { API_URL } from './endereco-da-api';
import { marcaDoCartao } from './cartao-do-link';
import { derivarPaleta } from './paleta';

/**
 * A MARCA NO CARTÃO DO WHATSAPP é a que o sindicato gravou em Configurações →
 * Identidade visual (27/12/2026). O SINDSERM só tem logo lá: lendo o do build,
 * o cartão dele sairia sem logo e na cor de fábrica.
 */
jest.mock('next/og', () => ({ ImageResponse: class {} }));
jest.mock('next/headers', () => ({ headers: async () => new Headers() }));

const VERMELHO = '#FB1416';
const LOGO = `${new URL(API_URL).origin}/uploads/identidade/horizontal-branco.png?exp=1&sig=x`;

let agora = Date.UTC(2026, 11, 27);
const buscar = jest.fn();
/** O que a API responde: a identidade, e o arquivo do logo no endereço assinado. */
function api(identidade: { corPrimaria?: string | null; logo?: Buffer }) {
  buscar.mockImplementation(async (url: string | URL) =>
    String(url) === LOGO
      ? new Response(new Uint8Array(identidade.logo!))
      : Response.json({ corPrimaria: identidade.corPrimaria ?? null, logos: { 'horizontal-branco': identidade.logo ? LOGO : null } }),
  );
}
const png = (width: number, height: number) => sharp({ create: { width, height, channels: 4, background: '#ffffff' } }).png().toBuffer();

const fetchDeVerdade = global.fetch;
beforeEach(() => {
  agora += 6 * 60_000; // o que o teste anterior deixou guardado já venceu
  jest.spyOn(Date, 'now').mockImplementation(() => agora);
  buscar.mockReset();
  global.fetch = buscar as unknown as typeof fetch;
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => {
  global.fetch = fetchDeVerdade;
});

it('usa a cor e o logo trocados na tela', async () => {
  api({ corPrimaria: VERMELHO, logo: await png(600, 100) });
  const { paleta, logo } = await marcaDoCartao();
  expect(paleta).toEqual(derivarPaleta(VERMELHO));
  expect(logo).toMatchObject({ largura: 264, altura: 44, src: expect.stringMatching(/^data:image\/png;base64,/) });
});

it('um logo em SVG vira PNG, e um largo demais encolhe em vez de empurrar o resto', async () => {
  api({ logo: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="100"><rect width="2000" height="100" fill="#fff"/></svg>') });
  const { logo } = await marcaDoCartao();
  expect(logo).toMatchObject({ largura: 440, altura: 22, src: expect.stringMatching(/^data:image\/png;base64,/) });
});

it('nada gravado: a cor e o logo que vieram com o sistema', async () => {
  api({});
  const { paleta, logo } = await marcaDoCartao();
  expect(paleta).toEqual(tenant.paleta);
  expect(!!logo).toBe(existsSync(join(process.cwd(), 'public', `${tenant.id}-horizontal-branco.png`)));
});

it('um logo que não abre não derruba o cartão, e a cor continua a gravada', async () => {
  api({ corPrimaria: VERMELHO, logo: Buffer.from('isto não é uma imagem') });
  expect((await marcaDoCartao()).paleta).toEqual(derivarPaleta(VERMELHO));
});

it('API fora do ar: sai com a marca do sistema, e o próximo cartão pergunta de novo', async () => {
  buscar.mockRejectedValue(new Error('fora'));
  expect((await marcaDoCartao()).paleta).toEqual(tenant.paleta);
  api({ corPrimaria: VERMELHO });
  expect((await marcaDoCartao()).paleta).toEqual(derivarPaleta(VERMELHO));
});

it('pergunta uma vez a cada 5 minutos, não a cada cartão', async () => {
  api({ corPrimaria: VERMELHO });
  await marcaDoCartao();
  agora += 4 * 60_000;
  await marcaDoCartao();
  expect(buscar).toHaveBeenCalledTimes(1);
  agora += 2 * 60_000;
  await marcaDoCartao();
  expect(buscar).toHaveBeenCalledTimes(2);
});

/**
 * A FOTO DO CARTÃO TEM ENDEREÇO QUE VENCE (27/12/2026). O primeiro a chegar
 * depois de uma noite parada recebia a cópia velha, e o WhatsApp de quem
 * divulgou a colônia guardava um cartão sem a foto.
 */
describe.each([
  ['a colônia', () => buscarVitrine(), (foto: string) => ({ temporada: { local: { fotoUrl: foto } }, lotes: [] })],
  ['o formulário', () => lerFormulario('festa'), (foto: string) => ({ arte: { url: foto } })],
])('%s, lida pelo servidor', (_quem, ler, corpo) => {
  let leituras = 0;
  beforeEach(() => {
    leituras = 0;
    buscar.mockImplementation(async () => Response.json(corpo(`foto-${++leituras}`)));
  });

  it('depois de uma noite parada, o primeiro já recebe a foto nova', async () => {
    expect(await ler()).toEqual(corpo('foto-1'));
    agora += 8 * 3_600_000;
    expect(await ler()).toEqual(corpo('foto-2'));
  });

  it('muita gente ao mesmo tempo é um pedido só, e fora do cache do Next', async () => {
    await Promise.all(Array.from({ length: 30 }, () => ler()));
    agora += 15_000;
    await ler();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscar).toHaveBeenCalledWith(expect.stringContaining(API_URL), { cache: 'no-store' });
  });

  it('link que não existe se guarda; API fora do ar, não', async () => {
    buscar.mockImplementation(async () => Response.json({}, { status: 404 }));
    expect([await ler(), await ler()]).toEqual([null, null]);
    expect(buscar).toHaveBeenCalledTimes(1);

    agora += 8 * 3_600_000;
    buscar.mockRejectedValueOnce(new Error('fora')).mockResolvedValueOnce(Response.json({}, { status: 503 }));
    expect([await ler(), await ler()]).toEqual([null, null]);
    buscar.mockImplementation(async () => Response.json(corpo('voltou')));
    expect(await ler()).toEqual(corpo('voltou'));
  });
});

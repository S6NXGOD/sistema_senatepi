import sharp from 'sharp';
import { ImageService } from './image.service';
import type { StorageService } from './storage.service';

/**
 * A LARGURA DA FOTO GUARDADA (24/12/2026) — medida no arquivo que vai para o
 * storage, não na chamada: a foto do lugar da colônia é o fundo do cartão do
 * link no WhatsApp (1200 px) e saía esticada porque tudo era cortado em 800.
 */
describe('ImageService.processarFoto — largura guardada', () => {
  function servico() {
    const enviados = new Map<string, Buffer>();
    const storage = { upload: async (k: string, b: Buffer) => void enviados.set(k, b) } as unknown as StorageService;
    return { svc: new ImageService(storage), enviados };
  }

  const imagem = (largura: number, altura: number) =>
    sharp({ create: { width: largura, height: altura, channels: 3, background: '#2c860f' } }).jpeg().toBuffer();

  async function larguraDaPrincipal(enviados: Map<string, Buffer>, fotoKey: string) {
    return (await sharp(enviados.get(fotoKey)!).metadata()).width;
  }

  it('sem dizer nada, segue em 800 (foto de pessoa)', async () => {
    const { svc, enviados } = servico();
    const { fotoKey } = await svc.processarFoto(await imagem(2000, 1200), 'filiados/x');
    expect(await larguraDaPrincipal(enviados, fotoKey)).toBe(800);
  });

  it('a foto do lugar pede 1600 e guarda 1600', async () => {
    const { svc, enviados } = servico();
    const { fotoKey } = await svc.processarFoto(await imagem(2000, 1200), 'colonia/t', 1600);
    expect(await larguraDaPrincipal(enviados, fotoKey)).toBe(1600);
  });

  it('nunca amplia: a foto pequena fica do tamanho que veio', async () => {
    const { svc, enviados } = servico();
    const { fotoKey } = await svc.processarFoto(await imagem(287, 512), 'colonia/t', 1600);
    expect(await larguraDaPrincipal(enviados, fotoKey)).toBe(287);
  });
});

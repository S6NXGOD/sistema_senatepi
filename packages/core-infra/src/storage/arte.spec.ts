import sharp from 'sharp';
import { ImageService, chaveDaMini } from './image.service';
import { coresDominantes } from './cores-da-imagem';
import type { StorageService } from './storage.service';

/**
 * A ARTE DE UM FORMULÁRIO (27/12/2026) — medida no arquivo que vai para o
 * storage: inteira, com as medidas certas no nome, e com as cores do cartaz.
 */
function servico() {
  const enviados = new Map<string, Buffer>();
  const storage = { upload: async (k: string, b: Buffer) => void enviados.set(k, b) } as unknown as StorageService;
  return { svc: new ImageService(storage), enviados };
}
const lisa = (width: number, height: number, background = '#1b7f0a') =>
  sharp({ create: { width, height, channels: 3, background } }).png().toBuffer();

describe('a arte entra inteira', () => {
  it.each([
    ['cartaz em pé (4:5)', 1080, 1350, 1080, 1350],
    ['story (9:16), acima do teto de altura', 2160, 3840, 1350, 2400],
    ['banner deitado, acima do teto de largura', 3200, 800, 1600, 400],
    ['pequena: não é ampliada', 300, 200, 300, 200],
  ])('%s', async (_oQue, w, h, largura, altura) => {
    const { svc, enviados } = servico();
    const arte = await svc.processarArte(await lisa(w, h), 'formularios');
    expect(arte).toMatchObject({ largura, altura });
    // O nome diz a medida que o arquivo TEM: é dela que a página reserva o espaço.
    expect(arte.key).toMatch(new RegExp(`^formularios/[0-9a-f-]{36}/${largura}x${altura}\\.webp$`));
    const { width, height, format } = await sharp(enviados.get(arte.key)!).metadata();
    expect({ width, height, format }).toEqual({ width: largura, height: altura, format: 'webp' });
  });

  it('a miniatura mora ao lado, também sem corte', async () => {
    const { svc, enviados } = servico();
    const { key } = await svc.processarArte(await lisa(1080, 1350), 'formularios');
    const { width, height } = await sharp(enviados.get(chaveDaMini(key))!).metadata();
    expect({ width, height }).toEqual({ width: 384, height: 480 });
  });

  it('o que não é imagem é recusado, e nada é guardado', async () => {
    const { svc, enviados } = servico();
    await expect(svc.processarArte(Buffer.from('%PDF-1.4 não sou imagem'), 'formularios')).rejects.toThrow();
    expect(enviados.size).toBe(0);
  });
});

describe('as cores da arte', () => {
  const pixels = (...grupos: [number, number, number, number][]) =>
    Uint8Array.from(grupos.flatMap(([n, r, g, b]) => Array.from({ length: n }, () => [r, g, b]).flat()));

  it('a que mais aparece vem primeiro; branco, preto e cinza não contam', () => {
    expect(coresDominantes(pixels([500, 255, 255, 255], [300, 0, 0, 0], [200, 128, 128, 128], [60, 200, 30, 40], [30, 20, 60, 200])))
      .toEqual(['#c81e28', '#143cc8']);
  });

  it('dois tons do mesmo vermelho são uma cor só', () => {
    expect(coresDominantes(pixels([60, 200, 30, 40], [40, 180, 25, 45]))).toHaveLength(1);
  });

  it('arte em preto e branco não sugere cor nenhuma', () => {
    expect(coresDominantes(pixels([500, 255, 255, 255], [500, 20, 20, 20]))).toEqual([]);
  });

  it('chega certa do arquivo: a do cartaz verde é o verde', async () => {
    const { svc } = servico();
    const { cores } = await svc.processarArte(await lisa(400, 500), 'formularios');
    expect(cores).toHaveLength(1);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(cores[0].slice(i, i + 2), 16));
    // Compressão muda um tico; continua sendo o #1b7f0a.
    expect(Math.abs(r - 0x1b) + Math.abs(g - 0x7f) + Math.abs(b - 0x0a)).toBeLessThan(18);
  });
});

import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { StorageService } from './storage.service';
import { coresDominantes } from './cores-da-imagem';

export interface FotoProcessada {
  fotoKey: string;
  fotoThumbKey: string;
}

export interface ArteProcessada {
  key: string;
  largura: number;
  altura: number;
  /** As que mais aparecem na arte (#rrggbb), para sugerir a cor da página. */
  cores: string[];
}

/** A miniatura de uma arte mora ao lado dela. */
export function chaveDaMini(key: string): string {
  return key.replace(/[^/]+$/, 'mini.webp');
}

/**
 * Processa fotos de pessoas: redimensiona, comprime, converte para WebP
 * e gera thumbnail — evitando sobrecarga de armazenamento.
 */
@Injectable()
export class ImageService {
  private readonly MAX_WIDTH = 800;
  private readonly THUMB_WIDTH = 200;
  private readonly QUALITY = 80;

  constructor(private readonly storage: StorageService) {}

  /**
   * @param buffer Imagem original (qualquer formato suportado pelo sharp)
   * @param prefix Pasta lógica no bucket. Ex: "filiados/<id>"
   * @param larguraMax Padrão 800 (foto de pessoa). A foto do LUGAR da colônia
   *   pede mais: é o fundo do cartão do link no WhatsApp, com 1200 px de largura
   *   — a 800 ela sairia esticada. Nunca amplia (`withoutEnlargement`).
   */
  async processarFoto(buffer: Buffer, prefix: string, larguraMax: number = this.MAX_WIDTH): Promise<FotoProcessada> {
    const id = randomUUID();

    const principal = await sharp(buffer)
      .rotate() // respeita orientação EXIF
      .resize({ width: larguraMax, withoutEnlargement: true })
      .webp({ quality: this.QUALITY })
      .toBuffer();

    const thumb = await sharp(buffer)
      .rotate()
      .resize({ width: this.THUMB_WIDTH, height: this.THUMB_WIDTH, fit: 'cover' })
      .webp({ quality: this.QUALITY })
      .toBuffer();

    const fotoKey = `${prefix}/foto-${id}.webp`;
    const fotoThumbKey = `${prefix}/thumb-${id}.webp`;

    await Promise.all([
      this.storage.upload(fotoKey, principal, 'image/webp'),
      this.storage.upload(fotoThumbKey, thumb, 'image/webp'),
    ]);

    return { fotoKey, fotoThumbKey };
  }

  /**
   * A ARTE DE UM FORMULÁRIO (27/12/2026) — inteira, sem corte: o cartaz é em
   * pé, o convite é quadrado, o banner é deitado, e quem decide é quem fez a
   * arte. As medidas vão no NOME do arquivo (`1080x1350.webp`): a página
   * reserva o espaço certo antes de a imagem chegar, sem coluna no banco.
   */
  async processarArte(buffer: Buffer, pasta: string): Promise<ArteProcessada> {
    const { data, info } = await sharp(buffer)
      .rotate()
      .resize({ width: 1600, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const mini = await sharp(data).resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true }).webp({ quality: this.QUALITY }).toBuffer();

    const key = `${pasta}/${randomUUID()}/${info.width}x${info.height}.webp`;
    await Promise.all([
      this.storage.upload(key, data, 'image/webp'),
      this.storage.upload(chaveDaMini(key), mini, 'image/webp'),
    ]);
    return { key, largura: info.width, altura: info.height, cores: await this.coresDaArte(mini) };
  }

  /** As cores de uma arte já guardada: a miniatura basta. */
  async coresDaArte(imagem: Buffer): Promise<string[]> {
    const rgb = await sharp(imagem).resize(64, 64, { fit: 'inside' }).flatten({ background: '#ffffff' }).toColourspace('srgb').raw().toBuffer();
    return coresDominantes(rgb);
  }

  /**
   * Avatar quadrado único (para foto de perfil). Recorta em 400×400, WebP.
   * Retorna a chave no storage.
   */
  async processarAvatar(buffer: Buffer, prefix: string): Promise<string> {
    const id = randomUUID();
    const img = await sharp(buffer)
      .rotate()
      .resize({ width: 400, height: 400, fit: 'cover' })
      .webp({ quality: 82 })
      .toBuffer();
    const key = `${prefix}/avatar-${id}.webp`;
    await this.storage.upload(key, img, 'image/webp');
    return key;
  }
}

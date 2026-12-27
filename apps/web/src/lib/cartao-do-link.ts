import type { Metadata } from 'next';
import { ImageResponse } from 'next/og';
import { headers } from 'next/headers';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { tenant } from '@/tenant.config';
import { API_URL } from '@/lib/endereco-da-api';
import type { IdentidadeVisual } from '@/lib/identidade-visual';
import { derivarPaleta, type Paleta } from '@/lib/paleta';

/**
 * O LINK NO WHATSAPP — o que serve a qualquer página pública do sistema.
 *
 * O WhatsApp não roda JavaScript: lê só o <head> (título, descrição e a
 * og:image). Nasceu na colônia, em 24/12/2026, e virou peça comum em
 * 27/12/2026, quando os formulários passaram a precisar do mesmo cartão. Só no
 * servidor: lê arquivo e cabeçalho.
 */

export const LARGURA_DO_CARTAO = 1200;
export const ALTURA_DO_CARTAO = 630;

/** Desiste depois de `ms` — o WhatsApp não espera para sempre pela prévia. */
export function comPrazo<T>(p: Promise<T>, ms: number): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<T>((_, falha) => {
    relogio = setTimeout(() => falha(new Error('prazo')), ms);
  });
  return Promise.race([p, limite]).finally(() => clearTimeout(relogio));
}

/**
 * De onde veio o pedido — a imagem do WhatsApp precisa de endereço COMPLETO, e
 * sem `metadataBase` o Next monta "http://localhost:3000/…" em produção. Vem
 * do pedido (e não de uma variável) para valer também num domínio próprio.
 */
export async function origemDoPedido(): Promise<URL | null> {
  const h = await headers();
  const host = (h.get('x-forwarded-host') ?? h.get('host'))?.split(',')[0].trim();
  if (host && /^[\w.-]+(:\d+)?$/.test(host)) {
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
    const proto = h.get('x-forwarded-proto')?.split(',')[0].trim() || (local ? 'http' : 'https');
    return new URL(`${proto === 'http' ? 'http' : 'https'}://${host}`);
  }
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN;
  return railway ? new URL(`https://${railway}`) : null;
}

/** O <head> de um link público. `versao` muda com o conteúdo: é o que faz o WhatsApp buscar a imagem nova. */
export async function metadadosDoLink(r: { titulo: string; descricao: string; alt: string; versao: string }, pagina: string): Promise<Metadata> {
  const origem = await origemDoPedido();
  const imagem = `${pagina}/cartao.jpg?v=${r.versao}`;
  return {
    ...(origem ? { metadataBase: origem } : {}),
    title: r.titulo,
    description: r.descricao,
    openGraph: {
      type: 'website',
      locale: 'pt_BR',
      siteName: tenant.sigla,
      url: pagina,
      title: r.titulo,
      description: r.descricao,
      images: [{ url: imagem, width: LARGURA_DO_CARTAO, height: ALTURA_DO_CARTAO, type: 'image/jpeg', alt: r.alt }],
    },
    twitter: { card: 'summary_large_image', title: r.titulo, description: r.descricao, images: [imagem] },
  };
}

// ---------------------------------------------------------------------------
// O desenho — tudo aqui tem saída: sem foto, sem `sharp` ou sem as fontes, o
// cartão sai mais simples, mas sai. Prévia quebrada é pior que prévia sem foto.
// ---------------------------------------------------------------------------

type Sharp = typeof import('sharp').default;
type Fonte = { name: string; data: Buffer; weight: 600 | 800; style: 'normal' };

/**
 * Arquivo do app web. O `next start` roda dentro de `apps/web`; a segunda
 * tentativa cobre rodar da raiz do monorepo.
 */
function arquivoDoWeb(...partes: string[]): string {
  const aqui = join(process.cwd(), ...partes);
  return existsSync(aqui) ? aqui : join(process.cwd(), 'apps', 'web', ...partes);
}

/** Lê uma vez e guarda por `ms` (sem dizer, para sempre); se falhar, tenta de novo no próximo pedido. */
function umaVez<T>(carregar: () => Promise<T>, ms = Infinity): () => Promise<T> {
  let guardado: Promise<T> | null = null;
  let ate = 0;
  return () => {
    if (guardado && Date.now() < ate) return guardado;
    ate = Date.now() + ms;
    guardado = carregar().catch((e) => {
      guardado = null;
      throw e;
    });
    return guardado;
  };
}

/** Endereço inventado também ocupa lugar: sem teto, um robô encheria a memória. */
const MAXIMO_DE_LINKS = 200;

/**
 * O que a API diz de cada link, guardado por `ms` NA MEMÓRIA — e não no cache do
 * Next: aquele entrega a cópia velha ao primeiro que chega, enquanto busca a
 * nova. Depois de uma noite parada a cópia trazia o endereço vencido da foto, e
 * o cartão da colônia saía sem ela (27/12/2026).
 *
 * Guardar é preciso: todas as visitas saem do mesmo IP, o deste servidor, e no
 * dia em que o link cai no grupo encostariam no limite da API. Nulo quando o
 * link não existe ou a API não respondeu; só a falha não se guarda.
 */
export function guardarPor<T>(ms: number, buscar: (link: string) => Promise<T | null>): (link: string) => Promise<T | null> {
  const leituras = new Map<string, () => Promise<T | null>>();
  return (link) => {
    let ler = leituras.get(link);
    if (!ler) {
      if (leituras.size >= MAXIMO_DE_LINKS) leituras.clear();
      ler = umaVez(() => buscar(link), ms);
      leituras.set(link, ler);
    }
    return ler().catch(() => null);
  };
}

const fontes = umaVez(async (): Promise<Fonte[]> => {
  const [semi, extra] = await Promise.all([
    readFile(arquivoDoWeb('assets', 'fonts', 'Inter-SemiBold.ttf')),
    readFile(arquivoDoWeb('assets', 'fonts', 'Inter-ExtraBold.ttf')),
  ]);
  return [
    { name: 'Inter', data: semi, weight: 600, style: 'normal' },
    { name: 'Inter', data: extra, weight: 800, style: 'normal' },
  ];
});

export const carregarSharp = umaVez(async (): Promise<Sharp | null> => {
  try {
    return (await import('sharp')).default;
  } catch {
    return null;
  }
});

/**
 * A imagem do cartão. Só a que a NOSSA API assinou (mesma origem) ou um arquivo
 * do próprio web ("/lc.png", a de julho de 2026) — o endereço vem do banco, e
 * o servidor não sai buscando qualquer URL.
 */
export async function imagemDoCartao(url: string): Promise<Buffer | null> {
  try {
    if (url.startsWith('/')) {
      if (!/^\/[\w.-]+$/.test(url)) return null;
      return await readFile(arquivoDoWeb('public', url.slice(1)));
    }
    const alvo = new URL(url);
    if (alvo.origin !== new URL(API_URL).origin) return null;
    const r = await comPrazo(fetch(alvo, { cache: 'no-store' }), 6000);
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length > 0 && b.length <= 15 * 1024 * 1024 ? b : null;
  } catch {
    return null;
  }
}

export interface Marca {
  paleta: Paleta;
  /** O logo BRANCO horizontal. Nulo: quem desenha escreve a sigla. */
  logo: { src: string; largura: number; altura: number } | null;
}

const ALTURA_DO_LOGO = 44;
const LARGURA_MAXIMA_DO_LOGO = 440;

function logoDoPng(png: Buffer): Marca['logo'] {
  // Largura e altura moram no cabeçalho IHDR do PNG (bytes 16–23).
  const largura = png.readUInt32BE(16);
  const altura = png.readUInt32BE(20);
  const escala = Math.min(ALTURA_DO_LOGO / altura, LARGURA_MAXIMA_DO_LOGO / largura);
  return { src: `data:image/png;base64,${png.toString('base64')}`, largura: Math.round(largura * escala), altura: Math.round(altura * escala) };
}

const lerLogoDoBuild = umaVez(async () => logoDoPng(await readFile(arquivoDoWeb('public', `${tenant.id}-horizontal-branco.png`))));
const logoDoBuild = () => lerLogoDoBuild().catch(() => null);

/** O enviado pela tela pode ser SVG ou WebP, de até 2 MB: vira um PNG no dobro do tamanho em que aparece. */
async function logoEnviado(url: string): Promise<Marca['logo']> {
  const [arquivo, sharp] = await Promise.all([imagemDoCartao(url), carregarSharp()]);
  if (!arquivo || !sharp) return null;
  const caixa = { width: 2 * LARGURA_MAXIMA_DO_LOGO, height: 2 * ALTURA_DO_LOGO, fit: 'inside' as const };
  return logoDoPng(await sharp(arquivo, { density: 300 }).resize(caixa).png().toBuffer());
}

/**
 * A marca COMO A INSTALAÇÃO A DEIXOU em Configurações → Identidade visual, que
 * é a que as páginas mostram. O endereço do logo vence em uma hora; o que se
 * guarda aqui, por 5 minutos, é a imagem.
 */
const marcaGravada = umaVez(async (): Promise<Marca> => {
  const r = await comPrazo(fetch(`${API_URL}/identidade-visual`, { cache: 'no-store' }), 3000);
  if (!r.ok) throw new Error(`API respondeu ${r.status}`);
  const { corPrimaria, logos } = (await r.json()) as IdentidadeVisual;
  const enviado = logos['horizontal-branco'];
  return {
    paleta: (corPrimaria && derivarPaleta(corPrimaria)) || tenant.paleta,
    logo: (enviado && (await logoEnviado(enviado).catch(() => null))) || (await logoDoBuild()),
  };
}, 5 * 60_000);

/** Sem resposta da API, a marca do build: o cartão sai de qualquer jeito. */
export const marcaDoCartao = (): Promise<Marca> =>
  marcaGravada().catch(async () => ({ paleta: tenant.paleta, logo: await logoDoBuild() }));

/**
 * O desenho por cima do fundo, em JPEG: o WhatsApp não mostra imagem pesada, e
 * o PNG de uma foto passa de 1 MB.
 */
export async function respostaDoDesenho(desenho: ReactElement, fundo: Buffer | null): Promise<Response> {
  const [fontesOk, sharp] = await Promise.all([fontes().catch(() => undefined), carregarSharp()]);
  const camada = new ImageResponse(desenho, {
    width: LARGURA_DO_CARTAO,
    height: ALTURA_DO_CARTAO,
    ...(fontesOk ? { fonts: fontesOk } : {}),
  });
  const png = Buffer.from(await camada.arrayBuffer());

  let corpo: Buffer = png;
  let tipo = 'image/png';
  if (sharp) {
    try {
      const base = fundo ? sharp(fundo).composite([{ input: png }]) : sharp(png);
      corpo = await base.flatten({ background: tenant.paleta[900] }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
      tipo = 'image/jpeg';
    } catch {
      corpo = png;
    }
  }
  return new Response(new Uint8Array(corpo), {
    headers: { 'Content-Type': tipo, 'Cache-Control': 'public, max-age=600' },
  });
}

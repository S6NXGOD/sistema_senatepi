import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { moduloAtivo, tenant } from '@/tenant.config';
import { API_URL } from '@/lib/endereco-da-api';
import { resumoDoLink } from '@/lib/colonia-cartao';
import type { Disponibilidade } from '@/lib/colonia';

/**
 * O LINK DA COLÔNIA NO WHATSAPP — lado do servidor (24/12/2026).
 *
 * A página pública é desenhada no navegador; o WhatsApp não roda JavaScript.
 * Ele lê só o <head>: título, descrição e a imagem (og:image). Sem isso a
 * página herdava "SENATEPI — Gestão Sindical" e o ícone redondo do sistema.
 */

export const LARGURA_DO_CARTAO = 1200;
export const ALTURA_DO_CARTAO = 630;

/** Quanto o servidor guarda a vitrine antes de perguntar de novo à API. */
const GUARDAR_POR_S = 120;

/** Desiste depois de `ms` — o WhatsApp não espera para sempre pela prévia. */
export function comPrazo<T>(p: Promise<T>, ms: number): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<T>((_, falha) => {
    relogio = setTimeout(() => falha(new Error('prazo')), ms);
  });
  return Promise.race([p, limite]).finally(() => clearTimeout(relogio));
}

/**
 * A mesma vitrine que a página pública mostra. Nula quando a API não a mostra
 * (link fechado, endereço errado, API fora): o cartão vira o genérico.
 *
 * Guardada por 2 minutos: a página chama isto a cada visita, e todas as
 * visitas saem do MESMO IP (o do servidor web) — sem guardar, um dia de link
 * novo no grupo encostaria no limite de 120 por minuto da API.
 */
export async function buscarVitrine(slug?: string): Promise<Disponibilidade | null> {
  const url = `${API_URL}/colonia/disponibilidade${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`;
  try {
    const r = await comPrazo(fetch(url, { next: { revalidate: GUARDAR_POR_S } }), 5000);
    if (!r.ok) return null;
    const j = (await r.json()) as Disponibilidade;
    return j?.temporada && Array.isArray(j.lotes) ? j : null;
  } catch {
    return null;
  }
}

/**
 * De onde veio o pedido — a imagem do WhatsApp precisa de endereço COMPLETO, e
 * sem `metadataBase` o Next monta "http://localhost:3000/…" em produção. Vem
 * do pedido (e não de uma variável) para valer também num domínio próprio.
 */
async function origemDoPedido(): Promise<URL | null> {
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

/** Título, descrição e cartão da página pública da colônia (`/colonia` e `/colonia/<link>`). */
export async function metadadosDaColonia(slug?: string): Promise<Metadata> {
  if (!moduloAtivo('colonia')) return {};
  const [vitrine, origem] = await Promise.all([buscarVitrine(slug), origemDoPedido()]);
  const r = resumoDoLink(vitrine, tenant);
  const pagina = slug ? `/colonia/${encodeURIComponent(slug)}` : '/colonia';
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

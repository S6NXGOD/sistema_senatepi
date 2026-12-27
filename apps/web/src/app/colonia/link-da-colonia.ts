import type { Metadata } from 'next';
import { moduloAtivo, tenant } from '@/tenant.config';
import { comPrazo, guardarPor, metadadosDoLink } from '@/lib/cartao-do-link';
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

/** Dois minutos: o cartão não diz quantas vagas há. Sem `slug`, a temporada ativa. */
const ler = guardarPor(120_000, async (slug): Promise<Disponibilidade | null> => {
  const url = `${API_URL}/colonia/disponibilidade${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`;
  const r = await comPrazo(fetch(url, { cache: 'no-store' }), 5000);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`API respondeu ${r.status}`);
  const j = (await r.json()) as Disponibilidade;
  return j?.temporada && Array.isArray(j.lotes) ? j : null;
});

/**
 * A mesma vitrine que a página pública mostra. Nula quando a API não a mostra
 * (link fechado, endereço errado, API fora): o cartão vira o genérico.
 */
export function buscarVitrine(slug = ''): Promise<Disponibilidade | null> {
  return ler(slug);
}

/** Título, descrição e cartão da página pública da colônia (`/colonia` e `/colonia/<link>`). */
export async function metadadosDaColonia(slug?: string): Promise<Metadata> {
  if (!moduloAtivo('colonia')) return {};
  return metadadosDoLink(resumoDoLink(await buscarVitrine(slug), tenant), slug ? `/colonia/${encodeURIComponent(slug)}` : '/colonia');
}

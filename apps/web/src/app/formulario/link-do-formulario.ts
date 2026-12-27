import { comPrazo, guardarPor } from '@/lib/cartao-do-link';
import { API_URL } from '@/lib/endereco-da-api';
import { slugValido } from '@/lib/formulario-regras';
import type { PaginaDoFormulario } from '@/lib/formularios';

/**
 * O FORMULÁRIO, LIDO NO SERVIDOR — para o <head> do WhatsApp, para o cartão e
 * para a página já chegar escrita. Só 20 segundos: a página diz se ainda está
 * aberto e quantas vagas restam.
 */
const ler = guardarPor(20_000, async (slug): Promise<PaginaDoFormulario | null> => {
  const r = await comPrazo(fetch(`${API_URL}/formulario-publico/${slug}`, { cache: 'no-store' }), 5000);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`API respondeu ${r.status}`);
  return (await r.json()) as PaginaDoFormulario;
});

/** Nulo quando não existe, está em rascunho ou a API não respondeu: a página tenta de novo no navegador e diz qual foi. */
export async function lerFormulario(slug: string): Promise<PaginaDoFormulario | null> {
  return slugValido(slug) ? ler(slug) : null;
}

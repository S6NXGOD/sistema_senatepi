import type { Metadata } from 'next';
import { PaginaPublica } from '@/components/formularios/pagina-publica';
import { metadadosDoLink } from '@/lib/cartao-do-link';
import { cartaoDoFormulario } from '@/lib/formularios-cartao';
import { moduloAtivo, tenant } from '@/tenant.config';
import { lerFormulario } from '../link-do-formulario';

type Props = { params: Promise<{ slug: string }> };

/** O título e o cartão que o WhatsApp mostra. Fora dos buscadores: o link é de quem o recebeu. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!moduloAtivo('formularios')) return {};
  const { slug } = await params;
  const cartao = cartaoDoFormulario(await lerFormulario(slug), tenant);
  return { ...(await metadadosDoLink(cartao, `/formulario/${encodeURIComponent(slug)}`)), robots: { index: false, follow: false } };
}

export default async function FormularioPage({ params }: Props) {
  const { slug } = await params;
  return <PaginaPublica slug={slug} inicial={moduloAtivo('formularios') ? await lerFormulario(slug) : null} />;
}

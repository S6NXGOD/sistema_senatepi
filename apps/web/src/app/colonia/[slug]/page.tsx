import type { Metadata } from 'next';
import { ColoniaPublica } from '@/components/colonia/colonia-publica';
import { metadadosDaColonia } from '../link-da-colonia';

type Props = { params: Promise<{ slug: string }> };

// O título e o cartão que o WhatsApp mostra quando o link é colado num grupo.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return metadadosDaColonia(slug);
}

// Página pública de uma campanha específica pelo slug (link público).
export default async function ColoniaSlugPage({ params }: Props) {
  const { slug } = await params;
  return <ColoniaPublica slug={slug} />;
}

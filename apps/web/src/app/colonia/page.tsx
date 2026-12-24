import type { Metadata } from 'next';
import { ColoniaPublica } from '@/components/colonia/colonia-publica';
import { metadadosDaColonia } from './link-da-colonia';

// O título e o cartão que o WhatsApp mostra quando o link é colado num grupo.
export function generateMetadata(): Promise<Metadata> {
  return metadadosDaColonia();
}

// Página pública da campanha ATIVA corrente.
export default function ColoniaPage() {
  return <ColoniaPublica />;
}

import type { Metadata } from 'next';
import { PreviaDoFormularioSalvo } from '@/components/formularios/pagina-da-previa';

export const metadata: Metadata = { title: 'Prévia do formulário', robots: { index: false, follow: false } };

export default async function PreviaDoFormularioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PreviaDoFormularioSalvo id={id} />;
}

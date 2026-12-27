import type { Metadata } from 'next';
import { PreviaAoVivoDoFormulario } from '@/components/formularios/pagina-da-previa';

// Mora num iframe do editor e só desenha o que ele manda. A rota fixa vence a `[id]` vizinha.
export const metadata: Metadata = { title: 'Prévia do formulário', robots: { index: false, follow: false } };

export default function PreviaAoVivoPage() {
  return <PreviaAoVivoDoFormulario />;
}

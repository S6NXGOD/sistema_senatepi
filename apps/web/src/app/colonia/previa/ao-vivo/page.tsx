import type { Metadata } from 'next';
import { PaginaDaPrevia } from '@/components/colonia/pagina-da-previa';

// A prévia AO VIVO da configuração (24/12/2026): mora num iframe da tela de
// montar a temporada e só desenha o que ela manda. Não chama a API — e fica
// fora dos buscadores. A rota fixa `ao-vivo` vence a `[id]` vizinha.
export const metadata: Metadata = {
  title: 'Prévia da colônia',
  robots: { index: false, follow: false },
};

export default function PreviaAoVivoPage() {
  return <PaginaDaPrevia />;
}

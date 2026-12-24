import { ColoniaPublica } from '@/components/colonia/colonia-publica';

// A página do filiado como ela vai ficar — também com o link FECHADO. Pede
// login (a rota da API é do administrativo); reservar fica desligado.
export default async function ColoniaPreviaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ColoniaPublica previa={id} />;
}

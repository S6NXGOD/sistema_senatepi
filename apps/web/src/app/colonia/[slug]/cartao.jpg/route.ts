import { respostaDoCartao } from '../../cartao-da-colonia';

// O cartão do link de uma temporada (/colonia/<link>) — a imagem da prévia no WhatsApp.
export const dynamic = 'force-dynamic';

export async function GET(_pedido: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return respostaDoCartao(slug);
}

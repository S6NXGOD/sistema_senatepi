import { respostaDoCartao } from '../../cartao-do-formulario';

// A imagem que o WhatsApp mostra. Gerada na hora: a versão vai no endereço (`?v=`).
export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  return respostaDoCartao((await params).slug);
}

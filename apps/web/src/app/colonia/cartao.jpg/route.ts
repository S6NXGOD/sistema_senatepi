import { respostaDoCartao } from '../cartao-da-colonia';

// O cartão do link da temporada ATIVA (/colonia) — a imagem da prévia no WhatsApp.
export const dynamic = 'force-dynamic';

export function GET() {
  return respostaDoCartao();
}

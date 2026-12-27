import { moduloAtivo, tenant } from '@/tenant.config';
import {
  ALTURA_DO_CARTAO, LARGURA_DO_CARTAO, carregarSharp, imagemDoCartao, marcaDoCartao, respostaDoDesenho, type Marca,
} from '@/lib/cartao-do-link';
import { resumoDoLink, type ResumoDoLink, type TomDoSelo } from '@/lib/colonia-cartao';
import type { Paleta } from '@/lib/paleta';
import { buscarVitrine } from './link-da-colonia';

/**
 * A IMAGEM DO CARTÃO DO LINK (1200 × 630) — a foto do lugar de fundo, o nome,
 * as datas e como se reserva por cima (24/12/2026).
 *
 * Sai em JPEG: o WhatsApp não mostra imagem pesada, e o PNG de uma foto passa
 * de 1 MB. A foto vem da API a cada pedido (a URL dela é assinada e vence em
 * 6 h — apontar o og:image direto para ela quebraria a prévia no dia seguinte).
 */

const coresDosSelos = (p: Paleta): Record<TomDoSelo, { fundo: string; texto: string }> => ({
  aberto: { fundo: '#ffffff', texto: p[800] },
  sorteio: { fundo: '#fbbf24', texto: '#422006' }, // o âmbar do sorteio em todo o módulo
  neutro: { fundo: 'rgba(255,255,255,0.18)', texto: '#ffffff' },
});

function Pino() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#b45309" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function Bilhete() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#422006" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M13 5v2" />
      <path d="M13 17v2" />
      <path d="M13 11v2" />
    </svg>
  );
}

function Cartao({ r, marca: { paleta: p, logo }, comFoto }: {
  r: ResumoDoLink;
  marca: Marca;
  comFoto: boolean;
}) {
  const cores = coresDosSelos(p);
  return (
    <div
      style={{
        width: LARGURA_DO_CARTAO,
        height: ALTURA_DO_CARTAO,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '48px 64px 56px',
        fontFamily: 'Inter',
        color: '#ffffff',
        // Com foto: a casa aparece em cima, e o texto assenta no escuro de baixo.
        backgroundImage: comFoto
          ? 'linear-gradient(180deg, rgba(4,16,6,0.55) 0%, rgba(4,16,6,0.08) 26%, rgba(4,16,6,0.30) 44%, rgba(4,16,6,0.84) 66%, rgba(4,16,6,0.94) 100%)'
          : `linear-gradient(135deg, ${p[900]} 0%, ${p[800]} 60%, ${p[700]} 100%)`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {logo ? (
          <img src={logo.src} width={logo.largura} height={logo.altura} />
        ) : (
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 2 }}>{tenant.sigla}</div>
        )}
        {r.destaque && (
          <div
            style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '10px 22px 10px 16px', borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.94)', color: '#1c1917', fontSize: 24, fontWeight: 600,
            }}
          >
            <Pino />
            {r.destaque}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {r.lugar && (
          <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: 3, color: p[300] }}>{r.lugar.toLocaleUpperCase('pt-BR')}</div>
        )}
        <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1.5, marginTop: 8 }}>{r.nome}</div>
        {r.periodo && (
          <div style={{ fontSize: 38, fontWeight: 600, marginTop: 12, color: 'rgba(255,255,255,0.94)' }}>{r.periodo}</div>
        )}
        {!r.periodo && (
          <div style={{ fontSize: 30, fontWeight: 600, marginTop: 12, color: 'rgba(255,255,255,0.88)' }}>{tenant.descricao}</div>
        )}
        {r.selos.length > 0 && (
          <div style={{ display: 'flex', gap: 14, marginTop: 28 }}>
            {r.selos.map((s) => (
              <div
                key={s.texto}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '12px 24px', borderRadius: 999,
                  fontSize: 26, fontWeight: 600, backgroundColor: cores[s.tom].fundo, color: cores[s.tom].texto,
                }}
              >
                {s.tom === 'aberto' && (
                  <div style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: p[600] }} />
                )}
                {s.tom === 'sorteio' && <Bilhete />}
                {s.texto}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** A resposta de `/colonia/cartao.jpg` e `/colonia/<link>/cartao.jpg`. */
export async function respostaDoCartao(slug?: string): Promise<Response> {
  if (!moduloAtivo('colonia')) return new Response('Não encontrado', { status: 404 });

  const [vitrine, marca, sharp] = await Promise.all([buscarVitrine(slug), marcaDoCartao(), carregarSharp()]);
  const r = resumoDoLink(vitrine, tenant);

  let fundo: Buffer | null = null;
  const bruta = sharp && r.fotoUrl ? await imagemDoCartao(r.fotoUrl) : null;
  if (sharp && bruta) {
    try {
      fundo = await sharp(bruta).rotate().resize(LARGURA_DO_CARTAO, ALTURA_DO_CARTAO, { fit: 'cover' }).toBuffer();
    } catch {
      fundo = null; // foto num formato que não abre: segue sem ela
    }
  }
  return respostaDoDesenho(<Cartao r={r} marca={marca} comFoto={!!fundo} />, fundo);
}

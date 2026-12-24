import { ImageResponse } from 'next/og';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { moduloAtivo, tenant } from '@/tenant.config';
import { API_URL } from '@/lib/endereco-da-api';
import { resumoDoLink, type ResumoDoLink, type TomDoSelo } from '@/lib/colonia-cartao';
import { ALTURA_DO_CARTAO, LARGURA_DO_CARTAO, buscarVitrine, comPrazo } from './link-da-colonia';

/**
 * A IMAGEM DO CARTÃO DO LINK (1200 × 630) — a foto do lugar de fundo, o nome,
 * as datas e como se reserva por cima (24/12/2026).
 *
 * Sai em JPEG: o WhatsApp não mostra imagem pesada, e o PNG de uma foto passa
 * de 1 MB. A foto vem da API a cada pedido (a URL dela é assinada e vence em
 * 6 h — apontar o og:image direto para ela quebraria a prévia no dia seguinte).
 *
 * Tudo aqui tem saída: sem foto, sem `sharp` ou sem as fontes, o cartão sai
 * mais simples, mas sai. Prévia quebrada é pior que prévia sem foto.
 */

type Sharp = typeof import('sharp').default;
type Fonte = { name: string; data: Buffer; weight: 600 | 800; style: 'normal' };

/**
 * Arquivo do app web. O `next start` roda dentro de `apps/web`; a segunda
 * tentativa cobre rodar da raiz do monorepo.
 */
function arquivoDoWeb(...partes: string[]): string {
  const aqui = join(process.cwd(), ...partes);
  return existsSync(aqui) ? aqui : join(process.cwd(), 'apps', 'web', ...partes);
}

/** Lê uma vez por processo; se falhar, tenta de novo no próximo pedido. */
function umaVez<T>(carregar: () => Promise<T>): () => Promise<T> {
  let guardado: Promise<T> | null = null;
  return () => {
    guardado ??= carregar().catch((e) => {
      guardado = null;
      throw e;
    });
    return guardado;
  };
}

const fontes = umaVez(async (): Promise<Fonte[]> => {
  const [semi, extra] = await Promise.all([
    readFile(arquivoDoWeb('assets', 'fonts', 'Inter-SemiBold.ttf')),
    readFile(arquivoDoWeb('assets', 'fonts', 'Inter-ExtraBold.ttf')),
  ]);
  return [
    { name: 'Inter', data: semi, weight: 600, style: 'normal' },
    { name: 'Inter', data: extra, weight: 800, style: 'normal' },
  ];
});

/** O logo BRANCO horizontal do sindicato (`<id>-horizontal-branco.png`), a 44 px de altura. */
const logo = umaVez(async () => {
  const png = await readFile(arquivoDoWeb('public', `${tenant.id}-horizontal-branco.png`));
  // Largura e altura moram no cabeçalho IHDR do PNG (bytes 16–23).
  const largura = png.readUInt32BE(16);
  const altura = png.readUInt32BE(20);
  const h = 44;
  return { src: `data:image/png;base64,${png.toString('base64')}`, largura: Math.round((largura / altura) * h), altura: h };
});

const carregarSharp = umaVez(async (): Promise<Sharp | null> => {
  try {
    return (await import('sharp')).default;
  } catch {
    return null;
  }
});

/**
 * A foto do lugar. Só a que a NOSSA API assinou (mesma origem) ou um arquivo
 * do próprio web ("/lc.png", a de julho de 2026) — o endereço vem do banco, e
 * o servidor não sai buscando qualquer URL.
 */
async function foto(url: string): Promise<Buffer | null> {
  try {
    if (url.startsWith('/')) {
      if (!/^\/[\w.-]+$/.test(url)) return null;
      return await readFile(arquivoDoWeb('public', url.slice(1)));
    }
    const alvo = new URL(url);
    if (alvo.origin !== new URL(API_URL).origin) return null;
    const r = await comPrazo(fetch(alvo, { cache: 'no-store' }), 6000);
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length > 0 && b.length <= 15 * 1024 * 1024 ? b : null;
  } catch {
    return null;
  }
}

const COR_DO_SELO: Record<TomDoSelo, { fundo: string; texto: string }> = {
  aberto: { fundo: '#ffffff', texto: tenant.paleta[800] },
  sorteio: { fundo: '#fbbf24', texto: '#422006' }, // o âmbar do sorteio em todo o módulo
  neutro: { fundo: 'rgba(255,255,255,0.18)', texto: '#ffffff' },
};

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

function Cartao({ r, marca, comFoto }: {
  r: ResumoDoLink;
  marca: { src: string; largura: number; altura: number } | null;
  comFoto: boolean;
}) {
  const p = tenant.paleta;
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
        {marca ? (
          <img src={marca.src} width={marca.largura} height={marca.altura} />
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
                  fontSize: 26, fontWeight: 600, backgroundColor: COR_DO_SELO[s.tom].fundo, color: COR_DO_SELO[s.tom].texto,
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

  const r = resumoDoLink(await buscarVitrine(slug), tenant);
  const [fontesOk, marca, sharp] = await Promise.all([
    fontes().catch(() => undefined),
    logo().catch(() => null),
    carregarSharp(),
  ]);

  let fundo: Buffer | null = null;
  const bruta = sharp && r.fotoUrl ? await foto(r.fotoUrl) : null;
  if (sharp && bruta) {
    try {
      fundo = await sharp(bruta).rotate().resize(LARGURA_DO_CARTAO, ALTURA_DO_CARTAO, { fit: 'cover' }).toBuffer();
    } catch {
      fundo = null; // foto num formato que não abre: segue sem ela
    }
  }

  const camada = new ImageResponse(<Cartao r={r} marca={marca} comFoto={!!fundo} />, {
    width: LARGURA_DO_CARTAO,
    height: ALTURA_DO_CARTAO,
    ...(fontesOk ? { fonts: fontesOk } : {}),
  });
  const png = Buffer.from(await camada.arrayBuffer());

  let corpo: Buffer = png;
  let tipo = 'image/png';
  if (sharp) {
    try {
      const base = fundo ? sharp(fundo).composite([{ input: png }]) : sharp(png);
      corpo = await base.flatten({ background: tenant.paleta[900] }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
      tipo = 'image/jpeg';
    } catch {
      corpo = png;
    }
  }

  return new Response(new Uint8Array(corpo), {
    headers: { 'Content-Type': tipo, 'Cache-Control': 'public, max-age=600' },
  });
}

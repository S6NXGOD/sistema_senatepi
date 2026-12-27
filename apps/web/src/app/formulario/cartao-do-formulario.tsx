import { moduloAtivo, tenant } from '@/tenant.config';
import {
  ALTURA_DO_CARTAO, LARGURA_DO_CARTAO, carregarSharp, imagemDoCartao, marcaDoCartao, respostaDoDesenho, type Marca,
} from '@/lib/cartao-do-link';
import { cartaoDoFormulario, type CartaoDoFormulario } from '@/lib/formularios-cartao';
import { derivarPaleta } from '@/lib/paleta';
import { lerFormulario } from './link-do-formulario';

/**
 * A IMAGEM DO LINK NO WHATSAPP (1200 × 630).
 *
 * A arte entra INTEIRA, sobre ela mesma desfocada — é nela que a equipe pôs o
 * capricho. Em pé, sobra lado para escrever o quê, quando e onde; deitada,
 * ocupa o cartão e fala sozinha. Sem arte, a cor do formulário.
 */

const MARGEM = 40;
/** Mais larga que isto, não sobra lado para o texto. */
const DEITADA = 1.25;

type Sharp = NonNullable<Awaited<ReturnType<typeof carregarSharp>>>;

interface Lugar { esquerda: number; topo: number; largura: number; altura: number }

/** Onde a arte cabe inteira: à esquerda, se for em pé; no meio, se for deitada. */
function lugarDaArte(largura: number, altura: number): Lugar {
  const deitada = largura / altura >= DEITADA;
  const maxL = deitada ? LARGURA_DO_CARTAO : 560;
  const maxA = deitada ? ALTURA_DO_CARTAO : ALTURA_DO_CARTAO - 2 * MARGEM;
  const escala = Math.min(maxL / largura, maxA / altura);
  const l = Math.round(largura * escala);
  const a = Math.round(altura * escala);
  return { largura: l, altura: a, esquerda: deitada ? Math.round((LARGURA_DO_CARTAO - l) / 2) : MARGEM, topo: Math.round((ALTURA_DO_CARTAO - a) / 2) };
}

async function fundoComArte(sharp: Sharp, arte: Buffer, lugar: Lugar): Promise<Buffer> {
  // Em duas etapas porque o `sharp` só obedece ao ÚLTIMO `resize` de cada uma:
  // numa só, o desfoque saía sobre a imagem grande e o letreiro da arte ficava
  // legível atrás do título. `linear` escurece sem mudar a cor (`modulate`
  // levava o laranja a vinho).
  const desfocar = async () => {
    const pequena = await sharp(arte).resize(150, 79, { fit: 'cover' }).blur(9).toBuffer();
    return sharp(pequena).resize(LARGURA_DO_CARTAO, ALTURA_DO_CARTAO, { fit: 'fill', kernel: 'cubic' }).linear(0.42, 0).toBuffer();
  };
  const [desfocada, inteira] = await Promise.all([desfocar(), sharp(arte).resize(lugar.largura, lugar.altura, { fit: 'fill' }).toBuffer()]);
  return sharp(desfocada).composite([{ input: inteira, left: lugar.esquerda, top: lugar.topo }]).png().toBuffer();
}

/** O título tem até 110 letras: quanto maior, menor a letra. */
function corpoDoTitulo(texto: string, comArte: boolean): number {
  const n = texto.length;
  const tamanho = n <= 28 ? 68 : n <= 50 ? 56 : n <= 80 ? 46 : 38;
  return comArte ? tamanho : Math.round(tamanho * 1.12);
}

function Cartao({ c, marca: { paleta, logo }, lado }: { c: CartaoDoFormulario; marca: Marca; lado: Lugar | null }) {
  const p = (c.cor && derivarPaleta(c.cor)) || paleta;
  return (
    <div
      style={{
        width: LARGURA_DO_CARTAO,
        height: ALTURA_DO_CARTAO,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: lado ? `52px 56px 52px ${lado.esquerda + lado.largura + 52}px` : '56px 72px',
        fontFamily: 'Inter',
        color: '#ffffff',
        ...(lado ? {} : { backgroundImage: `linear-gradient(135deg, ${p['900']} 0%, ${p['800']} 55%, ${p['600']} 100%)` }),
      }}
    >
      {logo ? <img src={logo.src} width={logo.largura} height={logo.altura} /> : <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 2 }}>{tenant.sigla}</div>}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: corpoDoTitulo(c.nome, !!lado), fontWeight: 800, lineHeight: 1.12, letterSpacing: -1 }}>{c.nome}</div>
        {c.quando && <div style={{ fontSize: 30, fontWeight: 600, marginTop: 24 }}>{c.quando}</div>}
        {c.hora && <div style={{ fontSize: 30, fontWeight: 600, marginTop: 4 }}>{c.hora}</div>}
        {c.onde && <div style={{ fontSize: 30, fontWeight: 600, marginTop: 4, color: 'rgba(255,255,255,0.86)' }}>{c.onde}</div>}
      </div>
      <div style={{ display: 'flex' }}>
        <div style={{ display: 'flex', padding: '12px 26px', borderRadius: 999, backgroundColor: '#ffffff', color: p['800'], fontSize: 26, fontWeight: 800 }}>
          Toque para responder
        </div>
      </div>
    </div>
  );
}

/** A resposta de `/formulario/<link>/cartao.jpg`. */
export async function respostaDoCartao(slug: string): Promise<Response> {
  if (!moduloAtivo('formularios')) return new Response('Não encontrado', { status: 404 });
  const [pagina, marca, sharp] = await Promise.all([lerFormulario(slug), marcaDoCartao(), carregarSharp()]);
  const c = cartaoDoFormulario(pagina, tenant);

  const arte = sharp && c.arte ? await imagemDoCartao(c.arte.url) : null;
  if (sharp && arte && c.arte) {
    const lugar = lugarDaArte(c.arte.largura, c.arte.altura);
    const fundo = await fundoComArte(sharp, arte, lugar).catch(() => null);
    if (fundo) {
      const deitada = c.arte.largura / c.arte.altura >= DEITADA;
      return respostaDoDesenho(deitada ? <div style={{ display: 'flex' }} /> : <Cartao c={c} marca={marca} lado={lugar} />, fundo);
    }
  }
  return respostaDoDesenho(<Cartao c={c} marca={marca} lado={null} />, null);
}

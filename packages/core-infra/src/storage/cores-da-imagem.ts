/**
 * AS CORES DE UMA ARTE (27/12/2026) — para o formulário combinar com o cartaz.
 *
 * Quem sobe o convite da festa não sabe o código da cor dele: a tela oferece as
 * que mais aparecem na imagem. Recebe pixels RGB crus; uma miniatura basta.
 *
 * Cinza, branco e preto ficam de fora: são o papel e a letra de quase todo
 * cartaz, e um botão cinza parece desligado.
 */
const FAIXAS = 36; // de 10 em 10 graus de matiz

interface Balde { r: number; g: number; b: number; peso: number; matiz: number }

function matizSaturacaoLuz(r: number, g: number, b: number): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const luz = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, luz];
  const saturacao = d / (1 - Math.abs(2 * luz - 1));
  const bruto = max === x ? (y - z) / d : max === y ? 2 + (z - x) / d : 4 + (x - y) / d;
  return [(bruto * 60 + 360) % 360, saturacao, luz];
}

const distancia = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');

export function coresDominantes(rgb: Uint8Array, quantas = 5): string[] {
  const baldes = new Map<number, Balde>();
  let coloridos = 0;
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    const [r, g, b] = [rgb[i], rgb[i + 1], rgb[i + 2]];
    const [matiz, saturacao, luz] = matizSaturacaoLuz(r, g, b);
    if (saturacao < 0.2 || luz < 0.1 || luz > 0.92) continue;
    coloridos++;
    const faixa = Math.floor(matiz / (360 / FAIXAS));
    const dele = baldes.get(faixa) ?? { r: 0, g: 0, b: 0, peso: 0, matiz };
    // A cor viva pesa mais que a lavada: é a do título, não a da sombra dele.
    dele.r += r * saturacao; dele.g += g * saturacao; dele.b += b * saturacao; dele.peso += saturacao;
    baldes.set(faixa, dele);
  }
  const saida: { cor: string; matiz: number }[] = [];
  for (const x of [...baldes.values()].sort((a, b) => b.peso - a.peso)) {
    // Menos de 1% do que é colorido é ruído da compressão, não cor da arte.
    if (x.peso < coloridos * 0.01) break;
    const [r, g, b] = [x.r / x.peso, x.g / x.peso, x.b / x.peso];
    const matiz = matizSaturacaoLuz(r, g, b)[0];
    if (saida.some((s) => distancia(s.matiz, matiz) < 24)) continue;
    saida.push({ cor: `#${hex(r)}${hex(g)}${hex(b)}`, matiz });
    if (saida.length === quantas) break;
  }
  return saida.map((s) => s.cor);
}

/**
 * O SOM DO LEMBRETE — feito pelo próprio sistema, no navegador (29/11/2026).
 *
 * "O som é do sistema também, nada fora dele." Não há arquivo de áudio nem
 * endereço externo: as duas notas são sintetizadas com a Web Audio API na hora
 * de tocar. Funciona sem internet além da do próprio sistema e não depende de
 * nada que alguém possa trocar por fora.
 *
 * O TIMBRE É DE AVISO, NÃO DE ALARME: duas notas subindo (lá e ré), senoidais,
 * com um harmônico fraco que dá o jeito de sino, ataque curto e cauda de pouco
 * mais de um segundo. Nada de sirene nem de bipe agudo repetido — o som volta
 * a cada 10 minutos, e um som irritante a cada 10 minutos ensina a tirar o
 * volume do computador, que cala também o que importa.
 *
 * O NAVEGADOR SÓ DEIXA TOCAR DEPOIS DE UM TOQUE NA PÁGINA. Quem entra pelo
 * login já tocou (o clique em "Entrar"), e o som sai na hora. Quem abre o
 * sistema com a sessão guardada, ou dá F5, ainda não tocou em nada: o som fica
 * ESPERANDO e sai no primeiro clique ou tecla. O aviso na tela aparece de
 * qualquer jeito — ele não depende de permissão.
 */

export type ResultadoDoSom = 'TOCOU' | 'ESPERANDO_UM_TOQUE' | 'SEM_AUDIO';

/** As duas notas: quando começam (s) e a frequência (Hz). */
export const NOTAS_DO_LEMBRETE = [
  { inicio: 0, frequencia: 880 },
  { inicio: 0.18, frequencia: 1174.66 },
] as const;

/** Volume geral — moderado: ouve-se numa sala sem assustar quem está atendendo. */
export const VOLUME_DO_LEMBRETE = 0.22;

/** Cada nota soa por pouco mais de um segundo, morrendo devagar. */
const DURACAO_DA_NOTA_S = 1.1;

/** O harmônico (oitava acima, bem mais fraco) que dá o timbre de sino. */
const HARMONICOS = [
  { multiplo: 1, peso: 1 },
  { multiplo: 2, peso: 0.18 },
] as const;

/**
 * DESENHA o som num contexto de áudio, a partir de `quando` (segundos do
 * relógio do contexto). Separado de tocar para poder ser conferido sem
 * alto-falante — o teste passa um contexto que só anota.
 */
export function desenharOSom(ctx: BaseAudioContext, quando: number): void {
  const mestre = ctx.createGain();
  mestre.gain.value = VOLUME_DO_LEMBRETE;
  mestre.connect(ctx.destination);
  for (const nota of NOTAS_DO_LEMBRETE) {
    const inicio = quando + nota.inicio;
    for (const h of HARMONICOS) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = nota.frequencia * h.multiplo;
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.0001, inicio);
      envelope.gain.exponentialRampToValueAtTime(h.peso, inicio + 0.015);
      envelope.gain.exponentialRampToValueAtTime(0.0001, inicio + DURACAO_DA_NOTA_S);
      osc.connect(envelope);
      envelope.connect(mestre);
      osc.start(inicio);
      osc.stop(inicio + DURACAO_DA_NOTA_S + 0.05);
    }
  }
}

let contexto: AudioContext | null = null;
/** O som que devia ter tocado e esperou o primeiro toque na página. */
let pendente = false;

function novoContexto(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Construtor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Construtor) return null;
  contexto ??= new Construtor();
  return contexto;
}

/**
 * A página já recebeu um toque? Sem isso o navegador recusa o som — e criar o
 * contexto antes só enche o console de aviso. Navegador sem a pergunta tenta.
 */
export function jaHouveToqueNaPagina(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ativacao = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ativacao ? ativacao.hasBeenActive : true;
}

function tocarAgora(ctx: AudioContext): void {
  desenharOSom(ctx, ctx.currentTime + 0.02);
  pendente = false;
}

export async function tocarLembrete(): Promise<ResultadoDoSom> {
  if (typeof window === 'undefined') return 'SEM_AUDIO';
  if (!jaHouveToqueNaPagina()) {
    pendente = true;
    return 'ESPERANDO_UM_TOQUE';
  }
  const ctx = novoContexto();
  if (!ctx) return 'SEM_AUDIO';
  if (ctx.state !== 'running') {
    // `resume()` pode nunca responder quando o navegador recusa: espera pouco.
    await Promise.race([ctx.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 300))]);
  }
  if (ctx.state !== 'running') {
    pendente = true;
    return 'ESPERANDO_UM_TOQUE';
  }
  tocarAgora(ctx);
  return 'TOCOU';
}

/** Nada mais parado: o som que esperava um toque não tem mais o que avisar. */
export function esquecerOSomPendente(): void {
  pendente = false;
}

export function haSomPendente(): boolean {
  return pendente;
}

/**
 * O TOQUE NA PÁGINA DESTRAVA O ÁUDIO — e toca o que ficou esperando.
 *
 * `resume()` é chamado DENTRO do tratador do toque, sem esperar nada antes: o
 * Safari do iPhone só aceita assim, e é por isso que o áudio de quem tem algo
 * parado já fica destravado no primeiro toque, antes de o próximo aviso chegar.
 * Quem não tem nada parado (`querSom` falso) não abre áudio nenhum.
 *
 * Devolve a função que desliga a escuta.
 */
export function escutarOPrimeiroToque(querSom: () => boolean): () => void {
  if (typeof window === 'undefined') return () => {};
  const eventos = ['pointerdown', 'keydown', 'touchend'] as const;
  const aoTocar = () => {
    if (!pendente && !querSom()) return;
    if (!pendente && contexto?.state === 'running') return;
    const ctx = novoContexto();
    if (!ctx) return;
    void ctx
      .resume()
      .then(() => {
        if (pendente && ctx.state === 'running') tocarAgora(ctx);
      })
      .catch(() => undefined);
  };
  for (const e of eventos) window.addEventListener(e, aoTocar, { capture: true, passive: true });
  return () => {
    for (const e of eventos) window.removeEventListener(e, aoTocar, { capture: true });
  };
}

/**
 * O SOM DO LEMBRETE — conferido sem alto-falante (29/11/2026).
 *
 * Um contexto de áudio de mentira anota o que o sistema mandaria tocar: quais
 * notas, quando, por quanto tempo e com que volume. E um navegador de mentira
 * diz se a página já recebeu um toque — sem isso o navegador de verdade recusa
 * o som, e ele tem de esperar o primeiro clique em vez de se perder.
 */

interface OsciladorAnotado {
  frequencia: number;
  inicio?: number;
  fim?: number;
}

class ContextoQueAnota {
  static ultimo: ContextoQueAnota | null = null;
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 10;
  destination = {};
  osciladores: OsciladorAnotado[] = [];
  ganhos: { valor: number; rampas: [number, number][]; inicial?: [number, number] }[] = [];

  constructor() {
    ContextoQueAnota.ultimo = this;
  }

  resume() {
    this.state = 'running';
    return Promise.resolve();
  }

  createGain() {
    const anotado = { valor: 1, rampas: [] as [number, number][], inicial: undefined as [number, number] | undefined };
    this.ganhos.push(anotado);
    return {
      gain: {
        set value(v: number) { anotado.valor = v; },
        get value() { return anotado.valor; },
        setValueAtTime: (v: number, t: number) => { anotado.inicial = [v, t]; },
        exponentialRampToValueAtTime: (v: number, t: number) => { anotado.rampas.push([v, t]); },
      },
      connect: () => {},
    };
  }

  createOscillator() {
    const anotado: OsciladorAnotado = { frequencia: 0 };
    this.osciladores.push(anotado);
    return {
      type: 'sine',
      frequency: {
        set value(v: number) { anotado.frequencia = v; },
        get value() { return anotado.frequencia; },
      },
      connect: () => {},
      start: (t: number) => { anotado.inicio = t; },
      stop: (t: number) => { anotado.fim = t; },
    };
  }
}

type Tratador = () => void;

function montarNavegador({ jaTocou }: { jaTocou: boolean }) {
  const ouvintes = new Map<string, Tratador[]>();
  const janela = {
    AudioContext: ContextoQueAnota,
    addEventListener: (e: string, fn: Tratador) => ouvintes.set(e, [...(ouvintes.get(e) ?? []), fn]),
    removeEventListener: (e: string, fn: Tratador) => ouvintes.set(e, (ouvintes.get(e) ?? []).filter((f) => f !== fn)),
  };
  Object.defineProperty(globalThis, 'window', { value: janela, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'navigator', {
    value: { userActivation: { hasBeenActive: jaTocou } },
    configurable: true,
    writable: true,
  });
  ContextoQueAnota.ultimo = null;
  return {
    tocarNaPagina: () => (ouvintes.get('pointerdown') ?? []).forEach((fn) => fn()),
    ouvintes,
  };
}

const navegadorOriginal = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  if (navegadorOriginal) Object.defineProperty(globalThis, 'navigator', navegadorOriginal);
  else delete (globalThis as { navigator?: unknown }).navigator;
});

/** Cada teste com o módulo zerado: o som pendente e o contexto são estado do módulo. */
function carregar(): typeof import('./som-do-lembrete') {
  let modulo!: typeof import('./som-do-lembrete');
  jest.isolateModules(() => {
    modulo = require('./som-do-lembrete');
  });
  return modulo;
}

const esvaziarPromessas = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('o desenho do som', () => {
  it('duas notas subindo, curtas, com volume moderado e sem estalo', () => {
    const { desenharOSom, NOTAS_DO_LEMBRETE, VOLUME_DO_LEMBRETE } = carregar();
    const ctx = new ContextoQueAnota();
    desenharOSom(ctx as unknown as BaseAudioContext, 10);

    // Cada nota com a fundamental e um harmônico fraco: quatro osciladores.
    expect(ctx.osciladores).toHaveLength(4);
    const fundamentais = ctx.osciladores.filter((o) => NOTAS_DO_LEMBRETE.some((n) => n.frequencia === o.frequencia));
    expect(fundamentais.map((o) => o.frequencia)).toEqual([880, 1174.66]);
    expect(fundamentais[1].inicio!).toBeGreaterThan(fundamentais[0].inicio!);

    // Começa onde foi pedido e acaba em menos de um segundo e meio.
    expect(Math.min(...ctx.osciladores.map((o) => o.inicio!))).toBe(10);
    expect(Math.max(...ctx.osciladores.map((o) => o.fim!)) - 10).toBeLessThanOrEqual(1.5);

    // O volume geral é moderado — aviso, não alarme.
    expect(VOLUME_DO_LEMBRETE).toBeLessThanOrEqual(0.3);
    expect(ctx.ganhos[0].valor).toBe(VOLUME_DO_LEMBRETE);

    // Cada envelope nasce quase em silêncio (sem estalo) e morre quase em silêncio.
    for (const g of ctx.ganhos.slice(1)) {
      expect(g.inicial?.[0]).toBeLessThan(0.001);
      expect(g.rampas.at(-1)?.[0]).toBeLessThan(0.001);
    }
  });

  /** "O som é do sistema também, nada fora dele": nenhum arquivo, nenhum endereço. */
  it('não busca nada fora do sistema', () => {
    const fonte = require('node:fs').readFileSync(require('node:path').join(__dirname, 'som-do-lembrete.ts'), 'utf8') as string;
    const codigo = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    expect(codigo).not.toMatch(/new Audio\(|\.mp3|\.wav|\.ogg|https?:\/\/|fetch\(/);
  });
});

describe('o navegador só deixa tocar depois de um toque', () => {
  it('quem entrou pelo login já tocou: o som sai na hora', async () => {
    montarNavegador({ jaTocou: true });
    const som = carregar();
    await expect(som.tocarLembrete()).resolves.toBe('TOCOU');
    expect(ContextoQueAnota.ultimo?.osciladores).toHaveLength(4);
    expect(som.haSomPendente()).toBe(false);
  });

  /** F5 ou sessão guardada: nada de áudio (nem aviso no console) até o primeiro clique. */
  it('sem toque, o som espera — e sai no primeiro clique', async () => {
    const nav = montarNavegador({ jaTocou: false });
    const som = carregar();
    const pararDeEscutar = som.escutarOPrimeiroToque(() => true);

    await expect(som.tocarLembrete()).resolves.toBe('ESPERANDO_UM_TOQUE');
    expect(ContextoQueAnota.ultimo).toBeNull();
    expect(som.haSomPendente()).toBe(true);

    nav.tocarNaPagina();
    await esvaziarPromessas();
    expect(ContextoQueAnota.ultimo?.state).toBe('running');
    expect(ContextoQueAnota.ultimo?.osciladores).toHaveLength(4);
    expect(som.haSomPendente()).toBe(false);

    // Um clique a mais não toca de novo: o aviso é um só.
    nav.tocarNaPagina();
    await esvaziarPromessas();
    expect(ContextoQueAnota.ultimo?.osciladores).toHaveLength(4);
    pararDeEscutar();
  });

  /** Resolveu tudo antes de clicar: o som que esperava não tem mais o que avisar. */
  it('o som esquecido não toca no clique seguinte', async () => {
    const nav = montarNavegador({ jaTocou: false });
    const som = carregar();
    som.escutarOPrimeiroToque(() => false);
    await som.tocarLembrete();
    som.esquecerOSomPendente();
    nav.tocarNaPagina();
    await esvaziarPromessas();
    expect(ContextoQueAnota.ultimo).toBeNull();
  });

  /** Quem não tem nada parado não abre áudio nenhum ao clicar. */
  it('sem nada parado, o clique não abre áudio', async () => {
    const nav = montarNavegador({ jaTocou: false });
    const som = carregar();
    som.escutarOPrimeiroToque(() => false);
    nav.tocarNaPagina();
    await esvaziarPromessas();
    expect(ContextoQueAnota.ultimo).toBeNull();
  });

  /** O navegador recusa em silêncio (`resume` nunca responde): o som espera, não trava. */
  it('recusa muda vira espera, sem travar', async () => {
    montarNavegador({ jaTocou: true });
    const som = carregar();
    const original = ContextoQueAnota.prototype.resume;
    ContextoQueAnota.prototype.resume = function () {
      return new Promise<void>(() => {});
    };
    try {
      await expect(som.tocarLembrete()).resolves.toBe('ESPERANDO_UM_TOQUE');
      expect(som.haSomPendente()).toBe(true);
    } finally {
      ContextoQueAnota.prototype.resume = original;
    }
  });

  it('fora do navegador, não faz nada', async () => {
    const som = carregar();
    await expect(som.tocarLembrete()).resolves.toBe('SEM_AUDIO');
  });
});

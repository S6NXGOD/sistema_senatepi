import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';
import { tenant } from './src/tenant.config';
import { ANIMACOES, CURVAS_TAILWIND, DURACOES_TAILWIND, KEYFRAMES } from './src/lib/movimento';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/app/**/*.{ts,tsx}',
    './src/lib/**/*.{ts,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: { '2xl': '1400px' },
    },
    extend: {
      colors: {
        /**
         * Paleta da MARCA — lida em TEMPO DE EXECUÇÃO, de variáveis CSS.
         *
         * Antes esta escala se chamava `senatepi` e estava escrita aqui. Com o
         * nome do cliente na classe de cor (`bg-senatepi-800`), trocar de
         * cliente exigiria caçar 871 usos pelo código. Depois passou a ser
         * `tenant.paleta`, compilada — e trocar a cor exigia um deploy.
         *
         * Agora o valor sai de `--brand-N`, que o layout emite com o padrão da
         * instalação e a tela de Identidade Visual sobrescreve. Trocar a cor
         * do sindicato deixou de exigir programador.
         *
         * POR QUE CANAIS (`27 127 10`) E NÃO HEXADECIMAL: é o que permite ao
         * Tailwind compor opacidade. Com `#1B7F0A` dentro da variável, as
         * dezenas de `bg-brand-400/20` e `dark:bg-brand-900/30` que existem no
         * código produziriam CSS inválido e a cor simplesmente sumiria.
         */
        brand: Object.fromEntries(
          Object.keys(tenant.paleta).map((tom) => [
            tom,
            `rgb(var(--brand-${tom}) / <alpha-value>)`,
          ]),
        ),
        cinza: {
          claro: '#F5F7FA',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      /*
        MOVIMENTO — tudo sai de `src/lib/movimento.ts`, a fonte única de
        duração e curva. `fade-in` fica só porque a página pública da colônia
        ainda o usa; animação nova entra por lá, não aqui.
      */
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        ...KEYFRAMES,
      },
      animation: {
        'fade-in': 'fade-in 0.4s ease-out',
        ...ANIMACOES,
      },
      transitionDuration: DURACOES_TAILWIND,
      transitionTimingFunction: CURVAS_TAILWIND,
    },
  },
  plugins: [
    require('tailwindcss-animate'),
    /**
     * `lote-largo:` (24/12/2026) — a linha do lote da colônia só deita quando a
     * LISTA de lotes tem espaço, não quando a TELA tem: a prévia ao lado e a
     * barra lateral mudam a largura sem mudar a tela, e a linha deitada vazava
     * do cartão em 1366 px e no tablet. A lista declara o contêiner `lotes`.
     */
    plugin(({ addVariant }) => addVariant('lote-largo', '@container lotes (min-width: 46rem)')),
  ],
};

export default config;

import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        paper: 'rgb(var(--paper) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        sunken: 'rgb(var(--sunken) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        copper: 'rgb(var(--copper) / <alpha-value>)',
      },
      fontFamily: {
        sans: [
          '"Microsoft YaHei"',
          '"微软雅黑"',
          '"Microsoft YaHei UI"',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Source Han Sans SC"',
          'system-ui',
          'sans-serif',
        ],
        // The workbench no longer relies on a serif display face: YaHei is the
        // house face, and hierarchy comes from weight, size and tracking.
        serif: [
          '"Microsoft YaHei"',
          '"微软雅黑"',
          '"Microsoft YaHei UI"',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Source Han Sans SC"',
          'sans-serif',
        ],
        mono: ['ui-monospace', 'SFMono-Regular', 'JetBrains Mono', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        neu: 'var(--shadow-neu)',
        'neu-sm': 'var(--shadow-neu-sm)',
        'neu-lg': 'var(--shadow-neu-lg)',
        inset: 'var(--shadow-inset)',
        'inset-sm': 'var(--shadow-inset-sm)',
      },
      /**
       * Semantic type scale. Components should use these names instead of
       * ad-hoc pixel sizes so the hierarchy stays stable across pages.
       */
      fontSize: {
        display: ['30px', { lineHeight: '1.2', letterSpacing: '0.005em' }],
        title: ['20px', { lineHeight: '1.35', letterSpacing: '0.005em' }],
        section: ['14px', { lineHeight: '1.45' }],
        body: ['13.5px', { lineHeight: '1.55' }],
        small: ['12.5px', { lineHeight: '1.5' }],
        meta: ['11.5px', { lineHeight: '1.45' }],
        micro: ['10.5px', { lineHeight: '1.4' }],
        large: ['15px', { lineHeight: '1.5' }],
        subtitle: ['17px', { lineHeight: '1.4' }],
        headline: ['24px', { lineHeight: '1.25' }],
      },
      borderRadius: {
        xl2: '1.25rem',
        control: '0.75rem',
        card: '1rem',
        panel: '1.25rem',
        modal: '1.625rem',
      },
      transitionTimingFunction: {
        weave: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(-3px) rotate(-2deg)' },
          '50%': { transform: 'translateY(3px) rotate(2deg)' },
        },
        drift: {
          '0%, 100%': { opacity: '0.55', transform: 'translateY(0)' },
          '50%': { opacity: '0.9', transform: 'translateY(-6px)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.8s ease-in-out infinite',
        float: 'float 6s ease-in-out infinite',
        drift: 'drift 7s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;

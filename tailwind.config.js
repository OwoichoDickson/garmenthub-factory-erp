/** @type {import('tailwindcss').Config} */

// Palettes driven by CSS variables (see src/styles/palette.css) so old pages can be re-mapped.
const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']
const varPalette = (name) =>
  Object.fromEntries(SHADES.map((s) => [s, `rgb(var(--${name}-${s}) / <alpha-value>)`]))
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        slate: varPalette('slate'),
        red: varPalette('red'),
        amber: varPalette('amber'),
        emerald: varPalette('emerald'),
        blue: varPalette('blue'),
        violet: varPalette('violet'),

        // Design tokens (light/dark aware, defined in src/index.css)
        canvas: token('canvas'),
        surface: { DEFAULT: token('surface'), 2: token('surface-2'), 3: token('surface-3') },
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        ink: { DEFAULT: token('ink'), 2: token('ink-2'), 3: token('ink-3') },
        brand: { DEFAULT: token('brand'), strong: token('brand-strong'), soft: token('brand-soft'), ink: token('brand-ink') },
        good: { DEFAULT: token('good'), soft: token('good-soft') },
        warn: { DEFAULT: token('warn'), soft: token('warn-soft') },
        bad: { DEFAULT: token('bad'), soft: token('bad-soft') },

        // Legacy names used by pages not yet redesigned
        panel: token('surface'),
        accent: { DEFAULT: token('brand'), soft: 'rgb(var(--brand) / 0.12)' },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgb(16 24 40 / 0.04), 0 1px 3px rgb(16 24 40 / 0.06)',
        pop: '0 16px 40px -12px rgb(16 24 40 / 0.25), 0 4px 10px -4px rgb(16 24 40 / 0.10)',
        glass: '0 1px 2px rgb(16 24 40 / 0.04), 0 1px 3px rgb(16 24 40 / 0.06)',
      },
    },
  },
  plugins: [],
}

import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    container: {
      center: true,
      padding: { DEFAULT: '1rem', sm: '1.5rem', lg: '2rem' },
      screens: { '2xl': '1280px' },
    },
    extend: {
      fontFamily: {
        sans: ['Vazirmatn', 'Tahoma', 'Segoe UI', 'sans-serif'],
        en: ['Inter', 'Vazirmatn', 'sans-serif'],
      },
      colors: {
        cream: '#f7f1e0',
        paper: '#fffcef',
        ink: '#2b3049',
        night: {
          950: '#07090d',
          900: '#0b0d12',
          850: '#10131a',
          800: '#151923',
          700: '#1a1f2b',
          600: '#202634',
        },
        gold: {
          100: '#fff3d3',
          200: '#f4d99c',
          300: '#e6bf73',
          400: '#d2a34f',
          500: '#c99a45',
          600: '#a97b2e',
        },
      },
      boxShadow: {
        soft: '0 28px 70px -40px rgba(0, 0, 0, .75)',
        card: '0 24px 60px -36px rgba(0, 0, 0, .7)',
        gold: '0 20px 48px -20px rgba(230, 191, 115, .6)',
      },
    },
  },
  plugins: [animate],
};

export default config;

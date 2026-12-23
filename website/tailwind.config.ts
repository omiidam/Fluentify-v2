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
        cream: '#fbf7ec',
        paper: '#f7f1e0',
        ink: '#20263d',
        olive: {
          50: '#f4f7e8',
          100: '#e6edcf',
          200: '#ccdba2',
          300: '#aec36e',
          400: '#8fa547',
          500: '#728a32',
          600: '#596f25',
          700: '#44561f',
          800: '#38481d',
          900: '#2f3d1c',
          950: '#19210e',
        },
        amber: {
          50: '#fff9e8',
          100: '#fff0c2',
          200: '#ffe08a',
          300: '#f8ca56',
          400: '#eeb43a',
          500: '#d99720',
          600: '#b97615',
          700: '#935813',
          800: '#784715',
          900: '#643b14',
        },
        clay: {
          50: '#fdf4f1',
          100: '#fbe6df',
          200: '#f4cbc0',
          300: '#e9a696',
          400: '#d97f6c',
          500: '#c45f4d',
          600: '#a8483b',
          700: '#8a3a32',
          800: '#71322d',
          900: '#5e2c29',
        },
        teal: {
          50: '#eefbf7',
          100: '#d3f5e9',
          200: '#a9e9d5',
          300: '#72d5bc',
          400: '#3eb99e',
          500: '#239c84',
          600: '#197e6c',
          700: '#176457',
          800: '#175047',
          900: '#16433d',
        },
      },
      boxShadow: {
        soft: '0 24px 60px -30px rgba(56, 72, 29, .38)',
        card: '0 16px 40px -24px rgba(32, 38, 61, .28)',
        glow: '0 0 0 1px rgba(238, 180, 58, .28), 0 24px 70px -30px rgba(238, 180, 58, .5)',
      },
      keyframes: {
        aurora: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-12px)' },
        },
        'float-soft': {
          '0%, 100%': { transform: 'translateY(0) rotate(0deg)' },
          '50%': { transform: 'translateY(-8px) rotate(1.5deg)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        shine: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        'spin-slow': {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '0.9', transform: 'scale(1.05)' },
        },
      },
      animation: {
        aurora: 'aurora 14s ease-in-out infinite',
        float: 'float 6s ease-in-out infinite',
        'float-soft': 'float-soft 8s ease-in-out infinite',
        marquee: 'marquee 34s linear infinite',
        shine: 'shine 3.8s linear infinite',
        'spin-slow': 'spin-slow 26s linear infinite',
        'pulse-soft': 'pulse-soft 5s ease-in-out infinite',
      },
    },
  },
  plugins: [animate],
};

export default config;

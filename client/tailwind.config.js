/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        limefront: '#d9ff3f',
        frontis: '#144d3c',
        cancha: '#1f55a5',
      },
      fontFamily: {
        display: ['"Space Grotesk"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        hud: '0 8px 32px rgba(6, 15, 29, 0.45)',
      },
    },
  },
  plugins: [],
};

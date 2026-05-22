/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        zona: {
          oeste: '#2563eb',
          norte: '#16a34a',
          sur: '#dc2626',
          caba: '#9333ea',
          interior: '#ea580c',
          resto: '#64748b',
        },
      },
    },
  },
  plugins: [],
};

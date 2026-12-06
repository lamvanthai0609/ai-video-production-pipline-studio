/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    borderRadius: {
      none: '0px',
      xs: '2px',
      sm: '2px',
      DEFAULT: '3px',
      md: '4px',
      lg: '4px',
      xl: '10px',
      '2xl': '12px',
      '3xl': '14px',
      full: '9999px',
    },
    extend: {
      colors: {
        studio: {
          950: 'rgb(var(--studio-950) / <alpha-value>)',
          900: 'rgb(var(--studio-900) / <alpha-value>)',
          850: 'rgb(var(--studio-850) / <alpha-value>)',
          800: 'rgb(var(--studio-800) / <alpha-value>)',
          700: 'rgb(var(--studio-700) / <alpha-value>)',
          600: 'rgb(var(--studio-600) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
}

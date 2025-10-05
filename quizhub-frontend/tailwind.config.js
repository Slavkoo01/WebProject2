export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        body: '#1A1A1A',
        card: '#2A2A2A',
        'alt-card': '#363636',
        'text-main': '#FFFFFF',
        'text-muted': '#A3A3A3',
        'accent-green': '#16883E',
      },
      backgroundImage: {
        'gradient-primary-bg': 'linear-gradient(90deg, #0066FF 0%, #0080FF 100%)',
        'gradient-primary': 'linear-gradient(90deg, #0080FF 0%, #00A3FF 100%)',
      },
    },
  },
  plugins: ["daisyui"],
  daisyui: {
    themes: ["light", "dark", "cupcake"],
  },
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  // Evitamos preflight para no romper los componentes legacy existentes.
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        jg: {
          DEFAULT: "#FF7900",
          dark: "#E56700",
          soft: "#FFF3E8",
        },
        lienzo: "#F8F9FB",
        superficie: "#FFFFFF",
        tinta: "#20242B",
        exito: "#22C55E",
        alerta: "#EF4444",
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "system-ui", "-apple-system", "sans-serif"],
      },
      boxShadow: {
        suave: "0 8px 24px rgba(16, 24, 40, 0.06)",
        tarjeta: "0 12px 32px rgba(16, 24, 40, 0.08)",
      },
      borderRadius: {
        jg: "18px",
      },
    },
  },
  plugins: [],
};

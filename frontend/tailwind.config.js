/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: "#1B4332",
          50: "#EEF5F1",
          100: "#D8E8DF",
          200: "#B1D1BF",
          300: "#82B59A",
          400: "#4E8E6E",
          500: "#2D6A4F",
          600: "#1B4332",
          700: "#143326",
          800: "#0E241B",
          900: "#081610",
        },
        ivory: "#FAF8F3",
        cream: "#F3EFE6",
        sage: {
          DEFAULT: "#749C84",
          light: "#DCE6DF",
          muted: "#5A7364",
        },
        charcoal: {
          DEFAULT: "#1F2421",
          muted: "#55605A",
        },
        amberwarm: {
          DEFAULT: "#D96B27",
          light: "#FDF1E8",
          hover: "#C25B1B",
        },
      },
      fontFamily: {
        display: ['"Fraunces"', "Georgia", "serif"],
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 4px 24px -6px rgba(27, 67, 50, 0.08)",
        card: "0 1px 3px rgba(27, 67, 50, 0.06), 0 10px 30px -12px rgba(27, 67, 50, 0.1)",
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.25rem",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

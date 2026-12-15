/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#050505",
          900: "#0a0a0a",
          850: "#0e0e0e",
          800: "#121212",
          750: "#171717",
          700: "#1f1f1f",
          600: "#2a2a2a",
        },
        mint: {
          DEFAULT: "#21ffc0",
          dim: "rgba(33, 255, 192, 0.14)",
          glow: "rgba(33, 255, 192, 0.35)",
        },
        signal: {
          cyan: "#38bdf8",
          amber: "#f59e0b",
          coral: "#fb7185",
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      letterSpacing: {
        display: "-0.025em",
      },
      boxShadow: {
        tactile:
          "inset 0 1px 0 0 rgba(255, 255, 255, 0.06), 0 10px 30px -12px rgba(0, 0, 0, 0.75)",
        "tactile-sm":
          "inset 0 1px 0 0 rgba(255, 255, 255, 0.06), 0 4px 14px -4px rgba(0, 0, 0, 0.65)",
        "mint-glow":
          "0 0 0 1px rgba(33, 255, 192, 0.35), 0 0 24px -4px rgba(33, 255, 192, 0.32)",
      },
    },
  },
  plugins: [],
};

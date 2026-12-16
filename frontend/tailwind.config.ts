import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: "#090d16",
          panel: "#111827",
          border: "#1f2937",
          accent: "#10b981",
          cyan: "#06b6d4",
        },
      },
    },
  },
  plugins: [],
};

export default config;


/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        surface2: "var(--bg-surface2)",
        line: "var(--border-line)",
        ink: "var(--text-ink)",
        muted: "var(--text-muted)",
        brand: {
          DEFAULT: "var(--accent-brand)",
          hover: "var(--accent-brand-hover)",
          soft: "var(--accent-brand-soft)",
          text: "var(--accent-brand-text)",
          ink: "var(--accent-brand-ink)",
        },
        star: "var(--accent-star)",
        ok: {
          DEFAULT: "var(--accent-ok)",
          soft: "var(--accent-ok-soft)",
        },
        bad: {
          DEFAULT: "var(--accent-bad)",
          soft: "var(--accent-bad-soft)",
        },
      },
      borderRadius: {
        action: "var(--radius-action)",
        chip: "var(--radius-chip)",
        tile: "var(--radius-tile)",
        nav: "var(--radius-nav)",
        input: "var(--radius-input)",
        card: "var(--radius-card)",
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Apple SD Gothic Neo",
          "Noto Sans KR",
          "Malgun Gothic",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 2px 10px rgba(0, 0, 0, 0.08)",
        "card-dark": "0 8px 28px rgba(0, 0, 0, 0.35)",
      },
    },
  },
  plugins: [],
};

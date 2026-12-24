/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#0e1014",
        surface: "#16191f",
        surface2: "#1f242c",
        line: "#2b313c",
        mint: {
          DEFAULT: "#5eead4",
          bright: "#6ef3df",
          dim: "#2dd4bf",
          soft: "rgba(94, 234, 212, 0.14)",
        },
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
    },
  },
  plugins: [],
};

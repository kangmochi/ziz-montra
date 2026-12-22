import type { Config } from "tailwindcss";

// Tailwind v4 uses CSS-first configuration. This content map is kept as a
// convenience for editors and for a future CSS @config reference.
export default {
  content: ["./src/app/**/*.{ts,tsx}", "./src/components/**/*.{ts,tsx}"],
  theme: { extend: {} },
  plugins: [],
} satisfies Config;

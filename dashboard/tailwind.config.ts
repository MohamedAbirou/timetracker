/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    // Tremor dist files still get scanned for non-color structural classes.
    // Color classes however are built via runtime template literals (e.g.
    //   `fill-${colorName}-${shade}`) which Tailwind JIT cannot see — those
    // are handled by the safelist below instead.
    "./node_modules/@tremor/**/*.{js,ts,jsx,tsx}",
  ],
  safelist: [
    // ─────────────────────────────────────────────────────────────────────────
    // Tremor v3 generates color utility classes at runtime via JS template
    // string interpolation (`fill-${color}-${shade}`) so Tailwind's JIT
    // scanner never sees them as static strings and purges them.
    //
    // This safelist forces Tailwind to emit every combination of:
    //   property × color × shade   (+ dark / hover / data-[selected] variants)
    // that Tremor could produce — covering DonutChart, BarChart, AreaChart,
    // SparkAreaChart, and every other Tremor vis component.
    // ─────────────────────────────────────────────────────────────────────────
    {
      pattern:
        /^(bg|text|border|ring|stroke|fill)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(50|100|200|300|400|500|600|700|800|900)$/,
      variants: ["dark", "hover", "data-[selected]"],
    },
    // Opacity modifiers Tremor uses on background colors (e.g. bg-indigo-500/20)
    {
      pattern:
        /^(bg|text)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(50|100|200|300|400|500|600|700|800|900)\/(10|20|25|30|40|50)$/,
    },
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: "var(--color-brand-primary)",
          secondary: "var(--color-brand-secondary)",
          accent: "var(--color-brand-accent)",
        },
        surface: {
          base: "var(--color-surface-base)",
          raised: "var(--color-surface-raised)",
          card: "var(--color-surface-card)",
          overlay: "var(--color-surface-overlay)",
          hover: "var(--color-surface-hover)",
        },
        border: {
          DEFAULT: "var(--color-border-default)",
          subtle: "var(--color-border-subtle)",
          focus: "var(--color-border-focus)",
        },
        text: {
          primary: "var(--color-text-primary)",
          secondary: "var(--color-text-secondary)",
          muted: "var(--color-text-muted)",
        },
        signal: {
          high: "var(--color-signal-high)",
          mid: "var(--color-signal-mid)",
          low: "var(--color-signal-low)",
          idle: "var(--color-signal-idle)",
          error: "var(--color-signal-error)",
          success: "var(--color-signal-success)",
          warning: "var(--color-signal-warning)",
        },
        category: {
          productivity: "var(--color-cat-productivity)",
          communication: "var(--color-cat-communication)",
          browsing: "var(--color-cat-browsing)",
          design: "var(--color-cat-design)",
          documents: "var(--color-cat-documents)",
          entertainment: "var(--color-cat-entertainment)",
          other: "var(--color-cat-other)",
        },
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      boxShadow: {
        card: "var(--shadow-card)",
        "glow-brand": "var(--shadow-glow-brand)",
      },
    },
  },
  plugins: [],
};

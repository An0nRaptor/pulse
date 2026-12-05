/** @type {import('tailwindcss').Config} */
const v = name => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (prefix, steps) => Object.fromEntries(steps.map(s => [s, v(`${prefix}-${s}`)]));

export default {
    // Dark mode follows the "dark" class on <html> (set before first paint
    // in index.html). Colours below are CSS variables that swap with it.
    darkMode: "class",
    content: ["./index.html", "./src/**/*.{js,jsx}"],
    theme: {
        extend: {
            fontFamily: {
                sans: ["Inter Variable", "Inter", "system-ui", "sans-serif"],
                mono: ["ui-monospace", "SFMono-Regular", "Consolas", "monospace"]
            },
            colors: {
                slate: scale("slate", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
                brand: scale("brand", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
                // Cards, inputs, the header: white in light mode.
                surface: v("surface"),
                // "Better" text (delta down, budget met).
                success: v("success")
            },
            maxWidth: { page: "80rem" }
        }
    },
    plugins: []
};

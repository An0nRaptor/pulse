/** @type {import('tailwindcss').Config} */
export default {
    content: ["./index.html", "./src/**/*.{js,jsx}"],
    theme: {
        extend: {
            fontFamily: {
                sans: ["Inter Variable", "Inter", "system-ui", "sans-serif"],
                mono: ["ui-monospace", "SFMono-Regular", "Consolas", "monospace"]
            },
            colors: {
                brand: {
                    50: "#f3f1fe",
                    100: "#e7e3fc",
                    200: "#d0c8f8",
                    300: "#ad9ff2",
                    400: "#8a74ea",
                    500: "#6a4ce2",
                    600: "#5a3bd0",
                    700: "#4a2fae",
                    800: "#3d288d",
                    900: "#332470"
                }
            },
            maxWidth: { page: "80rem" }
        }
    },
    plugins: []
};

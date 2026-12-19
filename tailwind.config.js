/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                background: "var(--app-bg)",
                surface: "var(--app-panel)",
                primary: "#ffb38b",
                secondary: "#64748b",  // Slate 500
                accent: "#8b5cf6",     // Violet 500
                danger: "#ef4444",     // Red 500
                success: "#22c55e",    // Green 500
                slate: {
                    50: "#fff8f1",
                    100: "#f7eee7",
                    200: "#eee2da",
                    300: "#dbcbc0",
                    400: "#c1afa4",
                    500: "#ac988b",
                    600: "#938074",
                    700: "#493c34",
                    800: "#2b2420",
                    900: "#191512",
                    950: "#100d0b",
                },
            },
            fontFamily: {
                sans: ['Inter', 'system-ui', 'sans-serif'],
            },
        },
    },
    plugins: [],
}

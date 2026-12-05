import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
// Self-hosted variable font: no render-blocking request to Google Fonts.
import "@fontsource-variable/inter";
import "./index.css";
import App from "./App.jsx";
import { AuthProvider } from "./auth.jsx";

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <BrowserRouter>
            <AuthProvider>
                <App />
            </AuthProvider>
        </BrowserRouter>
    </StrictMode>
);

import React from "react";
import { createRoot } from "react-dom/client";
import "sweetalert2/dist/sweetalert2.min.css";
import App from "./App";

const rootElement = document.getElementById("root");
if (rootElement) {
    const openaiConfigured = rootElement.dataset.openaiConfigured === "true";
    const openaiModel = rootElement.dataset.openaiModel || "gpt-4o-mini";

    createRoot(rootElement).render(
        <React.StrictMode>
            <App openaiConfigured={openaiConfigured} openaiModel={openaiModel} />
        </React.StrictMode>
    );
}

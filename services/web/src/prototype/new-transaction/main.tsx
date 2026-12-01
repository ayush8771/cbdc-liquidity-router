import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../vendor/styles/globals.css";
import "../shared/palette.css";
import "../shared/shadcn-theme.css";
import "../typography/typography.css";
import { ProtoNewTransaction } from "./ProtoNewTransaction";

// DESIGN PROTOTYPE: no router, no auth, no API client, and no submission. It renders local preview data only.
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <ProtoNewTransaction />
  </StrictMode>,
);

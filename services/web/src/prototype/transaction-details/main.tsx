import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../vendor/styles/globals.css";
import "../shared/palette.css";
import "../shared/shadcn-theme.css";
import "../typography/typography.css";
import { ProtoTransactionDetails } from "./ProtoTransactionDetails";

// DESIGN PROTOTYPE: no router, no auth, no API client, and no transaction action. It renders the app's local preview records only.
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <ProtoTransactionDetails />
  </StrictMode>,
);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../vendor/styles/globals.css";
import "../shared/palette.css";
import "../shared/shadcn-theme.css";
import "../typography/typography.css";
import { ProtoCompare } from "./ProtoCompare";

// DESIGN PROTOTYPE: no router, no auth, no API client, and nothing is submitted. It renders the shared comparison fixture only.
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <ProtoCompare />
  </StrictMode>,
);

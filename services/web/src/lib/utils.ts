import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// shadcn/ui's cn(). twMerge is taught this project's custom scales (tailwind.config.ts) so that, e.g.,
// `text-ui` is merged as a font size, not mistaken for a text colour and dropped.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["meta", "eyebrow", "ui", "body-xs", "body-sm", "body", "subheading", "title", "heading-sm", "heading", "heading-lg", "display"] }],
      rounded: [{ rounded: ["card", "hero", "pill", "indicator"] }],
      shadow: [{ shadow: ["subtle", "glow"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

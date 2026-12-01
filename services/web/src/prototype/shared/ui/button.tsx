import type { Ref } from "react";
import { Button as ShadcnButton, buttonVariants, type ButtonProps } from "./shadcn/button";

/*
 * The official shadcn/ui Button (./shadcn/button), themed by shadcn-theme.css. This wrapper only keeps the
 * prototype's old default of type="button", so a Button inside a form never submits it by accident.
 */
export { buttonVariants, type ButtonProps };

export function Button({ type, asChild, ...rest }: ButtonProps & { ref?: Ref<HTMLButtonElement> }) {
  return <ShadcnButton asChild={asChild} type={asChild ? type : (type ?? "button")} {...rest} />;
}

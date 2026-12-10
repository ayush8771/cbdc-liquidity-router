import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Badge } from "../src/components/ui/Badge";
import { Card } from "../src/components/ui/Card";
import { Input } from "../src/components/ui/Input";
import { Select } from "../src/components/ui/Select";
import { MeterBar } from "../src/components/ui/MeterBar";
import { Tooltip } from "../src/components/ui/Tooltip";

describe("Tooltip", () => {
  const renderTip = () =>
    render(
      <>
        <Tooltip content="Extra detail">{(trigger) => <button {...trigger}>Fee</button>}</Tooltip>
        <button>Elsewhere</button>
      </>,
    );

  it("describes the trigger through aria-describedby and is in the DOM before it opens", () => {
    renderTip();
    const tip = screen.getByRole("tooltip", { hidden: true });
    expect(screen.getByRole("button", { name: "Fee" })).toHaveAttribute("aria-describedby", tip.id);
    expect(tip).toHaveTextContent("Extra detail");
    expect(tip).toHaveClass("invisible");
  });

  it("opens on keyboard focus and closes on blur", async () => {
    renderTip();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Fee" })).toHaveFocus();
    expect(screen.getByRole("tooltip")).not.toHaveClass("invisible");
    await userEvent.tab();
    expect(screen.getByRole("tooltip", { hidden: true })).toHaveClass("invisible");
  });

  it("closes on Escape without moving focus", async () => {
    renderTip();
    await userEvent.tab();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("tooltip", { hidden: true })).toHaveClass("invisible");
    expect(screen.getByRole("button", { name: "Fee" })).toHaveFocus();
  });

  it("opens on hover and stays open while the pointer is over the tooltip", async () => {
    renderTip();
    await userEvent.hover(screen.getByRole("button", { name: "Fee" }));
    expect(screen.getByRole("tooltip")).not.toHaveClass("invisible");
    await userEvent.unhover(screen.getByRole("button", { name: "Fee" }));
    await userEvent.hover(screen.getByRole("tooltip"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(screen.getByRole("tooltip")).not.toHaveClass("invisible");
  });

  it("dismisses a hover-only tooltip with Escape", async () => {
    renderTip();
    await userEvent.hover(screen.getByRole("button", { name: "Fee" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("tooltip", { hidden: true })).toHaveClass("invisible");
  });

  it("keeps the tooltip inside the viewport", async () => {
    // jsdom has no layout: give the trigger a rect at the far left edge and the tooltip a width.
    const rects = new Map<string, DOMRect>();
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      const found = this.getAttribute("role") === "tooltip" ? rects.get("tip") : rects.get("trigger");
      return found ?? original.call(this);
    };
    rects.set("trigger", { top: 200, bottom: 220, left: 0, right: 20, width: 20, height: 20, x: 0, y: 200, toJSON() {} } as DOMRect);
    rects.set("tip", { top: 0, bottom: 40, left: 0, right: 200, width: 200, height: 40, x: 0, y: 0, toJSON() {} } as DOMRect);
    try {
      renderTip();
      await userEvent.tab();
      const style = screen.getByRole("tooltip").getAttribute("style") ?? "";
      expect(style).toContain("left: 8px");
    } finally {
      Element.prototype.getBoundingClientRect = original;
    }
  });
});

describe("MeterBar", () => {
  it("exposes an accessible name, range and value text", () => {
    render(<MeterBar label="Executed amount" value={25} max={100} valueText="$25" />);
    const meter = screen.getByRole("meter", { name: "Executed amount" });
    expect(meter).toHaveAttribute("aria-valuemin", "0");
    expect(meter).toHaveAttribute("aria-valuemax", "100");
    expect(meter).toHaveAttribute("aria-valuenow", "25");
    expect(meter).toHaveAttribute("aria-valuetext", "$25");
    expect(screen.getAllByText("$25")).toHaveLength(1); // visible, not hover-only
  });

  it("uses the scale the caller gives it, so bars on one scale are comparable", () => {
    render(
      <>
        <MeterBar label="A" value={50} max={200} valueText="50" />
        <MeterBar label="B" value={100} max={200} valueText="100" />
      </>,
    );
    const widths = screen.getAllByRole("meter").map((m) => (m.firstElementChild as HTMLElement).style.width);
    expect(widths).toEqual(["25%", "50%"]);
  });

  it("clamps out-of-range values and draws nothing for an invalid scale", () => {
    render(
      <>
        <MeterBar label="Over" value={500} max={100} valueText="500" />
        <MeterBar label="Bad scale" value={5} max={0} valueText="5" />
        <MeterBar label="Not a number" value={Number.NaN} max={10} valueText="n/a" />
      </>,
    );
    const widths = screen.getAllByRole("meter").map((m) => (m.firstElementChild as HTMLElement).style.width);
    expect(widths).toEqual(["100%"]);
    expect(screen.queryByRole("meter", { name: "Bad scale" })).toBeNull();
    expect(screen.queryByRole("meter", { name: "Not a number" })).toBeNull();
  });

  it("does not change colour with the value", () => {
    render(
      <>
        <MeterBar label="Low" value={1} max={100} valueText="1" />
        <MeterBar label="High" value={99} max={100} valueText="99" />
      </>,
    );
    const [low, high] = screen.getAllByRole("meter").map((m) => (m.firstElementChild as HTMLElement).className);
    expect(low).toBe(high);
  });
});

describe("additive variants", () => {
  it("Badge takes the new signal and iris tones and keeps its text", () => {
    render(
      <>
        <Badge tone="signal">Selected</Badge>
        <Badge tone="iris">Secondary</Badge>
      </>,
    );
    expect(screen.getByText("Selected")).toBeInTheDocument();
    expect(screen.getByText("Secondary")).toBeInTheDocument();
  });

  it("Card supports the glass surface and the glow flag, and keeps its default", () => {
    render(
      <>
        <Card aria-label="plain">x</Card>
        <Card aria-label="glassy" surface="glass" glow>
          y
        </Card>
      </>,
    );
    expect(screen.getByLabelText("plain")).toHaveClass("bg-surface-card");
    expect(screen.getByLabelText("glassy")).toHaveClass("glass", "shadow-glow");
  });
});

describe("Validation borders", () => {
  it.each(["input", "select"])("preserves the invalid %s border through hover, focus and disabled states", async (control) => {
    const field = (invalid: boolean, disabled = false) => control === "input"
      ? <Input aria-label="Field" invalid={invalid} disabled={disabled} />
      : <Select aria-label="Field" invalid={invalid} disabled={disabled}><option>Option</option></Select>;
    const { rerender } = render(field(true));
    const input = screen.getByLabelText("Field");
    await userEvent.tab();
    expect(input).toHaveFocus();
    await userEvent.hover(input);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveClass("border-status-danger");
    expect(input.className).not.toMatch(/(?:hover|focus-visible|focus-within|disabled):border-/);

    rerender(field(true, true));
    expect(input).toBeDisabled();
    expect(input).toHaveClass("border-status-danger");

    rerender(field(false));
    expect(input).not.toHaveAttribute("aria-invalid");
    const focus = control === "input" ? "focus-within" : "focus-visible";
    expect(input).toHaveClass("border-line-control", "disabled:border-line");
    expect(input).toHaveClass(`enabled:[&:hover:not(:${focus})]:border-line-strong`, `enabled:${focus}:border-signal`);
  });
});

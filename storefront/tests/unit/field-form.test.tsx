// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFieldForm } from "@/components/forms/field-form";

// `useFieldForm` (D-121), the one-field form: its rule on send and on each change of a refused
// field, the action's refusal on the field or as the form's error, every send clearing the last
// one's form error, and the send inside a transition.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Form = ReturnType<typeof useFieldForm>;
/** The harness's hook, as its last render returned it. */
const latest: { form?: Form } = {};
let root: Root;
let host: HTMLDivElement;

function Harness({ send }: { send: (value: string) => Promise<void> }) {
  const own = useFieldForm({ validate: (value) => value.trim() !== "" || "Enter a value." });
  useEffect(() => {
    latest.form = own;
  });
  return (
    <form action={own.action(send)} noValidate>
      <input {...own.input} aria-label="field" />
    </form>
  );
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const current = (): Form => latest.form!;
const type = (value: string) => act(() => current().input.onChange({ target: { value } }));
const send = () => act(() => current().action(sent)());
let sent = vi.fn(async (_value: string) => {});

describe("useFieldForm", () => {
  beforeEach(() => {
    sent = vi.fn(async (_value: string) => {});
  });

  it("refuses by its rule, focuses the field, sends nothing, and clears the message as it is fixed", async () => {
    act(() => root.render(<Harness send={sent} />));
    await send();
    expect(current().error).toBe("Enter a value.");
    expect(document.activeElement).toBe(host.querySelector("input"));
    expect(sent).not.toHaveBeenCalled();
    await type("SUMMER15");
    expect(current().error).toBeNull();
    await send();
    expect(sent).toHaveBeenCalledWith("SUMMER15");
  });

  it("clears an earlier form error on every send, also one its own rule refuses (#369's review)", async () => {
    act(() => root.render(<Harness send={sent} />));
    await type("SUMMER15");
    await act(() => current().refuseForm("We could not verify this request."));
    expect(current().formError).toBe("We could not verify this request.");
    await type("");
    await send();
    expect(current().error).toBe("Enter a value.");
    expect(current().formError).toBeNull();
  });

  it("shows the action's refusal on the field until it changes, and is pending while it sends", async () => {
    let finish!: () => void;
    const slow = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    act(() => root.render(<Harness send={slow} />));
    await type("NOPE");
    await act(() => current().action(slow)());
    expect(current().pending).toBe(true);
    await act(async () => finish());
    expect(current().pending).toBe(false);
    await act(() => current().refuse("The coupon code isn't valid."));
    expect(current().error).toBe("The coupon code isn't valid.");
    await type("NOPE2");
    expect(current().error).toBeNull();
    await act(() => current().clear());
    expect(current().value).toBe("");
  });
});

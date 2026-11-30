import { expect, it, vi } from "vitest";
import { reloadPage } from "./reload";

it("reloads the page", () => {
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  reloadPage();
  expect(reload).toHaveBeenCalledOnce();
});

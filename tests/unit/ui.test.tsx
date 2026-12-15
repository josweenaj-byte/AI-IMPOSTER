import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProtectedImage } from "@/components/protect/protected-image";
import { ScreenGuard } from "@/components/protect/screen-guard";

/** jsdom has no canvas, ResizeObserver or createImageBitmap: stub just enough. */
function stubBrowser() {
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn(() => ({ width: 60 })),
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "high",
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => ctx as unknown as CanvasRenderingContext2D,
  );
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 400, height: 300, close })));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/webp" }), { status: 200 })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  return { ctx, close };
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
});

describe("ProtectedImage", () => {
  beforeEach(() => {
    stubBrowser();
  });

  it("draws into a <canvas> and never renders an <img>", async () => {
    const onLoad = vi.fn();
    const { container } = render(
      <ProtectedImage
        src="/api/games/ABC123/img/q1/A"
        alt="Option A"
        watermark="Sooraya"
        onLoad={onLoad}
        fetchInit={{ headers: { Authorization: "Bearer t" } }}
      />,
    );
    await waitFor(() => expect(onLoad).toHaveBeenCalledWith({ width: 400, height: 300 }));
    expect(container.querySelector("canvas")).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("canvas")?.getAttribute("draggable")).toBe("false");
    expect(container.querySelector("[role=img]")?.getAttribute("aria-label")).toBe("Option A");
    // Headers from fetchInit are passed through.
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(init.headers).toEqual({ Authorization: "Bearer t" });
  });

  it("shows a calm error state (still no <img>) when the image can't be decoded", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("bad image"));
    const onError = vi.fn();
    const { container, findByText } = render(<ProtectedImage src="/x" alt="Broken" onError={onError} />);
    expect(await findByText(/didn.t load/i)).toBeTruthy();
    expect(onError).toHaveBeenCalled();
    expect(container.querySelector("img")).toBeNull();
  });

  it("closes the decoded bitmap on unmount", async () => {
    const { close } = stubBrowser();
    const onLoad = vi.fn();
    const { unmount } = render(<ProtectedImage src="/y" alt="Y" onLoad={onLoad} />);
    await waitFor(() => expect(onLoad).toHaveBeenCalled());
    unmount();
    expect(close).toHaveBeenCalled();
  });
});

describe("ScreenGuard", () => {
  it("prevents the default context menu, copy and selection while mounted", () => {
    const { getByText } = render(
      <ScreenGuard>
        <p>Secret question</p>
      </ScreenGuard>,
    );
    const target = getByText("Secret question");
    for (const type of ["contextmenu", "copy", "cut", "selectstart", "dragstart"]) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      target.dispatchEvent(e);
      expect(e.defaultPrevented, type).toBe(true);
    }
  });

  it("leaves editable fields alone", () => {
    const { getByRole } = render(
      <ScreenGuard>
        <input aria-label="Name" />
      </ScreenGuard>,
    );
    const e = new Event("contextmenu", { bubbles: true, cancelable: true });
    getByRole("textbox").dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("stops blocking once unmounted or disabled", () => {
    const { rerender } = render(<ScreenGuard enabled={false}>x</ScreenGuard>);
    const e = new Event("contextmenu", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    rerender(<ScreenGuard>x</ScreenGuard>);
    const e2 = new Event("contextmenu", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(e2);
    expect(e2.defaultPrevented).toBe(true);
  });

  it("blurs when the page is hidden and recovers 600 ms after it is visible and focused", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const { container, queryByRole } = render(<ScreenGuard>Question</ScreenGuard>);
    const guard = container.querySelector("[data-screen-guard]")!;
    expect(guard.hasAttribute("data-paused")).toBe(false);

    act(() => setVisibility("hidden"));
    expect(guard.hasAttribute("data-paused")).toBe(true);
    expect(queryByRole("alert")?.textContent).toMatch(/Paused — come back to the/);

    act(() => setVisibility("visible"));
    act(() => vi.advanceTimersByTime(599));
    expect(guard.hasAttribute("data-paused")).toBe(true);
    act(() => vi.advanceTimersByTime(2));
    expect(guard.hasAttribute("data-paused")).toBe(false);
  });

  it("blurs on a PrintScreen keydown and on Cmd+Shift+4", () => {
    const { container } = render(<ScreenGuard>Question</ScreenGuard>);
    const guard = container.querySelector("[data-screen-guard]")!;
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "PrintScreen", code: "PrintScreen" }));
    });
    expect(guard.hasAttribute("data-paused")).toBe(true);

    cleanup();
    const second = render(<ScreenGuard>Question</ScreenGuard>);
    const guard2 = second.container.querySelector("[data-screen-guard]")!;
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "4", code: "Digit4", metaKey: true, shiftKey: true }));
    });
    expect(guard2.hasAttribute("data-paused")).toBe(true);
  });

  it("after a key-triggered pause, a tap brings the game back once the minimum has passed", () => {
    vi.useFakeTimers();
    const { container } = render(<ScreenGuard>Question</ScreenGuard>);
    const guard = container.querySelector("[data-screen-guard]")!;
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "PrintScreen", code: "PrintScreen" }));
    });
    expect(guard.hasAttribute("data-paused")).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    act(() => vi.advanceTimersByTime(1400));
    expect(guard.hasAttribute("data-paused")).toBe(true);
    act(() => vi.advanceTimersByTime(200));
    expect(guard.hasAttribute("data-paused")).toBe(false);
  });

  it("blurs when the window loses focus", () => {
    const { container } = render(<ScreenGuard>Question</ScreenGuard>);
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    expect(container.querySelector("[data-screen-guard]")!.hasAttribute("data-paused")).toBe(true);
  });
});

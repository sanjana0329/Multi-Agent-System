import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { canDraw3D, useDraw3D } from "@/lib/hooks/useDraw3D";

function browser({ webgl, lessMotion }: { webgl: boolean; lessMotion: boolean }): Window {
  return {
    WebGLRenderingContext: webgl ? function WebGLRenderingContext() {} : undefined,
    matchMedia: () => ({ matches: lessMotion }),
    document: { createElement: () => ({ getContext: () => (webgl ? {} : null) }) },
  } as unknown as Window;
}

describe("canDraw3D", () => {
  it("draws in 3D only where the browser has WebGL and the person did not ask for less motion", () => {
    expect(canDraw3D(browser({ webgl: true, lessMotion: false }))).toBe(true);
    expect(canDraw3D(browser({ webgl: true, lessMotion: true }))).toBe(false);
    expect(canDraw3D(browser({ webgl: false, lessMotion: false }))).toBe(false);
    expect(canDraw3D(undefined)).toBe(false);
  });
});

describe("useDraw3D", () => {
  it("keeps the flat drawing in a browser without WebGL", () => {
    const { result } = renderHook(() => useDraw3D());

    expect(result.current).toBe(false);
  });
});

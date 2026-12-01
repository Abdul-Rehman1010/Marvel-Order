/**
 * Package 2.8: no text under 11px. The browser check (tests/e2e/screens.spec.ts) measures every
 * screen it photographs; this one reads the style sheets, so a screen nobody photographs is covered
 * too. It looks at `font-size` and at the size inside a `font` shorthand, in px, rem and em.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const STYLES = path.resolve(__dirname, "../../src/styles");
const MIN_PX = 11;

function toPx(value: number, unit: string): number {
  return unit === "px" ? value : value * 16;
}

/** Every font size under the minimum, as `file:line: size`. */
function smallFontSizes(css: string, file: string): string[] {
  const found: string[] = [];
  css.split("\n").forEach((line, index) => {
    const declaration = /font(?:-size)?:\s*([^;}]*)/g;
    for (let match = declaration.exec(line); match; match = declaration.exec(line)) {
      // In the shorthand the size is the first length that is followed by nothing or by "/".
      const size = /(?:^|\s)(\d*\.?\d+)(px|rem|em)(?=\s|\/|$)/.exec(match[1]);
      if (size && toPx(Number(size[1]), size[2]) < MIN_PX) found.push(`${file}:${index + 1}: ${size[1]}${size[2]}`);
    }
  });
  return found;
}

describe("readability (package 2.8)", () => {
  it("the detector sees small sizes in both spellings", () => {
    expect(smallFontSizes(".a { font-size: 10px; }\n.b { font: 700 9px/1 sans-serif; }\n.c { font-size: .6rem; }", "t.css")).toHaveLength(3);
    expect(smallFontSizes(".a { font-size: 11px; }\n.b { font: 700 12px/1 sans-serif; }\n.c { font: inherit; }", "t.css")).toEqual([]);
  });

  it("no style sheet sets text under 11px", () => {
    const small = readdirSync(STYLES)
      .filter((file) => file.endsWith(".css"))
      .flatMap((file) => smallFontSizes(readFileSync(path.join(STYLES, file), "utf8"), file));
    expect(small).toEqual([]);
  });
});

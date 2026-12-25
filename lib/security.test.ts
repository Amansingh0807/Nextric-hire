// @vitest-environment jsdom

import { describe, expect, test } from "vitest";
import { calculateCreditPurchaseAmount } from "./api-limits";
import { sanitizeHtml } from "./sanitize-html";

describe("calculateCreditPurchaseAmount", () => {
  test("computes valid quantities using the configured per-credit price", () => {
    expect(calculateCreditPurchaseAmount(10)).toBe(0.1);
    expect(calculateCreditPurchaseAmount(300)).toBe(3);
  });

  test.each([0, 9, 15, 310, 10.5, Number.NaN])(
    "rejects invalid quantity %s",
    (credits) => {
      expect(() => calculateCreditPurchaseAmount(credits)).toThrow(
        "Credit quantity"
      );
    }
  );
});

describe("sanitizeHtml", () => {
  test("preserves permitted formatting and removes executable markup", () => {
    const sanitized = sanitizeHtml(
      '<h2 class="title">Safe</h2><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">link</a>'
    );

    expect(sanitized).toContain("<h2 class=\"title\">Safe</h2>");
    expect(sanitized).not.toContain("<script");
    expect(sanitized).not.toContain("<img");
    expect(sanitized).not.toContain("onerror");
    expect(sanitized).not.toContain("javascript:");
  });
});

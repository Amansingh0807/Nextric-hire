import { describe, expect, test } from "vitest";
import {
  cleanJobDescription,
  processAndCleanJobDescription,
} from "./job-process";

describe("cleanJobDescription", () => {
  test("removes markup and unsupported characters while normalizing whitespace", () => {
    expect(cleanJobDescription("<p>Senior   Dev 😀</p>\nApply!")).toBe(
      "Senior Dev Apply!"
    );
  });

  test("limits cleaned content to 10,000 characters", () => {
    expect(cleanJobDescription("x".repeat(10_050))).toHaveLength(10_000);
  });
});

describe("processAndCleanJobDescription", () => {
  test("returns an empty result for empty input", async () => {
    await expect(processAndCleanJobDescription("")).resolves.toBe("");
  });

  test("separates large descriptions into bounded chunks", async () => {
    const result = await processAndCleanJobDescription(
      `${"Role details ".repeat(250)}`
    );

    expect(result).toContain("\n\n----\n\n");
    expect(result).not.toContain("<");
  });
});

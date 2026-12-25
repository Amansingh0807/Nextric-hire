import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

test("credit balance requires authentication and is scoped to the caller", async () => {
  const t = convexTest(schema, modules);

  await expect(t.query(api.apiLimit.getUserCredits, {})).rejects.toThrow(
    "Unauthenticated"
  );

  const asAlice = t.withIdentity({ subject: "alice" });
  const asBob = t.withIdentity({ subject: "bob" });
  await t.run(async (ctx) => {
    await ctx.db.insert("apiLimits", {
      userId: "alice",
      credits: 4.25,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await expect(asAlice.query(api.apiLimit.getUserCredits, {})).resolves.toEqual({
    credits: 4.25,
  });
  await expect(asBob.query(api.apiLimit.getUserCredits, {})).resolves.toEqual({
    credits: 10,
  });
});

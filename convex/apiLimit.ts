import { query } from "./_generated/server";
import { FREE_TIER_CREDITS } from "@/lib/api-limits";
import { requireUserId } from "./lib/auth";

export const getUserCredits = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const apiLimits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();

    return { credits: apiLimits?.credits ?? FREE_TIER_CREDITS };
  },
});

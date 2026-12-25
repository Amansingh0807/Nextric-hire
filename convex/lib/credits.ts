import { FREE_TIER_CREDITS } from "@/lib/api-limits";
import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";

export async function deductCredits(
  ctx: MutationCtx,
  userId: string,
  amount: number
): Promise<{ success: boolean; available: number }> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ConvexError("Credit deduction must be positive");
  }

  const limits = await ctx.db
    .query("apiLimits")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  const available = limits?.credits ?? FREE_TIER_CREDITS;

  if (available < amount) {
    return { success: false, available };
  }

  const credits = Number((available - amount).toFixed(2));
  const now = Date.now();

  if (limits) {
    await ctx.db.patch(limits._id, { credits, updatedAt: now });
  } else {
    await ctx.db.insert("apiLimits", {
      userId,
      credits,
      createdAt: now,
      updatedAt: now,
    });
  }

  return { success: true, available };
}

export async function grantCredits(
  ctx: MutationCtx,
  userId: string,
  amount: number
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ConvexError("Credit grant must be positive");
  }

  const limits = await ctx.db
    .query("apiLimits")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();

  if (!limits) {
    throw new ConvexError("Credit account not found");
  }

  await ctx.db.patch(limits._id, {
    credits: Number((limits.credits + amount).toFixed(2)),
    updatedAt: Date.now(),
  });
}

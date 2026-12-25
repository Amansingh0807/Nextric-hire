import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { PaymentStatus } from "@/lib/constants";
import { FREE_TIER_CREDITS } from "@/lib/api-limits";
import { grantCredits } from "./lib/credits";

export const createPayment = internalMutation({
  args: {
    userId: v.string(),
    amount: v.number(),
    credits: v.number(),
  },
  handler: async (ctx, args) => {
    const limits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .unique();

    if (!limits) {
      const now = Date.now();
      await ctx.db.insert("apiLimits", {
        userId: args.userId,
        credits: FREE_TIER_CREDITS,
        createdAt: now,
        updatedAt: now,
      });
    }

    return await ctx.db.insert("payments", {
      userId: args.userId,
      amount: args.amount,
      credits: args.credits,
      status: PaymentStatus.PENDING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  },
});

export const setPaypalOrderId = internalMutation({
  args: {
    paymentId: v.id("payments"),
    userId: v.string(),
    orderId: v.string(),
  },
  handler: async (ctx, args) => {
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.userId !== args.userId) {
      throw new ConvexError("Payment not found");
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new ConvexError("Payment is not pending");
    }

    await ctx.db.patch(args.paymentId, {
      paypalOrderId: args.orderId,
      updatedAt: Date.now(),
    });
  },
});

export const getPaymentByOrderId = internalQuery({
  args: { orderId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("payments")
      .withIndex("by_paypal_order", (q) => q.eq("paypalOrderId", args.orderId))
      .unique();
  },
});

export const markPaymentFailed = internalMutation({
  args: {
    paymentId: v.id("payments"),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.userId !== args.userId) {
      throw new ConvexError("Payment not found");
    }
    if (payment.status !== PaymentStatus.PENDING) {
      return;
    }

    await ctx.db.patch(args.paymentId, {
      status: PaymentStatus.FAILED,
      updatedAt: Date.now(),
    });
  },
});

export const completePayment = internalMutation({
  args: {
    paymentId: v.id("payments"),
    orderId: v.string(),
    transactionId: v.string(),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    const payment = await ctx.db.get(args.paymentId);
    if (
      !payment ||
      payment.userId !== args.userId ||
      payment.paypalOrderId !== args.orderId
    ) {
      throw new ConvexError("Payment not found");
    }
    if (payment.status === PaymentStatus.COMPLETED) {
      return { creditsGranted: false };
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new ConvexError("Payment is not pending");
    }

    await grantCredits(ctx, payment.userId, payment.credits);
    await ctx.db.patch(args.paymentId, {
      status: PaymentStatus.COMPLETED,
      transactionId: args.transactionId,
      updatedAt: Date.now(),
    });

    return { creditsGranted: true };
  },
});

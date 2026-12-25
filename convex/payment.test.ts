import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { PaymentStatus } from "@/lib/constants";

test("payment actions require authentication", async () => {
  const t = convexTest(schema, modules);

  await expect(
    t.action(api.paymentAction.createPaypalOrder, { credits: 10 })
  ).rejects.toThrow("Unauthenticated");
  await expect(
    t.action(api.paymentAction.capturePayPalOrder, { orderID: "order-1" })
  ).rejects.toThrow("Unauthenticated");
});

test("payment orders reject invalid credit quantities before contacting PayPal", async () => {
  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });

  await expect(
    asAlice.action(api.paymentAction.createPaypalOrder, { credits: 15 })
  ).rejects.toThrow("Credit quantity");

  const payments = await t.run((ctx) => ctx.db.query("payments").collect());
  expect(payments).toEqual([]);
});

test("completed payments grant credits once and reject another owner", async () => {
  const t = convexTest(schema, modules);
  const paymentId = await t.mutation(internal.payment.createPayment, {
    userId: "alice",
    amount: 1,
    credits: 100,
  });
  await t.mutation(internal.payment.setPaypalOrderId, {
    paymentId,
    userId: "alice",
    orderId: "order-1",
  });

  await expect(
    t.mutation(internal.payment.completePayment, {
      paymentId,
      orderId: "order-1",
      transactionId: "capture-1",
      userId: "bob",
    })
  ).rejects.toThrow("Payment not found");

  await expect(
    t.mutation(internal.payment.completePayment, {
      paymentId,
      orderId: "order-1",
      transactionId: "capture-1",
      userId: "alice",
    })
  ).resolves.toEqual({ creditsGranted: true });
  await expect(
    t.mutation(internal.payment.completePayment, {
      paymentId,
      orderId: "order-1",
      transactionId: "capture-1",
      userId: "alice",
    })
  ).resolves.toEqual({ creditsGranted: false });

  await t.run(async (ctx) => {
    const limits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", "alice"))
      .unique();
    const payment = await ctx.db.get(paymentId);
    expect(limits?.credits).toBe(110);
    expect(payment?.status).toBe(PaymentStatus.COMPLETED);
  });
});

test("payment lookup and failure transitions are internal and owner-scoped", async () => {
  const t = convexTest(schema, modules);
  const paymentId = await t.mutation(internal.payment.createPayment, {
    userId: "alice",
    amount: 0.1,
    credits: 10,
  });
  await t.mutation(internal.payment.setPaypalOrderId, {
    paymentId,
    userId: "alice",
    orderId: "order-2",
  });

  await expect(
    t.query(internal.payment.getPaymentByOrderId, { orderId: "order-2" })
  ).resolves.toMatchObject({ _id: paymentId, userId: "alice" });
  await expect(
    t.mutation(internal.payment.markPaymentFailed, {
      paymentId,
      userId: "bob",
    })
  ).rejects.toThrow("Payment not found");

  await t.mutation(internal.payment.markPaymentFailed, {
    paymentId,
    userId: "alice",
  });
  await expect(
    t.query(internal.payment.getPaymentByOrderId, { orderId: "order-2" })
  ).resolves.toMatchObject({ status: PaymentStatus.FAILED });
});

test("payment capture rejects malformed IDs and orders belonging to another user", async () => {
  const t = convexTest(schema, modules);
  const asBob = t.withIdentity({ subject: "bob" });
  const paymentId = await t.mutation(internal.payment.createPayment, {
    userId: "alice",
    amount: 0.1,
    credits: 10,
  });
  await t.mutation(internal.payment.setPaypalOrderId, {
    paymentId,
    userId: "alice",
    orderId: "order-3",
  });

  await expect(
    asBob.action(api.paymentAction.capturePayPalOrder, {
      orderID: "invalid/order",
    })
  ).rejects.toThrow("Invalid PayPal order ID");
  await expect(
    asBob.action(api.paymentAction.capturePayPalOrder, {
      orderID: "order-3",
    })
  ).rejects.toThrow("Payment not found");
});

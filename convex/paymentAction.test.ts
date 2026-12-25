import axios from "axios";
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { modules } from "./test.setup";
import schema from "./schema";
import { PaymentStatus } from "@/lib/constants";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const configurePaypal = () => {
  vi.stubEnv("PAYPAL_CLIENT_ID", "client-id");
  vi.stubEnv("PAYPAL_CLIENT_SECRET", "client-secret");
  vi.stubEnv("PAYPAL_API_BASE_URL", "https://api-m.sandbox.paypal.com");
  vi.stubEnv("PAYPAL_RETURN_URL", "https://example.com/verify-payment");
};

test("PayPal order creation stores the server-priced order and returns approval URL", async () => {
  configurePaypal();
  vi.spyOn(axios, "post")
    .mockResolvedValueOnce({ data: { access_token: "access-token" } } as never)
    .mockResolvedValueOnce({
      data: {
        id: "order-123",
        links: [
          {
            rel: "approve",
            href: "https://www.paypal.com/checkoutnow?token=order-123",
          },
        ],
      },
    } as never);

  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });
  await expect(
    asAlice.action(api.paymentAction.createPaypalOrder, { credits: 10 })
  ).resolves.toBe(
    "https://www.paypal.com/checkoutnow?token=order-123"
  );

  await t.run(async (ctx) => {
    const payments = await ctx.db.query("payments").collect();
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({
      userId: "alice",
      credits: 10,
      amount: 0.1,
      paypalOrderId: "order-123",
      status: PaymentStatus.PENDING,
    });
  });
});

test("PayPal capture grants the stored credits only after verified capture details", async () => {
  configurePaypal();
  const t = convexTest(schema, modules);
  const paymentId = await t.mutation(internal.payment.createPayment, {
    userId: "alice",
    amount: 0.1,
    credits: 10,
  });
  await t.mutation(internal.payment.setPaypalOrderId, {
    paymentId,
    userId: "alice",
    orderId: "order-123",
  });
  vi.spyOn(axios, "post")
    .mockResolvedValueOnce({ data: { access_token: "access-token" } } as never)
    .mockResolvedValueOnce({
      data: {
        status: "COMPLETED",
        purchase_units: [
          {
            custom_id: paymentId,
            payments: {
              captures: [
                {
                  id: "capture-123",
                  status: "COMPLETED",
                  amount: { currency_code: "USD", value: "0.10" },
                },
              ],
            },
          },
        ],
      },
    } as never);

  await expect(
    t.withIdentity({ subject: "alice" }).action(
      api.paymentAction.capturePayPalOrder,
      { orderID: "order-123" }
    )
  ).resolves.toEqual({ status: PaymentStatus.COMPLETED });

  await t.run(async (ctx) => {
    const payment = await ctx.db.get(paymentId);
    const limits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", "alice"))
      .unique();
    expect(payment).toMatchObject({
      status: PaymentStatus.COMPLETED,
      transactionId: "capture-123",
    });
    expect(limits?.credits).toBe(20);
  });
});

test("PayPal capture rejects mismatched amount without granting credits", async () => {
  configurePaypal();
  const t = convexTest(schema, modules);
  const paymentId = await t.mutation(internal.payment.createPayment, {
    userId: "alice",
    amount: 0.1,
    credits: 10,
  });
  await t.mutation(internal.payment.setPaypalOrderId, {
    paymentId,
    userId: "alice",
    orderId: "order-123",
  });
  vi.spyOn(axios, "post")
    .mockResolvedValueOnce({ data: { access_token: "access-token" } } as never)
    .mockResolvedValueOnce({
      data: {
        status: "COMPLETED",
        purchase_units: [
          {
            custom_id: paymentId,
            payments: {
              captures: [
                {
                  id: "capture-123",
                  status: "COMPLETED",
                  amount: { currency_code: "USD", value: "99.99" },
                },
              ],
            },
          },
        ],
      },
    } as never);

  await expect(
    t.withIdentity({ subject: "alice" }).action(
      api.paymentAction.capturePayPalOrder,
      { orderID: "order-123" }
    )
  ).rejects.toThrow("PayPal payment details");

  await t.run(async (ctx) => {
    const payment = await ctx.db.get(paymentId);
    const limits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", "alice"))
      .unique();
    expect(payment?.status).toBe(PaymentStatus.PENDING);
    expect(limits?.credits).toBe(10);
  });
});

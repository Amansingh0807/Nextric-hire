"use node";

import axios from "axios";
import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { PaymentStatus } from "@/lib/constants";
import { calculateCreditPurchaseAmount } from "@/lib/api-limits";
import { requireUserId } from "./lib/auth";

const getPaypalConfig = () => {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET;
  const apiBaseUrl = process.env.PAYPAL_API_BASE_URL;
  const returnUrl = process.env.PAYPAL_RETURN_URL;

  if (!clientId || !clientSecret || !apiBaseUrl || !returnUrl) {
    throw new ConvexError("PayPal is not configured");
  }

  const apiUrl = new URL(apiBaseUrl);
  const redirectUrl = new URL(returnUrl);
  if (
    apiUrl.protocol !== "https:" ||
    !["api-m.sandbox.paypal.com", "api-m.paypal.com"].includes(
      apiUrl.hostname
    ) ||
    (redirectUrl.protocol !== "https:" &&
      redirectUrl.hostname !== "localhost" &&
      redirectUrl.hostname !== "127.0.0.1")
  ) {
    throw new ConvexError("PayPal configuration must use secure URLs");
  }

  return {
    clientId,
    clientSecret,
    apiBaseUrl: apiUrl.toString().replace(/\/$/, ""),
    returnUrl: redirectUrl.toString(),
  };
};

const getAccessToken = async (): Promise<string> => {
  const { clientId, clientSecret, apiBaseUrl } = getPaypalConfig();
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await axios.post(
    `${apiBaseUrl}/v1/oauth2/token`,
    "grant_type=client_credentials",
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${auth}`,
      },
      timeout: 10_000,
    }
  );
  const accessToken = response.data?.access_token;
  if (typeof accessToken !== "string" || !accessToken) {
    throw new ConvexError("PayPal did not return an access token");
  }
  return accessToken;
};

export const createPaypalOrder = action({
  args: {
    credits: v.number(),
  },
  handler: async (ctx, { credits }): Promise<string> => {
    const userId = await requireUserId(ctx);
    let amount: number;
    try {
      amount = calculateCreditPurchaseAmount(credits);
    } catch {
      throw new ConvexError("Credit quantity is not available for purchase");
    }

    const paymentId = await ctx.runMutation(internal.payment.createPayment, {
      userId,
      amount,
      credits,
    });

    let response;
    try {
      const { apiBaseUrl, returnUrl } = getPaypalConfig();
      const accessToken = await getAccessToken();
      response = await axios.post(
        `${apiBaseUrl}/v2/checkout/orders`,
        {
          intent: "CAPTURE",
          purchase_units: [
            {
              amount: {
                currency_code: "USD",
                value: amount.toFixed(2),
              },
              custom_id: paymentId,
            },
          ],
          application_context: {
            return_url: returnUrl,
            cancel_url: returnUrl,
            landing_page: "BILLING",
            user_action: "PAY_NOW",
            shipping_preference: "NO_SHIPPING",
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          timeout: 10_000,
        }
      );
    } catch {
      await ctx.runMutation(internal.payment.markPaymentFailed, {
        paymentId,
        userId,
      });
      throw new ConvexError("Unable to create PayPal order");
    }

    const orderId = response.data?.id;
    const approvalLink = response.data?.links?.find(
      (link: { rel?: string; href?: string }) => link.rel === "approve"
    );
    if (
      typeof orderId !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(orderId) ||
      typeof approvalLink?.href !== "string" ||
      !approvalLink.href
    ) {
      await ctx.runMutation(internal.payment.markPaymentFailed, {
        paymentId,
        userId,
      });
      throw new ConvexError("PayPal returned an invalid order response");
    }

    let approvalUrl: URL;
    try {
      approvalUrl = new URL(approvalLink.href);
    } catch {
      await ctx.runMutation(internal.payment.markPaymentFailed, {
        paymentId,
        userId,
      });
      throw new ConvexError("PayPal returned an invalid approval URL");
    }
    if (
      approvalUrl.protocol !== "https:" ||
      !(
        approvalUrl.hostname === "paypal.com" ||
        approvalUrl.hostname.endsWith(".paypal.com")
      )
    ) {
      await ctx.runMutation(internal.payment.markPaymentFailed, {
        paymentId,
        userId,
      });
      throw new ConvexError("PayPal returned an invalid approval URL");
    }

    await ctx.runMutation(internal.payment.setPaypalOrderId, {
      paymentId,
      userId,
      orderId,
    });
    return approvalUrl.toString();
  },
});

export const capturePayPalOrder = action({
  args: {
    orderID: v.string(),
  },
  handler: async (
    ctx,
    { orderID }
  ): Promise<{ status: typeof PaymentStatus.COMPLETED }> => {
    const userId = await requireUserId(ctx);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(orderID)) {
      throw new ConvexError("Invalid PayPal order ID");
    }

    const payment = await ctx.runQuery(
      internal.payment.getPaymentByOrderId,
      { orderId: orderID }
    );
    if (!payment || payment.userId !== userId) {
      throw new ConvexError("Payment not found");
    }
    if (payment.status === PaymentStatus.COMPLETED) {
      return { status: PaymentStatus.COMPLETED };
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new ConvexError("Payment is not pending");
    }

    const { apiBaseUrl } = getPaypalConfig();
    const accessToken = await getAccessToken();
    const response = await axios.post(
      `${apiBaseUrl}/v2/checkout/orders/${encodeURIComponent(orderID)}/capture`,
      {},
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        timeout: 10_000,
      }
    );

    const order = response.data;
    const purchaseUnit = order?.purchase_units?.find(
      (unit: { custom_id?: string }) => unit.custom_id === payment._id
    );
    const capture = purchaseUnit?.payments?.captures?.[0];
    if (capture?.status === "DECLINED" || capture?.status === "FAILED") {
      await ctx.runMutation(internal.payment.markPaymentFailed, {
        paymentId: payment._id,
        userId,
      });
      throw new ConvexError("Payment verification failed");
    }

    if (
      order?.status !== "COMPLETED" ||
      capture?.status !== "COMPLETED" ||
      capture?.amount?.currency_code !== "USD" ||
      capture?.amount?.value !== payment.amount.toFixed(2) ||
      typeof capture?.id !== "string" ||
      !capture.id
    ) {
      throw new ConvexError("PayPal payment details did not match the order");
    }

    await ctx.runMutation(internal.payment.completePayment, {
      paymentId: payment._id,
      orderId: orderID,
      transactionId: capture.id,
      userId,
    });

    return { status: PaymentStatus.COMPLETED };
  },
});

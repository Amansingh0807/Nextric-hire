"use client";
import { api } from "@/convex/_generated/api";
import { useAction, useConvexAuth } from "convex/react";
import { ConvexError } from "convex/values";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";

const VerifyPayment = () => {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const { isAuthenticated, isLoading } = useConvexAuth();

  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading"
  );

  const capturePaypalOrder = useAction(api.paymentAction.capturePayPalOrder);

  useEffect(() => {
    if (!token) {
      setStatus("error");
      return;
    }
    if (isLoading) return;
    if (!isAuthenticated) {
      setStatus("error");
      toast.error("Sign in to verify this payment");
      return;
    }

    (async () => {
      try {
        await capturePaypalOrder({ orderID: token });
        setStatus("success");
      } catch (error) {
        setStatus("error");
        const errorMsg =
          error instanceof ConvexError
            ? error.data
            : "Failed to verify payment";

        toast.error(errorMsg);
      }
    })();
  }, [token, isAuthenticated, isLoading, capturePaypalOrder]);

  const { icon, title, description } = {
    loading: {
      icon: <Loader2 className="w-16 h-16 mx-auto mb-4 animate-spin" />,
      title: "Verifying payment...",
      description: "Please wait while we process your payment.",
    },
    success: {
      icon: <CheckCircle2 className="w-16 h-16 mx-auto mb-4 text-green-500" />,
      title: "Payment Successful!",
      description: "Your payment has been processed successfully.",
    },
    error: {
      icon: <XCircle className="w-16 h-16 mx-auto mb-4 text-red-500" />,
      title: "Payment Failed",
      description:
        "There was an issue processing your payment. Please try again.",
    },
  }[status];

  return (
    <div
      className="flex flex-col items-center justify-center
     h-screen p-4"
    >
      <div className="p-8 text-center max-w-md w-full">
        {/* //icon */}
        {icon}
        <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
        <p className="text-gray-500 mt-2">
          {/* //description */}
          {description}
        </p>
      </div>
    </div>
  );
};

export default VerifyPayment;

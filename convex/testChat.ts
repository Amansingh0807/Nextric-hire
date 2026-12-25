import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

export const testChat = internalMutation({
  args: {
    message: v.string(),
  },
  handler: async (ctx, args) => {
    return { success: true, message: "Test response: " + args.message };
  },
});

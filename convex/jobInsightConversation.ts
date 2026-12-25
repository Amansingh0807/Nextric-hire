import { ConvexError, v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { CREDIT_COST } from "@/lib/api-limits";
import { JobInsightStatus, Role } from "@/lib/constants";
import { internal } from "./_generated/api";
import { getJobInsightConversationPrompt } from "@/lib/prompt";
import { requireUserId } from "./lib/auth";
import { deductCredits, grantCredits } from "./lib/credits";

export const create = internalMutation({
  args: {
    userId: v.string(),
    jobId: v.id("jobs"),
    text: v.string(),
    role: v.union(v.literal(Role.USER), v.literal(Role.AI)),
    status: v.optional(
      v.union(
        v.literal(JobInsightStatus.PENDING),
        v.literal(JobInsightStatus.COMPLETED),
        v.literal(JobInsightStatus.FAILED)
      )
    ),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("jobInsightConversations", {
      userId: args.userId,
      jobId: args.jobId,
      text: args.text,
      role: args.role,
      status: args.status || JobInsightStatus.COMPLETED,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  },
});

export const sendUserMessage = mutation({
  args: {
    jobId: v.id("jobs"),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!args.message.trim() || args.message.length > 2_000) {
      throw new ConvexError("Message must be between 1 and 2,000 characters");
    }

    const job = await ctx.db.get(args.jobId);
    if (!job || job.userId !== userId) {
      throw new ConvexError("Job not found");
    }

    const deduction = await deductCredits(
      ctx,
      userId,
      CREDIT_COST.JOB_CHAT_MESSAGE
    );
    if (!deduction.success) {
      throw new ConvexError({
        type: "INSUFFICIENT_CREDITS",
        message: "You have run out of credits",
        required: CREDIT_COST.JOB_CHAT_MESSAGE,
        available: deduction.available,
      });
    }

    const conversationId = await ctx.db.insert("jobInsightConversations", {
      userId,
      jobId: args.jobId,
      text: args.message,
      role: Role.USER,
      status: JobInsightStatus.PENDING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await ctx.scheduler.runAfter(
      0,
      internal.jobInsightConversation.generateAIJobInsightResponse,
      {
        jobId: job._id,
        userId,
        userMessageId: conversationId,
        userMessage: args.message,
        job: {
          jobTitle: job.jobTitle,
          processedDescription: job.processedDescription,
        },
      }
    );

    return conversationId;
  },
});

export const getMessagesByJobId = query({
  args: { jobId: v.id("jobs") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const job = await ctx.db.get(args.jobId);
    if (!job || job.userId !== userId) {
      return { data: null, success: false, message: "Job not found" };
    }
    const messages = await ctx.db
      .query("jobInsightConversations")
      .withIndex("by_job", (q) => q.eq("jobId", args.jobId))
      .collect();
    return { data: messages, success: true };
  },
});

export const generateAIJobInsightResponse = internalAction({
  args: {
    jobId: v.id("jobs"),
    userId: v.string(),
    userMessageId: v.id("jobInsightConversations"),
    userMessage: v.string(),
    job: v.object({
      jobTitle: v.optional(v.string()),
      processedDescription: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    const jobData = {
      jobTitle: args.job.jobTitle,
      processedDescription: args.job.processedDescription,
    };

    const [history, responseId] = await Promise.all([
      ctx.runQuery(internal.jobInsightConversation.getConversationHistory, {
        jobId: args.jobId,
        limit: 6,
      }),
      ctx.runMutation(internal.jobInsightConversation.create, {
        userId: args.userId,
        jobId: args.jobId,
        text: "...",
        role: Role.AI,
        status: JobInsightStatus.PENDING,
      }),
    ]);

    const prompt = getJobInsightConversationPrompt(
      jobData.jobTitle || "",
      jobData.processedDescription || "",
      args.userMessage,
      history?.map((item) => ({
        content: item.text,
        role: item.role === Role.USER ? "user" : "model",
        timestamp: new Date(item.createdAt).toISOString(),
      }))
    );

    try {
      const { genAI } = await import("@/lib/gemini-ai");
      if (!genAI) {
        throw new Error("Failed to import Gemini AI");
      }
      const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
      const result = await model.generateContent(prompt);
      if (!result || !result.response) {
        throw new Error("No response from Gemini AI");
      }
      const response = await result.response;
      const fullResponse = response.text();
      if (!fullResponse || fullResponse.trim().length === 0) {
        throw new Error("Empty response from Gemini AI");
      }

      await ctx.runMutation(internal.jobInsightConversation.update, {
        id: responseId,
        text: fullResponse,
        status: JobInsightStatus.COMPLETED,
      });
      await ctx.runMutation(
        internal.jobInsightConversation.resolveUserMessage,
        {
          id: args.userMessageId,
          status: JobInsightStatus.COMPLETED,
        }
      );
    } catch (error) {
      console.error("AI insight generation failed");
      await ctx.runMutation(internal.jobInsightConversation.update, {
        id: responseId,
        text: "Unable to generate a response. Please try again.",
        status: JobInsightStatus.FAILED,
      });
      await ctx.runMutation(
        internal.jobInsightConversation.resolveUserMessage,
        {
          id: args.userMessageId,
          status: JobInsightStatus.FAILED,
        }
      );
      throw error;
    }
    
    return;
  },
});

export const resolveUserMessage = internalMutation({
  args: {
    id: v.id("jobInsightConversations"),
    status: v.union(
      v.literal(JobInsightStatus.COMPLETED),
      v.literal(JobInsightStatus.FAILED)
    ),
  },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.id);
    if (!message || message.role !== Role.USER) {
      throw new ConvexError("User message not found");
    }
    if (message.status !== JobInsightStatus.PENDING) {
      return;
    }

    if (args.status === JobInsightStatus.FAILED) {
      await grantCredits(ctx, message.userId, CREDIT_COST.JOB_CHAT_MESSAGE);
    }
    await ctx.db.patch(args.id, {
      status: args.status,
      updatedAt: Date.now(),
    });
  },
});

export const update = internalMutation({
  args: {
    id: v.id("jobInsightConversations"),
    text: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal(JobInsightStatus.PENDING),
        v.literal(JobInsightStatus.COMPLETED),
        v.literal(JobInsightStatus.FAILED)
      )
    ),
  },
  handler: async (ctx, args) => {
    const { id, ...updates } = args;
    return await ctx.db.patch(id, {
      ...updates,
      updatedAt: Date.now(),
    });
  },
});

export const getConversationHistory = internalQuery({
  args: {
    jobId: v.id("jobs"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const query = await ctx.db
      .query("jobInsightConversations")
      .filter((q) => q.eq(q.field("jobId"), args.jobId))
      .order("desc");

    if (args.limit) {
      return await query.take(args.limit);
    }

    return await query.take(5);
  },
});
import { CREDIT_COST } from "@/lib/api-limits";
import { internalMutation, mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { JobStatus } from "@/lib/constants";
import { internal } from "./_generated/api";
import { requireUserId } from "./lib/auth";
import { deductCredits } from "./lib/credits";

export const createJob = mutation({
  args: {
    jobDescription: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!args.jobDescription.trim() || args.jobDescription.length > 10_000) {
      throw new ConvexError("Job description must be between 1 and 10,000 characters");
    }

    const deduction = await deductCredits(
      ctx,
      userId,
      CREDIT_COST.JOB_CREATION
    );
    if (!deduction.success) {
      return {
        data: null,
        message: "You have run out of credits. Buy more to continue.",
        requiresUpgrade: true,
      };
    }

    const jobId = await ctx.db.insert("jobs", {
      userId,
      jobTitle: "Untitled",
      originalDescription: args.jobDescription,
      processedDescription: "",
      htmlFormatDescription: "",
      status: JobStatus.PROCESSING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.action.processJobWithAI, {
      jobId: jobId,
      userId,
      jobDescription: args.jobDescription,
    });

    return { data: jobId, success: true };
  },
});

export const updateJob = internalMutation({
  args: {
    jobId: v.id("jobs"),
    jobTitle: v.optional(v.string()),
    processedDescription: v.optional(v.string()),
    htmlFormatDescription: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal(JobStatus.PROCESSING),
        v.literal(JobStatus.READY),
        v.literal(JobStatus.FAILED)
      )
    ),
  },
  handler: async (ctx, args) => {
    const { jobId, ...rest } = args;
    await ctx.db.patch(jobId, {
      ...rest,
      updatedAt: Date.now(),
    });
  },
});

export const getAllJobs = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    return await ctx.db
      .query("jobs")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const getJob = query({
  args: {
    jobId: v.id("jobs"),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const job = await ctx.db.get(args.jobId);
    return job?.userId === userId ? job : null;
  },
});

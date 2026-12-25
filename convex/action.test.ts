import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { genAI } from "@/lib/gemini-ai";
import { JobInsightStatus, JobStatus, Role } from "@/lib/constants";
import { internal } from "./_generated/api";
import { modules } from "./test.setup";
import schema from "./schema";

afterEach(() => {
  vi.restoreAllMocks();
});

test("job processing stores the AI summary and schedules a welcome message", async () => {
  const model = {
    generateContent: vi.fn().mockResolvedValue({
      response: {
        text: () =>
          JSON.stringify({
            title: "Software Engineer",
            htmlDescription: "<p>Build software</p>",
          }),
      },
    }),
  };
  vi.spyOn(genAI, "getGenerativeModel").mockReturnValue(model as never);

  const t = convexTest(schema, modules);
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      originalDescription: "Build useful software",
      status: JobStatus.PROCESSING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  vi.useFakeTimers();
  try {
    await t.action(internal.action.processJobWithAI, {
      jobId,
      userId: "alice",
      jobDescription: "Build useful software",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  } finally {
    vi.useRealTimers();
  }

  await t.run(async (ctx) => {
    const job = await ctx.db.get(jobId);
    const messages = await ctx.db
      .query("jobInsightConversations")
      .withIndex("by_job", (q) => q.eq("jobId", jobId))
      .collect();

    expect(job).toMatchObject({
      jobTitle: "Software Engineer",
      processedDescription: "Build useful software",
      htmlFormatDescription: "<p>Build software</p>",
      status: JobStatus.READY,
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      userId: "alice",
      role: Role.AI,
      status: JobInsightStatus.COMPLETED,
    });
    expect(messages[0].text).toContain("Software Engineer");
  });
});

test("job processing marks the job failed when the AI response is invalid", async () => {
  const model = {
    generateContent: vi.fn().mockResolvedValue({
      response: { text: () => "not valid JSON" },
    }),
  };
  vi.spyOn(genAI, "getGenerativeModel").mockReturnValue(model as never);

  const t = convexTest(schema, modules);
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      originalDescription: "Build useful software",
      status: JobStatus.PROCESSING,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await expect(
    t.action(internal.action.processJobWithAI, {
      jobId,
      userId: "alice",
      jobDescription: "Build useful software",
    })
  ).rejects.toThrow();

  await t.run(async (ctx) => {
    const job = await ctx.db.get(jobId);
    expect(job?.status).toBe(JobStatus.FAILED);
  });
});

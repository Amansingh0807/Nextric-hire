import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { JobInsightStatus, JobStatus, Role } from "@/lib/constants";
import { genAI } from "@/lib/gemini-ai";

test("sending messages requires authentication and job ownership", async () => {
  const t = convexTest(schema, modules);
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      jobTitle: "Engineer",
      originalDescription: "A role description",
      processedDescription: "",
      htmlFormatDescription: "",
      status: JobStatus.READY,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await expect(
    t.mutation(api.jobInsightConversation.sendUserMessage, {
      jobId,
      message: "Question",
    })
  ).rejects.toThrow("Unauthenticated");
  await expect(
    t.query(api.jobInsightConversation.getMessagesByJobId, { jobId })
  ).rejects.toThrow("Unauthenticated");

  const asBob = t.withIdentity({ subject: "bob" });
  await expect(
    asBob.mutation(api.jobInsightConversation.sendUserMessage, {
      jobId,
      message: "Question",
    })
  ).rejects.toThrow("Job not found");
});

test("message history and sending are restricted to the job owner", async () => {
  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });
  const asBob = t.withIdentity({ subject: "bob" });
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      jobTitle: "Engineer",
      originalDescription: "A role description",
      processedDescription: "",
      htmlFormatDescription: "",
      status: JobStatus.READY,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await asAlice.mutation(api.jobInsightConversation.sendUserMessage, {
    jobId,
    message: "  What skills matter?  ",
  });
  const messages = await asAlice.query(
    api.jobInsightConversation.getMessagesByJobId,
    { jobId }
  );
  expect(messages).toMatchObject({
    success: true,
    data: [{ userId: "alice", text: "  What skills matter?  ", role: "USER" }],
  });

  await expect(
    asBob.query(api.jobInsightConversation.getMessagesByJobId, { jobId })
  ).resolves.toMatchObject({ success: false, data: null });

  await t.run(async (ctx) => {
    const limits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", "alice"))
      .unique();
    expect(limits?.credits).toBe(9.9);
  });
});

test("message text is bounded and insufficient credits do not save messages", async () => {
  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });
  const jobId = await t.run(async (ctx) => {
    await ctx.db.insert("apiLimits", {
      userId: "alice",
      credits: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return await ctx.db.insert("jobs", {
      userId: "alice",
      jobTitle: "Engineer",
      originalDescription: "A role description",
      processedDescription: "",
      htmlFormatDescription: "",
      status: JobStatus.READY,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await expect(
    asAlice.mutation(api.jobInsightConversation.sendUserMessage, {
      jobId,
      message: "x".repeat(2_001),
    })
  ).rejects.toThrow("Message must be");
  await expect(
    asAlice.mutation(api.jobInsightConversation.sendUserMessage, {
      jobId,
      message: "Question",
    })
  ).rejects.toThrow();

  const messages = await asAlice.query(
    api.jobInsightConversation.getMessagesByJobId,
    { jobId }
  );
  expect(messages).toMatchObject({ success: true, data: [] });
});

test("conversation writes and history reads are internal and support bounded history", async () => {
  const t = convexTest(schema, modules);
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      originalDescription: "A role description",
      status: JobStatus.READY,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  for (const text of ["first", "second", "third"]) {
    await t.mutation(internal.jobInsightConversation.create, {
      userId: "alice",
      jobId,
      text,
      role: Role.AI,
      status: JobInsightStatus.COMPLETED,
    });
  }

  const latest = await t.query(
    internal.jobInsightConversation.getConversationHistory,
    { jobId, limit: 2 }
  );
  expect(latest.map((item) => item.text)).toEqual(["third", "second"]);

  await t.mutation(internal.jobInsightConversation.update, {
    id: latest[0]._id,
    text: "updated",
    status: JobInsightStatus.FAILED,
  });
  const updated = await t.query(
    internal.jobInsightConversation.getConversationHistory,
    { jobId, limit: 1 }
  );
  expect(updated[0]).toMatchObject({
    text: "updated",
    status: JobInsightStatus.FAILED,
  });
});

test("failed AI responses refund a chat credit only once", async () => {
  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      originalDescription: "A role description",
      status: JobStatus.READY,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });
  const userMessageId = await asAlice.mutation(
    api.jobInsightConversation.sendUserMessage,
    { jobId, message: "Question" }
  );

  await t.mutation(internal.jobInsightConversation.resolveUserMessage, {
    id: userMessageId,
    status: JobInsightStatus.FAILED,
  });
  await t.mutation(internal.jobInsightConversation.resolveUserMessage, {
    id: userMessageId,
    status: JobInsightStatus.FAILED,
  });

  await expect(asAlice.query(api.apiLimit.getUserCredits, {})).resolves.toEqual({
    credits: 10,
  });
  await t.run(async (ctx) => {
    const message = await ctx.db.get(userMessageId);
    expect(message?.status).toBe(JobInsightStatus.FAILED);
  });
});

test("AI responses complete both messages without changing the credit balance", async () => {
  const model = {
    generateContent: vi.fn().mockResolvedValue({
      response: { text: () => "Here are the key skills." },
    }),
  };
  vi.spyOn(genAI, "getGenerativeModel").mockReturnValue(model as never);

  const t = convexTest(schema, modules);
  const { jobId, userMessageId } = await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("apiLimits", {
      userId: "alice",
      credits: 9.9,
      createdAt: now,
      updatedAt: now,
    });
    const jobId = await ctx.db.insert("jobs", {
      userId: "alice",
      jobTitle: "Engineer",
      originalDescription: "A role description",
      processedDescription: "Build and maintain software.",
      status: JobStatus.READY,
      createdAt: now,
      updatedAt: now,
    });
    const userMessageId = await ctx.db.insert("jobInsightConversations", {
      userId: "alice",
      jobId,
      text: "What skills matter?",
      role: Role.USER,
      status: JobInsightStatus.PENDING,
      createdAt: now,
      updatedAt: now,
    });
    return { jobId, userMessageId };
  });

  await t.action(internal.jobInsightConversation.generateAIJobInsightResponse, {
    jobId,
    userId: "alice",
    userMessageId,
    userMessage: "What skills matter?",
    job: {
      jobTitle: "Engineer",
      processedDescription: "Build and maintain software.",
    },
  });

  await t.run(async (ctx) => {
    const messages = await ctx.db
      .query("jobInsightConversations")
      .withIndex("by_job", (q) => q.eq("jobId", jobId))
      .collect();
    const userMessage = messages.find(
      (message) => message._id === userMessageId
    );
    const aiMessage = messages.find((message) => message.role === Role.AI);
    const limits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", "alice"))
      .unique();

    expect(userMessage?.status).toBe(JobInsightStatus.COMPLETED);
    expect(aiMessage).toMatchObject({
      text: "Here are the key skills.",
      status: JobInsightStatus.COMPLETED,
    });
    expect(limits?.credits).toBe(9.9);
  });
});

test("AI response failures mark messages failed and refund the deducted credit", async () => {
  const model = {
    generateContent: vi.fn().mockRejectedValue(new Error("AI unavailable")),
  };
  vi.spyOn(genAI, "getGenerativeModel").mockReturnValue(model as never);
  vi.spyOn(console, "error").mockImplementation(() => {});

  const t = convexTest(schema, modules);
  const { jobId, userMessageId } = await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("apiLimits", {
      userId: "alice",
      credits: 9.9,
      createdAt: now,
      updatedAt: now,
    });
    const jobId = await ctx.db.insert("jobs", {
      userId: "alice",
      jobTitle: "Engineer",
      originalDescription: "A role description",
      processedDescription: "Build and maintain software.",
      status: JobStatus.READY,
      createdAt: now,
      updatedAt: now,
    });
    const userMessageId = await ctx.db.insert("jobInsightConversations", {
      userId: "alice",
      jobId,
      text: "What skills matter?",
      role: Role.USER,
      status: JobInsightStatus.PENDING,
      createdAt: now,
      updatedAt: now,
    });
    return { jobId, userMessageId };
  });

  await expect(
    t.action(internal.jobInsightConversation.generateAIJobInsightResponse, {
      jobId,
      userId: "alice",
      userMessageId,
      userMessage: "What skills matter?",
      job: {
        jobTitle: "Engineer",
        processedDescription: "Build and maintain software.",
      },
    })
  ).rejects.toThrow("AI unavailable");

  await t.run(async (ctx) => {
    const messages = await ctx.db
      .query("jobInsightConversations")
      .withIndex("by_job", (q) => q.eq("jobId", jobId))
      .collect();
    const userMessage = messages.find(
      (message) => message._id === userMessageId
    );
    const aiMessage = messages.find((message) => message.role === Role.AI);
    const limits = await ctx.db
      .query("apiLimits")
      .withIndex("by_user", (q) => q.eq("userId", "alice"))
      .unique();

    expect(userMessage?.status).toBe(JobInsightStatus.FAILED);
    expect(aiMessage).toMatchObject({
      text: "Unable to generate a response. Please try again.",
      status: JobInsightStatus.FAILED,
    });
    expect(limits?.credits).toBe(10);
  });
});

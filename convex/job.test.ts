import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

test("job creation requires authentication", async () => {
  const t = convexTest(schema, modules);
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      originalDescription: "A role description",
      status: "READY",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await expect(
    t.mutation(api.job.createJob, { jobDescription: "A role description" })
  ).rejects.toThrow("Unauthenticated");
  await expect(t.query(api.job.getAllJobs, {})).rejects.toThrow(
    "Unauthenticated"
  );
  await expect(t.query(api.job.getJob, { jobId })).rejects.toThrow(
    "Unauthenticated"
  );
});

test("job creation derives the owner and deducts credits", async () => {
  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });
  const asBob = t.withIdentity({ subject: "bob" });

  const result = await asAlice.mutation(api.job.createJob, {
    jobDescription: "A role description",
  });
  if (!result.success || !result.data) {
    throw new Error("Expected job creation to succeed");
  }

  const aliceJobs = await asAlice.query(api.job.getAllJobs, {});
  const bobJobs = await asBob.query(api.job.getAllJobs, {});
  expect(aliceJobs).toHaveLength(1);
  expect(aliceJobs[0].userId).toBe("alice");
  expect(bobJobs).toHaveLength(0);

  await expect(
    asBob.query(api.job.getJob, { jobId: result.data })
  ).resolves.toBeNull();
  await expect(
    asAlice.query(api.apiLimit.getUserCredits, {})
  ).resolves.toEqual({ credits: 9.5 });
});

test("job creation rejects empty and oversized descriptions", async () => {
  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });

  await expect(
    asAlice.mutation(api.job.createJob, { jobDescription: "  " })
  ).rejects.toThrow("Job description");
  await expect(
    asAlice.mutation(api.job.createJob, {
      jobDescription: "x".repeat(10_001),
    })
  ).rejects.toThrow("Job description");
});

test("job creation does not create a job when credits are insufficient", async () => {
  const t = convexTest(schema, modules);
  const asAlice = t.withIdentity({ subject: "alice" });

  await t.run(async (ctx) => {
    await ctx.db.insert("apiLimits", {
      userId: "alice",
      credits: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await expect(
    asAlice.mutation(api.job.createJob, {
      jobDescription: "A role description",
    })
  ).resolves.toMatchObject({ requiresUpgrade: true, data: null });
  await expect(asAlice.query(api.job.getAllJobs, {})).resolves.toEqual([]);
});

test("job processing fields can only be updated internally", async () => {
  const t = convexTest(schema, modules);
  const jobId = await t.run(async (ctx) => {
    return await ctx.db.insert("jobs", {
      userId: "alice",
      originalDescription: "A role description",
      status: "PROCESSING",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  await t.mutation(internal.job.updateJob, {
    jobId,
    jobTitle: "Engineer",
    status: "READY",
  });
  await t.run(async (ctx) => {
    const job = await ctx.db.get(jobId);
    expect(job?.jobTitle).toBe("Engineer");
    expect(job?.status).toBe("READY");
  });
});

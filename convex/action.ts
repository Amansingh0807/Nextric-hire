"use node";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { processAndCleanJobDescription } from "@/lib/job-process";
import { genAI } from "@/lib/gemini-ai";
import { internal } from "./_generated/api";
import {
  JobInsightStatus,
  JobStatus,
  Role,
} from "@/lib/constants";
import { getJobTitleDescPrompt } from "@/lib/prompt";

export const processJobWithAI = internalAction({
  args: {
    jobId: v.id("jobs"),
    userId: v.string(),
    jobDescription: v.string(),
  },
  handler: async (ctx, args) => {
    try {
      const processedDesc = await processAndCleanJobDescription(
        args.jobDescription
      );
      const prompt = getJobTitleDescPrompt(processedDesc);
      const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
      const result = await model.generateContent({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      });
      const text = await result.response.text();
      const parsedResponse: unknown = JSON.parse(text);
      if (
        typeof parsedResponse !== "object" ||
        parsedResponse === null ||
        Array.isArray(parsedResponse) ||
        !("title" in parsedResponse) ||
        !("htmlDescription" in parsedResponse) ||
        typeof parsedResponse.title !== "string" ||
        typeof parsedResponse.htmlDescription !== "string"
      ) {
        throw new Error("AI returned an invalid job summary");
      }

      await ctx.runMutation(internal.job.updateJob, {
        jobId: args.jobId,
        jobTitle: parsedResponse.title,
        processedDescription: processedDesc,
        htmlFormatDescription: parsedResponse.htmlDescription,
        status: JobStatus.READY,
      });

      await ctx.scheduler.runAfter(
        0,
        internal.jobInsightConversation.create,
        {
          userId: args.userId,
          jobId: args.jobId,
          text: welcomeMessage(parsedResponse.title),
          role: Role.AI,
          status: JobInsightStatus.COMPLETED,
        }
      );
    } catch (error) {
      await ctx.runMutation(internal.job.updateJob, {
        jobId: args.jobId,
        status: JobStatus.FAILED,
      });
      console.error("AI job processing failed");
      throw error;
    }
  },
});

const welcomeMessage = (title: string) => `
  <h3 style="font-weight: 600; margin-bottom: 1rem;">Welcome to Nextric Hire!</h3>
  <p style="margin-bottom: 1rem;">I've analyzed the <strong style="font-weight: 550;">${title}</strong> position.</p>
  <p style="margin-bottom: 1rem;">Here's what I can help with:</p>
  <ul style="list-style-type: circle; list-style-position: outside; margin-bottom: 1rem;">
    <li style="margin-bottom: 0.5rem;">
      <h5 style="font-weight: 500;">📝 CV Optimization:</h5>
      <p>Tailor your CV to match the job description and highlight relevant skills.</p>
    </li>
    <li style="margin-bottom: 0.5rem;">
      <h5 style="font-weight: 500;">🔍 Skill Analysis:</h5>
      <p>Identify key skills and gaps to focus on.</p>
    </li>
    <li style="margin-bottom: 0.5rem;">
      <h5 style="font-weight: 500;">📊 Specific Insights:</h5>
      <p>Understand the role's requirements, responsibilities, and expectations.</p>
    </li>
  </ul>
  <p>What would you like to focus on first?</p>
`;

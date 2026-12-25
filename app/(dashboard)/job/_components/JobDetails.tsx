import { api } from "@/convex/_generated/api";
import { useConvexAuth, useQuery } from "convex/react";
import { Loader } from "lucide-react";
import React from "react";
import type { Id } from "@/convex/_generated/dataModel";
import SafeHTML from "@/components/SafeHTML";

const JobDetails = (props: { jobId: string }) => {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const job = useQuery(
    api.job.getJob,
    isAuthenticated ? { jobId: props.jobId as Id<"jobs"> } : "skip"
  );
  if (isLoading || (isAuthenticated && job === undefined)) {
    return (
      <div
        className="w-full flex justify-center gap-2 
      p-5"
      >
        <Loader className="h-8 w-8 animate-spin mx-auto" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <div className="p-5">Sign in to view this job</div>;
  }
  if (!job) return <div className="p-5">Job not found</div>;
  return (
    <div className="space-y-4 px-4 pb-5">
      <div className="w-full border-gray-500 p-3">
        <h2 className="text-xl font-semibold mb-1">{job.jobTitle}</h2>
        <div className="!text-[15px]">
          <SafeHTML html={job.htmlFormatDescription || job.originalDescription} />
        </div>
      </div>
      <br />
    </div>
  );
};

export default JobDetails;

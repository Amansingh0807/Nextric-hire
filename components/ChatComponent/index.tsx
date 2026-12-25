import React from "react";
import ChatMessages from "./ChatMessages";
import ChatInput from "./ChatInput";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

interface PropsType {
  jobId: string;
  userName: string | null;
}
const ChatComponent = (props: PropsType) => {
  const { jobId, userName } = props;
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.jobInsightConversation.getMessagesByJobId,
    isAuthenticated && jobId
      ? { jobId: jobId as Id<"jobs"> }
      : "skip"
  );

  if (!isAuthenticated) {
    return <p className="p-5 text-center">Sign in to view this conversation</p>;
  }

  return (
    <div
      className="relative h-full bg-white
  flex divide-y divide-gray-200 flex-col
  justify-between gap-2
  "
    >
      <div className="flex flex-1 justify-between gap-2">
        <ChatMessages userName={userName} data={data} />
      </div>

      <ChatInput
        jobId={jobId}
        isDisabled={!isAuthenticated || data === undefined}
      />
    </div>
  );
};

export default ChatComponent;

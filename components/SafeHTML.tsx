"use client";

import { useEffect, useState } from "react";
import { sanitizeHtml } from "@/lib/sanitize-html";

export default function SafeHTML({ html }: { html: string }) {
  const [sanitizedHtml, setSanitizedHtml] = useState("");

  useEffect(() => {
    setSanitizedHtml(sanitizeHtml(html));
  }, [html]);

  return <div dangerouslySetInnerHTML={{ __html: sanitizedHtml }} />;
}

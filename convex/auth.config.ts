import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

const issuerDomain = env.CLERK_JWT_ISSUER_DOMAIN;
if (!issuerDomain) {
  throw new Error("CLERK_JWT_ISSUER_DOMAIN must be configured");
}

export default {
  providers: [
    {
      domain: issuerDomain,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;

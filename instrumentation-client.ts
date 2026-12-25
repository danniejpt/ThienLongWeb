import { initBotId } from "botid/client/core";

// Match the server's Basic check level exactly for each protected request.
initBotId({
  protect: [
    ...(process.env.NEXT_PUBLIC_VERCEL_ENV ? [
      { path: "/session/register", method: "POST", advancedOptions: { checkLevel: "basic" } },
      { path: "/session/login", method: "POST", advancedOptions: { checkLevel: "basic" } },
    ] as const : []),
  ],
});

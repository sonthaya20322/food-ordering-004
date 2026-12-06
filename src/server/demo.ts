import "server-only";

/**
 * Presentation mode: one-tap vendor login without a password.
 * OFF unless DEMO_QUICK_LOGIN is exactly "1". Turn it off again after the presentation
 * (remove the variable on Vercel and redeploy): anyone with the link could otherwise open the shop dashboard.
 */
export function demoQuickLoginEnabled(): boolean {
  return process.env.DEMO_QUICK_LOGIN === "1";
}

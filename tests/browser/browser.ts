import { chromium } from "@playwright/test";

export async function launchTestBrowser(
  profile: string,
  options: Parameters<typeof chromium.launchPersistentContext>[1],
) {
  const context = await chromium.launchPersistentContext(profile, {
    ...options,
    executablePath: process.env.KOSMORE_CHROMIUM_EXECUTABLE ?? options?.executablePath,
  });
  // A new profile can publish the worker before its onInstalled migration has finished.
  if (options?.args?.some((arg) => arg.startsWith("--load-extension="))) {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(async () => {
      const deadline = Date.now() + 5000;
      while (!(await chrome.storage.local.get("kosmore.settings"))["kosmore.settings"]) {
        if (Date.now() > deadline) throw Error("KosMore did not initialize settings");
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    });
  }
  return context;
}

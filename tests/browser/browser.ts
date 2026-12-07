import { chromium } from "@playwright/test";

export async function launchTestBrowser(
  profile: string,
  options: Parameters<typeof chromium.launchPersistentContext>[1],
) {
  return chromium.launchPersistentContext(profile, {
    ...options,
    executablePath: process.env.KOSMORE_CHROMIUM_EXECUTABLE ?? options?.executablePath,
  });
}

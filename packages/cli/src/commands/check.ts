import { existsSync, readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { buildApplicationModel, checkProject, detectFramework, type CheckIssue } from "@meshlytics/engine";
import { CONFIG_FILE, OUTPUT_FILE, configExists, outputPath, readConfig } from "../config.js";
import { brand, dim, fail, heading, log, ok } from "../ui.js";

/** Escapes a value for a GitHub Actions workflow command. */
function escapeAnnotation(value: string): string {
  return value.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A").replace(/:/g, "%3A").replace(/,/g, "%2C");
}

function annotate(issue: CheckIssue): void {
  const file = issue.file ? `file=${escapeAnnotation(issue.file)},` : "";
  const message = issue.message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  console.log(`::error ${file}title=meshlytics check::${message}`);
}

/**
 * Fails (exit code 1) when the tracking plan no longer matches the
 * code. Meant to run in CI on every pull request, so a new page, a
 * removed one, or a forgotten `meshlytics instrument` can't merge
 * unnoticed.
 */
export async function checkCommand(cwd: string): Promise<void> {
  heading(brand("meshlytics check"));
  const inGitHubActions = process.env.GITHUB_ACTIONS === "true";

  if (!configExists(cwd)) {
    const issue: CheckIssue = {
      code: "no-routes",
      message: `No ${CONFIG_FILE} found: run \`meshlytics init\` and \`meshlytics scan\`, then commit the config.`,
    };
    fail(issue.message);
    if (inGitHubActions) annotate(issue);
    process.exitCode = 1;
    return;
  }

  const config = readConfig(cwd);
  const model = await buildApplicationModel(cwd);
  const { appDir } = detectFramework(cwd);
  const generated = outputPath(cwd);

  const result = checkProject({
    model,
    trackedRoutes: config.trackedRoutes,
    ignoredRoutes: config.ignoredRoutes,
    params: config.params,
    generatedModule: existsSync(generated) ? readFileSync(generated, "utf8") : null,
    appDirRelative: appDir ? relative(cwd, appDir).split(sep).join("/") : undefined,
    configFile: CONFIG_FILE,
    generatedFile: OUTPUT_FILE,
  });

  const { discovered, tracked, ignored } = result.summary;
  log(dim(`${discovered} route(s) discovered: ${tracked} tracked, ${ignored} ignored.\n`));

  if (result.ok) {
    ok("Tracking plan matches the code.");
    return;
  }

  for (const issue of result.issues) {
    fail(issue.message);
    if (inGitHubActions) annotate(issue);
  }
  log();
  log(dim(`${result.issues.length} problem(s). Fix them, run \`meshlytics instrument\`, and commit the result.`));
  process.exitCode = 1;
}

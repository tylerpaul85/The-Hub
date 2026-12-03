/**
 * CLI Reply-Reader Test Runner
 * Runs the 28-case (or custom JSON) reply-reader test suite against the deployed
 * checkin-admin Edge Function (using Claude + exact SYSTEM_PROMPT).
 *
 * Usage:
 *   npx tsx scripts/run-reply-tests.ts
 *   npx tsx scripts/run-reply-tests.ts --model claude-haiku-5-5
 *   npx tsx scripts/run-reply-tests.ts --file path/to/reply-tests.json
 */
import fs from "node:fs";
import path from "node:path";

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    const key = m[1];
    let val = m[2];
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

async function main() {
  loadDotEnv();

  const args = process.argv.slice(2);
  let model: string | undefined;
  let customFile: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--model" && args[i + 1]) model = args[++i];
    if (args[i] === "--file" && args[i + 1]) customFile = args[++i];
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || "https://jxymjhmbaqstmrttjdib.supabase.co";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    console.error("Missing SUPABASE_SERVICE_ROLE_KEY in environment or .env");
    process.exit(1);
  }

  const payload: Record<string, unknown> = { action: "run_tests" };
  if (model) payload.model = model;
  if (customFile) {
    const raw = fs.readFileSync(path.resolve(customFile), "utf8");
    payload.tests = JSON.parse(raw);
  }

  console.log(`Running reply-reader tests against ${supabaseUrl}/functions/v1/checkin-admin...`);
  const res = await fetch(`${supabaseUrl}/functions/v1/checkin-admin`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as any;
  if (!res.ok) {
    console.error("Test runner error:", data);
    process.exit(1);
  }

  console.log(`\nModel: ${data.model}`);
  console.log(`Result: ${data.passed}/${data.total} passed\n`);

  for (const r of data.results || []) {
    const badge = r.passed ? "PASS" : "FAIL";
    console.log(`[${badge}] #${r.id} ${r.name} (${r.duration_ms}ms)`);
    if (!r.passed) {
      console.log(`       Reply: "${r.reply}"`);
      for (const f of r.failures || []) {
        console.log(`       - ${f}`);
      }
      if (r.parsed) {
        console.log(`       Got: ${JSON.stringify(r.parsed)}`);
      }
    }
  }

  if (!data.all_passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

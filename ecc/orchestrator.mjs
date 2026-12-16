#!/usr/bin/env node
/**
 * ECC pipeline orchestrator for sololever.
 *
 * The load-bearing idea borrowed from ECC is not the agent catalog: it is the
 * gated loop `plan -> test -> implement -> review -> verify -> remember -> improve`
 * where every phase must produce evidence before the next one opens, and the
 * review gate fails closed. This file is the deterministic part of that loop.
 * The agents (`.freebuff/agents/*.md`) supply the judgement.
 *
 * Usage:
 *   node .freebuff/orchestrator.mjs start "add export/import"
 *   node .freebuff/orchestrator.mjs prompt <run> plan
 *   node .freebuff/orchestrator.mjs dispatch <run> plan     # needs ECC_AGENT_CMD
 *   node .freebuff/orchestrator.mjs record <run> plan --file plan.md
 *   node .freebuff/orchestrator.mjs review <run> --findings review/quality.json
 *   node .freebuff/orchestrator.mjs verify <run>
 *   node .freebuff/orchestrator.mjs remember <run>
 *   node .freebuff/orchestrator.mjs improve <run> --file improve.md
 *   node .freebuff/orchestrator.mjs status <run>
 *   node .freebuff/orchestrator.mjs next <run>
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const CONFIG_PATH = join(HERE, "pipeline.json");
const RUNS_DIR = join(HERE, "runs");
const MEMORY_DIR = join(HERE, "memory");
const AGENTS_DIR = join(HERE, "agents");
const MAX_TAIL = 4000;
const SEVERITY_RANK = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

export function loadConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .split("-")
    .slice(0, 6)
    .join("-");
}

export function makeRunId(task, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
  return `${stamp}-${slugify(task) || "run"}`;
}

export function normalize(text) {
  return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function findingKey(f) {
  const evidence = normalize(f.evidence);
  if (evidence) return `${f.file}::${evidence}`;
  return `${f.file}::${normalize(f.title)}::${f.line ?? "na"}`;
}

export function missingSections(markdown, required = []) {
  return required.filter((section) => {
    const escaped = section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return !new RegExp(`^#{1,6}\\s+[^\\n]*${escaped}`, "im").test(markdown);
  });
}

/**
 * Merge per-dimension review findings the way ECC's review workflow does:
 * dedupe on the offending snippet, keep the strictest severity, and fail closed.
 * A HIGH/CRITICAL finding without proof is demoted; a blocker survives unless an
 * independent verifier refutes it with confidence >= refuteMinConfidence.
 */
export function mergeReviews(reviews, verdicts = [], refuteMinConfidence = 0.8) {
  if (!Array.isArray(reviews) || reviews.length === 0) {
    throw new Error("review gate needs at least one review dimension - failing closed");
  }
  const failedDimensions = reviews
    .filter((r) => !r.ok)
    .map((r) => ({ dimension: r.dimension, error: r.error || "review agent failed" }));

  const tagged = reviews
    .filter((r) => r.ok)
    .flatMap((r) =>
      (r.findings || []).map((f) => ({
        ...f,
        dimensions: f.dimensions || [r.dimension],
        dimension: r.dimension,
      }))
    );

  const byKey = new Map();
  for (const f of tagged) {
    if (!f || typeof f !== "object") throw new Error("finding must be an object");
    const severity = String(f.severity || "").toUpperCase();
    if (!(severity in SEVERITY_RANK)) throw new Error(`invalid severity: ${f.severity}`);
    if (typeof f.file !== "string" || !f.file.trim()) throw new Error("finding is missing `file`");
    if (typeof f.title !== "string" || !f.title.trim()) throw new Error("finding is missing `title`");

    const key = findingKey(f);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...f, severity, dimensions: [...new Set(f.dimensions)] });
      continue;
    }
    const dimensions = [...new Set([...prev.dimensions, ...f.dimensions])];
    const strictest =
      SEVERITY_RANK[severity] > SEVERITY_RANK[prev.severity] ? severity : prev.severity;
    byKey.set(key, { ...prev, severity: strictest, dimensions });
  }

  // Proof gate: HIGH/CRITICAL must carry evidence of impact, not a hunch.
  const unique = [...byKey.values()].map((f) => {
    const blocking = f.severity === "CRITICAL" || f.severity === "HIGH";
    if (blocking && !String(f.proof || "").trim()) {
      return {
        ...f,
        severity: "MEDIUM",
        note: `demoted from ${f.severity}: no proof of impact`,
      };
    }
    return f;
  });

  const verdictByKey = new Map();
  for (const v of verdicts) {
    if (!v || typeof v !== "object") throw new Error("verdict must be an object");
    if (typeof v.file !== "string" || !v.file.trim()) throw new Error("verdict is missing `file`");
    if (typeof v.isReal !== "boolean") throw new Error("verdict.isReal must be boolean");
    verdictByKey.set(findingKey(v), v);
  }

  const advisory = unique.filter((f) => !(f.severity === "CRITICAL" || f.severity === "HIGH"));
  const blockingCandidates = unique.filter(
    (f) => f.severity === "CRITICAL" || f.severity === "HIGH"
  );

  const confirmed = [];
  const unverified = [];
  const refuted = [];
  const uncertain = [];

  for (const f of blockingCandidates) {
    const v = verdictByKey.get(findingKey(f));
    if (!v) {
      unverified.push({ ...f, note: "could not be verified - kept as blocking" });
      continue;
    }
    const confidence = Number(v.confidence ?? 0);
    if (v.isReal) {
      confirmed.push({ ...f, verification: v });
    } else if (confidence >= refuteMinConfidence) {
      refuted.push({ ...f, note: "refuted by adversarial verifier", verification: v });
    } else {
      uncertain.push({
        ...f,
        note: "verifier could not confidently refute - kept as blocking",
        verification: v,
      });
    }
  }

  const incomplete = failedDimensions.length > 0;
  const blocking = [...confirmed, ...unverified, ...uncertain];

  return {
    verdict: blocking.length > 0 || incomplete ? "CHANGES_REQUESTED" : "APPROVE",
    incomplete,
    failedDimensions,
    blocking,
    advisory: [
      ...advisory,
      ...refuted.map((f) => ({ ...f, note: "refuted by adversarial verifier" })),
    ],
    stats: {
      dimensions: reviews.length,
      failed: failedDimensions.length,
      raw: tagged.length,
      unique: unique.length,
      confirmed: confirmed.length,
      unverified: unverified.length,
      uncertain: uncertain.length,
      refuted: refuted.length,
    },
  };
}

function runDir(id) {
  return join(RUNS_DIR, id);
}

function artifactPath(run, phase, config) {
  return join(runDir(run.id), config.phases[phase].artifact);
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function readRun(id) {
  const file = join(runDir(id), "run.json");
  if (!existsSync(file)) throw new Error(`unknown run: ${id}`);
  return readJson(file);
}

function saveRun(run) {
  writeJson(join(runDir(run.id), "run.json"), run);
}

function tail(text, max = MAX_TAIL) {
  const value = String(text || "");
  return value.length > max ? `...${value.slice(-max)}` : value;
}

export function phaseState(run, name, config) {
  const phase = config.phases[name];
  if (!phase) throw new Error(`unknown phase: ${name}`);
  const artifact = join(runDir(run.id), phase.artifact);
  const exists = existsSync(artifact);

  if (name === "review") {
    const review = run.review;
    if (!review) return { ok: false, reason: "no review recorded" };
    if (review.incomplete) return { ok: false, reason: "a review dimension failed to run" };
    return review.verdict === "APPROVE"
      ? { ok: true, reason: "approved" }
      : { ok: false, reason: `${review.blocking.length} blocking finding(s)` };
  }

  if (name === "verify") {
    return run.verify?.verdict === "PASS"
      ? { ok: true, reason: "checks passed" }
      : { ok: false, reason: "checks not passed" };
  }

  if (!exists) return { ok: false, reason: `${phase.artifact} missing` };

  const sections = phase.requiredSections || [];
  if (sections.length > 0) {
    const missing = missingSections(readFileSync(artifact, "utf8"), sections);
    if (missing.length > 0) {
      return { ok: false, reason: `missing sections: ${missing.join(", ")}` };
    }
  }
  return { ok: true, reason: "artifact complete" };
}

/**
 * Resolve the verify phase's check list, or refuse to verify at all. An empty list
 * would let `verify` pass with nothing executed, which is the failure mode the gate
 * exists to prevent.
 */
export function verifyChecks(config) {
  const names = config?.phases?.verify?.checks;
  if (!Array.isArray(names) || names.length === 0) {
    throw new Error("verify gate has no checks configured - failing closed");
  }
  for (const name of names) {
    if (!config.checks?.[name]) throw new Error(`unknown check: ${name}`);
  }
  return names;
}

export function checkPrereqs(run, name, config) {
  const index = config.loop.indexOf(name);
  if (index === -1) throw new Error(`phase not in loop: ${name}`);
  const blockers = [];
  for (const earlier of config.loop.slice(0, index)) {
    const state = phaseState(run, earlier, config);
    if (!state.ok) blockers.push(`${earlier}: ${state.reason}`);
  }
  return blockers;
}

function requirePrereqs(run, name, config) {
  const blockers = checkPrereqs(run, name, config);
  if (blockers.length > 0) {
    throw new Error(
      `${name} is gated. Resolve first:\n  - ${blockers.join("\n  - ")}\nRun \`next ${run.id}\` for the next command.`
    );
  }
}

function agentFile(name) {
  const file = join(AGENTS_DIR, `${name}.md`);
  if (!existsSync(file)) throw new Error(`missing agent definition: agents/${name}.md`);
  return readFileSync(file, "utf8");
}

function stripFrontmatter(markdown) {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, "");
}

const LOOP_CONTEXT = ["plan", "tdd", "implement", "review", "verify"];

function renderPrompt(run, name, config) {
  const phase = config.phases[name];
  const agent = stripFrontmatter(agentFile(phase.agent)).trim();
  const context = LOOP_CONTEXT.filter((p) => p !== name)
    .map((p) => {
      if (p === "review") {
        const r = run.review;
        return r
          ? `### review (${r.verdict})\nblocking: ${r.blocking.length} | advisory: ${r.advisory.length} | stats: ${JSON.stringify(r.stats)}`
          : "";
      }
      if (p === "verify") {
        return run.verify ? `### verify (${run.verify.verdict})` : "";
      }
      const file = artifactPath(run, p, config);
      if (!existsSync(file)) return "";
      const text = readFileSync(file, "utf8");
      return `### ${p}\n${text.length > 4000 ? `${text.slice(0, 4000)}\n[...truncated]` : text}`;
    })
    .filter(Boolean)
    .join("\n\n");

  return [
    `# Phase: ${name}`,
    "",
    `- Run: ${run.id}`,
    `- Task: ${run.task}`,
    `- Agent: ${phase.agent} (.freebuff/agents/${phase.agent}.md)`,
    `- Write your output to: ${relative(ROOT, artifactPath(run, name, config))}`,
    name === "review"
      ? "- Then run: node .freebuff/orchestrator.mjs review " + run.id + ` --findings <file>`
      : "- Then run: node .freebuff/orchestrator.mjs record " +
        run.id +
        " " +
        name +
        " --file <your file>",
    "",
    "## Agent",
    "",
    agent,
    "",
    "## Prior context",
    "",
    context || "(first phase - no prior artifacts)",
    "",
  ].join("\n");
}

function writePrompt(run, name, config) {
  const prompt = renderPrompt(run, name, config);
  const file = join(runDir(run.id), "prompts", `${name}.md`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, prompt);
  return file;
}

function parseArgs(argv) {
  const positional = [];
  const flags = { findings: [], file: null, verdicts: null, dimension: null };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--file") flags.file = argv[++i];
    else if (token === "--findings") flags.findings.push(argv[++i]);
    else if (token === "--verdicts") flags.verdicts = argv[++i];
    else if (token === "--dimension") flags.dimension = argv[++i];
    else positional.push(token);
  }
  return { positional, flags };
}

function loadFindings(file, dimension) {
  const parsed = readJson(resolve(ROOT, file));
  if (Array.isArray(parsed)) {
    const dim = dimension || "quality";
    return [{ dimension: dim, ok: true, findings: parsed }];
  }
  if (Array.isArray(parsed.reviews)) return parsed.reviews;
  if (Array.isArray(parsed.findings)) {
    return [
      {
        dimension: dimension || parsed.dimension || "quality",
        ok: parsed.incomplete ? false : true,
        error: parsed.incomplete ? "dimension reported incomplete" : undefined,
        findings: parsed.findings,
      },
    ];
  }
  throw new Error(`${file}: expected {dimension, findings}, {reviews: []}, or a findings array`);
}

function loadVerdicts(file) {
  if (!file) return [];
  const parsed = readJson(resolve(ROOT, file));
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.verdicts)) return parsed.verdicts;
  throw new Error(`${file}: expected an array or {verdicts: []}`);
}

function readInput(file) {
  if (file) {
    const path = resolve(ROOT, file);
    if (!existsSync(path)) throw new Error(`file not found: ${file}`);
    return readFileSync(path, "utf8");
  }
  return readFileSync(0, "utf8");
}

export const commands = {
  start(argv) {
    const task = argv.join(" ").trim();
    if (!task) throw new Error('usage: start "<task>"');
    const config = loadConfig();
    const id = makeRunId(task);
    const dir = runDir(id);
    if (existsSync(dir)) throw new Error(`run already exists: ${id}`);

    mkdirSync(join(dir, "prompts"), { recursive: true });
    const run = {
      id,
      task,
      createdAt: new Date().toISOString(),
      status: "open",
      phases: Object.fromEntries(
        config.loop.map((p) => [p, { agent: config.phases[p].agent, status: "pending" }])
      ),
      review: null,
      verify: null,
    };
    saveRun(run);
    const prompt = writePrompt(run, "plan", config);
    console.log(`ecc: run ${id} opened`);
    console.log(`ecc: task "${task}"`);
    console.log(`ecc: plan prompt -> ${relative(ROOT, prompt)}`);
    console.log(`ecc: next: node .freebuff/orchestrator.mjs dispatch ${id} plan`);
    return 0;
  },

  prompt(argv) {
    const [id, name] = argv;
    const config = loadConfig();
    const run = readRun(id);
    const file = writePrompt(run, name, config);
    console.log(readFileSync(file, "utf8"));
    return 0;
  },

  dispatch(argv) {
    const [id, name] = argv;
    const config = loadConfig();
    const run = readRun(id);
    const file = writePrompt(run, name, config);
    const prompt = readFileSync(file, "utf8");
    const cmd = process.env.ECC_AGENT_CMD;
    if (!cmd) {
      console.log(`ecc: ECC_AGENT_CMD not set - prompt written to ${relative(ROOT, file)}`);
      console.log("ecc: paste it into your agent, or set ECC_AGENT_CMD (prompt on stdin)");
      return 0;
    }
    console.log(`ecc: dispatching ${config.phases[name].agent} via "${cmd}"`);
    const res = spawnSync(cmd, {
      cwd: ROOT,
      shell: true,
      input: prompt,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      timeout: 900000,
    });
    const output = join(runDir(id), "prompts", `${name}.output.md`);
    writeFileSync(output, `${res.stdout || ""}\n\n[stderr]\n${res.stderr || ""}`);
    run.phases[name].status = "dispatched";
    run.phases[name].dispatchedAt = new Date().toISOString();
    saveRun(run);
    console.log(`ecc: agent exit ${res.status ?? "signal"}; output -> ${relative(ROOT, output)}`);
    return res.status === 0 ? 0 : 1;
  },

  record(argv) {
    const { positional, flags } = parseArgs(argv);
    const [id, name] = positional;
    const config = loadConfig();
    const run = readRun(id);
    requirePrereqs(run, name, config);
    const text = readInput(flags.file);
    const artifact = artifactPath(run, name, config);
    mkdirSync(dirname(artifact), { recursive: true });
    writeFileSync(artifact, text);

    const state = phaseState(run, name, config);
    if (!state.ok) {
      run.phases[name].status = "pending";
      saveRun(run);
      throw new Error(`${name} artifact rejected: ${state.reason}`);
    }
    run.phases[name].status = "done";
    run.phases[name].recordedAt = new Date().toISOString();
    saveRun(run);
    console.log(`ecc: ${name} recorded -> ${relative(ROOT, artifact)}`);
    return 0;
  },

  review(argv) {
    const { positional, flags } = parseArgs(argv);
    const [id] = positional;
    const config = loadConfig();
    const run = readRun(id);
    requirePrereqs(run, "review", config);
    if (flags.findings.length === 0) throw new Error("review needs at least one --findings file");

    const reviews = flags.findings.flatMap((f) => loadFindings(f, flags.dimension));
    const verdicts = loadVerdicts(flags.verdicts);
    const result = mergeReviews(reviews, verdicts, config.review.refuteMinConfidence);

    writeJson(artifactPath(run, "review", config), result);
    run.review = result;
    run.phases.review.status = result.verdict === "APPROVE" ? "done" : "blocked";
    saveRun(run);

    const s = result.stats;
    console.log(
      `ecc: review ${result.verdict} - dims ${s.dimensions} (failed ${s.failed}), ` +
        `raw ${s.raw} -> unique ${s.unique}, blocking ${result.blocking.length}, advisory ${result.advisory.length}`
    );
    for (const f of result.blocking) {
      console.log(`  BLOCK ${f.severity} ${f.file}: ${f.title}${f.note ? ` (${f.note})` : ""}`);
    }
    for (const f of result.advisory) {
      console.log(`  note  ${f.severity} ${f.file}: ${f.title}`);
    }
    if (result.verdict !== "APPROVE") {
      console.log("ecc: gate closed - fix blockers, or supply verifier refutations with --verdicts");
      return 1;
    }
    return 0;
  },

  verify(argv) {
    const [id] = argv;
    const config = loadConfig();
    const run = readRun(id);
    requirePrereqs(run, "verify", config);

    const results = [];
    for (const name of verifyChecks(config)) {
      const check = config.checks[name];
      console.log(`ecc: check ${name}: ${check.cmd}`);
      const res = spawnSync(check.cmd, {
        cwd: ROOT,
        shell: true,
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
        timeout: check.timeoutMs || 240000,
      });
      const output = `${res.stdout || ""}${res.stderr || ""}`;
      const passed = res.status === 0;
      results.push({ name, cmd: check.cmd, exitCode: res.status, passed, tail: tail(output) });
      console.log(`ecc: ${name} ${passed ? "PASS" : "FAIL"} (exit ${res.status})`);
      if (!passed) console.log(tail(output));
    }

    const checksPassed = results.every((r) => r.passed);
    const reviewPassed = run.review?.verdict === "APPROVE" && !run.review.incomplete;
    const verdict = checksPassed && reviewPassed ? "PASS" : "FAIL";
    const record = { checks: results, reviewVerdict: run.review?.verdict ?? "none", verdict };

    writeJson(artifactPath(run, "verify", config), record);
    run.verify = record;
    run.phases.verify.status = verdict === "PASS" ? "done" : "blocked";
    run.status = verdict === "PASS" ? "verified" : "open";
    saveRun(run);
    console.log(`ecc: verify ${verdict}`);
    return verdict === "PASS" ? 0 : 1;
  },

  remember(argv) {
    const { positional, flags } = parseArgs(argv);
    const [id] = positional;
    const config = loadConfig();
    const run = readRun(id);
    requirePrereqs(run, "remember", config);

    const text = flags.file
      ? readInput(flags.file)
      : [
          `# Memory: ${run.task}`,
          "",
          `- **Run:** ${run.id} - ${run.createdAt.slice(0, 10)} - ${run.verify?.verdict ?? "unverified"}`,
          `- **Checks:** ${(run.verify?.checks ?? []).map((c) => `${c.name} ${c.passed ? "pass" : "fail"}`).join(", ")}`,
          `- **Review:** ${run.review?.verdict ?? "none"}; blockers ${run.review?.blocking.length ?? 0}, advisory ${run.review?.advisory.length ?? 0}`,
          "",
        ].join("\n");

    const artifact = artifactPath(run, "remember", config);
    mkdirSync(dirname(artifact), { recursive: true });
    writeFileSync(artifact, text);
    mkdirSync(MEMORY_DIR, { recursive: true });
    writeFileSync(join(MEMORY_DIR, `${run.id}.md`), text);
    const index = join(MEMORY_DIR, "index.md");
    const line = `- ${run.createdAt.slice(0, 10)} - [${run.task}](./${run.id}.md) - ${run.verify?.verdict ?? "unverified"}\n`;
    writeFileSync(
      index,
      existsSync(index) ? readFileSync(index, "utf8") + line : `# Memory index\n\n${line}`
    );

    run.phases.remember.status = "done";
    saveRun(run);
    console.log(`ecc: memory written -> ${relative(ROOT, join(MEMORY_DIR, `${run.id}.md`))}`);
    return 0;
  },

  improve(argv) {
    const { positional, flags } = parseArgs(argv);
    const [id] = positional;
    const config = loadConfig();
    const run = readRun(id);
    requirePrereqs(run, "improve", config);

    const text =
      readInputSafe(flags.file) ||
      [
        `# Improve: ${run.task}`,
        "",
        "## Keep",
        "- (what worked)",
        "",
        "## Change",
        "- **One change:** none",
        "- **Why:** run was clean",
        "- **How you will know:** nothing to observe",
        "",
        "## Skill candidate",
        "- none",
        "",
      ].join("\n");

    const artifact = artifactPath(run, "improve", config);
    mkdirSync(dirname(artifact), { recursive: true });
    writeFileSync(artifact, text);
    const state = phaseState(run, "improve", config);
    if (!state.ok) throw new Error(`improve artifact rejected: ${state.reason}`);
    run.phases.improve.status = "done";
    run.status = "done";
    saveRun(run);
    console.log(`ecc: improve recorded; run ${run.id} complete`);
    return 0;
  },

  status(argv) {
    const [id] = argv;
    const config = loadConfig();
    const run = readRun(id);
    console.log(`run ${run.id}  [${run.status}]`);
    console.log(`task ${run.task}`);
    for (const name of config.loop) {
      const state = phaseState(run, name, config);
      console.log(`  ${state.ok ? "OK  " : "GATE"} ${name.padEnd(9)} ${state.reason}`);
    }
    return 0;
  },

  next(argv) {
    const [id] = argv;
    const config = loadConfig();
    const run = readRun(id);
    const name = config.loop.find((p) => !phaseState(run, p, config).ok);
    if (!name) {
      console.log("ecc: all phases satisfied - run is done");
      return 0;
    }
    console.log(`ecc: next phase ${name} (${config.phases[name].agent})`);
    console.log(`  prompt:   node .freebuff/orchestrator.mjs prompt ${id} ${name}`);
    console.log(`  dispatch: node .freebuff/orchestrator.mjs dispatch ${id} ${name}`);
    if (name === "review") {
      console.log(`  then:     node .freebuff/orchestrator.mjs review ${id} --findings <file>`);
    } else if (name === "verify") {
      console.log(`  then:     node .freebuff/orchestrator.mjs verify ${id}`);
    } else {
      console.log(`  then:     node .freebuff/orchestrator.mjs record ${id} ${name} --file <file>`);
    }
    return 0;
  },

  list() {
    if (!existsSync(RUNS_DIR)) {
      console.log("ecc: no runs yet");
      return 0;
    }
    for (const id of readdirSync(RUNS_DIR).sort()) {
      const run = readRun(id);
      console.log(`${id}  [${run.status}]  ${run.task}`);
    }
    return 0;
  },
};

function readInputSafe(file) {
  if (!file) return "";
  const path = resolve(ROOT, file);
  if (!existsSync(path)) throw new Error(`file not found: ${file}`);
  return readFileSync(path, "utf8");
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || !commands[cmd]) {
    console.log("usage: orchestrator.mjs <start|prompt|dispatch|record|review|verify|remember|improve|status|next|list>");
    console.log(`phases: ${loadConfig().loop.join(" -> ")}`);
    return cmd ? 1 : 0;
  }
  try {
    return commands[cmd](rest);
  } catch (error) {
    console.error(`ecc: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}

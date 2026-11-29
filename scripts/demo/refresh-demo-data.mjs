// Regenerates the simulated year of library activity so it ends NOW - run it the day
// before a demo so open loans, overdue counts, fines and the "last 30 days" charts look
// like a library that is running today.
//
//   node scripts/demo/refresh-demo-data.mjs                 (pnpm demo:refresh)
//   node scripts/demo/refresh-demo-data.mjs --start 2026-06-01 --customers 600
//   deploy/scripts/refresh-demo.sh --yes          (production VPS: backs up, then runs this with --prod)
//
// Steps (each one is idempotent and only replaces its own SIM- / DEMO-REB rows):
//   1. reset the AI rebalancing demo fixture (DEMO-REB rows)
//   2. organisation structure: floor plans, suppliers, named staff (seed-org-structure.mjs)
//   3. borrow simulation from --start to now (borrow_db, SIM- customers / loans / fines ...)
//   4. close loans of titles removed from the catalog (close-removed-title-loans.mjs); drop stale SYNC- rows
//   5. warehouse history from --start to now (inventory_db, SIM- POs / receipts / transfers ...)
//   6. re-seed and validate the AI rebalancing demo fixture
// THIS IS SIMULATED DATA. Back the databases up first; dev / demo stacks only.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..", "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const START = new Date(arg("start", "2026-01-01") + "T00:00:00+07:00");
const END = new Date();
const CUSTOMERS = arg("customers", "900");
// the demo story: TP.HCM's restock was frozen from September while demand kept growing
const STARVE = arg("starve", "WH-HCM-01@2026-09-01");
const env = Object.fromEntries(readFileSync(resolve(root, ".env"), "utf8").split(/\r?\n/)
  .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
if (["production", "prod"].includes(String(env.NODE_ENV || "").toLowerCase()) && !process.argv.includes("--i-have-a-backup")) {
  console.error("NODE_ENV is production: back up every database, then re-run with --i-have-a-backup.");
  process.exit(2);
}
// --prod: the VPS stack (compose.prod.yml, chosen by COMPOSE_FILE in deploy/scripts/refresh-demo.sh):
// no build and no demo profile - the simulations run in the released borrow / inventory images
// with the database owner (POSTGRES_USER), since the services' runtime roles may not delete.
const PROD = process.argv.includes("--prod");
// user and password from the same pair: the VPS .env has DB_USER but only POSTGRES_PASSWORD
const [DB_USER, DB_PASSWORD] = env.DB_PASSWORD ? [env.DB_USER, env.DB_PASSWORD] : [env.POSTGRES_USER || env.DB_USER, env.POSTGRES_PASSWORD];
const DEMO_SKUS = JSON.parse(readFileSync(resolve(import.meta.dirname, "rebalancing-demo-titles.json"), "utf8")).skus.join(",");
const url = (db) => `postgresql://${DB_USER}:${DB_PASSWORD}@${env.DB_HOST || "db"}:${env.DB_PORT || "5432"}/${db}?schema=public`;
const DBN = { auth: env.AUTH_DB_NAME || "auth_db", inventory: env.INVENTORY_DB_NAME || "inventory_db", borrow: env.BORROW_DB_NAME || "borrow_db" };

function run(label, cmd, args, options = {}) {
  console.log(`\n=== ${label}`);
  const t0 = Date.now();
  const result = spawnSync(cmd, args, { cwd: root, stdio: options.input ? ["pipe", "inherit", "inherit"] : "inherit", ...options });
  if (result.status !== 0) {
    console.error(`${label} failed (exit ${result.status}); the steps before it are applied, fix and re-run.`);
    process.exit(result.status || 1);
  }
  console.log(`--- ${label}: ${Math.round((Date.now() - t0) / 1000)} s`);
}

console.log(`Simulated window ${START.toISOString()} → ${END.toISOString()}, ${CUSTOMERS} customers`);
run("1. reset rebalancing demo", "node", ["scripts/demo/rebalancing-demo.mjs", "reset"]);
run("2. organisation structure", "node", ["scripts/demo/seed-org-structure.mjs"]);
const simEnv = ["-e", `SIMULATION_START=${START.toISOString()}`, "-e", `SIMULATION_END=${END.toISOString()}`,
  "-e", `CUSTOMER_COUNT=${CUSTOMERS}`, "-e", `REBALANCE_DEMO_SKUS=${DEMO_SKUS}`];
run("3. borrow simulation", "docker", PROD
  ? ["compose", "run", "--rm", "--no-deps", "-T", ...simEnv, "-e", `DATABASE_URL=${url(DBN.borrow)}`,
    "-e", `INVENTORY_DATABASE_URL=${url(DBN.inventory)}`, "borrow-service", "node", "prisma/seed-history.js", "--no-evaluate"]
  : ["compose", "--profile", "demo", "run", "--rm", "--build", ...simEnv,
    "demo-seed-borrow-history", "node", "prisma/seed-history.js", "--no-evaluate"]);
run("4. close loans of removed titles", "node", ["scripts/close-removed-title-loans.mjs"]);
// A one-off "demo borrowed-stock reconciliation" (2026-11-22, not in the repo) booked SYNC- BORROW rows
// for the loans of an older simulation run; those loans are gone, so the copies it moved to borrowed
// go back to available and the rows are dropped (they inflated borrowed_qty by ~576 copies).
run("4b. drop stale borrowed-stock sync rows", "docker", ["compose", "exec", "-T", "db", "psql", "-U", DB_USER,
  "-d", DBN.inventory, "-v", "ON_ERROR_STOP=1", "-c", `
BEGIN;
WITH stale AS (
  SELECT variant_id, from_location_id AS location_id, SUM(quantity)::int AS qty FROM stock_movements
  WHERE metadata->>'sync' = 'demo borrowed-stock reconciliation' AND movement_type = 'BORROW' GROUP BY 1, 2)
UPDATE stock_balances b SET borrowed_qty = b.borrowed_qty - LEAST(b.borrowed_qty, s.qty),
       available_qty = b.available_qty + LEAST(b.borrowed_qty, s.qty), updated_at = now()
FROM stale s WHERE b.variant_id = s.variant_id AND b.location_id = s.location_id;
DELETE FROM stock_movements WHERE metadata->>'sync' = 'demo borrowed-stock reconciliation';
COMMIT;`]);
const historyEnv = ["-e", `HISTORY_START=${START.toISOString()}`, "-e", `HISTORY_END=${END.toISOString()}`,
  "-e", `BORROW_DATABASE_URL=${url(DBN.borrow)}`, "-e", `AUTH_DATABASE_URL=${url(DBN.auth)}`,
  "-e", `REBALANCE_DEMO_SKUS=${DEMO_SKUS}`, "-e", `HISTORY_STARVE=${STARVE}`];
run("5. warehouse history", "docker", PROD
  // the released image carries the script at the release's version
  ? ["compose", "run", "--rm", "--no-deps", "-T", ...historyEnv, "-e", `DATABASE_URL=${url(DBN.inventory)}`,
    "inventory-service", "node", "prisma/seed-warehouse-history.js"]
  : ["compose", "exec", "-T", ...historyEnv, "inventory-service", "node", "-"],
PROD ? {} : { input: readFileSync(resolve(root, "services/inventory-service/prisma/seed-warehouse-history.js")) });
run("6a. seed rebalancing demo", "node", ["scripts/demo/rebalancing-demo.mjs", "seed"]);
run("6b. validate rebalancing demo", "node", ["scripts/demo/rebalancing-demo.mjs", "validate"]);
// 7. warm the cover-photo gallery: embeds covers added to the catalog since the last run (a no-op
// otherwise), so the first cover photo in front of the committee is not the one that pays for it.
if (PROD) {
  // in the container, no login: production admins may have email OTP on, so a scripted login gets no token
  console.log("\n=== 7. cover gallery");
  const r = spawnSync("docker", ["compose", "exec", "-T", "ai-service", "python", "-c",
    "import asyncio, cover_gallery; print(asyncio.run(cover_gallery.rebuild()))"], { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) console.warn("cover gallery not warmed; the first cover photo will be slow");
} else try {
  const gateway = process.env.GATEWAY_URL || "http://localhost:3000";
  const login = await (await fetch(`${gateway}/auth/login`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: process.env.DEMO_ADMIN_USER || "hung", password: process.env.DEMO_PASSWORD || "123456" }) })).json();
  const res = await fetch(`${gateway}/ai/find-book-by-cover/reindex`, { method: "POST", headers: { Authorization: `Bearer ${login.token}` } });
  console.log(`\n=== 7. cover gallery: ${res.status} ${(await res.text()).slice(0, 120)}`);
} catch (error) {
  console.warn(`\n=== 7. cover gallery not warmed (${error.message}); the first cover photo will be slow`);
}
console.log("\nDone. Clear the demo accounts' chat history before presenting.");

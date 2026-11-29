// Organisation structure for the demo library: warehouse floor plans, suppliers with
// lead times and costs per title, and named staff per branch / warehouse.
//
//   node scripts/demo/seed-org-structure.mjs            apply (idempotent: inserts what is missing)
//   node scripts/demo/seed-org-structure.mjs --dry-run  print the SQL only
//
// SIMULATED DATA, NOT REAL OPERATIONS. Supplier names, addresses and tax codes are invented;
// contact e-mails use the reserved .test domain. Nothing existing is deleted: locations,
// suppliers and users are inserted only when their code / username is not there yet, and
// supplier_variants only for (supplier, title) pairs that do not exist. The only updates
// put Vietnamese diacritics on the names of the original seed suppliers and staff.
// Run before services/inventory-service/prisma/seed-warehouse-history.js, which fills these
// shelves through purchase orders and transfers and reads the staff by primary warehouse.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const root = resolve(import.meta.dirname, "..", "..");
const envPath = resolve(root, ".env");
const DRY_RUN = process.argv.includes("--dry-run");

function readEnvVar(name, fallback) {
  if (!existsSync(envPath)) return fallback;
  const match = readFileSync(envPath, "utf8").match(new RegExp(`^${name}=(.*)$`, "m"));
  return match ? match[1].trim() : fallback;
}
const dbUser = readEnvVar("DB_USER", readEnvVar("POSTGRES_USER", "user"));
const DB = { auth: readEnvVar("AUTH_DB_NAME", "auth_db"), inventory: readEnvVar("INVENTORY_DB_NAME", "inventory_db") };

function psql(database, sql) {
  const result = spawnSync(
    "docker",
    ["compose", "exec", "-T", "db", "psql", "-U", dbUser, "-d", database, "-v", "ON_ERROR_STOP=1", "-tA", "-F", "|"],
    { cwd: root, encoding: "utf8", input: sql, maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.status !== 0) throw new Error(`psql ${database} failed: ${result.stderr || result.stdout}`);
  return result.stdout.trim().split("\n").filter(Boolean).map((line) => line.split("|"));
}
const lit = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
/** Deterministic 0..1 from a key, so a re-run produces the same choices. */
const unit = (key) => parseInt(createHash("md5").update(key).digest("hex").slice(0, 8), 16) / 0xffffffff;

// ── floor plans: ZONE → SHELF (≤ 5 per zone) → SHELF_COMPARTMENT (≤ 10 per shelf) ──
const PLAN = {
  WAREHOUSE: { zones: ["A", "B", "C", "D"], shelves: 4, compartments: 5, capacity: [80, 120] },
  BRANCH: { zones: ["A", "B", "C"], shelves: 3, compartments: 4, capacity: [30, 50] },
};

function layoutSql(sites) {
  const sql = [];
  for (const [warehouseId, code, type] of sites) {
    const plan = PLAN[type];
    if (!plan) continue;
    const add = (row) => sql.push(`INSERT INTO locations (warehouse_id, parent_location_id, location_code, location_type, zone, aisle, shelf, bin, capacity_qty, is_pickable, is_active)
SELECT ${lit(warehouseId)}, ${row.parent ? `(SELECT id FROM locations WHERE warehouse_id = ${lit(warehouseId)} AND location_code = ${lit(row.parent)})` : "NULL"}, ${lit(row.code)}, ${lit(row.type)}, ${lit(row.zone)}, ${lit(row.aisle)}, ${lit(row.shelf)}, ${lit(row.bin)}, ${row.capacity ?? "NULL"}, ${row.pickable ? "true" : "false"}, true
WHERE NOT EXISTS (SELECT 1 FROM locations WHERE warehouse_id = ${lit(warehouseId)} AND location_code = ${lit(row.code)})${row.onePerSite ? `
  AND NOT EXISTS (SELECT 1 FROM locations WHERE warehouse_id = ${lit(warehouseId)} AND location_type = ${lit(row.type)})` : ""}
  AND NOT EXISTS (SELECT 1 FROM locations WHERE warehouse_id = ${lit(warehouseId)} AND zone IS NOT DISTINCT FROM ${lit(row.zone)} AND aisle IS NOT DISTINCT FROM ${lit(row.aisle)} AND shelf IS NOT DISTINCT FROM ${lit(row.shelf)} AND bin IS NOT DISTINCT FROM ${lit(row.bin)} AND ${lit(row.zone)} IS NOT NULL);`);
    add({ code: "RECEIVING-01", type: "RECEIVING", onePerSite: true });
    if (type === "WAREHOUSE") add({ code: "SHIPPING-01", type: "SHIPPING", onePerSite: true });
    for (const zone of plan.zones) {
      add({ code: `ZONE-${zone}`, type: "ZONE", zone });
      for (let s = 1; s <= plan.shelves; s += 1) {
        const aisle = String(s).padStart(2, "0");
        add({ code: `SHELF-${zone}-${aisle}`, type: "SHELF", zone, aisle, parent: `ZONE-${zone}` });
        for (let c = 1; c <= plan.compartments; c += 1) {
          const shelf = String(c).padStart(3, "0");
          const cap = plan.capacity[0] + Math.round(unit(`${code}:${zone}${aisle}${shelf}`) * (plan.capacity[1] - plan.capacity[0]) / 10) * 10;
          add({ code: `${zone}-${aisle}-${shelf}`, type: "SHELF_COMPARTMENT", zone, aisle, shelf, bin: String.fromCharCode(64 + c),
            capacity: cap, pickable: true, parent: `SHELF-${zone}-${aisle}` });
        }
      }
    }
  }
  return sql;
}

// ── suppliers ──
const SUPPLIER_NAMES = {
  "SUP-001": "Nhà phân phối Sách Việt",
  "SUP-002": "Công ty TNHH Phân phối Nhập khẩu Phúc Sinh",
};
const NEW_SUPPLIERS = [
  { code: "SUP-004", name: "Công ty CP Phát hành Sách An Khang", contact: "Lê Thị Ngọc Hân", phone: "028 3925 4410", address: "112 Nguyễn Thị Minh Khai, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh", tax: "0318004412", lead: 6 },
  { code: "SUP-005", name: "Công ty TNHH Văn hóa Minh Trí", contact: "Phạm Quốc Việt", phone: "024 3942 1187", address: "35 Hàng Chuối, Phường Phạm Đình Hổ, Quận Hai Bà Trưng, Hà Nội", tax: "0109225531", lead: 8 },
  { code: "SUP-006", name: "Công ty CP Sách Thiếu nhi Hoa Mai", contact: "Đỗ Thu Trang", phone: "024 3851 6620", address: "18 Ngõ 102 Trường Chinh, Quận Đống Đa, Hà Nội", tax: "0108876234", lead: 9 },
  { code: "SUP-007", name: "Công ty TNHH Tri thức Việt Miền Trung", contact: "Trần Văn Khoa", phone: "0236 3821 455", address: "201 Lê Duẩn, Quận Thanh Khê, Đà Nẵng", tax: "0402117893", lead: 7 },
  { code: "SUP-008", name: "Công ty CP Sách Kinh tế Bình Minh", contact: "Nguyễn Hoàng Long", phone: "028 3820 7731", address: "45 Lý Tự Trọng, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh", tax: "0317765002", lead: 5 },
  { code: "SUP-009", name: "Công ty TNHH Phân phối Sách Miền Tây", contact: "Huỳnh Thị Mỹ Duyên", phone: "0292 3761 208", address: "88 Trần Hưng Đạo, Quận Ninh Kiều, Cần Thơ", tax: "1801723456", lead: 10 },
];
// Preferred supplier per category; every title also gets a general distributor as backup.
const BY_CATEGORY = {
  "thieu-nhi": "SUP-006", "nuoi-day-con": "SUP-006", "kinh-te": "SUP-008", "ky-nang-song": "SUP-008",
  "ky-thuat": "SUP-002", "van-hoc-nuoc-ngoai": "SUP-005", "van-hoc-viet-nam": "SUP-004", "truyen-ngan": "SUP-004",
  "congtac-vien": "SUP-005", "am-thuc": "SUP-007",
};
const BACKUPS = ["SUP-001", "SUP-007", "SUP-009", "SUP-004"];
// The AI rebalancing demo's titles keep no supplier link: a supplier lead time (5-10 days) would
// replace analytics' 14-day default and shrink the shortage the cover-photo demo is scripted on.
const DEMO_SKUS = JSON.parse(readFileSync(resolve(import.meta.dirname, "rebalancing-demo-titles.json"), "utf8")).skus;

// the two original seed warehouses were entered without diacritics
const ADDRESSES = {
  "WH-HCM-01": ["123 Nguyễn Huệ", "Bến Nghé", "Quận 1", "TP. Hồ Chí Minh"],
  "WH-HN-01": ["45 Hàng Bài", "Tràng Tiền", "Hoàn Kiếm", "Hà Nội"],
};

function supplierSql(variants, leadByCode) {
  const sql = [];
  for (const [code, [line1, ward, district, province]] of Object.entries(ADDRESSES)) {
    sql.push(`UPDATE warehouses SET address_line1 = ${lit(line1)}, ward = ${lit(ward)}, district = ${lit(district)}, province = ${lit(province)}, updated_at = now()
WHERE code = ${lit(code)} AND address_line1 !~ '[À-ỹ]';`);
  }
  for (const [code, name] of Object.entries(SUPPLIER_NAMES)) {
    sql.push(`UPDATE suppliers SET name = ${lit(name)}, updated_at = now() WHERE code = ${lit(code)} AND name IS DISTINCT FROM ${lit(name)};`);
  }
  for (const s of NEW_SUPPLIERS) {
    const email = `lienhe@${s.code.toLowerCase()}.smartbook.test`;
    sql.push(`INSERT INTO suppliers (code, name, contact_name, phone, email, address, tax_code, status)
SELECT ${lit(s.code)}, ${lit(s.name)}, ${lit(s.contact)}, ${lit(s.phone)}, ${lit(email)}, ${lit(s.address)}, ${lit(s.tax)}, 'ACTIVE'
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE code = ${lit(s.code)} OR name = ${lit(s.name)} OR email = ${lit(email)});`);
  }
  // links this script made for them earlier (supplier_sku "<SUP>-<sku>") go
  sql.push(`DELETE FROM supplier_variants sv USING book_variants v WHERE v.id = sv.variant_id AND v.sku IN (${DEMO_SKUS.map(lit).join(",")})
  AND sv.supplier_sku = (SELECT code FROM suppliers WHERE id = sv.supplier_id) || '-' || v.sku;`);
  for (const [variantId, sku, unitCost, category] of variants) {
    if (DEMO_SKUS.includes(sku)) continue;
    const cost = Number(unitCost) || 0;
    if (!cost) continue; // no unit cost yet: no purchase price to quote (default_cost is required)
    const preferred = BY_CATEGORY[category] || "SUP-001";
    const backup = BACKUPS.find((c) => c !== preferred && unit(`${sku}:backup`) < 0.5) || BACKUPS.find((c) => c !== preferred);
    for (const [code, isPreferred] of [[preferred, true], [backup, false]]) {
      const lead = (leadByCode[code] || 7) + Math.round(unit(`${sku}:${code}:lead`) * 4) - 1;
      const price = Math.round((cost * (isPreferred ? 0.97 : 1.02)) / 1000) * 1000;
      sql.push(`INSERT INTO supplier_variants (supplier_id, variant_id, lead_time_days, default_cost, min_order_qty, is_preferred, supplier_sku)
SELECT s.id, ${lit(variantId)}, ${lead}, ${price}, ${isPreferred ? 5 : 10}, ${isPreferred}, ${lit(`${code}-${sku}`.slice(0, 60))}
FROM suppliers s WHERE s.code = ${lit(code)}
ON CONFLICT (supplier_id, variant_id) DO NOTHING;`);
    }
  }
  return sql;
}

// ── staff ──
const SEED_STAFF_NAMES = {
  manager01: "Trần Thị Lan", librarian01: "Nguyễn Thị Thu Thủy", staff01: "Lê Văn Minh", staff02: "Phạm Thị Mai",
  staff03: "Hoàng Văn Đức", cs01: "Trần Thị Thu", curator01: "Nguyễn Minh Châu",
};
const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương"];
const MIDDLE = ["Thị", "Văn", "Minh", "Ngọc", "Thanh", "Hoàng", "Đức", "Thu", "Quốc", "Bảo"];
const GIVEN = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Hải", "Hạnh", "Hiếu", "Hoa", "Khánh", "Linh", "Loan", "Nam", "Nga", "Phúc", "Quân", "Sơn", "Tâm", "Thảo", "Trang", "Tú", "Vy", "Yến"];
const nameFor = (key) => `${FAMILY[Math.floor(unit(`${key}:f`) * FAMILY.length)]} ${MIDDLE[Math.floor(unit(`${key}:m`) * MIDDLE.length)]} ${GIVEN[Math.floor(unit(`${key}:g`) * GIVEN.length)]}`;

function staffSql(sites) {
  const sql = [];
  for (const [username, name] of Object.entries(SEED_STAFF_NAMES)) {
    sql.push(`UPDATE users SET full_name = ${lit(name)}, updated_at = now() WHERE username = ${lit(username)} AND full_name !~ '[À-ỹ]';`);
  }
  for (const [warehouseId, code, type] of sites) {
    const slug = code.toLowerCase().replace(/-/g, "");
    const people = type === "BRANCH"
      ? [["LIBRARIAN", `thuthu.${slug}.1`], ["LIBRARIAN", `thuthu.${slug}.2`], ["MANAGER", `quanly.${slug}`]]
      : [["WAREHOUSE_STAFF", `nvkho.${slug}.1`], ["WAREHOUSE_STAFF", `nvkho.${slug}.2`], ["MANAGER", `quanly.${slug}`]];
    for (const [role, username] of people) {
      // same demo password as the other seed staff (hash copied from manager01)
      sql.push(`INSERT INTO users (username, email, password_hash, full_name, status, primary_warehouse_id, updated_at, email_verified_at)
SELECT ${lit(username)}, ${lit(`${username}@smartbook.test`)}, password_hash, ${lit(nameFor(username))}, 'ACTIVE', ${lit(warehouseId)}, now(), now()
FROM users WHERE username = 'manager01'
ON CONFLICT (username) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r WHERE u.username = ${lit(username)} AND r.code = ${lit(role)}
  AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_id = r.id);
INSERT INTO user_warehouse_scopes (user_id, warehouse_id, access_level)
SELECT u.id, ${lit(warehouseId)}, 'FULL' FROM users u WHERE u.username = ${lit(username)}
  AND NOT EXISTS (SELECT 1 FROM user_warehouse_scopes s WHERE s.user_id = u.id AND s.warehouse_id = ${lit(warehouseId)});`);
    }
  }
  return sql;
}

const sites = psql(DB.inventory, "SELECT id, code, warehouse_type FROM warehouses WHERE is_active AND warehouse_type IN ('WAREHOUSE','BRANCH') ORDER BY code");
const variants = psql(DB.inventory, `
  SELECT v.id, v.sku, v.unit_cost, coalesce((SELECT c.slug FROM book_categories bc JOIN categories c ON c.id = bc.category_id WHERE bc.book_id = v.book_id ORDER BY c.slug LIMIT 1), 'chua-phan-loai')
  FROM book_variants v WHERE v.is_active ORDER BY v.sku`);
const leadByCode = Object.fromEntries([["SUP-001", 7], ["SUP-002", 12], ["SUP-003", 14], ...NEW_SUPPLIERS.map((s) => [s.code, s.lead])]);

const inventorySql = ["BEGIN;", ...layoutSql(sites), ...supplierSql(variants, leadByCode), "COMMIT;"].join("\n");
const authSql = ["BEGIN;", ...staffSql(sites), "COMMIT;"].join("\n");
if (DRY_RUN) {
  console.log(inventorySql);
  console.log(authSql);
} else {
  psql(DB.inventory, inventorySql);
  psql(DB.auth, authSql);
  const [[locations]] = psql(DB.inventory, "SELECT count(*) FROM locations WHERE is_active");
  const [[suppliers]] = psql(DB.inventory, "SELECT count(*) FROM suppliers WHERE status = 'ACTIVE'");
  const [[links]] = psql(DB.inventory, "SELECT count(*) FROM supplier_variants");
  const [[staff]] = psql(DB.auth, "SELECT count(*) FROM users WHERE username ~ '^(thuthu|nvkho|quanly)\\.'");
  console.log(`org structure: ${sites.length} sites, ${locations} locations, ${suppliers} active suppliers, ${links} supplier-title links, ${staff} named staff`);
}

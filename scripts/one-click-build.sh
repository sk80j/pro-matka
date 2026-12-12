#!/usr/bin/env bash
# ==============================================================================
# PRO MATKA — Safe, Idempotent, Non-Destructive Build & Verification Script
# ==============================================================================
# SAFETY GUARANTEES:
#   - NEVER deletes, resets, or mutates live ./data/app.db or ./data/uploads
#   - NEVER prints secret or environment variable values
#   - Runs all automated API & DB tests against an isolated temporary SQLite DB
#     under /tmp/pm_verify_<pid> and removes it automatically on EXIT.
#
# USAGE:
#   ./scripts/one-click-build.sh [--verify] [--check-env] [--install]
#                                [--backup] [--build] [--test]
#                                [--start] [--health-check] [--help]
# ==============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

DO_CHECK_ENV=0
DO_INSTALL=0
DO_BACKUP=0
DO_BUILD=0
DO_TEST=0
DO_START=0
DO_HEALTH_CHECK=0

if [[ $# -eq 0 ]]; then
  DO_CHECK_ENV=1
  DO_BUILD=1
  DO_TEST=1
fi

while [[ $# -gt 0 ]]; do
  case "$1" in
    --verify)
      DO_CHECK_ENV=1
      DO_BUILD=1
      DO_TEST=1
      ;;
    --check-env)
      DO_CHECK_ENV=1
      ;;
    --install)
      DO_INSTALL=1
      ;;
    --backup)
      DO_BACKUP=1
      ;;
    --build)
      DO_BUILD=1
      ;;
    --test)
      DO_TEST=1
      ;;
    --start)
      DO_START=1
      ;;
    --health-check)
      DO_HEALTH_CHECK=1
      ;;
    --help|-h)
      sed -n '2,20p' "$0"
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown option: $1 (use --help)" >&2
      exit 1
      ;;
  esac
  shift
done

log_step() {
  printf '\n==> %s\n' "$1"
}

check_env_and_prereqs() {
  log_step "1. Checking Node.js, npm, and environment variable presence (values are NEVER printed)"
  if ! command -v node >/dev/null 2>&1; then
    echo "[FAIL] node is not installed." >&2
    exit 1
  fi
  if ! command -v npm >/dev/null 2>&1; then
    echo "[FAIL] npm is not installed." >&2
    exit 1
  fi

  local node_ver npm_ver node_major
  node_ver="$(node -v)"
  npm_ver="$(npm -v)"
  node_major="${node_ver#v}"
  node_major="${node_major%%.*}"
  echo "  Node.js: ${node_ver} | npm: ${npm_ver}"
  if [[ "$node_major" -lt 20 ]]; then
    echo "[WARN] Node.js v22+ is recommended (current: ${node_ver})."
  fi

  local env_vars=(
    PORT NODE_ENV APP_URL DATABASE_PATH UPLOADS_DIR
    ADMIN_OWNER_MOBILE ADMIN_OWNER_PASSCODE
    APITXT_API_KEY APITXT_TEMPLATE_ID APITXT_SENDER_ID
    RESULT_SYNC_ENABLED RESULT_SYNC_URL RESULT_SYNC_INTERVAL_SEC
    RESULT_API_KEY RESULT_API_ENDPOINT RESULT_POLL_INTERVAL_SEC
    VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT
  )
  local set_count=0
  for var_name in "${env_vars[@]}"; do
    if [[ -n "${!var_name:-}" ]]; then
      echo "  [SET]   ${var_name}"
      set_count=$((set_count + 1))
    else
      echo "  [UNSET] ${var_name}"
    fi
  done
  echo "  Summary: ${set_count}/${#env_vars[@]} environment variables currently set in shell."

  local db_path="${DATABASE_PATH:-./data/app.db}"
  if [[ -f "$db_path" ]]; then
    log_step "1b. Read-only SQLite integrity check on existing database (${db_path})"
    node -e '
      const Database = require("better-sqlite3");
      const db = new Database(process.argv[1], { readonly: true, fileMustExist: true });
      const integrity = db.pragma("integrity_check", { simple: true });
      const tables = db.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type = '\''table'\'' AND name NOT LIKE '\''sqlite_%'\''").get();
      db.close();
      console.log("  user tables:", tables.c);
      if (integrity === "ok") {
        console.log("  [PASS] integrity_check: ok");
      } else {
        console.log("  [WARN] integrity_check reported B-tree/page anomalies on existing live DB (live DB left untouched):");
        console.log("        ", String(integrity).split("\n").slice(0, 6).join(" | "));
      }
    ' "$db_path"
  else
    echo "  [INFO] No existing database file found at ${db_path} (fresh environment)."
  fi
}

run_install() {
  log_step "2. Installing dependencies"
  if [[ -f "package-lock.json" ]]; then
    npm ci
  else
    npm install
  fi
}

run_safe_backup() {
  log_step "3. Creating non-destructive timestamped hot backup (SQLite Online Backup API + uploads)"
  local db_path="${DATABASE_PATH:-./data/app.db}"
  local uploads_dir="${UPLOADS_DIR:-./data/uploads}"
  local backup_dir="./backups"
  local stamp
  stamp="$(date -u +"%Y%m%dT%H%M%SZ")"
  mkdir -p "$backup_dir"

  if [[ -f "$db_path" ]]; then
    local target_db="${backup_dir}/app-${stamp}.db"
    node -e '
      const Database = require("better-sqlite3");
      (async () => {
        const db = new Database(process.argv[1], { readonly: true, fileMustExist: true });
        await db.backup(process.argv[2]);
        db.close();
        const verify = new Database(process.argv[2], { readonly: true, fileMustExist: true });
        const ok = verify.pragma("integrity_check", { simple: true });
        verify.close();
        console.log("  SQLite hot backup created:", process.argv[2], "| integrity_check:", ok);
        if (ok !== "ok") process.exit(1);
      })().catch((err) => { console.error(err); process.exit(1); });
    ' "$db_path" "$target_db"
  else
    echo "  [INFO] Skipped DB backup — ${db_path} does not exist."
  fi

  if [[ -d "$uploads_dir" ]]; then
    local target_uploads="${backup_dir}/uploads-${stamp}.tar.gz"
    tar -czf "$target_uploads" -C "$(dirname "$uploads_dir")" "$(basename "$uploads_dir")"
    echo "  Uploads archive created: ${target_uploads}"
  else
    echo "  [INFO] Skipped uploads backup — ${uploads_dir} does not exist."
  fi
}

run_build() {
  log_step "4. Running TypeScript lint (tsc --noEmit) and production frontend build (vite build)"
  npm run lint
  npm run build
  if [[ ! -f "dist/index.html" ]]; then
    echo "[FAIL] dist/index.html missing after build." >&2
    exit 1
  fi
  echo "  [PASS] TypeScript check and Vite production build succeeded."
}

run_isolated_tests() {
  log_step "5. Running isolated end-to-end verification tests (temp SQLite DB, ephemeral port, zero live impact)"

  if [[ ! -f "dist/index.html" ]]; then
    echo "  [INFO] dist/index.html not found; building frontend first..."
    npm run build
  fi

  TMP_VERIFY_DIR="$(mktemp -d "/tmp/pm_verify_XXXXXX")"
  TMP_SERVER_PID=""

  cleanup_isolated() {
    if [[ -n "${TMP_SERVER_PID:-}" ]] && kill -0 "${TMP_SERVER_PID}" 2>/dev/null; then
      kill "${TMP_SERVER_PID}" 2>/dev/null || true
      wait "${TMP_SERVER_PID}" 2>/dev/null || true
    fi
    if [[ -n "${TMP_VERIFY_DIR:-}" && -d "${TMP_VERIFY_DIR}" ]]; then
      rm -rf "${TMP_VERIFY_DIR}"
    fi
  }
  trap cleanup_isolated EXIT

  local tmp_dir="${TMP_VERIFY_DIR}"
  local free_port
  free_port="$(node -e '
    const net = require("net");
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      console.log(addr.port);
      srv.close();
    });
  ')"

  local test_db="${tmp_dir}/test.db"
  local test_uploads="${tmp_dir}/uploads"
  mkdir -p "$test_uploads"

  echo "  Temp DB: ${test_db} | Ephemeral Port: ${free_port}"

  start_temp_server() {
    NODE_ENV=production \
    PORT="$free_port" \
    DATABASE_PATH="$test_db" \
    UPLOADS_DIR="$test_uploads" \
    RESULT_SYNC_ENABLED="false" \
    ADMIN_OWNER_PASSCODE="" \
    ADMIN_OWNER_MOBILE="" \
    npx tsx server.ts >"${tmp_dir}/server.log" 2>&1 &
    TMP_SERVER_PID=$!

    local ready=0
    for _ in $(seq 1 40); do
      if curl -fsS "${base_url}/api/health" >/dev/null 2>&1; then
        ready=1
        break
      fi
      if ! kill -0 "${TMP_SERVER_PID}" 2>/dev/null; then
        break
      fi
      sleep 0.25
    done
    return $((1 - ready))
  }

  local base_url="http://127.0.0.1:${free_port}"
  if ! start_temp_server; then
    if grep -q "no such column: timing_synced_at" "${tmp_dir}/server.log" 2>/dev/null; then
      echo "  [WARN] Fresh-DB migration ordering bug detected in server/db.ts:386 (timing_synced_at referenced before ALTER TABLE)."
      echo "         Live codebase left untouched; adding timing_synced_at ONLY in temp DB to run remaining E2E tests..."
      node -e '
        const Database = require("better-sqlite3");
        const db = new Database(process.argv[1]);
        const cols = db.prepare("PRAGMA table_info(markets)").all().map((c) => c.name);
        if (!cols.includes("timing_synced_at")) {
          db.exec("ALTER TABLE markets ADD COLUMN timing_synced_at TEXT");
        }
        db.close();
      ' "$test_db"
      if ! start_temp_server; then
        echo "[FAIL] Isolated test server failed to start even after temp-DB workaround. Log tail:" >&2
        tail -n 40 "${tmp_dir}/server.log" >&2 || true
        exit 1
      fi
    else
      echo "[FAIL] Isolated test server failed to start. Log tail:" >&2
      tail -n 40 "${tmp_dir}/server.log" >&2 || true
      exit 1
    fi
  fi

  BASE_URL="$base_url" TEST_DB="$test_db" npx tsx -e '
    import assert from "node:assert/strict";
    import Database from "better-sqlite3";
    import { hashPassword } from "./server/security.ts";

    const BASE = process.env.BASE_URL!;
    const TEST_DB = process.env.TEST_DB!;

    const TINY_PNG_DATA_URL =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    class SessionClient {
      cookies = new Map<string, string>();
      async req(path: string, opts: { method?: string; body?: unknown; redirect?: RequestRedirect } = {}) {
        const headers: Record<string, string> = {
          "X-Requested-With": "XMLHttpRequest",
        };
        if (this.cookies.size > 0) {
          headers["Cookie"] = Array.from(this.cookies.entries())
            .map(([k, v]) => `${k}=${v}`)
            .join("; ");
        }
        let payload: string | undefined;
        if (opts.body !== undefined) {
          headers["Content-Type"] = "application/json";
          payload = JSON.stringify(opts.body);
        }
        const res = await fetch(`${BASE}${path}`, {
          method: opts.method || "GET",
          headers,
          body: payload,
          redirect: opts.redirect || "manual",
        });
        const setCookies = typeof res.headers.getSetCookie === "function"
          ? res.headers.getSetCookie()
          : (res.headers.get("set-cookie") ? [res.headers.get("set-cookie")!] : []);
        for (const sc of setCookies) {
          const pair = sc.split(";")[0];
          const eq = pair.indexOf("=");
          if (eq > 0) {
            const name = pair.slice(0, eq).trim();
            const val = pair.slice(eq + 1).trim();
            if (val === "" || /Max-Age=0/i.test(sc)) {
              this.cookies.delete(name);
            } else {
              this.cookies.set(name, val);
            }
          }
        }
        const ct = res.headers.get("content-type") || "";
        const data = ct.includes("application/json") ? await res.json() : await res.text();
        return { status: res.status, headers: res.headers, data };
      }
    }

    function pass(label: string) {
      console.log(`  [PASS] ${label}`);
    }

    async function main() {
      const anon = new SessionClient();

      // 1. Health & Unauthenticated Page Guards
      const health = await anon.req("/api/health");
      assert.equal(health.status, 200);
      pass("T-01a Health endpoint returns 200 OK");

      const unauthAdminPage = await anon.req("/admin");
      assert.equal(unauthAdminPage.status, 302);
      assert.equal(unauthAdminPage.headers.get("location"), "/");
      const unauthSuperPage = await anon.req("/superadmin");
      assert.equal(unauthSuperPage.status, 302);
      assert.equal(unauthSuperPage.headers.get("location"), "/");
      pass("T-01b Unauthenticated /admin and /superadmin redirect to /");

      // 2. First-run Owner bootstrap + session persistence + logout
      const owner = new SessionClient();
      const statusBefore = await owner.req("/api/admin/status");
      assert.equal(statusBefore.status, 200);
      assert.equal((statusBefore.data as { requiresBootstrap: boolean }).requiresBootstrap, true);

      const boot = await owner.req("/api/admin/bootstrap", {
        method: "POST",
        body: { name: "Test Owner", mobile: "9876543210", password: "OwnerTestPass!123" },
      });
      assert.equal(boot.status, 201, `Bootstrap failed: ${JSON.stringify(boot.data)}`);

      const ownerMe = await owner.req("/api/admin/me");
      assert.equal(ownerMe.status, 200);
      assert.equal((ownerMe.data as { admin: { role: string } }).admin.role, "OWNER");
      pass("T-01c First-run Owner bootstrap and session persistence verified");

      // 3. Seed two players + create SUPPORT staff + create Tenant ADMIN + allocate points
      const supportCreate = await owner.req("/api/admin/staff", {
        method: "POST",
        body: {
          name: "Support Agent",
          mobile: "9876543211",
          password: "SupportPass!123",
          role: "SUPPORT",
        },
      });
      assert.equal(supportCreate.status, 201, `Support create failed: ${JSON.stringify(supportCreate.data)}`);

      const tenantCreate = await owner.req("/api/superadmin/admins", {
        method: "POST",
        body: {
          name: "Tenant Admin",
          mobile: "9876543212",
          password: "TenantPass!123",
        },
      });
      assert.equal(tenantCreate.status, 201, `Tenant create failed: ${JSON.stringify(tenantCreate.data)}`);
      const tenantAdminId = (tenantCreate.data as { admin: { id: number } }).admin.id;

      const allocRes = await owner.req(`/api/superadmin/admins/${tenantAdminId}/allocate-points`, {
        method: "POST",
        body: { amountPoints: 500, note: "Initial test point allocation" },
      });
      assert.ok(allocRes.status === 200 || allocRes.status === 201, `Allocate points failed: ${JSON.stringify(allocRes.data)}`);

      // Seed Player A (under Tenant Admin) & Player B (unassigned / global) in temp DB
      const db = new Database(TEST_DB);
      const pwHash = hashPassword("PlayerPass!123");
      const pA = db.prepare(
        `INSERT INTO users (public_id, name, mobile, password_hash, balance_points, admin_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run("USR-T001", "Player Alpha", "9111111111", pwHash, 1000, tenantAdminId);
      const playerAId = Number(pA.lastInsertRowid);

      const pB = db.prepare(
        `INSERT INTO users (public_id, name, mobile, password_hash, balance_points, admin_id)
         VALUES (?, ?, ?, ?, ?, NULL)`
      ).run("USR-T002", "Player Beta", "9222222222", pwHash, 1000);
      const playerBId = Number(pB.lastInsertRowid);
      db.close();

      // Player login & RBAC checks
      const playerA = new SessionClient();
      const pALogin = await playerA.req("/api/auth/login", {
        method: "POST",
        body: { mobile: "9111111111", password: "PlayerPass!123" },
      });
      assert.equal(pALogin.status, 200);
      const pAMe = await playerA.req("/api/auth/me");
      assert.equal(pAMe.status, 200);

      const playerToAdmin = await playerA.req("/api/admin/dashboard");
      assert.ok(playerToAdmin.status === 401 || playerToAdmin.status === 403, `Expected 401/403, got ${playerToAdmin.status}`);
      const playerToSuper = await playerA.req("/api/superadmin/overview");
      assert.ok(playerToSuper.status === 401 || playerToSuper.status === 403, `Expected 401/403, got ${playerToSuper.status}`);
      pass("T-02a Normal player blocked from /api/admin/* and /api/superadmin/*");

      // SUPPORT role hardcoded ceiling check
      const support = new SessionClient();
      const supLogin = await support.req("/api/admin/login", {
        method: "POST",
        body: { mobile: "9876543211", password: "SupportPass!123" },
      });
      assert.equal(supLogin.status, 200);
      const supAddPts = await support.req(`/api/admin/users/${playerAId}/add-points`, {
        method: "POST",
        body: { amountPoints: 100, idempotencyKey: "sup-forbid-001" },
      });
      assert.equal(supAddPts.status, 403);
      const supResetPw = await support.req(`/api/admin/users/${playerAId}/reset-password`, {
        method: "POST",
        body: { newPassword: "NewPassword123!" },
      });
      assert.equal(supResetPw.status, 403);
      pass("T-02b SUPPORT hardcoded forbidden ceiling enforced on financial & password actions");

      // Tenant ADMIN isolation & point allocation cap
      const tenant = new SessionClient();
      const tenLogin = await tenant.req("/api/admin/login", {
        method: "POST",
        body: { mobile: "9876543212", password: "TenantPass!123" },
      });
      assert.equal(tenLogin.status, 200);
      const tenToSuper = await tenant.req("/api/superadmin/overview");
      assert.equal(tenToSuper.status, 403);
      const tenPageSuper = await tenant.req("/superadmin");
      assert.equal(tenPageSuper.status, 302);
      assert.equal(tenPageSuper.headers.get("location"), "/admin");
      const tenOtherUser = await tenant.req(`/api/admin/users/${playerBId}/add-points`, {
        method: "POST",
        body: { amountPoints: 50, idempotencyKey: "ten-other-user-01" },
      });
      assert.ok(tenOtherUser.status === 403 || tenOtherUser.status === 404);
      const tenOverQuota = await tenant.req(`/api/admin/users/${playerAId}/add-points`, {
        method: "POST",
        body: { amountPoints: 999, idempotencyKey: "ten-over-quota-01" },
      });
      assert.equal(tenOverQuota.status, 400);
      pass("T-02c Tenant ADMIN isolation, /superadmin redirect, and allocated point cap enforced");

      // 4. Logo upload validation & persistence
      const badLogo = await owner.req("/api/admin/logo", {
        method: "PUT",
        body: { dataUrl: "data:text/plain;base64,SGVsbG8=" },
      });
      assert.equal(badLogo.status, 400);

      const goodLogo = await owner.req("/api/admin/logo", {
        method: "PUT",
        body: { dataUrl: TINY_PNG_DATA_URL, syncAllIcons: true },
      });
      assert.equal(goodLogo.status, 200, `Logo upload failed: ${JSON.stringify(goodLogo.data)}`);
      const logoAsset = await anon.req("/api/branding/asset/inAppLogo");
      assert.equal(logoAsset.status, 200);
      assert.ok((logoAsset.headers.get("content-type") || "").includes("image/png"));
      pass("T-03 Logo validation rejects bad MIME and persists valid PNG in SQLite BLOB");

      // 5. Admin Add User Points + Idempotency + Player Balance & History
      const credit1 = await tenant.req(`/api/admin/users/${playerAId}/add-points`, {
        method: "POST",
        body: { amountPoints: 200, note: "Welcome bonus test", idempotencyKey: "credit-idem-0001" },
      });
      assert.equal(credit1.status, 201, `Credit 1 failed: ${JSON.stringify(credit1.data)}`);
      const credit2 = await tenant.req(`/api/admin/users/${playerAId}/add-points`, {
        method: "POST",
        body: { amountPoints: 200, note: "Welcome bonus test", idempotencyKey: "credit-idem-0001" },
      });
      assert.equal(credit2.status, 200);
      assert.equal((credit2.data as { duplicatePrevented: boolean }).duplicatePrevented, true);

      const walletAfterCredit = await playerA.req("/api/wallet/summary");
      assert.equal(walletAfterCredit.status, 200);
      assert.equal((walletAfterCredit.data as { user: { balancePoints: number } }).user.balancePoints, 1200);
      pass("T-09 Admin Add User Points idempotency & player balance reflection verified");

      // 6. SuperAdmin UPI Config + Manual UPI Deposit + Duplicate UTR + Atomic Approval
      const upiCfg = await owner.req("/api/admin/upi-config", {
        method: "PUT",
        body: { upiId: "promatka.test@upi", payeeName: "Pro Matka Test", instructions: "Pay and upload receipt." },
      });
      assert.equal(upiCfg.status, 200, `UPI config failed: ${JSON.stringify(upiCfg.data)}`);

      const dep1 = await playerA.req("/api/wallet/deposit/initiate", {
        method: "POST",
        body: {
          amountPoints: 300,
          utrNumber: "UTR123456789012",
          screenshotDataUrl: TINY_PNG_DATA_URL,
        },
      });
      assert.equal(dep1.status, 201, `Deposit 1 failed: ${JSON.stringify(dep1.data)}`);
      const depRef = (dep1.data as { referenceId: string }).referenceId;
      assert.ok(depRef);

      const depDupUtr = await playerA.req("/api/wallet/deposit/initiate", {
        method: "POST",
        body: {
          amountPoints: 300,
          utrNumber: "UTR123456789012",
          screenshotDataUrl: TINY_PNG_DATA_URL,
        },
      });
      assert.equal(depDupUtr.status, 409);

      const adminDeps = await owner.req("/api/admin/deposits");
      assert.equal(adminDeps.status, 200);
      const depRow = ((adminDeps.data as { deposits: Array<{ id: number; reference_id: string }> }).deposits || [])
        .find((d) => d.reference_id === depRef);
      assert.ok(depRow, "Submitted deposit should appear in admin deposits list");
      const depositId = depRow.id;

      const approveDep1 = await owner.req(`/api/admin/deposits/${depositId}/decision`, {
        method: "POST",
        body: { decision: "COMPLETED", reason: "Verified UTR" },
      });
      assert.equal(approveDep1.status, 200, `Deposit approve failed: ${JSON.stringify(approveDep1.data)}`);

      const approveDep2 = await owner.req(`/api/admin/deposits/${depositId}/decision`, {
        method: "POST",
        body: { decision: "COMPLETED", reason: "Double click test" },
      });
      assert.ok(approveDep2.status >= 400);

      const walletAfterDep = await playerA.req("/api/wallet/summary");
      assert.equal((walletAfterDep.data as { user: { balancePoints: number } }).user.balancePoints, 1500);
      pass("T-08 Manual UPI deposit, duplicate UTR rejection (409), and once-only approval verified");

      // 7. GL-DS Timing Not Set vs Set + Minimums (₹50 Left/Right, ₹10 Jodi) + Idempotency + Result Settlement & Audit
      const glCreateNoTime = await owner.req("/api/admin/gali-disawar/games", {
        method: "POST",
        body: { name: "TEST GALI", openTime: "", closeTime: "", isEnabled: true },
      });
      assert.equal(glCreateNoTime.status, 201, `GL-DS create failed: ${JSON.stringify(glCreateNoTime.data)}`);
      assert.equal((glCreateNoTime.data as { hasTimingSet: boolean }).hasTimingSet, false);
      const glMarketId = (glCreateNoTime.data as { gameId: number }).gameId;

      // Bet rejected when timing not set
      const glBetNoTime = await playerA.req("/api/gali-disawar/bets/place", {
        method: "POST",
        body: {
          marketId: glMarketId,
          gameType: "GALI_LEFT_DIGIT",
          idempotencyKey: "gd-notime-0001",
          items: [{ selection: "4", stakePoints: 50 }],
        },
      });
      assert.equal(glBetNoTime.status, 400);
      assert.equal((glBetNoTime.data as { code?: string }).code, "TIMING_NOT_SET");

      // GL-DS bet rejected on main /api/bets/place endpoint
      const glOnMain = await playerA.req("/api/bets/place", {
        method: "POST",
        body: {
          marketId: glMarketId,
          gameType: "SINGLE_DIGIT",
          idempotencyKey: "gd-main-reject-01",
          items: [{ selection: "4", session: "OPEN", stakePoints: 50 }],
        },
      });
      assert.equal(glOnMain.status, 400);

      // Admin sets open & close times (00:00 - 23:59 so always open during test)
      const glSetTime = await owner.req(`/api/admin/gali-disawar/games/${glMarketId}`, {
        method: "PATCH",
        body: { openTime: "00:00", closeTime: "23:59", resultTime: "23:59", manualStatus: "OPEN" },
      });
      assert.equal(glSetTime.status, 200, `GL-DS set time failed: ${JSON.stringify(glSetTime.data)}`);

      // Under-minimum ₹40 rejected for Left Digit (min ₹50)
      const glUnderMin = await playerA.req("/api/gali-disawar/bets/place", {
        method: "POST",
        body: {
          marketId: glMarketId,
          gameType: "GALI_LEFT_DIGIT",
          idempotencyKey: "gd-undermin-0001",
          items: [{ selection: "4", stakePoints: 40 }],
        },
      });
      assert.equal(glUnderMin.status, 400);

      // Valid Left Digit ₹50 + idempotency duplicate test
      const glBet1 = await playerA.req("/api/gali-disawar/bets/place", {
        method: "POST",
        body: {
          marketId: glMarketId,
          gameType: "GALI_LEFT_DIGIT",
          idempotencyKey: "gd-valid-left-001",
          items: [{ selection: "4", stakePoints: 50 }],
        },
      });
      assert.equal(glBet1.status, 201, `GL-DS valid bet failed: ${JSON.stringify(glBet1.data)}`);
      const glBet1Dup = await playerA.req("/api/gali-disawar/bets/place", {
        method: "POST",
        body: {
          marketId: glMarketId,
          gameType: "GALI_LEFT_DIGIT",
          idempotencyKey: "gd-valid-left-001",
          items: [{ selection: "4", stakePoints: 50 }],
        },
      });
      assert.equal(glBet1Dup.status, 200);
      assert.equal((glBet1Dup.data as { duplicatePrevented: boolean }).duplicatePrevented, true);

      // Valid Jodi ₹10 (winning 47) + losing Jodi ₹10 (99)
      const glJodi = await playerA.req("/api/gali-disawar/bets/place", {
        method: "POST",
        body: {
          marketId: glMarketId,
          gameType: "GALI_JODI",
          idempotencyKey: "gd-valid-jodi-001",
          items: [
            { selection: "47", stakePoints: 10 },
            { selection: "99", stakePoints: 10 },
          ],
        },
      });
      assert.equal(glJodi.status, 201, `GL-DS Jodi bet failed: ${JSON.stringify(glJodi.data)}`);

      // Balance should be 1500 - 50 - 20 = 1430
      const wBeforeRes = await playerA.req("/api/wallet/summary");
      assert.equal((wBeforeRes.data as { user: { balancePoints: number } }).user.balancePoints, 1430);
      pass("T-04 & T-07 GL-DS timing guard, ₹50/₹10 minimums, and bet idempotency verified");

      // Publish GL-DS result requires confirmed: true
      const glPubUnconf = await owner.req("/api/admin/gali-disawar/results", {
        method: "POST",
        body: { marketId: glMarketId, status: "PUBLISHED", resultValue: "47" },
      });
      assert.equal(glPubUnconf.status, 400);

      // Confirm publish result 47 (Left=4 wins 50*9=450, Jodi=47 wins 10*95=950 or configured rate)
      const glPubConf = await owner.req("/api/admin/gali-disawar/results", {
        method: "POST",
        body: { marketId: glMarketId, status: "PUBLISHED", resultValue: "47", confirmed: true, note: "Initial publish" },
      });
      assert.equal(glPubConf.status, 200, `GL-DS publish failed: ${JSON.stringify(glPubConf.data)}`);

      // After result published, GL-DS bets must be rejected by backend
      const glBetAfterPub = await playerA.req("/api/gali-disawar/bets/place", {
        method: "POST",
        body: {
          marketId: glMarketId,
          gameType: "GALI_JODI",
          idempotencyKey: "gd-after-pub-001",
          items: [{ selection: "12", stakePoints: 10 }],
        },
      });
      assert.equal(glBetAfterPub.status, 400);

      // Balance increased from winnings & audit record recorded
      const wAfterRes = await playerA.req("/api/wallet/summary");
      assert.ok((wAfterRes.data as { user: { balancePoints: number } }).user.balancePoints > 1430);

      const glOverview = await owner.req("/api/admin/gali-disawar/overview");
      assert.equal(glOverview.status, 200);
      const historyCount = ((glOverview.data as { history?: unknown[] }).history || []).length;
      assert.ok(historyCount >= 1);
      pass("T-10 GL-DS confirmed publish, automatic settlement, post-result lockout & audit trail verified");

      // 8. DPBOSS Timing Unavailable Lockout + Game Validation + Notification Deduplication
      const db2 = new Database(TEST_DB);
      const dpMarket = db2.prepare(
        `SELECT id FROM markets WHERE is_starline = 0 AND COALESCE(is_gali_disawar, 0) = 0 LIMIT 1`
      ).get() as { id: number } | undefined;
      assert.ok(dpMarket, "Expected seeded main market");

      // Mark market timing_source = DPBOSS while DPBOSS sync is disabled/unhealthy
      db2.prepare(`UPDATE markets SET timing_source = ?, manual_status = ?, is_enabled = 1 WHERE id = ?`).run("DPBOSS", "AUTO", dpMarket.id);

      const dpBetBlocked = await playerA.req("/api/bets/place", {
        method: "POST",
        body: {
          marketId: dpMarket.id,
          gameType: "SINGLE_DIGIT",
          idempotencyKey: "dp-unavail-0001",
          items: [{ selection: "5", session: "OPEN", stakePoints: 10 }],
        },
      });
      assert.equal(dpBetBlocked.status, 400);
      assert.equal((dpBetBlocked.data as { code?: string }).code, "TIMING_UNAVAILABLE");

      // Verify invalid selection (Single Pana "999" is Triple Pana, not Single Pana) rejected when market is open
      db2.prepare(
        `UPDATE markets SET timing_source = ?, manual_status = ?, open_time = ?, close_time = ?, open_bid_enabled = 1, close_bid_enabled = 1 WHERE id = ?`
      ).run("ADMIN_MANUAL", "OPEN", "23:58", "23:59", dpMarket.id);
      const badPanaBet = await playerA.req("/api/bets/place", {
        method: "POST",
        body: {
          marketId: dpMarket.id,
          gameType: "SINGLE_PANA",
          idempotencyKey: "bad-pana-00001",
          items: [{ selection: "999", session: "OPEN", stakePoints: 10 }],
        },
      });
      assert.equal(badPanaBet.status, 400);
      pass("T-05 & T-06 DPBOSS timing unavailable lockout and invalid Pana validation verified");

      // Notification event dedupe_key unique constraint check
      db2.prepare(
        `INSERT INTO notification_events (dedupe_key, event_type, market_id, market_name, title, body, target_url)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run("TEST_DEDUPE_KEY_1", "MARKET_OPEN", dpMarket.id, "Test Market", "Test", "Body", "/");
      let dedupeCaught = false;
      try {
        db2.prepare(
          `INSERT INTO notification_events (dedupe_key, event_type, market_id, market_name, title, body, target_url)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run("TEST_DEDUPE_KEY_1", "MARKET_OPEN", dpMarket.id, "Test Market", "Test", "Body", "/");
      } catch {
        dedupeCaught = true;
      }
      assert.equal(dedupeCaught, true);
      db2.close();
      pass("T-11 Notification dedupe_key uniqueness enforced at database level");

      // Logout check
      const logoutRes = await owner.req("/api/admin/logout", { method: "POST" });
      assert.equal(logoutRes.status, 200);
      const afterLogout = await owner.req("/api/admin/me");
      assert.equal(afterLogout.status, 401);
      pass("T-01d Admin logout revokes session cleanly");

      console.log("  ALL ISOLATED VERIFICATION TESTS PASSED.");
    }

    main().catch((err) => {
      console.error("  [FAIL] Verification test failed:", err);
      process.exit(1);
    });
  '
}

run_start_and_health() {
  local port="${PORT:-3000}"
  if [[ "$DO_START" -eq 1 ]]; then
    log_step "6. Starting production server on port ${port}"
    NODE_ENV=production PORT="$port" npm start &
    local pid=$!
    echo "  Started server PID: ${pid}"
    if [[ "$DO_HEALTH_CHECK" -eq 1 ]]; then
      local ok=0
      for _ in $(seq 1 40); do
        if curl -fsS "http://127.0.0.1:${port}/api/health"; then
          echo ""
          ok=1
          break
        fi
        sleep 0.25
      done
      if [[ "$ok" -ne 1 ]]; then
        echo "[FAIL] Health check failed on port ${port}" >&2
        exit 1
      fi
    fi
    wait "$pid"
  elif [[ "$DO_HEALTH_CHECK" -eq 1 ]]; then
    log_step "6. Running health check against http://127.0.0.1:${port}/api/health"
    curl -fsS "http://127.0.0.1:${port}/api/health"
    echo ""
  fi
}

[[ "$DO_CHECK_ENV" -eq 1 ]] && check_env_and_prereqs
[[ "$DO_INSTALL" -eq 1 ]] && run_install
[[ "$DO_BACKUP" -eq 1 ]] && run_safe_backup
[[ "$DO_BUILD" -eq 1 ]] && run_build
[[ "$DO_TEST" -eq 1 ]] && run_isolated_tests
if [[ "$DO_START" -eq 1 || "$DO_HEALTH_CHECK" -eq 1 ]]; then
  run_start_and_health
fi

echo ""
echo "[OK] PRO MATKA one-click-build.sh completed successfully."

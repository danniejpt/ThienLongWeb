import { createHmac } from "node:crypto";
import { createClient } from "redis";
import { AutoError } from "./auto-license-types";
import { luoyangDatabase } from "./luoyang-online/db";
import { NOW_MS } from "./luoyang-online/sqlite";

const rules = {
  syncIp: [120, 60_000], syncBurst: [12, 3000], syncInstallation: [6, 60_000],
  newIp: [1000, 3600_000], newInstallation: [100, 3600_000],
  adminRead: [120, 60_000], adminWrite: [30, 60_000], adminLogin: [10, 15 * 60_000],
  luoyangLoginIp: [60, 5 * 60_000], luoyangLoginAccount: [12, 5 * 60_000], luoyangRegisterIp: [12, 5 * 60_000],
  luoyangConnectSession: [24, 60_000],
} as const;
export type AutoLimitRule = keyof typeof rules;
export type AutoLimitDriver = (rule: AutoLimitRule, identifier: string, cost: number) => Promise<{ success: boolean; retryAfter: number }>;
export type AutoLimitQuery = (text: string, values: unknown[]) => Promise<{ rows: { remaining_seconds?: number }[] }>;
const SQLITE_WINDOW = `
INSERT INTO auto_rate_limits (bucket_key,request_count,expires_at)
SELECT $1,$2,${NOW_MS}+$3 WHERE $2<=$4
ON CONFLICT (bucket_key) DO UPDATE SET
  request_count=CASE WHEN auto_rate_limits.expires_at<=${NOW_MS} THEN $2 ELSE auto_rate_limits.request_count+$2 END,
  expires_at=CASE WHEN auto_rate_limits.expires_at<=${NOW_MS} THEN ${NOW_MS}+$3 ELSE auto_rate_limits.expires_at END
WHERE auto_rate_limits.expires_at<=${NOW_MS} OR auto_rate_limits.request_count+$2<=$4
RETURNING (expires_at-${NOW_MS})/1000.0 AS remaining_seconds
`;
const SQLITE_CLEANUP = `
DELETE FROM auto_rate_limits WHERE bucket_key IN (
  SELECT bucket_key FROM auto_rate_limits WHERE expires_at<=${NOW_MS} ORDER BY expires_at,bucket_key LIMIT 100
)
`;
function bucketKey(rule: AutoLimitRule, identifier: string): string {
  const secret = process.env.SESSION_SECRET || "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(secret)) throw new Error();
  const id = createHmac("sha256", Buffer.from(secret, "base64url")).update(`ech-auto-limit-v1\0${identifier}`).digest("hex");
  return `ld:ech-auto:limits:v1:${rule}:${id}`;
}
/** The same query function can bind counters to an already-held registration transaction. */
export function createSqliteAutoLimitDriver(
  query: AutoLimitQuery = (text, values) => luoyangDatabase().query(text, values),
  shouldCleanup: () => boolean = () => Math.random() < 0.01,
): AutoLimitDriver {
  return async (rule, identifier, cost) => {
    const [maximum, window] = rules[rule];
    const result = await query(SQLITE_WINDOW, [bucketKey(rule, identifier), cost, window, maximum]);
    const success = result.rows.length === 1;
    const seconds = success ? Number(result.rows[0].remaining_seconds) : window / 1000;
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error();
    // A bounded indexed cleanup needs no scheduler, global in-memory map, or unbounded scan.
    if (shouldCleanup()) await query(SQLITE_CLEANUP, []);
    return { success, retryAfter: Math.max(1, Math.ceil(seconds)) };
  };
}
export function autoRateLimitStore(): "sqlite" | "redis" {
  const value = process.env.AUTO_RATE_LIMIT_STORE || "sqlite";
  if (value !== "sqlite" && value !== "redis") throw new Error("Unsupported auto rate-limit store");
  return value;
}
const WINDOW = `
local current=tonumber(redis.call('GET',KEYS[1]) or '0')
local ttl=redis.call('PTTL',KEYS[1])
local cost=tonumber(ARGV[1])
local maximum=tonumber(ARGV[2])
local window=tonumber(ARGV[3])
if current+cost>maximum then return {0,math.max(ttl,1)} end
redis.call('INCRBY',KEYS[1],cost)
if current==0 or ttl<0 then redis.call('PEXPIRE',KEYS[1],window) end
return {1,window}
`;
let connection: ReturnType<typeof createClient> | undefined;
let connecting: Promise<unknown> | undefined;
async function redisConnection() {
  if (!/^rediss?:\/\//.test(process.env.REDIS_URL || "")) throw new Error();
  if (!connection || (!connection.isOpen && !connecting)) {
    connection = createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true, commandsQueueMaxLength: 100,
      socket: { connectTimeout: 1500, reconnectStrategy: false }, commandOptions: { timeout: 2500 } });
    connection.on("error", () => {});
    connecting = connection.connect().finally(() => { connecting = undefined; });
  }
  if (connecting) await connecting;
  if (!connection.isReady) throw new Error();
  return connection;
}
const redisDriver: AutoLimitDriver = async (rule, identifier, cost) => {
  const [maximum, window] = rules[rule], client = await redisConnection();
  const result = await client.eval(WINDOW, { keys: [bucketKey(rule, identifier)], arguments: [String(cost), String(maximum), String(window)] });
  if (!Array.isArray(result) || result.length !== 2) throw new Error();
  return { success: Number(result[0]) === 1, retryAfter: Math.max(1, Math.ceil(Number(result[1]) / 1000)) };
};
const sqliteDriver = createSqliteAutoLimitDriver();
const defaultDriver: AutoLimitDriver = (rule, identifier, cost) => autoRateLimitStore() === "redis"
  ? redisDriver(rule, identifier, cost) : sqliteDriver(rule, identifier, cost);
export async function autoRateLimit(rule: AutoLimitRule, identifier: string, cost = 1, driver: AutoLimitDriver = defaultDriver): Promise<void> {
  if (!Number.isSafeInteger(cost) || cost < 1) throw new Error("Invalid limit cost");
  let result;
  try { result = await driver(rule, identifier, cost); }
  catch { throw new AutoError(503, "Dịch vụ giới hạn truy cập chưa sẵn sàng.", "rate_limit_unavailable"); }
  if (!Number.isFinite(result.retryAfter) || result.retryAfter < 1) throw new AutoError(503, "Dịch vụ giới hạn truy cập chưa sẵn sàng.", "rate_limit_unavailable");
  if (!result.success) throw new AutoError(429, "Bạn thao tác quá nhanh. Vui lòng thử lại sau.", "rate_limited", result.retryAfter);
}

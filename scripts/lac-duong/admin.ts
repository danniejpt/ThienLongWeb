import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { GAME_MAPS, type GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import {
  AdminError, changeMoney, changePassword, CURRENCIES, findAccount, listAccounts, lockAccountAccess, logoutAccount,
  unlockAccountAccess, type AccountSummary, type Currency,
} from "../../lib/luoyang-online/admin";
import { closeLuoyangDatabase } from "../../lib/luoyang-online/db";

const HELP = `Quản lý tài khoản Lạc Dương

  npm run admin list [từ khóa]               Danh sách tài khoản, lọc theo tên
  npm run admin show <tài khoản>             Xem một tài khoản
  npm run admin password <tài khoản>         Đổi mật khẩu
  npm run admin logout <tài khoản>           Buộc đăng xuất
  npm run admin lock <tài khoản> [lý do]     Khóa và buộc đăng xuất
  npm run admin unlock <tài khoản>           Mở khóa
  npm run admin give <tài khoản> <loại> <số> Cộng tiền
  npm run admin take <tài khoản> <loại> <số> Trừ tiền

Loại tiền: knb, gold (vàng), jiaozi (vàng giao tử).
Ví dụ: npm run admin give tenban gold 500`;

const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 });
const amount = (value: number | null | undefined, currency: Currency) => number.format((value ?? 0) / CURRENCIES[currency].unit);
const status = (account: AccountSummary) => account.lockedAt ? "đã khóa" : account.online ? "đang chơi" : "ngoại tuyến";

/** Passwords are typed, not passed as arguments, so they stay out of the shell history. */
async function readPassword() {
  const output = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const input = createInterface({ input: process.stdin, output, terminal: !!process.stdin.isTTY });
  const lines = input[Symbol.asyncIterator]();
  try {
    const ask = async (label: string) => {
      process.stdout.write(label);
      const line = await lines.next();
      process.stdout.write("\n");
      return line.done ? "" : line.value;
    };
    const password = await ask("Mật khẩu mới (không hiện khi gõ): ");
    if (await ask("Nhập lại: ") !== password) throw new AdminError("Hai lần nhập không giống nhau.");
    return password;
  } finally { input.close(); }
}

async function run([command, username, ...rest]: string[]) {
  if (!command || command === "help") return console.log(HELP);
  if (command === "list") {
    const accounts = await listAccounts(username);
    if (!accounts.length) return console.log("Không có tài khoản nào.");
    console.table(accounts.map(account => ({
      "Tài khoản": account.username, "Nhân vật": account.character ?? "", "Phái": account.school ?? "",
      "KNB": amount(account.knb, "knb"), "Vàng": amount(account.gold, "gold"), "Trạng thái": status(account),
    })));
    return;
  }
  if (!["show", "password", "logout", "lock", "unlock", "give", "take"].includes(command)) {
    throw new AdminError(`Không có lệnh "${command}". Chạy npm run admin help để xem các lệnh.`);
  }
  if (!username) throw new AdminError("Thiếu tên tài khoản. Chạy npm run admin help để xem cách dùng.");
  const account = await findAccount(username);
  switch (command) {
    case "show":
      console.log([
        `Tài khoản:  ${account.username}`,
        `Tạo lúc:    ${new Date(account.createdAt).toLocaleString("vi-VN")}`,
        `Trạng thái: ${status(account)}${account.lockReason ? ` (${account.lockReason})` : ""}`,
        `Nhân vật:   ${account.character ?? "chưa tạo"}`,
        ...account.character ? [
          `Môn phái:   ${account.school || "chưa gia nhập"}`,
          `Bản đồ:     ${GAME_MAPS[account.map as GameMapId]?.name ?? account.map}`,
          `KNB:        ${amount(account.knb, "knb")}`,
          `Vàng:       ${amount(account.gold, "gold")}`,
          `Giao tử:    ${amount(account.jiaozi, "jiaozi")}`,
        ] : [],
      ].join("\n"));
      break;
    case "password":
      await changePassword(username, await readPassword());
      console.log(`Đã đổi mật khẩu của ${account.username}. Phiên đang mở đã bị đăng xuất.`);
      break;
    case "logout":
      console.log(await logoutAccount(username) ? `Đã buộc ${account.username} đăng xuất.` : `${account.username} không có phiên nào đang mở.`);
      break;
    case "lock":
      await lockAccountAccess(username, rest.join(" "));
      console.log(`Đã khóa ${account.username}.`);
      break;
    case "unlock":
      await unlockAccountAccess(username);
      console.log(`Đã mở khóa ${account.username}.`);
      break;
    default: {
      const [currency, value] = rest;
      if (!currency || !Object.hasOwn(CURRENCIES, currency)) throw new AdminError("Loại tiền phải là knb, gold hoặc jiaozi.");
      if (!/^[1-9]\d*$/.test(value ?? "")) throw new AdminError("Số tiền phải là số nguyên lớn hơn 0.");
      const kind = currency as Currency;
      const { before, after } = await changeMoney(username, kind, Number(value) * (command === "give" ? 1 : -1));
      console.log(`${account.character}: ${amount(before[kind], kind)} → ${amount(after[kind], kind)} ${CURRENCIES[kind].label}.`);
    }
  }
}

if (!process.env.LUOYANG_DATABASE_PATH) {
  try { process.loadEnvFile(".env.local"); } catch { /* Settings can also come from the environment. */ }
}
run(process.argv.slice(2)).catch(error => {
  console.error(error instanceof AdminError ? error.message : `Lệnh không thành công. ${error instanceof Error ? error.message : ""}`);
  process.exitCode = 1;
}).finally(closeLuoyangDatabase);

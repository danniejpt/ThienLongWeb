"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { AccountEvent, AccountSummary } from "@/lib/luoyang-online/admin";
import { ActionForm } from "./action-form";
import { lock, logout, signOut, unlock, updateMoney, updatePassword } from "./actions";
import styles from "./admin.module.css";
import { formatMoney, formatTime } from "./format";

const REFRESH_MS = 10_000;

const STATUS = { online: "Đang chơi", offline: "Ngoại tuyến", locked: "Đã khóa" } as const;
type Status = keyof typeof STATUS;
const statusOf = (account: AccountSummary): Status => account.lockedAt ? "locked" : account.online ? "online" : "offline";

const EVENTS: Record<string, string> = {
  admin_money: "Đổi tiền", admin_password: "Đổi mật khẩu", admin_lock: "Khóa", admin_unlock: "Mở khóa",
  admin_logout: "Buộc đăng xuất", session_started: "Đăng nhập", session_ended: "Đăng xuất", character_created: "Tạo nhân vật",
};
const CURRENCY_LABELS = { knb: "KNB", gold: "Vàng", jiaozi: "Giao tử" } as const;

const searchKey = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d");

function StatusLabel({ account }: { account: AccountSummary }) {
  const status = statusOf(account);
  return <span className={`${styles.status} ${styles[status]}`}>{STATUS[status]}</span>;
}

export function Accounts({ accounts, selected, history }: {
  accounts: AccountSummary[]; selected: AccountSummary | null; history: AccountEvent[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Status | "all">("all");

  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  const key = searchKey(search.trim());
  const found = accounts.filter(account => searchKey(`${account.username} ${account.character ?? ""}`).includes(key));
  const shown = found.filter(account => filter === "all" || statusOf(account) === filter);
  const count = (status: Status) => found.filter(account => statusOf(account) === status).length;

  return <div className={styles.page}>
    <header className={styles.header}>
      <h1>Quản trị Lạc Dương</h1>
      <form action={signOut}><button>Đăng xuất</button></form>
    </header>
    <div className={`${styles.layout} ${selected ? styles.open : ""}`}>
      <main className={styles.list}>
        <div className={styles.tools}>
          <input type="search" value={search} onChange={event => setSearch(event.target.value)}
            placeholder="Tìm tài khoản hoặc nhân vật" aria-label="Tìm tài khoản hoặc nhân vật" />
          <div className={styles.filters} role="group" aria-label="Lọc theo trạng thái">
            <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Tất cả {found.length}</button>
            {(Object.keys(STATUS) as Status[]).map(status =>
              <button key={status} aria-pressed={filter === status} onClick={() => setFilter(status)}>{STATUS[status]} {count(status)}</button>)}
          </div>
        </div>
        {shown.length ? <div className={styles.scroll}><table>
          <thead><tr><th>Tài khoản</th><th>Nhân vật</th><th>Môn phái</th><th className={styles.number}>KNB</th>
            <th className={styles.number}>Vàng</th><th>Trạng thái</th></tr></thead>
          <tbody>{shown.map(account => <tr key={account.id} className={account.id === selected?.id ? styles.selected : undefined}>
            <td><Link href={{ pathname: "/admin", query: { tk: account.username } }} scroll={false}
              aria-current={account.id === selected?.id || undefined}>{account.username}</Link></td>
            <td>{account.character ?? "Chưa tạo"}</td>
            <td>{account.school}</td>
            <td className={styles.number}>{account.character && formatMoney(account.knb, "knb")}</td>
            <td className={styles.number}>{account.character && formatMoney(account.gold, "gold")}</td>
            <td><StatusLabel account={account} /></td>
          </tr>)}</tbody>
        </table></div> : <p className={styles.empty}>
          {accounts.length ? "Không có tài khoản nào khớp. Thử từ khóa hoặc trạng thái khác." : "Chưa có ai đăng ký tài khoản."}
        </p>}
      </main>
      {selected && <Detail key={selected.id} account={selected} history={history} />}
    </div>
  </div>;
}

function Detail({ account, history }: { account: AccountSummary; history: AccountEvent[] }) {
  const { username } = account;
  return <aside className={styles.detail} aria-labelledby="account-name">
    <div className={styles.title}>
      <h2 id="account-name">{username}</h2>
      <StatusLabel account={account} />
      <Link href="/admin" scroll={false}>Đóng</Link>
    </div>
    <dl>
      <div><dt>Nhân vật</dt><dd>{account.character ?? "Chưa tạo"}</dd></div>
      {account.character && <>
        <div><dt>Môn phái</dt><dd>{account.school || "Chưa gia nhập"}</dd></div>
        <div><dt>Bản đồ</dt><dd>{account.map}</dd></div>
        <div><dt>KNB</dt><dd>{formatMoney(account.knb, "knb")}</dd></div>
        <div><dt>Vàng</dt><dd>{formatMoney(account.gold, "gold")}</dd></div>
        <div><dt>Giao tử</dt><dd>{formatMoney(account.jiaozi, "jiaozi")}</dd></div>
      </>}
      <div><dt>Tạo lúc</dt><dd>{formatTime(account.createdAt)}</dd></div>
      {account.lockedAt && <div><dt>Khóa lúc</dt><dd>{formatTime(account.lockedAt)}</dd></div>}
      {account.lockReason && <div><dt>Lý do khóa</dt><dd>{account.lockReason}</dd></div>}
    </dl>

    {account.character && <section>
      <h3>Cộng hoặc trừ tiền</h3>
      {!!account.online && <p className={styles.note}>Nhân vật đang trong game. Buộc đăng xuất rồi chờ khoảng 10 giây để đổi tiền.</p>}
      <ActionForm action={updateMoney} username={username} disabled={!!account.online}>
        <div className={styles.row}>
          <label>Loại tiền<select name="currency">
            {Object.entries(CURRENCY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Số lượng<input name="amount" inputMode="numeric" pattern="[1-9][0-9]*" title="Số nguyên lớn hơn 0, không có dấu chấm" autoComplete="off" required /></label>
        </div>
        <div className={styles.row}>
          <button className={styles.primary} name="direction" value="give">Cộng</button>
          <button name="direction" value="take">Trừ</button>
        </div>
      </ActionForm>
    </section>}

    <section>
      <h3>Đổi mật khẩu</h3>
      <ActionForm action={updatePassword} username={username}>
        <label>Mật khẩu mới<input name="password" minLength={6} maxLength={128} autoComplete="off" spellCheck={false} autoCapitalize="none" required /></label>
        <button>Đổi mật khẩu</button>
      </ActionForm>
    </section>

    <section>
      <h3>Truy cập</h3>
      <ActionForm action={logout} username={username}><button>Buộc đăng xuất</button></ActionForm>
      {/* One form for both states, so its result stays visible after the state changes. */}
      <ActionForm action={account.lockedAt ? unlock : lock} username={username}>
        {account.lockedAt ? <button>Mở khóa</button> : <>
          <label>Lý do khóa (không bắt buộc)<input name="reason" maxLength={200} autoComplete="off" /></label>
          <button className={styles.danger}>Khóa tài khoản</button>
        </>}
      </ActionForm>
    </section>

    <section>
      <h3>Lịch sử</h3>
      {history.length ? <ol className={styles.history}>{history.map(event => <li key={event.id}>
        <time dateTime={new Date(event.at).toISOString()}>{formatTime(event.at)}</time>
        <span>{EVENTS[event.type] ?? event.type}
          {event.money.map(({ currency, amount }) => ` ${amount > 0 ? "+" : ""}${formatMoney(amount, currency)} ${CURRENCY_LABELS[currency]}`)}
          {event.type === "admin_lock" && event.reason ? `: ${event.reason}` : ""}</span>
      </li>)}</ol> : <p>Chưa có hoạt động nào.</p>}
    </section>
  </aside>;
}

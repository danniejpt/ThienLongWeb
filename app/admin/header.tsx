import Link from "next/link";
import { signOut } from "./actions";
import styles from "./admin.module.css";

const PAGES = [{ href: "/admin", label: "Tài khoản" }, { href: "/admin/bot", label: "Bot và bang chiến" }] as const;

export function AdminHeader({ current }: { current: (typeof PAGES)[number]["href"] }) {
  return <header className={styles.header}>
    <h1>Quản trị Lạc Dương</h1>
    <nav aria-label="Mục quản trị">
      {PAGES.map(({ href, label }) => <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{label}</Link>)}
    </nav>
    <form action={signOut}><button>Đăng xuất</button></form>
  </header>;
}

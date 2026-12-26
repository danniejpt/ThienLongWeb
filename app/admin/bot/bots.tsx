"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { BotOverview } from "@/lib/luoyang-online/bots/config";
import { GUILDS } from "@/lib/luoyang-online/guilds";
import { ActionForm } from "../action-form";
import { addBots, removeBots, setBotGuilds, setBotPlace, summonWarBoss } from "../actions";
import styles from "../admin.module.css";
import { formatTime } from "../format";

const REFRESH_MS = 3_000;
const number = new Intl.NumberFormat("vi-VN");

export function Bots({ overview: { config, status, max } }: { overview: BotOverview }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  const wanted = GUILDS.reduce((sum, { id }) => sum + (config.guilds[id] ?? 0), 0);
  const online = status ? GUILDS.reduce((sum, { id }) => sum + status.bots[id], 0) : 0;
  const boss = status?.war?.boss;
  const score = (id: string) => status?.war?.scores.find(entry => entry.guild === id);

  return <main className={styles.bots}>
    {!status && <p className={styles.warning}>Máy chủ game chưa phản hồi. Cài đặt vẫn được lưu và có hiệu lực khi máy chủ chạy.</p>}
    <section>
      <h2>Trên chiến trường</h2>
      <dl className={styles.facts}>
        <div><dt>Bot đang chạy</dt><dd>{online} / {wanted}</dd></div>
        <div><dt>Người chơi</dt><dd>{status?.players ?? 0}</dd></div>
        <div><dt>Boss bang chiến</dt><dd>{!boss ? "Chưa rõ" : boss.nextAt ? `Hiện lại lúc ${formatTime(boss.nextAt)}`
          : `${number.format(Math.ceil(boss.hp))} / ${number.format(boss.maxHp)} máu`}</dd></div>
      </dl>
      <div className={styles.scroll}><table>
        <thead><tr><th>Bang</th><th className={styles.number}>Bot</th><th className={styles.number}>Trong trận</th>
          <th className={styles.number}>Hạ gục</th><th className={styles.number}>Sát thương boss</th></tr></thead>
        <tbody>{GUILDS.map(({ id, name }) => <tr key={id}>
          <td>{name}</td>
          <td className={styles.number}>{status?.bots[id] ?? 0} / {config.guilds[id] ?? 0}</td>
          <td className={styles.number}>{score(id)?.members ?? 0}</td>
          <td className={styles.number}>{score(id)?.kills ?? 0}</td>
          <td className={styles.number}>{number.format(score(id)?.bossDamage ?? 0)}</td>
        </tr>)}</tbody>
      </table></div>
    </section>

    <section>
      <h2>Thêm hoặc bớt bot</h2>
      <p className={styles.note}>Tối đa {max} bot. Môn phái, Nga My và mức đồ tự chia đều theo số bot của mỗi bang.</p>
      <ActionForm action={addBots}>
        <div className={styles.row}>
          <label>Bang<select name="guild">{GUILDS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Số bot<input name="count" type="number" min={1} max={max} defaultValue={5} required /></label>
        </div>
        <button className={styles.primary}>Thêm bot</button>
      </ActionForm>
      <ActionForm action={removeBots}>
        <div className={styles.row}>
          <label>Bang<select name="guild">{GUILDS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Số bot<input name="count" type="number" min={1} max={max} defaultValue={5} required /></label>
        </div>
        <button>Bớt bot</button>
      </ActionForm>
      <h3>Chia đều nhanh</h3>
      <ActionForm action={setBotGuilds}>
        <div className={styles.row}>
          <label>Tổng số bot<input name="total" type="number" min={0} max={max} defaultValue={60} required /></label>
          <label>Số bang<select name="guilds" defaultValue="2"><option value="2">2 bang</option><option value="3">3 bang</option></select></label>
        </div>
        <button>Chia lại</button>
      </ActionForm>
    </section>

    <section>
      <h2>Nơi bot hoạt động</h2>
      <p className={styles.note}>Hiện tại: {config.place === "war" ? "Cổ Chiến Trường, đánh nhau và giành boss" : "Lạc Dương, đi dạo, trò chuyện và nhận lời tỷ võ"}.</p>
      <ActionForm action={setBotPlace}>
        <button name="place" value={config.place === "war" ? "city" : "war"}>
          {config.place === "war" ? "Đưa bot về Lạc Dương" : "Đưa bot vào Cổ Chiến Trường"}</button>
      </ActionForm>
      <h3>Boss bang chiến</h3>
      <ActionForm action={summonWarBoss}><button disabled={!!boss && !boss.nextAt}>{boss && !boss.nextAt ? "Boss đang có mặt" : "Gọi boss ngay"}</button></ActionForm>
    </section>
  </main>;
}

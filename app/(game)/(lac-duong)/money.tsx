import { BitmapText } from "./hud-font";

const COINS = [
  { icon: "gold", name: "vàng", value: 10_000 },
  { icon: "silver", name: "bạc", value: 100 },
  { icon: "copper", name: "đồng", value: 1 },
] as const;

export function Money({ copper, currency = "gold", bitmap = false }: {
  copper: number;
  currency?: "gold" | "jiaozi";
  bitmap?: boolean;
}) {
  return <span className="ld-equip-money">
    {COINS.map(({ icon, name, value }, index) => {
      const units = Math.floor(copper / value);
      const amount = (index === 0 ? units : units % 100).toLocaleString("vi-VN");
      const sprite = currency === "jiaozi" ? "npc-pharmacy/jiaozi-" + icon : "equipment-ui/" + icon;
      return <span className="ld-equip-coin" key={icon}>
        {bitmap ? <BitmapText className="ld-equip-coin-amount" value={amount} /> : amount}
        <img src={"/assets/lac-duong-local/" + sprite + ".png"} alt={name} width={16} height={16} draggable={false} />
      </span>;
    })}
  </span>;
}

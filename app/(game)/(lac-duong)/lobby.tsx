"use client";

import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { LuoyangPlayer } from "@/lib/luoyang-accounts";
import {
  CHARACTER_NAME_MAX, CHARACTER_OPTIONS, HAIR_COLORS, LUOYANG_PATH, ONBOARDING_ASSETS,
  defaultLuoyangAppearance, luoyangPortrait, type Gender, type HairColor, type LuoyangAppearance,
} from "@/lib/luoyang-character";
import { LUOYANG_PASSWORD_MAX, LUOYANG_PASSWORD_MIN, validateLuoyangName } from "@/lib/luoyang-validation";
import { ENTRY_LOADING_ART, EntryLoading } from "./entry-loading";
import type { EquippedAppearance } from "./equipped-appearance";
import { BitmapText, BitmapWords, HudFontProvider } from "./hud-font";
import "./lobby.css";
import "./role-lobby.css";

const CharacterPreview = lazy(() => import("./character-preview").then(module => ({ default: module.CharacterPreview })));
type AuthMode = "login" | "register";
type Action = AuthMode | "character" | "logout";
const PORTRAITS_PER_PAGE = 9;

function useLobbyRequest() {
  const inFlight = useRef(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setReady(true); }, []);

  async function submit(action: Action, payload?: object) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${LUOYANG_PATH}session/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload ?? {}),
        signal: AbortSignal.timeout(25_000),
      });
      const result = await response.json() as { message?: string; code?: string };
      if (response.ok || (action === "character" && (response.status === 401 || result.code === "character_exists"))) {
        window.location.replace(LUOYANG_PATH);
        return;
      }
      setError(result.message || "Chưa thực hiện được yêu cầu. Vui lòng thử lại.");
    } catch {
      setError("Kết nối bị gián đoạn. Vui lòng thử lại.");
    }
    inFlight.current = false;
    setBusy(false);
  }
  return { busy, disabled: busy || !ready, error, setError, submit };
}

function CredentialsForm({ mode, onSwitch }: { mode: AuthMode; onSwitch: () => void }) {
  const { busy, disabled, error, submit } = useLobbyRequest();
  const registering = mode === "register";
  const title = registering ? "Đăng ký" : "Đăng nhập";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void submit(mode, { username: data.get("username"), password: data.get("password") });
  }

  return (
    <div className="ld-lobby-auth-panel">
      <img className="ld-lobby-dragon" src={ONBOARDING_ASSETS + "dragon.png"} width={114} height={62} alt="" />
      <p className="ld-lobby-location">KÍCH SÁT THIÊN TỬ</p>
      <h1>{title}</h1>
      <form className="ld-lobby-credentials" method="post" onSubmit={handleSubmit}>
        <label>
          Tên đăng nhập
          <input name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false}
            minLength={3} maxLength={32} required disabled={disabled} />
        </label>
        <label>
          Mật khẩu
          <input name="password" type="password" autoComplete={registering ? "new-password" : "current-password"}
            minLength={LUOYANG_PASSWORD_MIN} maxLength={LUOYANG_PASSWORD_MAX} required disabled={disabled}
            aria-describedby={registering ? "ld-password-hint" : undefined} />
        </label>
        {registering && <p className="ld-lobby-hint" id="ld-password-hint">Dùng ít nhất {LUOYANG_PASSWORD_MIN} ký tự.</p>}
        {error && <p className="ld-lobby-error" role="alert">{error}</p>}
        <button type="submit" className="ld-lobby-primary" disabled={disabled}>
          {busy ? "Đang kết nối…" : title}
        </button>
      </form>
      <p className="ld-lobby-switch">
        {registering ? "Đã có tài khoản?" : "Chưa có tài khoản?"}{" "}
        <button type="button" className="ld-lobby-link" onClick={onSwitch} disabled={disabled}>
          {registering ? "Đăng nhập" : "Đăng ký"}
        </button>
      </p>
    </div>
  );
}

function CharacterStage({ appearance, equipment }: { appearance: LuoyangAppearance; equipment?: EquippedAppearance }) {
  return (
    <div className="ld-role-stage">
      <Suspense fallback={<div className="ld-role-stage-loading" role="status">Đang tải mô hình…</div>}>
        <CharacterPreview {...equipment} appearance={appearance} portrait={luoyangPortrait(appearance.avatarId)} roleControls />
      </Suspense>
    </div>
  );
}

function RoleScreen({ screen, gender, children }: { screen: "create" | "select"; gender?: Gender; children: ReactNode }) {
  const title = screen === "create" ? "Tạo nhân vật" : "Chọn nhân vật";
  return (
    <HudFontProvider>
      <main className="ld-role-screen" data-screen={screen} data-gender={gender}>
        <div className="ld-role-layout">
          <h1 className="ld-role-heading">
            <img src={ONBOARDING_ASSETS + screen + "-banner.png"} alt="" width={165} height={189} />
            <span className="ld-native-bitmap-accessible">{title}</span>
          </h1>
          {children}
        </div>
      </main>
    </HudFontProvider>
  );
}

function RoleText({ value }: { value: string }) {
  return <BitmapText className="ld-role-text" value={value} />;
}

function RoleChoice({ id, label, options, value, disabled, onChange }: {
  id: string;
  label: string;
  options: readonly { id: number; label: string }[];
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const selected = options.find(option => option.id === value);
  return (
    <div className="ld-role-control">
      <label htmlFor={id}><RoleText value={label} /></label>
      <div className="ld-role-choice">
        <span className="ld-role-choice-copy" aria-hidden="true">
          <BitmapWords value={selected?.label ?? ""} className="ld-role-text" />
        </span>
        <select id={id} value={value} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>
          {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </div>
    </div>
  );
}

function CreateCharacter() {
  const formRef = useRef<HTMLFormElement>(null);
  const [look, setLook] = useState(() => defaultLuoyangAppearance("male"));
  const [portraitPage, setPortraitPage] = useState(0);
  const { busy, disabled, error, setError, submit } = useLobbyRequest();
  const options = CHARACTER_OPTIONS[look.gender];
  const lastPage = Math.ceil(options.avatar.length / PORTRAITS_PER_PAGE) - 1;
  const pageStart = portraitPage * PORTRAITS_PER_PAGE;

  useLayoutEffect(() => {
    const form = formRef.current;
    const slot = form?.parentElement;
    if (!form || !slot) return;

    const fit = () => {
      const { offsetWidth, offsetHeight } = form;
      const scale = Math.min(1, slot.clientWidth / offsetWidth, slot.clientHeight / offsetHeight);
      form.style.setProperty("--role-create-scale", String(scale));
    };

    const observer = new ResizeObserver(fit);
    observer.observe(slot);
    observer.observe(form);
    fit();
    return () => observer.disconnect();
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = validateLuoyangName(new FormData(event.currentTarget).get("name"));
    if (typeof name === "string") {
      setError(name);
      event.currentTarget.querySelector<HTMLInputElement>("input[name=name]")?.focus();
      return;
    }
    void submit("character", { ...look, ...name });
  }

  return (
    <RoleScreen screen="create" gender={look.gender}>
      <CharacterStage appearance={look} />
      <div className="ld-role-create-slot">
        <form ref={formRef} className="ld-role-create" method="post" onSubmit={handleSubmit}>
          <div className="ld-role-create-details">
            <img className="ld-role-create-crest" src={ONBOARDING_ASSETS + "create-frame-top.png"} alt="" width={186} height={66} />
            <div className="ld-role-fields">
              <div className="ld-role-control">
                <div className="ld-role-field-heading">
                  <label htmlFor="ld-role-name"><RoleText value="Tên nhân vật" /></label>
                  <span className="ld-role-hint" id="ld-name-hint">Tối đa {CHARACTER_NAME_MAX} ký tự</span>
                </div>
                <input id="ld-role-name" name="name" type="text" required minLength={2} maxLength={CHARACTER_NAME_MAX}
                  autoComplete="off" spellCheck={false} disabled={disabled} aria-describedby="ld-name-hint"
                  onChange={() => { if (error) setError(""); }} />
              </div>
              <fieldset disabled={disabled}>
                <legend><RoleText value="Phái" /></legend>
                <div className="ld-role-genders">
                  {(["female", "male"] as const).map(gender => (
                    <label key={gender}>
                      <input type="radio" name="gender" checked={look.gender === gender} onChange={() => {
                        setLook(defaultLuoyangAppearance(gender));
                        setPortraitPage(0);
                      }} />
                      <span className="ld-role-gender-face"><RoleText value={CHARACTER_OPTIONS[gender].label} /></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <RoleChoice id="ld-hair" label="Kiểu tóc" options={options.hair} value={look.hairId} disabled={disabled}
                onChange={hairId => setLook({ ...look, hairId })} />
              <RoleChoice id="ld-face" label="Gương mặt" options={options.face} value={look.faceId} disabled={disabled}
                onChange={faceId => setLook({ ...look, faceId })} />
              <fieldset disabled={disabled}>
                <legend className="ld-role-field-heading">
                  <RoleText value="Màu tóc" />
                  <span className="ld-role-hint" aria-hidden="true">{HAIR_COLORS[look.hairColor].label}</span>
                </legend>
                <div className="ld-role-colors">
                  {(Object.keys(HAIR_COLORS) as HairColor[]).map(id => {
                    const { hex, label } = HAIR_COLORS[id];
                    return (
                      <label key={id} title={label}>
                        <input type="radio" name="hair-color" aria-label={label} checked={look.hairColor === id}
                          onChange={() => setLook({ ...look, hairColor: id })} />
                        <span style={{ backgroundColor: hex }} />
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          </div>
          <div className="ld-role-create-avatar">
            <fieldset className="ld-role-portraits" aria-label="Ảnh đại diện" disabled={disabled}>
              <legend><RoleText value="Hình ảnh" /></legend>
              <div className="ld-role-portrait-board">
                <div className="ld-role-portrait-grid">
                  {options.avatar.slice(pageStart, pageStart + PORTRAITS_PER_PAGE).map(option => (
                    <label key={option.id} title={option.label}>
                      <input type="radio" name="avatar" aria-label={option.label} checked={look.avatarId === option.id}
                        onChange={() => setLook({ ...look, avatarId: option.id })} />
                      <img src={luoyangPortrait(option.id)} alt="" width={48} height={48} />
                    </label>
                  ))}
                </div>
                <div className="ld-role-portrait-pager">
                  <button type="button" aria-label="Trang trước" disabled={portraitPage === 0}
                    onClick={() => setPortraitPage(page => page - 1)}><RoleText value="Trước" /></button>
                  <button type="button" aria-label="Trang sau" disabled={portraitPage === lastPage}
                    onClick={() => setPortraitPage(page => page + 1)}><RoleText value="Sau" /></button>
                </div>
              </div>
            </fieldset>
            <div className="ld-role-create-actions">
              <div className="ld-role-create-buttons">
                <button type="submit" className="ld-role-button" aria-label="Tạo nhân vật" disabled={disabled}>
                  <RoleText value={busy ? "Đang tạo…" : "Tạo"} />
                </button>
                <Logout roleBack="create" />
              </div>
            </div>
          </div>
          {error && <p className="ld-lobby-error" role="alert">{error}</p>}
        </form>
      </div>
    </RoleScreen>
  );
}

function SelectCharacter({ character, equipment }: {
  character: NonNullable<LuoyangPlayer["character"]>;
  equipment?: EquippedAppearance;
}) {
  const [entering, setEntering] = useState(false);
  useEffect(() => {
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
      else setEntering(false);
    };
    window.addEventListener("pageshow", show);
    return () => window.removeEventListener("pageshow", show);
  }, []);

  return (
    <RoleScreen screen="select">
      <link rel="preload" as="image" href={ENTRY_LOADING_ART} />
      <CharacterStage appearance={character} equipment={equipment} />
      <section className="ld-role-selection" inert={entering}>
        <div className="ld-role-information">
          <img className="ld-role-information-dragon" src={ONBOARDING_ASSETS + "dragon.png"} alt="" width={114} height={62} />
          <div className="ld-role-information-inset">
            <img className="ld-role-selection-portrait" src={luoyangPortrait(character.avatarId)} alt="" width={48} height={48} />
            <div>
              <p className="ld-role-selection-name"><RoleText value={character.name} /></p>
              <p><RoleText value={CHARACTER_OPTIONS[character.gender].label} /></p>
            </div>
          </div>
        </div>
        <div className="ld-role-select-actions">
          <a className="ld-role-button ld-role-button--select" href={LUOYANG_PATH + "?play=1"} onClick={event => {
            if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) setEntering(true);
          }}><RoleText value="Vào trò chơi" /></a>
          <Logout roleBack="select" />
        </div>
      </section>
      {entering && <EntryLoading />}
    </RoleScreen>
  );
}

function Logout({ roleBack }: { roleBack?: "create" | "select" }) {
  const { busy, disabled, error, submit } = useLobbyRequest();
  return (
    <div className={roleBack ? "ld-role-back" : "ld-lobby-logout"}>
      <button className={roleBack ? `ld-role-button${roleBack === "select" ? " ld-role-button--select" : ""}` : "ld-lobby-link"}
        type="button" disabled={disabled} onClick={() => void submit("logout")}>
        {roleBack ? <RoleText value={busy ? "Đang đăng xuất…" : "Quay lại"} /> : busy ? "Đang đăng xuất…" : "Đăng xuất"}
      </button>
      {error && <p className="ld-lobby-error" role="alert">{error}</p>}
    </div>
  );
}

export default function LuoyangLobby({ player, unavailable = false }: { player?: LuoyangPlayer; unavailable?: boolean }) {
  const [mode, setMode] = useState<AuthMode>("login");
  if (player && !unavailable) {
    return player.character ? <SelectCharacter character={player.character} equipment={player.equipment} /> : <CreateCharacter />;
  }

  return (
    <main className="ld-lobby">
      <header className="ld-lobby-top">

        {unavailable && <div className="ld-lobby-account">
          <Logout />
        </div>}
      </header>
      {unavailable ? (
        <section className="ld-lobby-card ld-lobby-unavailable">
          <h1>Chưa tải được tài khoản</h1>
          <a className="ld-lobby-primary" href={LUOYANG_PATH}>Thử lại</a>
        </section>
      ) : (
        <section className="ld-lobby-card ld-lobby-auth">
          <div className="ld-lobby-art">
            <img src={ONBOARDING_ASSETS + "login.webp?v=2"} alt="Lạc Dương" width={800} height={600} fetchPriority="high" />
          </div>
          <CredentialsForm key={mode} mode={mode} onSwitch={() => setMode(mode === "login" ? "register" : "login")} />
        </section>
      )}
    </main>
  );
}

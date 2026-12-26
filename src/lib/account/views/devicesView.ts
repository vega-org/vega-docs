import { apiJson, escapeHtml, formatDateTime, showNotice } from "../clientApi";
import type { DeviceItem, LoginEvent, MeResponse, SessionItem } from "../types";

export function initDevicesView(): void {
  const notice = document.getElementById("devices-notice");
  const devicesEl = document.getElementById("devices-list");
  const sessionsEl = document.getElementById("sessions-list");
  const eventsEl = document.getElementById("login-events-list");
  const twoFaBox = document.getElementById("twofa-box");

  async function loadDevices(): Promise<void> {
    if (!devicesEl) return;
    const res = await apiJson<{ devices: DeviceItem[] }>("/devices");
    if (res.devices.length === 0) {
      devicesEl.innerHTML = `<div class="px-5 py-6 text-sm text-[#787370]">No devices registered yet.</div>`;
      return;
    }
    devicesEl.innerHTML = res.devices
      .map(
        (d) => `
          <div class="acct-row flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="truncate text-sm font-semibold text-white">${escapeHtml(d.name)}</span>
                <span class="acct-badge uppercase">${escapeHtml(d.platform)}</span>
                ${d.current ? `<span class="acct-badge acct-badge-accent">Current</span>` : ""}
                ${d.revokedAt ? `<span class="acct-badge acct-badge-danger">Revoked</span>` : ""}
              </div>
              <div class="acct-tnum mt-0.5 text-xs text-[#787370]">Last seen ${escapeHtml(formatDateTime(d.lastSeenAt))}</div>
            </div>
            <div class="flex shrink-0 gap-2">
              ${!d.revokedAt ? `<button type="button" data-rename-device="${escapeHtml(d.id)}" data-current-name="${escapeHtml(d.name)}" class="acct-btn acct-btn-secondary acct-btn-sm">Rename</button>` : ""}
              ${!d.revokedAt ? `<button type="button" data-revoke-device="${escapeHtml(d.id)}" class="acct-btn acct-btn-danger acct-btn-sm">Revoke</button>` : ""}
            </div>
          </div>`,
      )
      .join("");

    devicesEl.querySelectorAll<HTMLButtonElement>("[data-rename-device]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextName = window.prompt("New device name:", btn.dataset.currentName || "");
        if (!nextName?.trim()) return;
        try {
          await apiJson(`/devices/${encodeURIComponent(btn.dataset.renameDevice!)}`, {
            method: "PATCH",
            bodyObj: { name: nextName.trim() },
          });
          showNotice(notice, "Device renamed.", "ok");
          await loadAll();
        } catch (err) {
          showNotice(notice, err instanceof Error ? err.message : "Could not rename device.", "error");
        }
      });
    });

    devicesEl.querySelectorAll<HTMLButtonElement>("[data-revoke-device]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Revoke this device and sign out its sessions?")) return;
        try {
          await apiJson(`/devices/${encodeURIComponent(btn.dataset.revokeDevice!)}`, {
            method: "DELETE",
          });
          showNotice(notice, "Device revoked.", "ok");
          await loadAll();
        } catch (err) {
          showNotice(notice, err instanceof Error ? err.message : "Could not revoke device.", "error");
        }
      });
    });
  }

  async function loadSessions(): Promise<void> {
    if (!sessionsEl) return;
    const res = await apiJson<{ sessions: SessionItem[] }>("/sessions");
    const active = res.sessions.filter((s) => !s.revokedAt);
    if (active.length === 0) {
      sessionsEl.innerHTML = `<div class="px-5 py-6 text-sm text-[#787370]">No active sessions.</div>`;
      return;
    }
    sessionsEl.innerHTML = active
      .map(
        (s) => `
          <div class="acct-row flex items-center justify-between gap-3 px-5 py-3 text-xs">
            <div class="min-w-0">
              <div class="truncate font-semibold text-white">${escapeHtml(s.deviceName)} ${s.current ? '<span class="ml-1 text-[#ff8f70]">(current)</span>' : ""}</div>
              <div class="acct-tnum mt-0.5 capitalize text-[#787370]">${escapeHtml(s.platform)} · Started ${escapeHtml(formatDateTime(s.createdAt))}</div>
            </div>
            <button type="button" data-revoke-session="${escapeHtml(s.id)}" class="acct-btn acct-btn-danger acct-btn-sm shrink-0">Revoke</button>
          </div>`,
      )
      .join("");

    sessionsEl.querySelectorAll<HTMLButtonElement>("[data-revoke-session]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiJson(`/sessions/${encodeURIComponent(btn.dataset.revokeSession!)}`, {
            method: "DELETE",
          });
          showNotice(notice, "Session revoked.", "ok");
          await loadAll();
        } catch (err) {
          showNotice(notice, err instanceof Error ? err.message : "Could not revoke session.", "error");
        }
      });
    });
  }

  async function loadEvents(): Promise<void> {
    if (!eventsEl) return;
    const res = await apiJson<{ events: LoginEvent[] }>("/me/login-events?limit=30");
    if (res.events.length === 0) {
      eventsEl.innerHTML = `<div class="px-5 py-6 text-sm text-[#787370]">No security events recorded.</div>`;
      return;
    }
    eventsEl.innerHTML = res.events
      .map(
        (ev) => `
          <div class="acct-row flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
            <span class="font-medium capitalize text-[#f3f1f0]">${escapeHtml(ev.event.replaceAll("_", " "))}</span>
            <span class="acct-tnum shrink-0 text-[#787370]">${escapeHtml(formatDateTime(ev.occurredAt))}</span>
          </div>`,
      )
      .join("");
  }

  async function loadTwoFa(): Promise<void> {
    if (!twoFaBox) return;
    const me = await apiJson<MeResponse>("/me");
    if (me.twoFactorEnabled) {
      twoFaBox.innerHTML = `
        <div class="space-y-3">
          <span class="acct-badge acct-badge-ok">Enabled</span>
          <p class="text-xs text-[#9e9996]">Two-factor authentication protects your Vega account at sign-in.</p>
          <form id="twofa-disable-form" class="flex flex-wrap gap-2">
            <input name="password" type="password" required placeholder="Current password" class="acct-input max-w-[220px]" />
            <button type="submit" class="acct-btn acct-btn-danger">Disable 2FA</button>
          </form>
        </div>`;
      document.getElementById("twofa-disable-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const form = e.target as HTMLFormElement;
        const password = String(new FormData(form).get("password") || "");
        try {
          await apiJson("/auth/ba/two-factor/disable", { method: "POST", bodyObj: { password } });
          showNotice(notice, "Two-factor authentication disabled.", "ok");
          await loadTwoFa();
        } catch (err) {
          showNotice(notice, err instanceof Error ? err.message : "Could not disable 2FA.", "error");
        }
      });
      return;
    }

    twoFaBox.innerHTML = `
      <div class="space-y-3">
        <span class="acct-badge">Disabled</span>
        <p class="text-xs text-[#9e9996]">Enable TOTP authenticator codes and one-time backup codes.</p>
        <form id="twofa-enable-form" class="flex flex-wrap gap-2">
          <input name="password" type="password" required placeholder="Current password" class="acct-input max-w-[220px]" />
          <button type="submit" class="acct-btn acct-btn-primary">Enable 2FA</button>
        </form>
        <div id="twofa-setup-output" class="hidden space-y-3 rounded-lg border border-[#ff8f70]/30 bg-[#0d0c0c] p-4 text-xs"></div>
      </div>`;

    document.getElementById("twofa-enable-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.target as HTMLFormElement;
      const password = String(new FormData(form).get("password") || "");
      const out = document.getElementById("twofa-setup-output");
      try {
        const res = await apiJson<{ totpURI: string; backupCodes: string[] }>(
          "/auth/ba/two-factor/enable",
          { method: "POST", bodyObj: { password } },
        );
        if (out) {
          out.classList.remove("hidden");
          out.innerHTML = `
            <div>
              <div class="font-bold text-white">Authenticator URI</div>
              <code class="mt-1 block break-all text-vega-accent">${escapeHtml(res.totpURI)}</code>
            </div>
            <div>
              <div class="font-bold text-white">Save these one-time backup codes</div>
              <div class="mt-1 grid grid-cols-2 gap-1 font-mono text-white/90">${res.backupCodes.map((c) => `<span>${escapeHtml(c)}</span>`).join("")}</div>
            </div>
            <form id="twofa-verify-form" class="flex flex-wrap gap-2">
              <input name="code" type="text" required placeholder="6-digit code" class="rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-white" />
              <button type="submit" class="rounded-lg bg-emerald-400 px-3 py-1.5 font-bold text-[#052e16]">Verify</button>
            </form>`;
          document.getElementById("twofa-verify-form")?.addEventListener("submit", async (ve) => {
            ve.preventDefault();
            const code = String(new FormData(ve.target as HTMLFormElement).get("code") || "").trim();
            try {
              await apiJson("/auth/ba/two-factor/verify-totp", { method: "POST", bodyObj: { code } });
              showNotice(notice, "Two-factor authentication verified and active.", "ok");
              await loadTwoFa();
            } catch (err) {
              showNotice(notice, err instanceof Error ? err.message : "Verification failed.", "error");
            }
          });
        }
      } catch (err) {
        showNotice(notice, err instanceof Error ? err.message : "Could not enable 2FA.", "error");
      }
    });
  }

  async function loadAll(): Promise<void> {
    try {
      await Promise.all([loadDevices(), loadSessions(), loadEvents(), loadTwoFa()]);
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not load security data.", "error");
    }
  }

  document.getElementById("revoke-others-btn")?.addEventListener("click", async () => {
    try {
      await apiJson("/sessions/revoke-others", { method: "POST" });
      showNotice(notice, "All other sessions revoked.", "ok");
      await loadAll();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not revoke sessions.", "error");
    }
  });

  document.getElementById("revoke-all-btn")?.addEventListener("click", async () => {
    if (!window.confirm("Sign out everywhere, including this browser?")) return;
    try {
      await apiJson("/sessions/revoke-all", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  });

  void loadAll();
}

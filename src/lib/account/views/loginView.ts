import { apiJson, showNotice } from "../clientApi";
import { createTurnstileManager } from "../turnstile";
import type { ServerMeta } from "../types";

export function initLoginView(): void {
  const root = document.getElementById("login-root");
  if (!root) return;

  const nextPath = root.dataset.next || "/dashboard";
  const noticeEl = document.getElementById("login-notice");
  const isPkceMode = root.dataset.pkce === "true";

  if (isPkceMode) {
    const approveBtn = document.getElementById("pkce-approve") as HTMLButtonElement | null;
    const cancelBtn = document.getElementById("pkce-cancel") as HTMLButtonElement | null;

    approveBtn?.addEventListener("click", async () => {
      approveBtn.disabled = true;
      try {
        const res = await apiJson<{ redirectUrl: string }>("/auth/start", {
          method: "POST",
          bodyObj: {
            redirectUri: root.dataset.redirectUri,
            codeChallenge: root.dataset.codeChallenge,
            codeChallengeMethod: root.dataset.codeChallengeMethod || "S256",
            state: root.dataset.state,
            nonce: root.dataset.nonce || undefined,
            deviceName: root.dataset.deviceName || "Vega Device",
            platform: root.dataset.platform || "android",
          },
        });
        window.location.href = res.redirectUrl;
      } catch (err) {
        showNotice(
          noticeEl,
          err instanceof Error ? err.message : "Could not authorize device.",
          "error",
        );
        approveBtn.disabled = false;
      }
    });

    cancelBtn?.addEventListener("click", () => {
      window.location.href = "/dashboard";
    });
    return;
  }

  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-auth-tab]"));
  const panels = Array.from(document.querySelectorAll<HTMLElement>("[data-auth-panel]"));
  const tablist = document.getElementById("auth-tablist");
  const turnstile = createTurnstileManager(root.dataset.turnstileSitekey || "");

  function selectTab(name: string): void {
    const showTabs = name === "signin" || name === "signup";
    tablist?.classList.toggle("hidden", !showTabs);
    tabs.forEach((tab) => {
      const active = tab.dataset.authTab === name;
      tab.setAttribute("aria-selected", String(active));
      tab.className = active
        ? "-mb-px border-b-2 border-[#ff8f70] pb-2.5 text-sm font-semibold text-white transition"
        : "-mb-px border-b-2 border-transparent pb-2.5 text-sm font-medium text-[#9e9996] transition hover:text-white";
    });
    panels.forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.authPanel !== name);
    });
    if (name === "signin" || name === "signup") {
      turnstile.ensureRendered(name);
    }
    if (noticeEl) noticeEl.classList.add("hidden");
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.authTab) selectTab(tab.dataset.authTab);
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-open-reset]").forEach((btn) => {
    btn.addEventListener("click", () => selectTab("reset"));
  });

  document.querySelectorAll<HTMLButtonElement>("[data-back-signin]").forEach((btn) => {
    btn.addEventListener("click", () => selectTab("signin"));
  });

  document.querySelectorAll<HTMLButtonElement>("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inputId = btn.dataset.togglePassword;
      const input = inputId ? (document.getElementById(inputId) as HTMLInputElement | null) : null;
      if (!input) return;
      const revealing = input.type === "password";
      input.type = revealing ? "text" : "password";
      btn.setAttribute("aria-label", revealing ? "Hide password" : "Show password");
      btn.querySelector("[data-eye-show]")?.classList.toggle("hidden", revealing);
      btn.querySelector("[data-eye-hide]")?.classList.toggle("hidden", !revealing);
    });
  });

  const resetToken = root.dataset.resetToken;
  if (resetToken) {
    selectTab("reset");
  } else {
    turnstile.ensureRendered("signin");
  }

  const oauthBox = document.getElementById("oauth-providers");
  if (oauthBox) {
    apiJson<ServerMeta>("/meta")
      .then((meta) => {
        const providers: Array<{ id: string; label: string }> = [];
        if (meta.features.googleOAuth) providers.push({ id: "google", label: "Continue with Google" });
        if (meta.features.appleOAuth) providers.push({ id: "apple", label: "Continue with Apple" });
        if (providers.length === 0) return;

        oauthBox.classList.remove("hidden");
        oauthBox.innerHTML = providers
          .map(
            (p) =>
              `<button type="button" data-social="${p.id}" class="acct-btn acct-btn-secondary acct-btn-lg w-full">${p.label}</button>`,
          )
          .join("");

        oauthBox.querySelectorAll<HTMLButtonElement>("[data-social]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            try {
              const res = await apiJson<{ url?: string }>("/auth/ba/sign-in/social", {
                method: "POST",
                bodyObj: {
                  provider: btn.dataset.social,
                  callbackURL: `${window.location.origin}${nextPath}`,
                },
              });
              if (res?.url) window.location.href = res.url;
            } catch (err) {
              showNotice(
                noticeEl,
                err instanceof Error ? err.message : "Social sign-in failed.",
                "error",
              );
            }
          });
        });
      })
      .catch(() => {
        // Leave email/password active even when metadata lookup fails.
      });
  }

  const signInForm = document.getElementById("form-signin") as HTMLFormElement | null;
  signInForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const turnstileToken = turnstile.getToken("signin");
    if (turnstile.enabled && !turnstileToken) {
      showNotice(noticeEl, "Please complete the security check before signing in.", "error");
      return;
    }
    const data = new FormData(signInForm);
    const submit = signInForm.querySelector("button[type='submit']") as HTMLButtonElement | null;
    if (submit) submit.disabled = true;
    try {
      const res = await apiJson<{ twoFactorRedirect?: boolean }>("/auth/ba/sign-in/email", {
        method: "POST",
        bodyObj: {
          email: String(data.get("email") || "").trim(),
          password: String(data.get("password") || ""),
          ...(turnstile.enabled ? { "cf-turnstile-response": turnstileToken } : {}),
        },
      });
      if (res?.twoFactorRedirect) {
        selectTab("twofa");
        showNotice(noticeEl, "Enter your 6-digit authenticator code or a backup code.", "ok");
        return;
      }
      window.location.href = nextPath;
    } catch (err) {
      showNotice(noticeEl, err instanceof Error ? err.message : "Sign in failed.", "error");
    } finally {
      if (turnstile.enabled) turnstile.reset("signin");
      if (submit) submit.disabled = false;
    }
  });

  const twoFaForm = document.getElementById("form-twofa") as HTMLFormElement | null;
  twoFaForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(twoFaForm);
    const code = String(data.get("code") || "").trim();
    const useBackup = data.get("useBackup") === "on";
    const submit = twoFaForm.querySelector("button[type='submit']") as HTMLButtonElement | null;
    if (submit) submit.disabled = true;
    try {
      await apiJson(
        useBackup ? "/auth/ba/two-factor/verify-backup-code" : "/auth/ba/two-factor/verify-totp",
        { method: "POST", bodyObj: { code } },
      );
      window.location.href = nextPath;
    } catch (err) {
      showNotice(noticeEl, err instanceof Error ? err.message : "Invalid verification code.", "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  const signUpForm = document.getElementById("form-signup") as HTMLFormElement | null;
  signUpForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const turnstileToken = turnstile.getToken("signup");
    if (turnstile.enabled && !turnstileToken) {
      showNotice(noticeEl, "Please complete the security check before creating an account.", "error");
      return;
    }
    const data = new FormData(signUpForm);
    const submit = signUpForm.querySelector("button[type='submit']") as HTMLButtonElement | null;
    if (submit) submit.disabled = true;
    try {
      await apiJson("/auth/ba/sign-up/email", {
        method: "POST",
        bodyObj: {
          name: String(data.get("name") || "").trim(),
          email: String(data.get("email") || "").trim(),
          password: String(data.get("password") || ""),
          ...(turnstile.enabled ? { "cf-turnstile-response": turnstileToken } : {}),
        },
      });
      window.location.href = nextPath;
    } catch (err) {
      showNotice(noticeEl, err instanceof Error ? err.message : "Could not create account.", "error");
    } finally {
      if (turnstile.enabled) turnstile.reset("signup");
      if (submit) submit.disabled = false;
    }
  });

  const resetReqForm = document.getElementById("form-reset-request") as HTMLFormElement | null;
  resetReqForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(resetReqForm);
    const submit = resetReqForm.querySelector("button[type='submit']") as HTMLButtonElement | null;
    if (submit) submit.disabled = true;
    try {
      await apiJson("/auth/ba/request-password-reset", {
        method: "POST",
        bodyObj: {
          email: String(data.get("email") || "").trim(),
          redirectTo: `${window.location.origin}/login`,
        },
      });
      showNotice(
        noticeEl,
        "If an account exists for that email, a password reset link has been queued.",
        "ok",
      );
    } catch (err) {
      showNotice(noticeEl, err instanceof Error ? err.message : "Reset request failed.", "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  const resetConfirmForm = document.getElementById("form-reset-confirm") as HTMLFormElement | null;
  resetConfirmForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!resetToken) return;
    const data = new FormData(resetConfirmForm);
    const submit = resetConfirmForm.querySelector("button[type='submit']") as HTMLButtonElement | null;
    if (submit) submit.disabled = true;
    try {
      await apiJson("/auth/ba/reset-password", {
        method: "POST",
        bodyObj: {
          token: resetToken,
          newPassword: String(data.get("newPassword") || ""),
        },
      });
      showNotice(noticeEl, "Password updated. You can sign in now.", "ok");
      selectTab("signin");
    } catch (err) {
      showNotice(noticeEl, err instanceof Error ? err.message : "Could not reset password.", "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}

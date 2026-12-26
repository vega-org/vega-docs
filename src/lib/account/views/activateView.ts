import { apiJson, showNotice } from "../clientApi";

export function initActivateView(): void {
  const form = document.getElementById("activate-form") as HTMLFormElement | null;
  const codeInput = document.getElementById("activate-code") as HTMLInputElement | null;
  const denyBtn = document.getElementById("activate-deny") as HTMLButtonElement | null;
  const noticeEl = document.getElementById("activate-notice");
  if (!form || !codeInput) return;

  function normalizedCode(): string {
    return codeInput!.value.trim().toUpperCase();
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const userCode = normalizedCode();
    if (!userCode) return;
    const submit = form.querySelector("button[type='submit']") as HTMLButtonElement | null;
    if (submit) submit.disabled = true;
    try {
      await apiJson("/auth/device/approve", {
        method: "POST",
        bodyObj: { userCode },
      });
      showNotice(
        noticeEl,
        "Device approved. Return to your desktop or TV app to finish choosing what to sync.",
        "ok",
      );
      codeInput.value = "";
    } catch (err) {
      showNotice(
        noticeEl,
        err instanceof Error ? err.message : "Could not approve code.",
        "error",
      );
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  denyBtn?.addEventListener("click", async () => {
    const userCode = normalizedCode();
    if (!userCode) {
      showNotice(noticeEl, "Enter the device code to deny it.", "warn");
      return;
    }
    denyBtn.disabled = true;
    try {
      await apiJson("/auth/device/deny", {
        method: "POST",
        bodyObj: { userCode },
      });
      showNotice(noticeEl, "Device request denied.", "ok");
      codeInput.value = "";
    } catch (err) {
      showNotice(
        noticeEl,
        err instanceof Error ? err.message : "Could not deny code.",
        "error",
      );
    } finally {
      denyBtn.disabled = false;
    }
  });
}

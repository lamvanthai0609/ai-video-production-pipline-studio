import base64
import logging
import os
import random
import re
import threading
import time
from pathlib import Path
from typing import Callable, Optional, Tuple

from playwright.sync_api import BrowserContext, Page, Playwright, sync_playwright

BASE_DIR = Path(__file__).resolve().parent.parent
CHROME_PROFILE_DIR = Path(
    os.environ.get("FLOW_CHROME_PROFILE_DIR", str(BASE_DIR / "chrome_profile"))
)
LOGS_DIR = BASE_DIR / "logs"
LOGS_DIR.mkdir(parents=True, exist_ok=True)
CHROME_PROFILE_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_FLOW_URL = os.environ.get("FLOW_DEFAULT_URL", "https://flow.google.com/")
STARTUP_FLOW_URL = os.environ.get("FLOW_STARTUP_URL") or DEFAULT_FLOW_URL
POST_SUCCESS_MIN_DELAY_SEC = 10.0
POST_SUCCESS_MAX_DELAY_SEC = 15.0
NEW_PROJECT_SETTLE_MIN_SEC = 10.0
NEW_PROJECT_SETTLE_MAX_SEC = 12.0
FLOW_PROJECT_ID_RE = re.compile(r"/project/([A-Za-z0-9_-]+)")

# Thiết lập logger ghi file + console
logger = logging.getLogger("flow_image")
if not logger.handlers:
    logger.setLevel(logging.INFO)
    fmt = logging.Formatter("[%(asctime)s] [%(levelname)s] %(message)s")
    fh = logging.FileHandler(LOGS_DIR / "flow_image.log", encoding="utf-8")
    fh.setFormatter(fmt)
    sh = logging.StreamHandler()
    sh.setFormatter(fmt)
    logger.addHandler(fh)
    logger.addHandler(sh)


class NeedAuthError(Exception):
    """Ném ra khi phát hiện trang đăng nhập Google hoặc CAPTCHA."""


def extract_flow_project_info(url: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """Trích xuất (project_id, clean_url) từ URL Google Flow nếu đang ở trong /project/<id>."""
    if not url:
        return None, None
    clean_url = url.split("?")[0].split("#")[0].strip()
    match = FLOW_PROJECT_ID_RE.search(clean_url)
    if match:
        return match.group(1), clean_url
    return None, None


def is_browser_closed_error(exc: Exception) -> bool:
    """Kiểm tra ngoại lệ có phải do người dùng đã đóng cửa sổ Chrome hay không."""
    msg = str(exc).lower()
    return any(
        marker in msg
        for marker in (
            "target page, context or browser has been closed",
            "browser has been closed",
            "context has been closed",
            "connection closed",
        )
    )


# Port logic DOM từ extension image_flow/content.js
FLOW_DOM_HELPERS_JS = r"""
(() => {
  if (window.__flow_dom_helpers_loaded) return;
  window.__flow_dom_helpers_loaded = true;

  const CONFIG = {
    minImageSize: 256,
    settleMs: 1800,
  };

  function getKnownSet() {
    if (!window.__h2dev_flow_known) window.__h2dev_flow_known = new Set();
    return window.__h2dev_flow_known;
  }
  function getKnownImgs() {
    if (!window.__h2dev_flow_known_imgs) window.__h2dev_flow_known_imgs = new WeakSet();
    return window.__h2dev_flow_known_imgs;
  }
  function getRecentPrompts() {
    if (!window.__h2dev_flow_recent_prompts) window.__h2dev_flow_recent_prompts = [];
    return window.__h2dev_flow_recent_prompts;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.display !== "none" && s.visibility !== "hidden" && s.opacity !== "0";
  }

  function isShown(el) {
    if (!el) return false;
    if (isVisible(el)) return true;
    return el.getClientRects().length > 0;
  }

  function area(el) {
    const r = el.getBoundingClientRect();
    return r.width * r.height;
  }

  function srcKey(img) {
    return img.currentSrc || img.src || "";
  }

  function clickFully(el) {
    const r = el.getBoundingClientRect();
    const base = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: r.left + r.width / 2,
      clientY: r.top + r.height / 2,
    };
    try {
      el.dispatchEvent(new PointerEvent("pointerdown", base));
      el.dispatchEvent(new MouseEvent("mousedown", base));
      el.dispatchEvent(new PointerEvent("pointerup", base));
      el.dispatchEvent(new MouseEvent("mouseup", base));
      el.dispatchEvent(new MouseEvent("click", base));
    } catch (_) {}
    el.click?.();
  }

  function findPromptInput() {
    const selectors = [
      '[data-slate-editor="true"]',
      '[contenteditable="true"][role="textbox"]',
      '[role="textbox"][aria-multiline="true"]',
      'div[role="textbox"]',
      '[contenteditable="true"]',
      '[contenteditable=""]',
      "textarea",
    ];
    for (const sel of selectors) {
      const all = [...document.querySelectorAll(sel)];
      if (!all.length) continue;
      const shown = all.filter(isShown);
      const list = shown.length ? shown : all;
      const hint = /create|prompt|imagine|describe|tạo|生成|描述|생성|作成/i;
      const byText = list.find((e) =>
        hint.test(
          (e.getAttribute("placeholder") || "") +
            (e.getAttribute("aria-label") || "") +
            (e.dataset?.placeholder || "")
        )
      );
      if (byText) return byText;
      list.sort((a, b) => area(b) - area(a));
      return list[0];
    }
    return null;
  }

  async function wakePromptBox() {
    let ed = findPromptInput();
    if (ed) {
      clickFully(ed);
      ed.focus?.();
      await sleep(150);
      return findPromptInput();
    }
    const arrow = [...document.querySelectorAll('button, [role="button"]')].find(
      (b) => /arrow_forward/i.test((b.getAttribute("aria-label") || "") + b.textContent)
    );
    if (arrow) {
      const r = arrow.getBoundingClientRect();
      const points = [
        [r.left - 150, r.top + r.height / 2],
        [r.left - 300, r.top + r.height / 2],
        [r.left - 80, r.top + r.height / 2],
      ];
      for (const [x, y] of points) {
        const t = document.elementFromPoint(x, y);
        if (!t) continue;
        ["mousedown", "mouseup", "click"].forEach((type) =>
          t.dispatchEvent(
            new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              view: window,
              clientX: x,
              clientY: y,
            })
          )
        );
        t.focus?.();
        await sleep(250);
        ed = findPromptInput();
        if (ed) return ed;
      }
    }
    return findPromptInput();
  }

  function slateText(el) {
    return [...el.querySelectorAll("[data-slate-string]")]
      .map((s) => s.textContent)
      .join("");
  }

  function inputText(el) {
    if (!el) return "";
    if (el.isContentEditable) {
      if (el.querySelector("[data-slate-string], [data-slate-placeholder]")) {
        return slateText(el);
      }
      return el.innerText || el.textContent || "";
    }
    return el.value || "";
  }

  function findGenerateButton(input) {
    const buttons = [...document.querySelectorAll('button, [role="button"]')].filter(
      (b) => isVisible(b) && !b.disabled && b.getAttribute("aria-disabled") !== "true"
    );
    const label = (b) =>
      ((b.getAttribute("aria-label") || "") + " " + (b.title || "") + " " + b.textContent).toLowerCase();
    const bad = /agent|tác nhân|delete|close|xoá|xóa|trash|thùng|panel|banana|model|setting/i;

    let b = buttons.find((x) => /arrow_forward/i.test(label(x)) && !bad.test(label(x)));
    if (b) return b;

    const wanted = /generate|create|submit|send|run|gửi|送信|生成|→|paper.?plane/i;
    b = buttons.find((x) => wanted.test(label(x)) && !bad.test(label(x)));
    if (b) return b;

    if (input) {
      const ir = input.getBoundingClientRect();
      const near = buttons
        .filter((x) => !bad.test(label(x)))
        .map((x) => {
          const r = x.getBoundingClientRect();
          return { x, d: Math.hypot(r.left - ir.right, r.top - ir.top) };
        })
        .filter((o) => o.d < 600)
        .sort((a, b) => a.d - b.d);
      if (near[0]) return near[0].x;
    }
    return null;
  }

  function pressEnter(el) {
    el.focus();
    for (const type of ["keydown", "keypress", "keyup"]) {
      const ev = new KeyboardEvent(type, {
        key: "Enter",
        code: "Enter",
        bubbles: true,
        cancelable: true,
        composed: true,
      });
      Object.defineProperty(ev, "keyCode", { get: () => 13 });
      Object.defineProperty(ev, "which", { get: () => 13 });
      el.dispatchEvent(ev);
    }
  }

  function findImageCard(img) {
    let cur = img.parentElement;
    let card = cur;
    for (let depth = 0; depth < 6 && cur && cur !== document.body && cur !== document.documentElement; depth++) {
      const imgs = cur.querySelectorAll("img");
      if (imgs.length > 2) break;
      const r = cur.getBoundingClientRect();
      if (r.width > window.innerWidth * 0.75 && r.height > window.innerHeight * 0.75) break;
      card = cur;
      cur = cur.parentElement;
    }
    return card;
  }

  function isCardLoading(img) {
    const card = findImageCard(img);
    if (!card) return false;
    const busy = card.querySelector('[role="progressbar"], progress, [aria-busy="true"]');
    if (busy && isVisible(busy)) return true;
    const nodes = card.querySelectorAll("span, div, p");
    for (const el of nodes) {
      if (el.children.length > 0) continue;
      if (!isVisible(el)) continue;
      const txt = (el.textContent || "").trim();
      if (!txt || txt.length > 35) continue;
      if (/^\d{1,3}\s*%$/.test(txt)) return true;
      if (/^(generating|creating|loading|đang tạo)\b/i.test(txt)) return true;
    }
    return false;
  }

  function normalizePromptText(s) {
    return (s || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function getPromptComposerRoot() {
    const input = findPromptInput();
    if (!input) return null;
    const form = input.closest("form");
    if (form) return form;
    let cur = input.parentElement;
    let root = cur;
    for (let i = 0; i < 5 && cur && cur !== document.body && cur !== document.documentElement; i++) {
      const r = cur.getBoundingClientRect();
      if (r.height > window.innerHeight * 0.45) break;
      root = cur;
      cur = cur.parentElement;
    }
    return root;
  }

  function isExcludedImageRegion(img) {
    if (img.closest('nav, header, aside, [role="navigation"], [role="dialog"], [role="menu"], [role="listbox"]')) {
      return true;
    }
    const composer = getPromptComposerRoot();
    if (composer && composer.contains(img)) return true;
    return false;
  }

  function isImageFullyLoaded(img) {
    if (!img || !img.isConnected) return false;
    if (!isVisible(img)) return false;
    if (isExcludedImageRegion(img)) return false;
    const src = srcKey(img);
    if (!/^https?:|^blob:/.test(src)) return false;
    if (!img.complete) return false;
    if (img.naturalWidth === 0 || img.naturalHeight === 0) return false;
    if (img.naturalWidth < CONFIG.minImageSize && img.naturalHeight < CONFIG.minImageSize) return false;
    if (isCardLoading(img)) return false;
    return true;
  }

  function getCompletedImages() {
    return [...document.querySelectorAll("img")].filter(isImageFullyLoaded);
  }

  function snapshotExistingImages() {
    const knownSrcs = getKnownSet();
    const knownImgs = getKnownImgs();
    const baselineSrcs = new Set(knownSrcs);
    const baselineImgs = new WeakSet();

    for (const img of document.querySelectorAll("img")) {
      const src = srcKey(img);
      if (src && /^https?:|^blob:/.test(src) && !isCardLoading(img)) {
        baselineSrcs.add(src);
        baselineImgs.add(img);
      }
      if (knownImgs.has(img)) {
        baselineImgs.add(img);
      }
    }
    return { baselineSrcs, baselineImgs };
  }

  function classifyCardPromptMatch(img, targetPrompt) {
    const targetNorm = normalizePromptText(targetPrompt);
    if (!targetNorm) return "neutral";
    const needle = targetNorm.slice(0, 48);
    let cur = findImageCard(img) || img.parentElement;
    let cardText = "";
    for (let depth = 0; depth < 4 && cur && cur !== document.body; depth++) {
      const imgs = cur.querySelectorAll("img");
      if (imgs.length > 4) break;
      const t = normalizePromptText(cur.textContent);
      if (t.length > cardText.length) cardText = t;
      if (needle.length >= 8 && t.includes(needle)) return "match";
      cur = cur.parentElement;
    }
    if (cardText.length >= 12) {
      const recents = getRecentPrompts();
      for (const prev of recents) {
        if (!prev || prev === targetNorm) continue;
        const prevNeedle = prev.slice(0, 48);
        if (prevNeedle.length >= 12 && cardText.includes(prevNeedle)) {
          return "mismatch";
        }
      }
    }
    return "neutral";
  }

  window.__flowHelpers = {
    async preparePromptBox(promptText) {
      const input = await wakePromptBox();
      if (!input) {
        return { ok: false, error: "Không tìm thấy ô prompt trên Google Flow." };
      }
      const r = input.getBoundingClientRect();
      window.__h2dev_flow_baseline = snapshotExistingImages();
      const norm = normalizePromptText(promptText);
      if (norm) {
        const recents = getRecentPrompts();
        if (!recents.includes(norm)) {
          recents.push(norm);
          if (recents.length > 30) recents.shift();
        }
      }
      return {
        ok: true,
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2),
      };
    },

    async verifyOrRetrySubmit() {
      const input = findPromptInput();
      if (!input) return { ok: true };
      for (let i = 0; i < 6; i++) {
        if (inputText(input).trim().length < 3) return { ok: true };
        await sleep(250);
      }
      const arrow = findGenerateButton(input);
      for (let i = 0; i < 5; i++) {
        input.focus?.();
        pressEnter(input);
        await sleep(600);
        if (inputText(input).trim().length < 3) return { ok: true };
        if (arrow) {
          clickFully(arrow);
          await sleep(600);
          if (inputText(input).trim().length < 3) return { ok: true };
        }
      }
      return { ok: false, error: "Prompt đã gõ nhưng chưa gửi được (nút gửi không phản hồi)." };
    },

    async pollNewImageOnce(targetPrompt) {
      const snap = window.__h2dev_flow_baseline || snapshotExistingImages();
      const all = getCompletedImages();
      const fresh = all
        .filter((i) => !snap.baselineSrcs.has(srcKey(i)) && !snap.baselineImgs.has(i))
        .map((i) => ({ img: i, match: classifyCardPromptMatch(i, targetPrompt) }))
        .filter((o) => o.match !== "mismatch")
        .sort((a, b) => (a.match === "match" ? -1 : 0) - (b.match === "match" ? -1 : 0));

      if (!fresh.length) {
        return { found: false, completedCount: all.length };
      }

      const candidate = fresh[0].img;
      const candidateSrc = srcKey(candidate);
      await sleep(CONFIG.settleMs);

      if (
        isImageFullyLoaded(candidate) &&
        srcKey(candidate) === candidateSrc &&
        !snap.baselineSrcs.has(candidateSrc) &&
        !snap.baselineImgs.has(candidate)
      ) {
        getKnownSet().add(candidateSrc);
        getKnownImgs().add(candidate);
        return { found: true, src: candidateSrc };
      }
      return { found: false, completedCount: all.length };
    },

    async toDataUrl(url) {
      const res = await fetch(url);
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = reject;
        fr.readAsDataURL(blob);
      });
    },

    isHomePageUi() {
      const candidates = [...document.querySelectorAll('button, a, [role="tab"], [role="button"]')];
      for (const el of candidates) {
        if (!isVisible(el)) continue;
        const txt = (
          (el.getAttribute("aria-label") || "") +
          " " +
          (el.innerText || el.textContent || "")
        )
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
        if (!txt || txt.length > 60) continue;
        if (/quy trình nhanh|quick workflows|học viện|academy/i.test(txt)) return true;
        if (/new project|create project|dự án mới|tạo dự án/i.test(txt)) return true;
        if (!/mới|new|create|tạo/i.test(txt) && /(^|\s)(dự án|projects)(\s|$)/i.test(txt)) {
          return true;
        }
      }
      return false;
    },

    tryClickProjectsTab() {
      const candidates = [...document.querySelectorAll('button, a, [role="tab"], [role="button"]')];
      for (const el of candidates) {
        if (!isVisible(el)) continue;
        const rawText = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
        const aria = (el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
        const combined = (aria + " " + rawText).replace(/\s+/g, " ").trim();
        if (!combined || combined.length > 45) continue;
        if (/mới|new|create|tạo/i.test(combined)) continue;

        const cleanedText = rawText
          .replace(/^(grid_view|dashboard|folder|apps|view_module|view_agenda|workspaces)\s+/i, "")
          .trim();
        if (/^(dự án|projects)$/i.test(cleanedText) || /(^|[\s_])(dự án|projects)(\s|$)/i.test(combined)) {
          clickFully(el);
          return true;
        }
      }
      return false;
    },

    tryClickNewProject() {
      const candidates = [...document.querySelectorAll('button, a, [role="button"]')];
      const pattern = /new project|create project|dự án mới|tạo dự án|start creating|\+\s*new/i;
      for (const el of candidates) {
        if (!isVisible(el)) continue;
        const txt = (
          (el.getAttribute("aria-label") || "") +
          " " +
          (el.textContent || "")
        ).trim();
        if (pattern.test(txt)) {
          clickFully(el);
          return true;
        }
      }
      return false;
    },

    async ensureFlowAgentDisabled() {
      const input = findPromptInput();
      const composer = getPromptComposerRoot();
      const arrow = findGenerateButton(input);

      function describeControl(el) {
        let extra = "";
        const describedBy = el.getAttribute("aria-describedby");
        if (describedBy) {
          for (const id of describedBy.split(/\s+/)) {
            const ref = id ? document.getElementById(id) : null;
            if (ref) extra += " " + (ref.textContent || "");
          }
        }
        return (
          (el.getAttribute("aria-label") || "") +
          " " +
          (el.getAttribute("title") || "") +
          " " +
          (el.getAttribute("data-tooltip") || "") +
          " " +
          (el.textContent || "") +
          " " +
          extra
        )
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
      }

      function getToggleState(el) {
        const targets = [el, ...el.querySelectorAll('[role="switch"], input[type="checkbox"]')];
        for (const t of targets) {
          const ariaChecked = t.getAttribute("aria-checked");
          if (ariaChecked === "true") return "on";
          if (ariaChecked === "false") return "off";

          const dataState = (t.getAttribute("data-state") || "").toLowerCase();
          if (dataState === "checked" || dataState === "on") return "on";
          if (dataState === "unchecked" || dataState === "off") return "off";

          const ariaPressed = t.getAttribute("aria-pressed");
          if (ariaPressed === "true") return "on";
          if (ariaPressed === "false") return "off";

          if (t.tagName === "INPUT" && t.type === "checkbox") {
            return t.checked ? "on" : "off";
          }
        }

        const desc = describeControl(el);
        if (/(tắt|turn off|disable)\s+.*(tác nhân|agent)/i.test(desc)) return "on";
        if (/(bật|turn on|enable)\s+.*(tác nhân|agent)/i.test(desc)) return "off";
        return "unknown";
      }

      const rawCandidates = [
        ...document.querySelectorAll(
          '[role="switch"], input[type="checkbox"], button[aria-checked], button[data-state], button[aria-pressed], button'
        ),
      ].filter((el) => {
        if (!isVisible(el)) return false;
        if (el === arrow) return false;
        if (composer && composer.contains(el)) return true;
        if (arrow) {
          const ar = arrow.getBoundingClientRect();
          const er = el.getBoundingClientRect();
          const dy = Math.abs((er.top + er.height / 2) - (ar.top + ar.height / 2));
          const dx = ar.left - er.right;
          if (dy <= 60 && dx >= -10 && dx <= 240) return true;
        }
        return false;
      });

      // Loại bỏ trùng lặp nếu cả parent button và child switch cùng xuất hiện
      const unique = rawCandidates.filter(
        (el, idx) => rawCandidates.findIndex((other) => other === el) === idx
      );

      let target = unique.find((el) => /tác nhân|flow agent|\bagent\b/i.test(describeControl(el)));

      if (!target && arrow) {
        const ar = arrow.getBoundingClientRect();
        const switchesNearArrow = unique
          .filter((el) => {
            const isSwitchLike =
              el.getAttribute("role") === "switch" ||
              el.hasAttribute("aria-checked") ||
              ["checked", "unchecked"].includes((el.getAttribute("data-state") || "").toLowerCase()) ||
              Boolean(el.querySelector('[role="switch"], input[type="checkbox"]'));
            if (!isSwitchLike) return false;
            const er = el.getBoundingClientRect();
            const dy = Math.abs((er.top + er.height / 2) - (ar.top + ar.height / 2));
            const dx = ar.left - er.right;
            return dy <= 40 && dx >= -10 && dx <= 180;
          })
          .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
        target = switchesNearArrow[0];
      }

      if (!target) {
        return { found: false, changed: false, state: "not_found" };
      }

      const state = getToggleState(target);
      if (state === "off") {
        return { found: true, changed: false, state: "already_off" };
      }
      if (state === "on") {
        clickFully(target);
        await sleep(450);
        const newState = getToggleState(target);
        return {
          found: true,
          changed: true,
          state: newState === "off" ? "turned_off" : "clicked",
        };
      }
      return { found: true, changed: false, state: "unknown" };
    },

    trySelectModel(modelName) {
      if (!modelName) return false;
      const needle = modelName.toLowerCase().trim();
      const opts = [...document.querySelectorAll('[role="option"], [role="menuitem"], button, li')];
      for (const el of opts) {
        if (!isVisible(el)) continue;
        const txt = (el.textContent || "").toLowerCase();
        if (txt.includes(needle)) {
          clickFully(el);
          return true;
        }
      }
      return false;
    },
  };
})();
"""


class FlowEngine:
    """Quản lý Chrome persistent profile (Playwright + CDP) cho Google Flow."""

    def __init__(self) -> None:
        self._profile_lock = threading.Lock()
        self._playwright: Optional[Playwright] = None
        self._context: Optional[BrowserContext] = None
        self._page: Optional[Page] = None

        self._context_closed: bool = False
        self._intentional_close: bool = False
        self._browser_launched: bool = False
        self._close_notified: bool = False
        self._on_browser_closed: Optional[Callable[[], None]] = None
        self._last_success_at: float = 0.0
        self._current_flow_project_id: Optional[str] = None
        self._current_flow_project_url: Optional[str] = None

        self._auth_open = False

    @property
    def is_auth_open(self) -> bool:
        return self._auth_open

    @property
    def is_browser_open(self) -> bool:
        return self._browser_launched and self._context is not None and not self._context_closed

    @property
    def current_flow_project_id(self) -> Optional[str]:
        return self._current_flow_project_id

    @property
    def current_flow_project_url(self) -> Optional[str]:
        return self._current_flow_project_url

    def set_on_browser_closed(self, callback: Optional[Callable[[], None]]) -> None:
        self._on_browser_closed = callback

    def _notify_browser_closed_if_unintentional(self) -> None:
        if not self._intentional_close and self._browser_launched and not self._close_notified:
            self._close_notified = True
            self._browser_launched = False
            logger.info("Cửa sổ Chrome đã đóng -> kích hoạt tắt Flow Image Microservice...")
            if self._on_browser_closed:
                try:
                    self._on_browser_closed()
                except Exception as cb_err:
                    logger.error("Lỗi callback đóng Chrome: %s", cb_err)

    def has_profile_data(self) -> bool:
        if not CHROME_PROFILE_DIR.exists():
            return False
        return any(CHROME_PROFILE_DIR.iterdir())

    def _launch_persistent(self, pw: Playwright) -> BrowserContext:
        args = [
            "--disable-blink-features=AutomationControlled",
            "--no-first-run",
            "--no-default-browser-check",
        ]
        try:
            ctx = pw.chromium.launch_persistent_context(
                user_data_dir=str(CHROME_PROFILE_DIR),
                channel="chrome",
                headless=False,
                viewport={"width": 1280, "height": 860},
                ignore_default_args=["--enable-automation", "--no-sandbox"],
                args=args,
            )
        except Exception as e:
            logger.warning(
                "Không mở được Chrome cài sẵn (channel='chrome'): %s. Thử fallback Chromium.",
                e,
            )
            ctx = pw.chromium.launch_persistent_context(
                user_data_dir=str(CHROME_PROFILE_DIR),
                headless=False,
                viewport={"width": 1280, "height": 860},
                ignore_default_args=["--enable-automation", "--no-sandbox"],
                args=args,
            )

        self._context_closed = False
        self._intentional_close = False
        self._close_notified = False
        self._browser_launched = True
        ctx.on("close", lambda *_: setattr(self, "_context_closed", True))
        return ctx

    def _update_current_project_from_page(self, page: Optional[Page]) -> Tuple[Optional[str], Optional[str]]:
        if page is None or page.is_closed():
            return None, None
        try:
            pid, purl = extract_flow_project_info(page.url)
        except Exception:
            return None, None
        if pid:
            self._current_flow_project_id = pid
            self._current_flow_project_url = purl
        return pid, purl

    def start_browser(self, startup_url: Optional[str] = None) -> None:
        """Mở Chrome persistent profile và truy cập Google Flow ngay khi bật service."""
        target = startup_url or STARTUP_FLOW_URL
        with self._profile_lock:
            if self._playwright is None:
                self._playwright = sync_playwright().start()
            if self._context is None or self._context_closed:
                self._context = self._launch_persistent(self._playwright)
            pages = self._context.pages
            if self._page is None or self._page.is_closed():
                self._page = pages[0] if pages else self._context.new_page()

            try:
                self._page.goto(target, wait_until="domcontentloaded", timeout=45000)
                time.sleep(1.0)
                self._update_current_project_from_page(self._page)
                self._page.bring_to_front()
                logger.info("Đã mở Chrome và truy cập Google Flow: %s", target)
            except Exception as e:
                if is_browser_closed_error(e):
                    self._context_closed = True
                    self._notify_browser_closed_if_unintentional()
                    return
                logger.warning("Không thể điều hướng ban đầu tới %s: %s", target, e)

    def is_browser_alive(self) -> bool:
        """Kiểm tra cửa sổ Chrome còn sống hay đã bị đóng (chỉ gọi trên thread Playwright)."""
        if not self._browser_launched or self._intentional_close:
            return True
        if self._context is None or self._context_closed:
            return False
        try:
            pages = self._context.pages
            if not pages:
                return False
            pages[0].wait_for_timeout(50)
            if self._context_closed or len(self._context.pages) == 0:
                return False
            self._update_current_project_from_page(pages[0])
            return True
        except Exception:
            return False

    def focus_or_open_browser(self, flow_url: Optional[str] = None) -> None:
        """Đưa cửa sổ Chrome hiện có lên trước (hoặc mở mới nếu chưa có) để đăng nhập/xử lý CAPTCHA."""
        with self._profile_lock:
            if self._playwright is None:
                self._playwright = sync_playwright().start()
            if self._context is None or self._context_closed:
                self._context = self._launch_persistent(self._playwright)
            pages = self._context.pages
            if self._page is None or self._page.is_closed():
                self._page = pages[0] if pages else self._context.new_page()

            cur_url = self._page.url or ""
            target = flow_url or DEFAULT_FLOW_URL
            is_google_surface = (
                cur_url.startswith("https://flow.google.com")
                or cur_url.startswith("https://labs.google/fx")
                or "accounts.google.com" in cur_url
            )
            if flow_url:
                req_pid, _ = extract_flow_project_info(flow_url)
                cur_pid, _ = extract_flow_project_info(cur_url)
                should_nav = (req_pid and req_pid != cur_pid) or (
                    not req_pid and not is_google_surface
                )
            else:
                should_nav = not is_google_surface

            if should_nav:
                self._page.goto(target, wait_until="domcontentloaded", timeout=45000)
                time.sleep(1.0)

            self._update_current_project_from_page(self._page)
            self._page.bring_to_front()
            logger.info("Đã hiển thị cửa sổ Chrome Google Flow (%s).", self._page.url)

    def _ensure_worker_page(
        self,
        flow_url: str,
        flow_project_id: Optional[str] = None,
        flow_project_url: Optional[str] = None,
    ) -> Tuple[BrowserContext, Page]:
        if self._playwright is None:
            self._playwright = sync_playwright().start()

        if self._context is None or self._context_closed:
            self._context = self._launch_persistent(self._playwright)

        pages = self._context.pages
        if self._page is None or self._page.is_closed():
            self._page = pages[0] if pages else self._context.new_page()

        desired_pid = flow_project_id
        desired_purl = flow_project_url
        if not desired_pid and desired_purl:
            desired_pid, extracted_url = extract_flow_project_info(desired_purl)
            if extracted_url:
                desired_purl = extracted_url
        if not desired_pid and flow_url:
            extracted_pid, extracted_url = extract_flow_project_info(flow_url)
            if extracted_pid:
                desired_pid = extracted_pid
                desired_purl = desired_purl or extracted_url

        cur_url = self._page.url or ""
        cur_pid, _ = extract_flow_project_info(cur_url)

        if desired_pid:
            if cur_pid != desired_pid:
                target = (
                    desired_purl
                    if desired_purl and "/project/" in desired_purl
                    else f"{flow_url.rstrip('/')}/project/{desired_pid}"
                )
                logger.info("Mở lại đúng Google Flow project đã lưu (%s): %s", desired_pid, target)
                self._page.goto(target, wait_until="domcontentloaded", timeout=45000)
                time.sleep(2.0)
        else:
            is_flow_home_or_page = cur_url.startswith("https://flow.google.com") or cur_url.startswith(
                "https://labs.google/fx"
            )
            if cur_pid is not None or not is_flow_home_or_page:
                logger.info("Điều hướng về trang chủ Google Flow để tạo project riêng: %s", flow_url)
                self._page.goto(flow_url, wait_until="domcontentloaded", timeout=45000)
                time.sleep(2.0)

        return self._context, self._page

    def close_worker_browser(self, intentional: bool = True) -> None:
        if intentional:
            self._intentional_close = True
        self._browser_launched = False
        self._context_closed = True
        try:
            if self._context is not None:
                self._context.close()
        except Exception:
            pass
        finally:
            self._context = None
            self._page = None

        try:
            if self._playwright is not None:
                self._playwright.stop()
        except Exception:
            pass
        finally:
            self._playwright = None

    def _check_auth_or_captcha(self, page: Page) -> None:
        url = (page.url or "").lower()
        if any(
            marker in url
            for marker in ("accounts.google.com", "servicelogin", "/v3/signin", "signin")
        ):
            raise NeedAuthError(
                "Phiên Google Flow đã chuyển hướng sang trang đăng nhập. Vui lòng mở Chrome đăng nhập lại."
            )

        captcha_found = page.evaluate(
            """() => {
              // Bỏ qua reCAPTCHA v3 ẩn (grecaptcha-badge / iframe nhỏ ẩn); chỉ chặn khi có khung challenge thật sự hiển thị
              const iframes = [...document.querySelectorAll('iframe[src*="recaptcha"], iframe[src*="challenges.cloudflare"]')];
              for (const f of iframes) {
                const src = (f.getAttribute('src') || '').toLowerCase();
                if (src.includes('recaptcha') && src.includes('anchor')) continue;
                const r = f.getBoundingClientRect();
                const s = getComputedStyle(f);
                if (s.display !== 'none' && s.visibility !== 'hidden' && r.width > 180 && r.height > 180) {
                  return "Phát hiện CAPTCHA challenge đang hiển thị trên trang.";
                }
              }
              const bodyText = (document.body?.innerText || "").slice(0, 3000).toLowerCase();
              if (/verify you are human|unusual traffic|xác minh bạn không phải/i.test(bodyText)) {
                return "Google yêu cầu xác minh người thật (CAPTCHA/Unusual traffic).";
              }
              return null;
            }"""
        )
        if captcha_found:
            raise NeedAuthError(captcha_found)

    def _disable_flow_agent_if_needed(self, page: Page) -> None:
        try:
            res = page.evaluate("() => window.__flowHelpers.ensureFlowAgentDisabled()")
            if res and res.get("changed"):
                logger.info(
                    "Đã tắt chế độ Tác nhân Flow (Flow Agent) về chế độ tạo ảnh trực tiếp (state=%s).",
                    res.get("state"),
                )
        except Exception as e:
            logger.debug("Không kiểm tra được công tắc Tác nhân Flow: %s", e)

    def _ensure_project_ready(
        self,
        page: Page,
        model_name: Optional[str] = None,
        expected_project_id: Optional[str] = None,
    ) -> Tuple[Optional[str], Optional[str]]:
        page.evaluate(FLOW_DOM_HELPERS_JS)
        self._check_auth_or_captcha(page)

        if expected_project_id:
            for _ in range(15):
                cur_pid, _ = extract_flow_project_info(page.url)
                page.evaluate(FLOW_DOM_HELPERS_JS)
                probe = page.evaluate("() => window.__flowHelpers.preparePromptBox('')")
                if probe and probe.get("ok") and cur_pid == expected_project_id:
                    self._disable_flow_agent_if_needed(page)
                    if model_name:
                        page.evaluate("(m) => window.__flowHelpers.trySelectModel(m)", model_name)
                    return self._update_current_project_from_page(page)
                if cur_pid != expected_project_id:
                    is_home = page.evaluate("() => window.__flowHelpers.isHomePageUi()")
                    if is_home:
                        break
                time.sleep(1.0)
                self._check_auth_or_captcha(page)

            logger.warning(
                "Không mở được project đã lưu (%s) tại URL hiện tại (%s), sẽ thử tạo project mới.",
                expected_project_id,
                page.url,
            )

        # Chỉ chấp nhận editor sẵn sàng khi URL đã nằm bên trong /project/<id> (tránh ô Tác nhân ở trang chủ)
        cur_pid, _ = extract_flow_project_info(page.url)
        if cur_pid is not None and (not expected_project_id or cur_pid == expected_project_id):
            probe = page.evaluate("() => window.__flowHelpers.preparePromptBox('')")
            if probe and probe.get("ok"):
                self._disable_flow_agent_if_needed(page)
                if model_name:
                    page.evaluate("(m) => window.__flowHelpers.trySelectModel(m)", model_name)
                return self._update_current_project_from_page(page)

        # Đang ở trang chủ Google Flow -> kiểm tra nút Tạo dự án mới hoặc bấm tab Dự án trước
        clicked = page.evaluate("() => window.__flowHelpers.tryClickNewProject()")
        if not clicked:
            tab_clicked = page.evaluate("() => window.__flowHelpers.tryClickProjectsTab()")
            if tab_clicked:
                logger.info("Đã chuyển sang tab Dự án trên giao diện Google Flow mới, đang tìm nút Tạo dự án mới...")
                for _ in range(10):
                    time.sleep(0.5)
                    self._check_auth_or_captcha(page)
                    page.evaluate(FLOW_DOM_HELPERS_JS)
                    clicked = page.evaluate("() => window.__flowHelpers.tryClickNewProject()")
                    if clicked:
                        break

        if clicked:
            logger.info("Đã bấm nút Tạo dự án mới trên Google Flow, đang chờ tải editor...")
            for _ in range(25):
                time.sleep(0.8)
                self._check_auth_or_captcha(page)
                page.evaluate(FLOW_DOM_HELPERS_JS)
                pid, purl = self._update_current_project_from_page(page)
                probe = page.evaluate("() => window.__flowHelpers.preparePromptBox('')")
                if pid and probe and probe.get("ok"):
                    settle_sec = random.uniform(NEW_PROJECT_SETTLE_MIN_SEC, NEW_PROJECT_SETTLE_MAX_SEC)
                    logger.info(
                        "Đã tạo project Google Flow mới: id=%s (%s). Đợi %.1fs để ổn định trước khi nhập prompt...",
                        pid,
                        purl or "",
                        settle_sec,
                    )
                    deadline = time.time() + settle_sec
                    while time.time() < deadline:
                        time.sleep(min(2.0, max(0.2, deadline - time.time())))
                        self._check_auth_or_captcha(page)
                    self._disable_flow_agent_if_needed(page)
                    if model_name:
                        page.evaluate("(m) => window.__flowHelpers.trySelectModel(m)", model_name)
                    return self._update_current_project_from_page(page)

        return self._update_current_project_from_page(page)

    def generate_image(
        self,
        job_id: str,
        prompt: str,
        output_path: str,
        flow_url: Optional[str] = None,
        flow_project_id: Optional[str] = None,
        flow_project_url: Optional[str] = None,
        model_name: Optional[str] = None,
        max_wait_sec: int = 240,
    ) -> Tuple[str, Optional[str], Optional[str]]:
        if self._auth_open:
            raise NeedAuthError(
                "Cửa sổ Chrome đăng nhập đang mở. Vui lòng hoàn tất đăng nhập và đóng cửa sổ trước khi sinh ảnh."
            )

        target_url = flow_url or DEFAULT_FLOW_URL

        # Lớp bảo vệ tối thiểu 10-15s sau lần tạo ảnh thành công trước đó (tránh báo bot)
        if self._last_success_at > 0:
            elapsed = time.time() - self._last_success_at
            if elapsed < POST_SUCCESS_MIN_DELAY_SEC:
                target_delay = random.uniform(POST_SUCCESS_MIN_DELAY_SEC, POST_SUCCESS_MAX_DELAY_SEC)
                wait_sec = target_delay - elapsed
                if wait_sec > 0:
                    logger.info("Chờ thêm %.1fs trước khi gửi prompt tiếp theo để tránh báo bot...", wait_sec)
                    time.sleep(wait_sec)

        with self._profile_lock:
            context, page = self._ensure_worker_page(
                target_url,
                flow_project_id=flow_project_id,
                flow_project_url=flow_project_url,
            )
            try:
                page.bring_to_front()
                resolved_pid, resolved_purl = self._ensure_project_ready(
                    page,
                    model_name=model_name,
                    expected_project_id=flow_project_id,
                )
                page.evaluate(FLOW_DOM_HELPERS_JS)

                cur_pid, _ = self._update_current_project_from_page(page)
                if not cur_pid and not resolved_pid:
                    self._check_auth_or_captcha(page)
                    raise RuntimeError(
                        "Chưa vào được màn hình dự án (/project/...) trên Google Flow. "
                        "Dừng gửi prompt để tránh chạy nhầm chế độ Tác nhân ở trang chủ."
                    )

                self._disable_flow_agent_if_needed(page)

                # 1) Lấy tọa độ tâm ô prompt + chụp baseline ảnh
                box = page.evaluate(
                    "(p) => window.__flowHelpers.preparePromptBox(p)", prompt
                )
                if not box or not box.get("ok"):
                    self._check_auth_or_captcha(page)
                    raise RuntimeError(box.get("error") if box else "Không tìm thấy ô prompt.")

                x, y = int(box["x"]), int(box["y"])

                # 2) Gõ chữ thật + Enter qua CDP (Slate.js)
                cdp = context.new_cdp_session(page)
                try:
                    cdp.send(
                        "Input.dispatchMouseEvent",
                        {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1},
                    )
                    cdp.send(
                        "Input.dispatchMouseEvent",
                        {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1},
                    )
                    time.sleep(0.18)

                    # Ctrl+A xóa nội dung cũ nếu có
                    cdp.send(
                        "Input.dispatchKeyEvent",
                        {"type": "keyDown", "modifiers": 2, "key": "a", "code": "KeyA", "windowsVirtualKeyCode": 65},
                    )
                    cdp.send(
                        "Input.dispatchKeyEvent",
                        {"type": "keyUp", "modifiers": 2, "key": "a", "code": "KeyA", "windowsVirtualKeyCode": 65},
                    )
                    time.sleep(0.06)

                    # Gõ prompt thật
                    cdp.send("Input.insertText", {"text": prompt})
                    time.sleep(0.25)

                    # Nhấn Enter để gửi
                    cdp.send(
                        "Input.dispatchKeyEvent",
                        {
                            "type": "rawKeyDown",
                            "key": "Enter",
                            "code": "Enter",
                            "windowsVirtualKeyCode": 13,
                            "nativeVirtualKeyCode": 13,
                        },
                    )
                    cdp.send(
                        "Input.dispatchKeyEvent",
                        {
                            "type": "keyUp",
                            "key": "Enter",
                            "code": "Enter",
                            "windowsVirtualKeyCode": 13,
                            "nativeVirtualKeyCode": 13,
                        },
                    )
                finally:
                    try:
                        cdp.detach()
                    except Exception:
                        pass

                # 3) Xác minh đã gửi
                verified = page.evaluate("() => window.__flowHelpers.verifyOrRetrySubmit()")
                if not verified or not verified.get("ok"):
                    raise RuntimeError(
                        verified.get("error") if verified else "Không gửi được prompt."
                    )

                # 4) Poll DOM chờ ảnh mới
                start = time.time()
                img_src: Optional[str] = None
                while time.time() - start < max_wait_sec:
                    self._check_auth_or_captcha(page)
                    res = page.evaluate(
                        "(p) => window.__flowHelpers.pollNewImageOnce(p)", prompt
                    )
                    if res and res.get("found") and res.get("src"):
                        img_src = res["src"]
                        break
                    time.sleep(2.0)

                if not img_src:
                    raise TimeoutError(f"Quá thời gian chờ ảnh ({max_wait_sec}s).")

                # 5) Chuyển blob:/https: sang dataURL trong ngữ cảnh trang và lưu file
                data_url: str = page.evaluate(
                    "(u) => window.__flowHelpers.toDataUrl(u)", img_src
                )
                match = re.match(r"^data:image/[^;]+;base64,(.+)$", data_url, re.DOTALL)
                if not match:
                    raise RuntimeError("Dữ liệu ảnh trả về không hợp lệ (không phải base64 dataURL).")

                img_bytes = base64.b64decode(match.group(1))
                out_file = Path(output_path)
                out_file.parent.mkdir(parents=True, exist_ok=True)
                out_file.write_bytes(img_bytes)

                pid_after, purl_after = self._update_current_project_from_page(page)
                final_pid = pid_after or resolved_pid
                final_purl = purl_after or resolved_purl
                self._last_success_at = time.time()

                logger.info(
                    "Đã lưu ảnh job %s (project=%s) -> %s (%d bytes)",
                    job_id,
                    final_pid or "unknown",
                    out_file,
                    len(img_bytes),
                )
                return str(out_file), final_pid, final_purl

            except NeedAuthError:
                self.capture_debug_screenshot(page, job_id)
                raise
            except Exception as e:
                if is_browser_closed_error(e):
                    self._context_closed = True
                    logger.warning("Trình duyệt Chrome đã bị đóng trong lúc chạy job %s.", job_id)
                    threading.Timer(0.3, self._notify_browser_closed_if_unintentional).start()
                else:
                    self.capture_debug_screenshot(page, job_id)
                    logger.error("Lỗi job %s: %s", job_id, e)
                raise

    def capture_debug_screenshot(self, page: Optional[Page], job_id: str) -> Optional[str]:
        if page is None or page.is_closed():
            return None
        try:
            shot_path = LOGS_DIR / f"{job_id}.png"
            page.screenshot(path=str(shot_path), full_page=False)
            return str(shot_path)
        except Exception:
            return None

    def open_auth_window(self, flow_url: Optional[str] = None) -> None:
        """Giữ tương thích cũ: mở hoặc đưa cửa sổ Chrome hiện tại lên trước."""
        self.focus_or_open_browser(flow_url=flow_url)

    def close_auth_window(self) -> None:
        self._auth_open = False


flow_engine = FlowEngine()

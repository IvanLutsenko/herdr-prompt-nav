// Prompt Nav: table of contents of your prompts in a Claude Code or Codex terminal; Enter scrolls the terminal to the prompt.
// Opens over the focused terminal (palette entry or a key bound to mod.open). Another mod may pass props {terminal}.
// The transcript parsing lives in prompt-nav.py next to this file and runs on the terminal's machine.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { exec, hc, appHome, focused, panes, props, readTextFile, terminalRows, run, closeOverlay, notify, theme, checking } from "herdr";

const MARKER = { claude: "❯ ", codex: "› " };

const norm = (s) => s.split(/\s+/).filter(Boolean).join(" ");
const firstLine = (p) => norm(p.trim().split("\n")[0] ?? "");
const sleep = (s) => exec("sleep", [String(s)]);
// hc that fails loudly: a lost terminal must not look like "prompt not found"
async function hcOk(args) {
  const r = await hc(args);
  if (r.code !== 0) throw new Error(`hc ${args[0]}: ${(r.stderr || r.stdout).trim() || `exit ${r.code}`}`);
  return r;
}

// the row shows the needle whole, or its start when the prompt's first line wrapped
function isPrompt(line, marker, needle) {
  line = line.trim();
  if (!needle || !line.startsWith(marker)) return false;
  const shown = norm(line.slice(marker.length)).replace(/…$/, ""); // a TUI may ellipsize a long row
  return shown.length >= Math.min(8, needle.length) && needle.startsWith(shown);
}

export default class PromptNav extends View {
  init(_props, cx) {
    this.items = null;
    this.sel = 0;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(300, () => this.handle.focus());
    // shown: the terminal a pane shows in place of its own (terminal.show)
    this.target = props()?.terminal ?? focused()?.shown ?? focused()?.terminal ?? null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      try { this.items = await this.load(); } catch (e) { this.items = []; this.error = String(e.message ?? e); }
      this.sel = Math.max(this.items.length - 1, 0);
      this.scroll.scroll_to_item(this.sel);
      cx.notify();
    });
  }

  pane() { return panes().find((p) => p.terminal === this.target); }

  async load() {
    if (!this.target) throw new Error("Focus a Claude Code or Codex terminal first.");
    // "personal/t17" lives on machine "personal": its transcripts are there, so the parser runs there
    const machine = this.target.includes("/") ? this.target.split("/")[0] : null;
    const t = JSON.parse((await hcOk(["get", this.target, "--json"])).stdout);
    const app = t.status?.app ?? "";
    this.app = /codex/.test(app) ? "codex" : /claude/.test(app) ? "claude" : null;
    if (!this.app) throw new Error(`No prompts: agent '${app || "none"}' is not supported.`);
    const src = await readTextFile(`${appHome()}/mods/prompt-nav/prompt-nav.py`);
    if (!src) throw new Error("prompt-nav.py is missing from mods/prompt-nav.");
    const r = await exec("python3", ["-c", src, "--list", this.app, String(t.foreground?.pid ?? 0), t.foreground?.cwd ?? t.cwd ?? ""], { on: machine });
    if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || `python3 exited with ${r.code}`);
    return JSON.parse(r.stdout);
  }

  close() { closeOverlay(props().overlay); }

  async jump(i) {
    const t = this.target;
    const needle = firstLine(this.items[i]);
    const marker = MARKER[this.app];
    // identical prompts: the n-th from the end among equals is the n-th from the end on screen
    const nth = this.items.slice(i).filter((x) => firstLine(x) === needle).length;
    const scroll = this.pane()?.scroll;
    if (scroll) return this.jumpScrollback(t, needle, marker, nth, scroll);
    // fullscreen TUI (alternate screen) scrolls itself: page from the nearer end until the prompt is on screen.
    // Row 0 is a sticky header with the current turn's prompt, not the prompt itself.
    // ponytail: identical prompts are not told apart here; the first one met from that end wins
    const read = async () => (await hcOk(["read", t])).stdout;
    const onScreen = (s) => s.split("\n").slice(1).some((l) => isPrompt(l, marker, needle));
    if (onScreen(await read())) return; // already visible: send no keys
    const fromTop = i < this.items.length / 2;
    await hcOk(["keys", t, fromTop ? "ctrl+home" : "ctrl+end"]);
    await sleep(0.25);
    let prev = null;
    for (let n = 0; n < 800; n++) {
      let screen = await read();
      if (onScreen(screen)) return;
      if (screen === prev) { // unchanged after a page key: render lag or the end — wait and look again
        await sleep(0.3);
        screen = await read();
        if (screen === prev) return this.miss();
        continue;
      }
      prev = screen;
      await hcOk(["keys", t, fromTop ? "pagedown" : "pageup"]);
      await sleep(0.04);
    }
    this.miss();
  }

  // inline agent: history is in the terminal's scrollback. Find the row and scroll Herdr's view to it.
  jumpScrollback(t, needle, marker, nth, scroll) {
    const hits = [];
    for (let from = 0; from < scroll.total; from += 128) {
      const r = terminalRows(t, from, 128);
      if (!r) break;
      r.rows.forEach((row, k) => { if (isPrompt(row.cells.map((c) => c.text || " ").join(""), marker, needle)) hits.push(from + k); });
    }
    const row = hits[hits.length - nth]; // fewer copies on screen than in the log: the asked one is gone
    if (row === undefined) return this.miss();
    run("terminal.scroll", { terminal: t, lines: row - 1 - scroll.offset }); // prompt second from the top
  }

  miss() {
    notify({ title: "Prompt Nav", body: "Prompt not found: the agent no longer renders it (e.g. compacted away).", level: "warning" });
  }

  render(cx) {
    const t = theme();
    const items = this.items ?? [];
    // jump first, then close: closing the overlay cancels its unfinished calls
    const pick = (i, cx) => {
      if (this.jumping) return; // one jump at a time: two would page the same terminal both ways
      this.jumping = true;
      cx.spawn(async () => {
        try { await this.jump(i); }
        catch (e) { notify({ title: "Prompt Nav", body: `Jump failed: ${e.message ?? e}`, level: "error" }); }
        finally { this.close(); }
      });
    };
    // mod.open sizes a dialog to its content: give it a height
    return v_flex().id("root").track_focus(this.handle).w_full().h(460).p(14).gap(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        const n = items.length, k = e.key;
        const step = { up: -1, k: -1, down: 1, j: 1, pageup: -15, pagedown: 15, home: -n, end: n }[k];
        if (k === "escape" || k === "q") return this.close();
        if (k === "enter" && n) return pick(this.sel, cx);
        if (step === undefined || !n) return;
        this.sel = Math.min(Math.max(this.sel + step, 0), n - 1);
        this.scroll.scroll_to_item(this.sel);
        cx.stop_propagation();
        cx.notify();
      })
      .child(div().font_semibold().text_color(t.foreground)
        .child(`Prompts (${items.length}) · ↑↓ select · Enter jump · Esc close`))
      .child(v_flex().id("list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(this.items === null ? [div().text_color(t.dim).child("…")]
          : !items.length ? [div().text_color(t.dim).child(this.error ?? "No prompts yet.")]
          : items.map((it, i) => h_flex().id(`p-${i}`).w_full().gap(8).px(6).py(2).rounded(4)
              .when(i === this.sel, (el) => el.bg(t.selected))
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => pick(i, cx))
              .child(div().w(28).flex_none().text_color(t.dim).child(String(i + 1)))
              .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(norm(it))))));
  }
}

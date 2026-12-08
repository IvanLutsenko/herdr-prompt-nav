# Prompt Nav

A dialog over the focused Claude Code or Codex terminal that lists the prompts you sent in it, oldest first,
with the last one selected. Enter scrolls the terminal back to the picked prompt and closes the dialog.

![Prompt Nav](preview.png)

**What you see:** a centered dialog 460 px tall (Herdr picks the width), `theme().popover` background, 14 px padding, text 13 px.
Top line in semibold: `Prompts (N) · ↑↓ select · Enter jump · Esc close`. Below it a scrolling list: each row is the
prompt's number (dim, 28 px column) and its text on one line, truncated. The selected row has the `selected`
background, hovered rows the `hover` one. While loading the list shows `…`; an empty or failed load shows one dim line
saying why.

**How it behaves:** ↑/↓ or k/j move by one, PageUp/PageDown by 15, Home/End to the ends; Enter or a click jumps; Esc
or q closes. Slash commands show as typed (`/compact`); records the agent injects (task notifications, shell-mode
output, environment context) are left out. A prompt that can no longer be reached (compacted away) gives a warning
toast.

**Built from:**
- `mods/prompt-nav/`: `main.js` (view), `mod.json` and `prompt-nav.py` (stdlib-only parser, the same file as the herdr 0.9 plugin's).
- Opened with `mod.open {name: "prompt-nav"}`: a palette entry in `mod.json`. Target is `props().terminal`, else
  `focused().terminal`, read once in `init`.
- Agent: `panes()[].app` containing `claude` or `codex`. `hc get <t> --json` gives the foreground pid and cwd;
  `exec("python3", ["-c", <prompt-nav.py>, "--list", app, pid, cwd], {on: machine})` prints the prompts as JSON, run
  on the terminal's machine (`machine/t7` addresses).
- Claude Code: session id from `~/.claude/sessions/<pid>.json`, else the newest transcript in
  `~/.claude/projects/<cwd with non-alphanumerics as ->/`. Codex: the newest `codex-tui` rollout whose cwd matches.
- Jump, inline agent (`panes()[].scroll` set): scan `terminalRows` 128 at a time for the row starting with the
  agent's marker (`❯ ` Claude Code, `› ` Codex) and the prompt's first line, then
  `terminal.scroll {lines: row - 1 - scroll.offset}`.
- Jump, fullscreen agent (alternate screen, `scroll` null): `hc keys <t> ctrl+home|ctrl+end` from the nearer end,
  then `pagedown|pageup` one at a time, `hc read <t>` after each, until the row is on screen (row 0 is a sticky
  header and is skipped); an unchanged screen twice means the end.

**Watch out:**
- `mod.open` sizes a dialog to its content: the root needs a fixed height or the dialog is a thin strip; the width
  is Herdr's. Rows need `min_w(0)` on the text for `truncate` to cut it, else long prompts run off the edge.
- The inline (scrollback) jump has not been tried on a live inline agent yet; the fullscreen one has.
- `panes()[].scroll` is null for a terminal with no view (another space) as well as on the alternate screen.
- Close the dialog only after the jump: closing an overlay cancels its unfinished calls.
- Identical prompts: the inline path tells them apart by count from the end; the fullscreen path takes the first met.
- Codex panes in one directory are not told apart: the latest session wins.

**Done when:** with a fullscreen Claude Code terminal focused, the palette's Prompt list shows its prompts, last one
selected; Enter on the first brings the `❯ <first prompt>` row on screen within a few seconds; Esc closes without
sending keys; `herdr-app check mods/prompt-nav` passes.

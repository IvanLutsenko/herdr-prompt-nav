# Prompt Nav for herdr

A [herdr](https://herdr.dev) plugin and Herdr app mod that lists the prompts you sent in an agent pane and jumps to one on Enter.

Long agent sessions are mostly scrolling back to "what did I ask there". Prompt Nav reads the agent's own
session log, shows your prompts in a popup over the pane, and scrolls the pane to the one you pick.

Supported agents: **Claude Code** and **Codex**.

## Herdr app (v2)

The `mods/prompt-nav` folder is a [Herdr app](https://herdr.dev) mod. Ask the agent in your Herdr app to add
`github.com/IvanLutsenko/herdr-prompt-nav` (it follows [RECIPE.md](RECIPE.md)), or copy `mods/prompt-nav` into
`~/.config/herdr-app/mods/` and run `herdr-app check ~/.config/herdr-app/mods/prompt-nav`.

Open it from the command palette (**Prompt list**) with an agent terminal focused, or bind a key in
`~/.config/herdr-app/keys.json`:

```json
{ "global": { "cmd-shift-j": "mod.open:prompt-nav" } }
```

The mod runs programs: `hc` (to find the agent's process and read the screen) and `python3` with `prompt-nav.py`
(to read the agent's session log). For a terminal on another machine both run there, so that machine needs `python3`.
Claude Code's session is found by its process id in `~/.claude/sessions/`, no hooks needed.

## Install (herdr 0.9 TUI)

```sh
herdr plugin install IvanLutsenko/herdr-prompt-nav
```

Bind the action in `~/.config/herdr/config.toml`:

```toml
[[keys.command]]
key = "ctrl+p"
type = "plugin_action"
command = "ivanlutsenko.prompt-nav.open"
```

`ctrl+p` is taken from every pane while bound. In Claude Code and shells it duplicates the Up arrow; pick another key if you rely on it.

Requires `python3` on `PATH` (stdlib only), macOS or Linux. The parser lives in `mods/prompt-nav/prompt-nav.py`;
the root `prompt-nav.py` is a link to it.

## Use

Focus an agent pane and press the key. `↑`/`↓` (or `j`/`k`), `PgUp`/`PgDn`, `Home`/`End` to move, `Enter` to jump, `Esc` to close.

The popup opens on the last prompt and lists the first line of each prompt, oldest first:

```text
 Prompts (8) · ↑↓ select · Enter jump · Esc close
  1 Add a --dry-run flag to the deploy script
  2 Why does test_upload fail on CI but pass locally?
  3 /compact
  4 Rewrite the retry loop with exponential backoff and a max of 5 attem
  5 Now add a test for the timeout path
  6 Run the full suite and fix whatever breaks
  7 Update the README with the new flag
  8 Commit it
```

Pick 4 and press `Enter`: the pane scrolls back until the `❯ Rewrite the retry loop…` row is on screen, and the popup
closes. Slash commands show up as typed (`/compact`); task notifications, shell-mode output and other records the
agent injects are left out.

To keep `ctrl+p` for the shell, bind a key nothing else uses:

```toml
[[keys.command]]
key = "ctrl+shift+p"
type = "plugin_action"
command = "ivanlutsenko.prompt-nav.open"
```

## How the jump works

Both the plugin and the mod jump the same way.

- **Fullscreen TUI** (Claude Code with `"tui": "fullscreen"`, Codex): the agent owns its scrollback, so the plugin sends
  `Ctrl+Home`/`Ctrl+End` and then `PageDown`/`PageUp` from the nearer end, reading the screen after each page until the
  prompt row (`❯ ` for Claude Code, `› ` for Codex) is visible. A long session takes a few seconds; do not type into
  the pane meanwhile.
- **Inline rendering** (Claude Code with `"tui": "default"`): history is in herdr's scrollback, so the plugin finds the
  row and scrolls herdr straight to it (`pane.scroll` in the plugin, `terminal.scroll` in the mod), prompt second from the top.

## Limits

- Identical prompts are not told apart: the first match met from the scrolling end wins.
- Codex: herdr reports no session id, so the newest interactive Codex session started in the pane's directory is used.
  Two Codex panes in one directory show the latest session's prompts.
- Records the agents inject as user messages (task notifications, environment context, shell-mode output) are filtered by their known tags.
- Prompts the agent no longer renders (e.g. before `/compact`) are listed but cannot be reached; the jump stops at the
  edge of the history.
- Herdr app mod: the inline (scrollback) jump has not been tried live yet; the fullscreen jump has.
- herdr's right-click pane menu cannot list plugin actions, so the entry point is a keybinding
  ([discussion #1722](https://github.com/herdrdev/herdr/discussions/1722)).

## Test

```sh
python3 test_prompt_nav.py
```

# Obsidian

brainmeter works with Obsidian vaults as they are, and comes with an Obsidian plugin that asks your notes from the sidebar.

## Vaults as note folders

Add your vault folder (or a subfolder of it) in *Settings*. brainmeter only reads it. When a folder lies in a vault (it or a parent folder has `.obsidian/`), *Settings* shows the vault name and every source in an answer links to `obsidian://open`, so a click opens the note in Obsidian.

![Sources of an answer, each with a link to Obsidian](assets/chat-obsidian.png)

The compact format understands Obsidian syntax and keeps only what carries meaning:

| In the note | Sent to the model |
|---|---|
| `[[Compost#Ratios\|the ratios]]` | `the ratios` |
| `[[Compost#Layers]]` | `Compost › Layers` |
| `![[photo.png]]` | nothing |
| `![[Soil basics]]` | `Soil basics` |
| `> [!tip]- Morning` | `> Tip: Morning` |
| `==important==` | `important` |
| `%% private remark %%` | nothing |
| `Some text ^block-id` | `Some text` |

Summaries, which pick the notes for a question, also list a note's `aliases` and fall back to inline `#tags` when the frontmatter has none.

## The plugin

The plugin is a chat in Obsidian's right sidebar. It needs a running brainmeter server: the [desktop app](desktop.md) or `bun run start`.

### Install

1. Download `brainmeter-obsidian-<version>.zip` from the [releases page](https://github.com/Vicatim/brainmeter/releases/latest), or build it with `bun run obsidian` (output in `packages/obsidian/dist/`).
2. Put `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/brainmeter/`.
3. In Obsidian: *Settings → Community plugins*, enable **brainmeter**.
4. Run the command **brainmeter: Add this vault to brainmeter** once. The server indexes the vault and keeps it up to date.

### Use

- Click the gauge icon in the ribbon or run **brainmeter: Open chat**.
- Each answer shows its sources; a click opens the note (with Cmd/Ctrl in a new tab).
- Below each answer: input and output tokens, the saving of the compact format, and the saving against the whole collection.
- Select text in a note and run **brainmeter: Ask about the selection**.

### Settings

| Setting | Default |
|---|---|
| Server URL | `http://127.0.0.1:8787`, where both the desktop app and `bun run start` listen. If 8787 is taken, the desktop app picks another port (see its server log). |
| Format | the server's setting; or always compact, or always raw |
| Model | the server's default; or any model the server offers |

The server accepts cross-origin requests only from the Obsidian app (`app://obsidian.md`). The plugin works on desktop only.

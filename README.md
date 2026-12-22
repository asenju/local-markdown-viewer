# Local Markdown Viewer

[![Tests](https://github.com/asenju/local-markdown-viewer/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/asenju/local-markdown-viewer/actions/workflows/tests.yml)

Open a Markdown file in Chrome to read it as a formatted page. Keep the file open in your editor, save a change, and the preview updates while you read. You can jump between headings, search the text, or switch back to the Markdown source.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/preview.png">
  <img src="docs/demo.gif" alt="Local Markdown Viewer switches between the Markdown source and a formatted observing plan, then opens a field tip.">
</picture>

## Install in Chrome

1. [Download Local Markdown Viewer for Chrome](https://github.com/asenju/local-markdown-viewer/releases/latest/download/local-markdown-viewer.zip) and extract the ZIP, or clone this repository. There’s no build step.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder containing `manifest.json`.
4. On the Local Markdown Viewer card, open **Details** and enable **Allow access to file URLs**.
5. Drag a local `.md` file into a Chrome tab. To try it with this guide, open `README.md` from the folder you selected.

The viewer recognizes `.md`, `.markdown`, `.mdown`, and `.mkd` files opened with a `file://` URL. If you see plain text, check the file access setting and reload the tab.

## Read and navigate

| Control | What it does |
| --- | --- |
| **Contents** | Jump to a section and follow the current heading as you scroll. |
| **Find** or `/` | Search the current view. Use Enter and Shift+Enter to move between matches. |
| **Markdown** and **Rendered** | Switch between the source and the formatted page. Edit the file in your usual text editor. |
| **Reader** | Choose a theme, text size, and page width. Turn on **Focus mode** to hide the contents sidebar and file details. |
| **Copy** | Copy the entire Markdown source. Each code block also has its own copy button. |

Press Alt+Down or Alt+Up to move between headings. On a Mac, use Option in place of Alt. The link button beside a heading copies a link to that section. Chrome’s print view leaves out the viewer controls.

**Auto-refresh** is on by default. The viewer checks the open file every second while the tab is visible and tries to keep your place when the text changes. Checks pause in a hidden tab. If a file disappears after the first successful check, the viewer keeps the last copy on screen and retries every five seconds. If the first check fails, reload the tab once the file is available. You can turn off auto-refresh in **Reader**.

## Markdown features

The viewer renders nested lists, tables, reference links, footnotes, and fenced code blocks with line numbers and syntax highlighting. It displays simple YAML frontmatter as a properties panel and uses Chrome’s MathML support for LaTeX-style expressions such as `\(x^2 + y^2\)`.

For an expandable callout, start a blockquote with `[!note]+`. Replace `+` with `-` to start with the body collapsed.

```markdown
> [!note]- Packing list
> Bring a map and a spare battery.
```

A few HTML tags that READMEs often use also work: `<img>`, `<picture>`, `<br>`, `<details>`, `<summary>`, `<kbd>`, `<sub>`, and `<sup>`. Comments are hidden. `<p>` and `<div>` wrappers are dropped, along with their alignment. Any other tag appears as text.

## Privacy and permissions

- **File access.** Chrome grants the extension access to local file URLs. The viewer checks the file extension before rendering. For auto-refresh, the background worker checks that the requested Markdown file matches the open tab.
- **Images and links.** The viewer renders Markdown locally. Relative image paths resolve from the document’s folder. If a document embeds a remote image, Chrome may contact the image host automatically. Following a web link opens the destination.
- **Storage and clipboard.** Reader preferences stay on your device. The viewer uses clipboard access when you copy text or a heading link.
- **Local paths.** A heading link includes the full file path. The path also appears in the header of a document without a top-level heading and when you hover over the filename. Check for usernames and folder names before sharing links or screenshots.
- **Collapsed text.** A collapsed callout, including `[!private]-`, or a closed `<details>` section still appears in the source and in a full copy. Navigating to a search match can open it.

## Development

With Node.js installed, run the tests from the repository root. No package installation is required.

```sh
node --test tests/*.test.js
```

After changing the extension, click **Reload** on its card at `chrome://extensions` and refresh the open Markdown tab.

## License

The code uses the [MIT License](LICENSE). The bundled markdown-it parser and the packages inside it use the [MIT and BSD licenses](vendor/markdown-it.LICENSE.txt). The bundled Inter and Playfair Display fonts use the [SIL Open Font License](fonts/OFL.txt).

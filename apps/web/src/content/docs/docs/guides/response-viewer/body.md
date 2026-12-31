---
title: "Reading the response body"
description: "Read JSON, HTML, XML and text responses with highlighting, folding and line numbers."
---

The **Body** tab shows the response formatted for its type, so JSON, XML and HTML are readable without copying them anywhere else. You can override the format, fold blocks you do not need, and choose how long lines wrap.

## Body view

The body view auto-detects how to render the payload:

![JSON response with status, timing, test count, and line numbers](../../../../../assets/screenshots/response-viewer-json.png)

- **JSON** — syntax-highlighted, two-space indent, line numbers in the gutter. Objects and arrays can be folded.
- **HTML** / **XML** — indented and syntax-highlighted with line numbers. Elements can be folded.
- **Plain text or no `Content-Type`** — if the body is valid JSON, or looks like XML or HTML, Kurlo formats it that way. Anything else is shown verbatim.
- **Binary or `application/octet-stream`** — Kurlo shows the detected type and size. Click **Preview** for a supported format or **Save to file** to keep the body.
- **Server-Sent Events (`text/event-stream`)** — Kurlo switches automatically to the SSE panel with streamed event rows.
- **WebSocket / Socket.IO / gRPC** — realtime and RPC requests use dedicated response surfaces for frames, events, metadata, status, and logs.

## Choosing a format

The format menu next to the response actions shows **Auto** and the format Kurlo detected, for example **Auto · JSON**. Choose **JSON**, **XML**, **HTML** or **Text** to override it for the current request, for example when an API returns JSON as `text/plain` or you want to see the unformatted body. Kurlo keeps the choice for that request until you close its tab or choose **Auto** again.

If the body is not valid in the chosen format, Kurlo shows it as text with a note above it. When a body is shown as JSON, you can [filter it with JSONPath](/docs/guides/response-viewer/search-and-filter/#filtering-a-json-response), and **Save to file** suggests the matching extension.

## Folding

Hover over the body to see an arrow next to the line number of each JSON object or array and each XML or HTML element that spans several lines. Click it to fold the block into one line, such as `"customer": {⋯},`. Click the arrow or the `⋯` marker to unfold it.

A folded JSON array also shows how many items it holds, such as `"items": [⋯ 24 items],`. Only the array's own items count, not the ones nested inside them. If the array is not formatted with one item per line, Kurlo shows `⋯` without a count.

**Fold all** in the response's **•••** menu folds every block below the top level, so you can open the structure one level at a time. When anything is folded, the menu shows **Unfold all** instead. Line numbers keep their original values, so you can see how many lines a folded block hides.

From the keyboard, click the response and press `Alt ←` to fold all or `Alt →` to unfold all. Outside the response, the same keys collapse and expand the sidebar. The [command palette](/docs/guides/workspaces/command-palette/) has **Fold all in response** and **Unfold all in response**. You can change the keys in *Settings → Shortcuts*, under **Collapse all** and **Expand all**.

Search also looks inside folded blocks and unfolds the block that holds the current match when you move to it. You can fold that block again while the query is still in the search bar.

## Scrolling with the middle button

Press the middle mouse button over a long body and move the pointer up or down: the body scrolls faster the further the pointer gets from where you pressed. Release the button to stop, or click it once without moving to keep scrolling hands-free until the next click, `Esc` or a turn of the wheel. Sideways movement scrolls a body with unwrapped long lines.

## Wrapping long lines

Long lines wrap to the width of the panel by default. Turn off **Wrap lines** in the response's **•••** menu to keep each line on one row and scroll sideways instead, which helps with long tokens or minified fields. Kurlo remembers the choice.

## Use a field from the response

Right-click a field in a JSON response to an HTTP or GraphQL request:

- **Extract to variable…** asks for a name and adds a [Post Response variable](/docs/guides/environments/request-variables/) such as `res.body.data.id`. If the name is already in the table, its expression is replaced. The variable gets its value on the next send.
- **Add assertion** adds an [assertion](/docs/guides/scripting/assertions/) that the field equals its current value. For an array it checks the length. For an object, a number with more than 15 digits or text that contains `{{`, it checks that the field exists.
- **Copy value** copies the field, or the whole object or array.
- **Save image…** appears when the field holds an image. The suggested file name is the name of the field.

With a JSONPath filter on, the first two actions are available when the filter names a single value, such as `$.data.items[0]`.

## Decode tokens and dates

Hover a value in the body, the **Headers** tab or the **Cookies** tab to decode it:

- **JWT**, also inside `Bearer …` or a cookie: the claims, and whether the token is still valid, such as `Expired 2h ago` or `Valid for 45m`. The signature is not verified.
- **Unix time** in seconds or milliseconds: the date in UTC and in your time zone.
- **Base64** that holds readable text, also after `Basic`: the decoded text.

Values are decoded on your computer. This also works in **History** and in captured traffic.

### Preview images

Hover a field that holds a PNG, JPEG, WebP, GIF or SVG image in Base64, or a `data:image/…` value, to see the picture with its size in pixels and bytes. **Save image…** in the card writes it to a file. Kurlo recognizes the format by the content, so the field needs no type or prefix.

![Card over a response field with a picture decoded from Base64, its size and the Save image button](../../../../../assets/screenshots/response-image-preview.png)

## Limits and details

- **Format menu.** It is not shown for binary bodies or for responses larger than 4 MB, which are [paged](/docs/guides/response-viewer/large-responses/) as text.
- **Folding.** Plain-text responses cannot be folded. Folds reset when a new response arrives or you change the format.
- **Wrapping.** Very large responses that Kurlo renders on demand always keep lines on one row.

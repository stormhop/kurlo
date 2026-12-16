---
title: "Search and filter a response"
description: "Search a response body, and filter a JSON response down to what a JSONPath expression selects."
---

Find text in a response body, or cut a large JSON response down to the values you care about with a JSONPath filter.

## Searching the body

Click the magnifying glass at the right end of the status row, or press `Cmd/Ctrl F` while the response has focus, to open the inline search bar. Pressing it again with the bar open selects the query. Outside the response the same shortcut searches the sidebar. As you type, matches highlight in place and the counter shows `current/total`:

- `↓` / `↑` — jump to next / previous match
- `Enter` / `Shift+Enter` — same as next / previous
- `F3` / `Shift+F3`, or `Cmd/Ctrl G` / `Cmd/Ctrl Shift G` — same as next / previous, from the search bar or from the body. With the bar closed, `F3` in the body opens it
- `Esc` — close the search bar without clearing the response

Search ignores letter case by default. The three buttons in the search bar narrow it down, as in VS Code:

- **Aa** (`Alt+C`) — match case
- **ab** (`Alt+W`) — match whole words only, Cyrillic and other alphabets included
- **.\*** (`Alt+R`) — read the query as a JavaScript regular expression, such as `"id": \d{3,}`. An invalid expression outlines the bar in red and finds nothing.

![Response body search highlighting one match](../../../../../assets/screenshots/response-viewer-search.png)

## Filtering a JSON response

For a JSON response, the funnel button next to search opens a filter bar above the body. Type a [JSONPath](https://www.rfc-editor.org/rfc/rfc9535) expression and the body shows only what it selects; the counter on the right shows how many values matched.

| Filter | Shows |
|---|---|
| `$.data.user.email` | One value |
| `$.items[*].id` or `.items[].id` | The `id` of every item |
| `$.items[0]`, `$.items[-1]`, `$.items[1:3]` | By position, from the end, or a range |
| `$..price` | Every `price`, at any depth |
| `$.items[?(@.status == 'paid' && @.total > 20)]` | Items that match a condition |

- A path that can only pick one value, such as `$.meta.page`, shows that value. Any other path shows an array of the matches.
- A path that starts with a dot is read jq-style: `.items[].id` is the same as `$.items[*].id`. Pipes and jq functions are not supported.
- Conditions compare with `==`, `!=`, `<`, `<=`, `>`, `>=` and combine with `&&`, `||` and `!`. `?(@.isbn)` keeps items that have the field.
- If the expression has a mistake, the body stays unfiltered and the bar says what is wrong and where.
- Search, **Copy** and paging work on the filtered result. `Esc` or the **×** closes the filter and shows the whole body again.

![JSON response filtered to the ids of paid orders](../../../../../assets/screenshots/response-viewer-filter.png)

## Limits and details

- **Search in paged responses** covers the visible page. Switch pages to search the rest.
- A regular expression matches within one line at a time, so `^` and `$` mean the start and end of a line, and a match never spans a line break.
- The filter applies once you pause typing, or at once when you press `Enter`, so a large body is not filtered again on every keystroke. **Copy** always uses what is in the bar.
- Numbers larger than JavaScript can hold exactly, such as long numeric IDs, can lose their last digits in the filtered view. The unfiltered body shows them as received.

## See also

- [Reading the response body](/docs/guides/response-viewer/body/)
- [Assertions](/docs/guides/scripting/assertions/)
- [Large responses](/docs/guides/response-viewer/large-responses/)

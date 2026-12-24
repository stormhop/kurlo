---
title: "Search and bulk editing"
description: "Filter the sidebar by name, URL or method, and find and replace across a collection."
---

Narrow the sidebar to the requests you are looking for, or change a value across a whole collection at once, such as a renamed header or a moved host.

## Search

The filter at the top of the sidebar narrows requests by name, URL, and method as you type. When the workspace has [specs](/docs/guides/openapi-sync/api-specs/), it finds them too, by name, path, version or source. Matches in names are highlighted, and a group without matches is hidden:

- Plain text matches request names and URLs
- Prefixing with `m:` filters by method (`m:POST users`)
- Filter is workspace-scoped — searching doesn't leak between workspaces

## Find and replace

**Find and replace…** in the menu of a collection or a folder searches every request inside it; the command palette offers it for the collection of the open request. It looks in the URL, query params, path variables, headers, form fields, the body (the query and variables of a GraphQL request), scripts, docs, and the auth fields that hold no secret, such as a token URL or a client ID.

![Find and replace dialog replacing a staging host with a variable in three requests](../../../../../assets/screenshots/find-replace.png)

- **Aa** matches case, **ab** matches whole words, and **.\*** takes a regular expression, whose groups the replacement can use as `$1` or `$<name>`.
- Each match shows the request, the field and the line, with the replacement previewed in place. **Replace** changes one match, **Replace in request** one request, and **Replace all** every match.
- **Undo** puts back what the last replace changed, unless a request was edited again since.

Secret values are never searched or rewritten: secret rows, tokens, passwords, client secrets and private keys stay as they are. With autosave off, a request with unsaved edits is skipped until you save it, so the replace cannot overwrite your edits.

## Bulk edit key-value tables

**Params**, **Headers**, and the form body tabs each have a **Bulk edit** toggle that switches the table to plain `key:value` lines, with `//` in front of a line to disable it:

```text
Content-Type:application/json
Authorization:Bearer {{token}}
//X-Debug:1
```

Use it to paste a block of headers from elsewhere or reorder a dozen rows at once. Switching back rebuilds the table without losing row descriptions or attached files; untouched lines keep their exact rows even when a key contains a colon or a value spans multiple lines.

## See also

- [Command palette](/docs/guides/workspaces/command-palette/)
- [Manage saved requests](/docs/guides/workspaces/requests/)
- [Variable scopes](/docs/guides/environments/scopes/)

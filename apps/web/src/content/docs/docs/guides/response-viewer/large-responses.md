---
title: "Large responses"
description: "Page through responses over 4 MB and keep the editor responsive."
---

Kurlo stays responsive with responses of tens or hundreds of megabytes by showing them in pages and stopping at a size cap.

## Paging through large responses

Bodies whose reported response size is over **4 MB** are rendered in ~512 KiB pages so the editor stays responsive. The page bar appears above the body when paging is active:

> Large response preview · Page 2 / 6 · `←` `2/6` `→`

Page navigation buttons (or the keyboard shortcuts mapped to "next/prev response page" in Settings) move you through the chunks. The full response stays in backend memory and only the active page is sent to the window; **Save** and **Copy** still use the full body.

![Large JSON response rendered with virtualization](../../../../../assets/screenshots/response-viewer-large-body.png)

## Truncation

If the server returns more than **100 MB**, Kurlo stops reading after the first 100 MB and marks the response with a banner such as *"response truncated — showing 100 MB of 450 MB"*. The status code and headers are unaffected.

**Save to file** and **Send and download** write the body Kurlo kept, so they do not recover bytes beyond this 100 MB cap.

## See also

- [Search and filter a response](/docs/guides/response-viewer/search-and-filter/)
- [Binary responses and previews](/docs/guides/response-viewer/preview/)
- [Performance](/docs/troubleshooting/performance/)

---
title: "Reset request settings"
description: "Reset a request's settings to the defaults, and where request settings are saved."
---

When a request's settings have drifted and you are not sure which ones you changed, reset them and let the collection's defaults apply again.

## Reset to defaults

Click **Reset** at the top of the request Settings tab to restore Kurlo's built-in request values and clear collection override markers. Collection defaults can then apply again when the request is sent.

## Where these settings live in your data

Per-request settings are saved alongside the request. Local profile state is stored in encrypted `requests.json`; folder/Git workspaces store shareable settings in YAML. Settings are exported where the target format can represent them and preserved by Kurlo/OpenCollection round-trips.

## See also

- [Precedence](/docs/guides/collection-defaults/precedence/)
- [HTTP transport](/docs/guides/request-settings/http-transport/)
- [Request fields](/docs/reference/kurlo-yaml-format/request-fields/)

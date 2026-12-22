---
title: Glossary
description: Short definitions of the terms used across the Kurlo docs, from workspace and collection to scope, example and secret provider.
---

The terms the docs use, in alphabetical order, each with a link to where it is explained in full.

## API spec

An OpenAPI, Swagger, `.proto` or AsyncAPI spec listed in the workspace, read only, from a Git repository, a URL or a file. Kurlo shows it as an API reference and can keep a collection in step with the version you pin. See [API specs and reference](/docs/guides/openapi-sync/api-specs/).

## Assertion

A check on a response that needs no code, such as `status equals 200` or `body.items is of type array`. Assertions sit next to test scripts and count the same way in the runner, the CLI and CI. See [Assertions](/docs/guides/scripting/assertions/).

## Collection

A group of requests for one API or service, such as `Stripe` or `Internal billing`, with the [defaults](#collection-defaults) they share. A workspace holds any number of collections. See [Manage collections](/docs/guides/workspaces/collections/).

## Collection defaults

Headers, variables, auth, scripts and settings set once on a collection or a folder and applied to every request in it. A request can override them. See [Collection defaults](/docs/guides/collection-defaults/).

## Collection Runner

The part of the app that sends every selected request of a collection or folder and reports which passed. `kurlo run` does the same from the terminal. See [Collection Runner](/docs/guides/collection-runner/).

## Collection variable

A variable saved with a collection, available to all its requests. An environment value with the same name wins over it. See [Variable scopes](/docs/guides/environments/scopes/).

## Dynamic variable

A variable whose name starts with `$`, such as `{{$guid}}` or `{{$timestamp}}`, generated fresh on every send. See [Dynamic variables](/docs/guides/environments/dynamic-variables/).

## Environment

A named set of variables, such as `Local`, `Staging` or `Production`. Switching the environment sends the same requests to another server with other credentials. An environment can [inherit](/docs/guides/environments/manage/#inheriting-from-another-environment) from another one. See [Manage and switch environments](/docs/guides/environments/manage/).

## Example

A saved response, kept with the request that produced it: a known-good answer, an error case, or a reply you cannot reproduce. Examples document the API, serve as a [diff](/docs/guides/response-viewer/diff/) baseline and answer requests on the [mock server](#mock-server). See [Response examples](/docs/guides/examples/).

## Folder

An optional group of requests inside a collection, up to four levels deep. A folder can have its own defaults. See [Folders and defaults](/docs/guides/workspaces/folders/).

## Folder workspace

A workspace stored as YAML files in a folder you choose, instead of in Kurlo's own storage. It is what `kurlo run` and `kurlo mcp` read, and what a [Git workspace](#git-workspace) is made of. See [Open or clone a workspace](/docs/guides/git-workspaces/open/).

## Git workspace

A folder workspace tracked by Git. Kurlo pulls, commits, pushes and resolves conflicts from inside the app, and keeps secrets out of the files. See [Git-backed workspaces](/docs/guides/git-workspaces/).

## Globals

Variables that apply to every request in every workspace, such as a personal API key. They are the lowest-priority scope and are not shared through Git. See [Global variables](/docs/guides/environments/global/).

## History

The record of every request you sent, with its response, kept encrypted on your computer for 14 days or 1,000 entries. See [Request history](/docs/guides/history/).

## Inherit auth

The auth setting that makes a request use the auth of its nearest folder or its collection. See [Inheriting auth](/docs/guides/authentication/inheritance/).

## Kurlo agent

The assistant built into Kurlo. It reads, runs and edits requests in a chat, within the [approvals](/docs/guides/agent/approvals/) you set. See [Agent mode](/docs/guides/agent/).

## Load test

A flow of requests that many virtual users run at once, with a load profile and pass thresholds, run by Grafana k6. See [Load testing with k6](/docs/guides/load-testing/).

## MCP server (kurlo mcp)

The command that lets an external AI assistant, such as Claude Code or Cursor, list, run and edit your requests over the Model Context Protocol. Not to be confused with an [MCP request](/docs/guides/request-types/mcp/), which calls someone else's MCP server. See [MCP server](/docs/guides/mcp-server/).

## Mock server

A local server that answers requests with a collection's [examples](#example), so a client can work while the real API is unavailable. See [Mock server](/docs/guides/mock-server/).

## Pinned environment

An environment attached to a collection, so the switcher lists it first while you work in that collection. See [Pin an environment](/docs/guides/environments/pin/).

## Post-response script

Postman's name for a [test script](#test-script).

## Pre-request script

JavaScript that runs before a request is sent, for example to sign it or compute a header. See [Pre-request scripts](/docs/guides/scripting/pre-request/).

## Profile

Everything Kurlo stores on this computer: workspaces kept in its own storage, history, cookies, chats and secrets, encrypted in `requests.json`. See [Backup & recovery](/docs/guides/backup-recovery/).

## Request variable

A variable that belongs to one request, set in its **Vars** tab. It wins over environment, collection and global values. See [Request variables](/docs/guides/environments/request-variables/).

## Scope

Where a variable's value comes from: globals, collection, environment, request or data row. When a name is set in several scopes, the most specific one wins. See [Variable scopes](/docs/guides/environments/scopes/).

## Secret

A value Kurlo masks on screen and keeps out of exports and Git, such as a token or a password. In shared files it becomes a `{{kurloSecret:...}}` placeholder. See [Secret variables](/docs/guides/environments/secrets/).

## Secret provider

A secret manager, such as Vault, 1Password or AWS Secrets Manager, that a variable reads its value from at send time. See [Secret managers](/docs/guides/environments/secret-managers/).

## Test script

JavaScript that runs after the response arrives, to check it with `pm.test` and save values for later requests. See [Test scripts](/docs/guides/scripting/tests/).

## Variable

A named value used as `{{name}}` in URLs, headers, bodies and auth fields, filled in just before a request is sent. See [Environments & variables](/docs/guides/environments/).

## Workspace

The top level of organization: a set of collections, environments and a cookie jar, kept apart from other workspaces. Use separate workspaces for unrelated work. See [Manage workspaces](/docs/guides/workspaces/workspaces/).

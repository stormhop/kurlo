---
title: "Share a workspace through Git"
description: "Move your collections into a Git repository, keep secrets on your own computer, and review API changes in pull requests."
---

Sending exports back and forth goes stale the day after. In this tutorial you put your workspace in a Git repository, so the team gets one source of truth, every change shows up as a readable diff, and secrets stay on each person's computer. It takes about fifteen minutes.

You will need [Git installed](/docs/guides/git-workspaces/setup/#requirements) and an empty repository on GitHub, GitLab or Bitbucket.

## 1. Move the workspace into a folder

1. Click **Local storage** in the status bar.
2. Choose **New folder workspace…** and name the folder, for example `shop-api`.
3. Select **Copy current workspaces** to bring along what you already have, click **Create** and pick where the folder goes.
4. Choose **Init Git here**.

Kurlo writes your collections, requests and environments as YAML files, one file per request, named after it. See the [directory layout](/docs/reference/kurlo-yaml-format/layout/).

## 2. Check that secrets stay out

Open the environments and collections you are about to share, and mark every token, password and key as **secret**. In the files, a secret value becomes a placeholder:

```yaml
- key: token
  value: "{{kurloSecret:environment:…}}"
```

The real value stays in Kurlo's encrypted profile on your computer. Auth fields such as a bearer token or an OAuth client secret are treated as secrets on their own. See [Secrets and Git behavior](/docs/reference/kurlo-yaml-format/secrets/).

## 3. Commit and push

1. Click the branch at the left of the status bar to open the Git screen.
2. Under **Connect this repository to a remote**, add the repository's URL and check it.
3. Review the changed files and their diffs. This is a good moment to search them for anything that looks like a credential.
4. Stage all Kurlo files, write a commit message, commit and **Push**.

![Git workspace tab with branch status, changed YAML files, and diff preview](../../../../../assets/screenshots/git-workspace.png)

## 4. Bring in a teammate

Your teammate opens Kurlo and:

1. Clicks **Local storage** in the status bar.
2. Chooses **Clone from URL** and pastes the repository's URL.

Kurlo then lists the secrets this computer does not have yet, grouped by the request, collection or environment that uses them. Your teammate fills in the ones they need now and chooses **Later** for the rest.

## 5. Work on a change

The everyday loop is the same as for code:

1. **Pull** to get your teammates' changes.
2. Create a branch for the change, such as `add-refunds`.
3. Edit requests, environments and collection defaults in Kurlo. The status bar counts the changed files.
4. Review the diffs on the Git screen, commit and **Push**.
5. Click **Create PR**. Kurlo opens the page that starts a pull request on GitHub, or a merge request on GitLab and Bitbucket.

Reviewers read the request YAML in the pull request like any other file. Kurlo also picks up files changed outside it, such as in an editor or by a `git pull` in the terminal; see [Changes made outside Kurlo](/docs/guides/git-workspaces/external-changes/).

## When two people change the same request

Kurlo stops normal editing until the conflict is resolved, and the conflict resolver lets you pick a side or edit the merged result for each change. See [Conflicts and diagnostics](/docs/guides/git-workspaces/conflicts/).

## Next steps

- [Write team notes for the agent](/docs/guides/agent/team-notes/) in `kurlo-agent.md`, shared through the same repository.
- [Run the collection in CI](/docs/getting-started/tutorials/test-in-ci/) on every push.
- [Link variables to a secret manager](/docs/guides/environments/secret-managers/) so nobody has to type the shared credentials.

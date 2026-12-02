import argparse
import os
from pathlib import PurePosixPath
import subprocess


DOCS_ROOT = "apps/web/src/content/docs"


def is_docs_path(path):
    return path in {"README.md", "CONTRIBUTING.md"} or (
        path.startswith(f"{DOCS_ROOT}/") and PurePosixPath(path).suffix == ".md"
    )


def commit_exists(revision):
    return subprocess.run(
        ["git", "cat-file", "-e", f"{revision}^{{commit}}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    ).returncode == 0


def changed_paths(base, head):
    if not base.strip("0") or not head.strip("0") or not commit_exists(head):
        return None
    if not commit_exists(base):
        fetched = subprocess.run(
            ["git", "fetch", "--depth=1", "--no-tags", "origin", base],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        if fetched.returncode != 0 or not commit_exists(base):
            return None
    result = subprocess.run(
        ["git", "diff", "--no-renames", "--name-only", "-z", base, head, "--"],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    if result.returncode != 0:
        return None
    return [os.fsdecode(item) for item in result.stdout.split(b"\0") if item]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    paths = changed_paths(args.base, args.head)
    docs_only = bool(paths) and all(is_docs_path(path) for path in paths)
    with open(args.output, "a", encoding="utf-8") as output:
        output.write(f"docs-only={'true' if docs_only else 'false'}\n")
    if paths is None:
        print("::warning::Could not determine all changed files. Running full CI.")
    elif not paths:
        print("::notice::No changed files were found. Running full CI.")
    elif docs_only:
        print("::notice::Only documentation changed. Running web checks.")
    else:
        print("::notice::Product or executable files changed. Running full CI.")


if __name__ == "__main__":
    main()

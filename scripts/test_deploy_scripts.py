from functools import partial
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import platform
import subprocess
import tempfile
import threading
import unittest

SCRIPTS = Path(__file__).resolve().parent


class DeploySiteTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.site = self.root / "site"
        self.releases = self.site / "releases"
        self.releases.mkdir(parents=True)
        self.dist = self.root / "dist"
        self.dist.mkdir()
        (self.dist / "index.html").write_text("new")
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.tool("ssh", 'shift\nexec "$@"\n')
        self.tool("rsync", 'source="${@: -2:1}"\ntarget="${@: -1}"\ncp -R "$source." "${target#*:}"\n')
        if platform.system() == "Darwin":
            self.tool("mv", 'exec /bin/mv -fh "$2" "$3"\n')

    def tool(self, name, body):
        path = self.bin / name
        path.write_text("#!/usr/bin/env bash\nset -euo pipefail\n" + body)
        path.chmod(0o755)

    def release(self, name):
        path = self.releases / name
        path.mkdir()
        (path / "index.html").write_text(name)
        return path

    def activate(self, path):
        (self.site / "current").symlink_to(path)

    def current(self):
        return Path(os.readlink(self.site / "current"))

    def run_script(self, *args, code=0):
        output = self.root / "output"
        output.write_text("")
        result = subprocess.run(
            [str(SCRIPTS / "deploy-site.sh"), *map(str, args)],
            env={**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}", "SITE_ROOT": str(self.site), "DEPLOY_HOST": "host", "GITHUB_OUTPUT": str(output)},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            universal_newlines=True,
            check=False,
        )
        self.assertEqual(result.returncode, code, result.stdout)
        return dict(line.split("=", 1) for line in output.read_text().splitlines())

    def test_failed_version_is_replaced_by_the_previous_one(self):
        old = self.release("20260101000000")
        self.activate(old)
        output = self.run_script("publish", self.dist)
        self.assertEqual(output["previous"], str(old))
        self.assertEqual(str(self.current()), output["release-dir"])
        self.assertEqual((self.site / "current/index.html").read_text(), "new")
        self.run_script("rollback", output["previous"], output["release-dir"])
        self.assertEqual(self.current(), old)
        self.assertFalse(Path(output["release-dir"]).exists())

    def test_first_version_has_nothing_to_return_to(self):
        output = self.run_script("publish", self.dist)
        self.assertEqual(output["previous"], "")
        self.run_script("rollback", "", output["release-dir"], code=1)
        self.assertEqual(str(self.current()), output["release-dir"])

    def test_build_without_a_home_page_stays_offline(self):
        old = self.release("20260101000000")
        self.activate(old)
        (self.dist / "index.html").unlink()
        self.run_script("publish", self.dist, code=1)
        self.assertEqual(self.current(), old)

    def test_cleanup_keeps_the_live_version_and_four_newest(self):
        names = [f"2026010{day}000000" for day in range(1, 9)]
        for name in names:
            self.release(name)
        self.activate(self.releases / names[0])
        self.run_script("finish")
        self.assertEqual(sorted(path.name for path in self.releases.iterdir()), [names[0], *names[-4:]])


class Site(BaseHTTPRequestHandler):
    def __init__(self, pages, headers, *args):
        self.pages = pages
        self.extra = headers
        super().__init__(*args)

    def do_GET(self):
        body = self.pages.get(self.path)
        self.send_response(404 if body is None else 200)
        for name, value in self.extra.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write((body or "").encode())

    def log_message(self, *args):
        pass


class LiveSiteTests(unittest.TestCase):
    def setUp(self):
        self.pages = {
            "/deploy.json": json.dumps({"commit": "abc", "version": "1.2.3"}),
            "/": '<link rel="stylesheet" href="/_astro/site.css">',
            "/_astro/site.css": "body{}",
            "/download/": "https://github.com/o/r/releases/download/v1.2.3/kurlo",
            "/docs/": "docs",
            "/changelog/": "changelog",
            "/llms.txt": "llms",
            "/schemas/kurlo-workspace-yaml-v1.schema.json": "{}",
        }

    def check(self, target="production", headers=None):
        server = HTTPServer(("127.0.0.1", 0), partial(Site, self.pages, headers or {}))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            return subprocess.run(
                ["node", str(SCRIPTS / "check-live-site.mjs"), target, "abc", "1.2.3"],
                env={**os.environ, "LIVE_SITE_URL": f"http://127.0.0.1:{server.server_port}", "CHECK_ATTEMPTS": "2", "CHECK_DELAY_MS": "1", "NO_PROXY": "127.0.0.1"},
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                universal_newlines=True,
                check=False,
            )
        finally:
            server.shutdown()
            server.server_close()

    def test_complete_site_passes(self):
        result = self.check()
        self.assertEqual(result.returncode, 0, result.stdout)

    def test_missing_page_or_asset_fails(self):
        for path in ("/docs/", "/_astro/site.css"):
            with self.subTest(path=path):
                body = self.pages.pop(path)
                result = self.check()
                self.pages[path] = body
                self.assertEqual(result.returncode, 1)
                self.assertIn(path, result.stdout)

    def test_another_build_or_version_fails(self):
        for path, body in (("/deploy.json", '{"commit":"old"}'), ("/download/", "v1.2.2")):
            with self.subTest(path=path):
                original, self.pages[path] = self.pages[path], body
                self.assertEqual(self.check().returncode, 1)
                self.pages[path] = original

    def test_only_the_preview_is_hidden_from_search(self):
        hidden = {"X-Robots-Tag": "noindex, nofollow"}
        self.assertEqual(self.check("preview", hidden).returncode, 0)
        self.assertEqual(self.check("preview").returncode, 1)
        self.assertEqual(self.check("production", hidden).returncode, 1)


class PublishedReleaseReportTests(unittest.TestCase):
    def test_unpublished_release_only_reports_the_jobs(self):
        with tempfile.TemporaryDirectory() as directory:
            summary = Path(directory) / "summary.md"
            jobs = {"ci": {"result": "failure"}, "publish": {"result": "skipped"}, "npm": {"result": "skipped"}, "mcp-registry": {"result": "skipped"}}
            result = subprocess.run(
                ["node", str(SCRIPTS / "check-published-release.mjs"), "v1.2.3"],
                env={**os.environ, "JOB_RESULTS": json.dumps(jobs), "GITHUB_STEP_SUMMARY": str(summary)},
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                universal_newlines=True,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stdout)
            self.assertIn("| ci | failure |", summary.read_text())
            self.assertIn("Nothing was published.", summary.read_text())


if __name__ == "__main__":
    unittest.main()

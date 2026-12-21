import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parent


class PublishTestCase(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.log = self.root / "calls"
        self.log.write_text("")

    def tool(self, name, body):
        path = self.bin / name
        path.write_text("#!/usr/bin/env bash\nset -euo pipefail\n" + body)
        path.chmod(0o755)

    def run_script(self, name, *args, **env):
        return subprocess.run(
            [str(SCRIPTS / name), *map(str, args)],
            cwd=self.root,
            env={**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}", "LOG": str(self.log), **env},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            universal_newlines=True,
            check=False,
        )

    def calls(self):
        return self.log.read_text().splitlines()


class PublishReleaseTests(PublishTestCase):
    def setUp(self):
        super().setUp()
        (self.root / "release").mkdir()
        (self.root / "release/kurlo").write_text("binary")
        (self.root / "notes.md").write_text("notes")
        self.tool("gh", '''
if [[ "$2" == view ]]; then
  case "$STATE" in
    missing) echo "release not found" >&2; exit 1 ;;
    offline) echo "error connecting to api.github.com" >&2; exit 1 ;;
    draft) echo true ;;
    published) echo false ;;
  esac
  exit 0
fi
echo "$*" >> "$LOG"
''')

    def check(self, state):
        return self.run_script("publish-release.sh", "check", "v1.2.3", UPDATE_REPOSITORY="o/r", STATE=state)

    def publish(self, state, tag="v1.2.3"):
        return self.run_script("publish-release.sh", "publish", tag, "release", "notes.md", UPDATE_REPOSITORY="o/r", STATE=state)

    def test_check_stops_only_for_a_published_release_or_an_unknown_state(self):
        for state, code in (("missing", 0), ("draft", 0), ("published", 1), ("offline", 1)):
            with self.subTest(state=state):
                self.assertEqual(self.check(state).returncode, code)

    def test_published_release_keeps_its_files(self):
        result = self.publish("published")
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual(self.calls(), [])

    def test_unknown_state_publishes_nothing(self):
        self.assertNotEqual(self.publish("offline").returncode, 0)
        self.assertEqual(self.calls(), [])

    def test_new_stable_release_becomes_latest(self):
        self.assertEqual(self.publish("missing").returncode, 0)
        self.assertEqual(self.calls(), ["release create v1.2.3 release/kurlo --repo o/r --verify-tag --title v1.2.3 --notes-file notes.md --prerelease=false --latest=true"])

    def test_release_candidate_is_not_latest(self):
        self.assertEqual(self.publish("missing", "v1.2.3-rc.1").returncode, 0)
        self.assertTrue(self.calls()[0].endswith("--prerelease --latest=false"))

    def test_draft_is_completed_and_published(self):
        self.assertEqual(self.publish("draft").returncode, 0)
        upload, edit = self.calls()
        self.assertTrue(upload.startswith("release upload v1.2.3 release/kurlo"))
        self.assertIn("--draft=false", edit)


class PublishNpmTests(PublishTestCase):
    def setUp(self):
        super().setUp()
        for name in ("cli", "linux-x64", "darwin-arm64"):
            package = self.root / "release/npm/@kurlo" / name
            package.mkdir(parents=True)
            (package / "package.json").write_text(json.dumps({"name": f"@kurlo/{name}"}))
        self.tool("npm", '''
if [[ "$1" == view ]]; then
  [[ " ${ON_NPM:-} " == *" ${2%@*} "* ]]
  exit
fi
echo "$2" >> "$LOG"
if [[ "$(grep -cxF "$2" "$LOG")" -le "${FAILURES:-0}" ]]; then
  echo "npm error code $CODE" >&2
  exit 1
fi
''')

    def publish(self, **env):
        return self.run_script("publish-npm.sh", "1.2.3", NPM_RETRY_DELAY="0", **env)

    def test_cli_is_published_after_the_platform_packages(self):
        result = self.publish()
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual([Path(call).name for call in self.calls()], ["darwin-arm64", "linux-x64", "cli"])
        self.assertTrue(all(call.startswith("./release/npm/") for call in self.calls()))

    def test_published_packages_are_skipped(self):
        self.assertEqual(self.publish(ON_NPM="@kurlo/darwin-arm64 @kurlo/linux-x64").returncode, 0)
        self.assertEqual([Path(call).name for call in self.calls()], ["cli"])

    def test_temporary_errors_are_retried(self):
        for code in ("TLOG_CREATE_ENTRY_ERROR", "CA_CREATE_SIGNING_CERTIFICATE_ERROR", "E503", "ECONNRESET"):
            with self.subTest(code=code):
                self.log.write_text("")
                result = self.publish(CODE=code, FAILURES="2")
                self.assertEqual(result.returncode, 0, result.stdout)
                self.assertEqual(len(self.calls()), 9)

    def test_retries_are_limited(self):
        self.assertNotEqual(self.publish(CODE="TLOG_CREATE_ENTRY_ERROR", FAILURES="99").returncode, 0)
        self.assertEqual(len(self.calls()), 5)

    def test_permanent_errors_stop_at_once(self):
        self.assertNotEqual(self.publish(CODE="E403", FAILURES="99").returncode, 0)
        self.assertEqual(len(self.calls()), 1)


if __name__ == "__main__":
    unittest.main()

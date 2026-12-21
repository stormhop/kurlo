from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from zipfile import ZipFile

DARWIN = Path(__file__).resolve().parents[1] / "apps/desktop/build/darwin"


class MacSigningTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.app = self.root / "Kurlo.app"
        self.out = self.root / "release"
        binary = self.app / "Contents/MacOS/kurlo"
        binary.parent.mkdir(parents=True)
        binary.write_text("original")
        shutil.copy(DARWIN / "sign-release.sh", self.root)
        self.tool("codesign", '''
if [[ $1 == --force ]]; then
  target="${!#}"
  if [[ -d "$target" ]]; then
    [[ "$*" == *"--timestamp --options runtime"* ]]
    echo signed > "$target/Contents/MacOS/kurlo"
  else
    if [[ "${target##*/}" == kurlo ]]; then
      [[ "$*" == *"--timestamp --options runtime --identifier dev.kurlo.app"* ]]
    fi
    echo signed > "$target"
  fi
fi
''')
        self.tool("ditto", '''
if [[ "$1" == -x ]]; then
  unzip -q "$3" -d "$4"
elif [[ "$1" == -c ]]; then
  (cd "$(dirname "$4")" && zip -qr "$5" Kurlo.app)
else
  cp -R "$1" "$2"
fi
''')
        self.tool("plutil", 'cat "$6"')
        self.tool("xcrun", '''
case "$1 $2" in
  'notarytool submit')
    if [[ "$3" == *.zip ]]; then
      unzip -p "$3" Kurlo.app/Contents/MacOS/kurlo | grep -qx signed
    else
      grep -qx signed "$3"
    fi
    echo "${3##*/}" >> submissions
    echo "${3##*/}" ;;
  'notarytool wait')
    if [[ "$REJECT" == "yes" ]]; then echo Invalid; else echo Accepted; fi ;;
  'notarytool log') echo "Rejected $3" ;;
  'stapler staple')
    if [[ -d "$3" && "$FAIL_APP" == "yes" ]]; then exit 1; fi
    if [[ -d "$3" ]]; then touch "$3/ticket"; else echo ticket >> "$3"; fi ;;
  'stapler validate')
    if [[ -d "$3" ]]; then test -f "$3/ticket"; else grep -q ticket "$3"; fi ;;
  *) exit 1 ;;
esac
''')
        self.tool("create-dmg", 'exit 1')
        self.tool("make-dmg.sh", '''
grep -qx signed "$1/Contents/MacOS/kurlo"
test ! -f "$1/ticket"
echo "$3" > volume-name
touch "$2"
''')
        self.tool("spctl", 'echo "$*" >> checks')

    def tool(self, name, body):
        file = self.root / name
        file.write_text("#!/usr/bin/env bash\nset -eu\n" + body + "\n")
        file.chmod(0o755)

    def package(self, *, reject=False, dmg=True, fail_app=False):
        if not dmg:
            (self.root / "create-dmg").unlink()
        return subprocess.run(
            ["bash", "sign-release.sh", str(self.app), str(self.out), "3.4.0"],
            cwd=self.root, capture_output=True, text=True,
            env={"PATH": f"{self.root}:/usr/bin:/bin", "CI": "true" if dmg else "", "HOME": str(self.root),
                 "APPLE_SIGNING_IDENTITY": "A" * 40, "REJECT": "yes" if reject else "no",
                 "FAIL_APP": "yes" if fail_app else "no"},
        )

    def test_signed_artifacts_include_tickets_and_keep_source_untouched(self):
        result = self.package()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / "volume-name").read_text().strip(), "Kurlo")
        self.assertEqual((self.root / "submissions").read_text().splitlines(), ["kurlo-3.4.0-darwin-universal.dmg"])
        self.assertEqual((self.app / "Contents/MacOS/kurlo").read_text(), "original")
        self.assertEqual((self.out / "kurlo-darwin-universal").read_text().strip(), "signed")
        with ZipFile(self.out / "kurlo-darwin-universal.app.zip") as archive:
            self.assertIn("Kurlo.app/ticket", archive.namelist())
        self.assertEqual((self.out / "kurlo-3.4.0-darwin-universal.dmg").read_text(), "signed\nticket\n")
        checks = (self.root / "checks").read_text()
        self.assertIn("--type execute", checks)
        self.assertIn("--type open", checks)

    def test_local_zip_without_create_dmg_uses_one_submission(self):
        result = self.package(dmg=False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / "submissions").read_text().splitlines(), ["submit.zip"])
        for name in ("kurlo-darwin-universal.app.zip", "kurlo-3.4.0-darwin-universal.zip"):
            with ZipFile(self.out / name) as archive:
                self.assertIn("Kurlo.app/ticket", archive.namelist())
        self.assertNotIn("--type open", (self.root / "checks").read_text())

    def test_missing_app_ticket_stops_release_without_resubmitting(self):
        result = self.package(fail_app=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / "submissions").read_text().splitlines(), ["kurlo-3.4.0-darwin-universal.dmg"])
        self.assertFalse(list(self.out.iterdir()))

    def test_rejection_stops_the_release(self):
        for dmg in (True, False):
            with self.subTest(dmg=dmg):
                result = self.package(reject=True, dmg=dmg)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Notarization failed", result.stderr)
                self.assertFalse(list(self.out.iterdir()))

import json
from pathlib import Path
import plistlib
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest

DESKTOP = Path(__file__).resolve().parents[1] / "apps" / "desktop"
DARWIN = DESKTOP / "build" / "darwin"


@unittest.skipUnless(sys.platform == "darwin", "Requires macOS code signing")
class MacIconTests(unittest.TestCase):
    def test_rebuild_preserves_the_finder_icon_only_for_dev(self):
        config = json.loads((DESKTOP / "wails.json").read_text())
        prepare = shlex.split(config["preBuildHooks"]["darwin/*"])
        restore = shlex.split(config["postBuildHooks"]["darwin/*"])

        with tempfile.TemporaryDirectory() as folder:
            build = Path(folder)
            (build / "darwin").mkdir()
            shutil.copy(DARWIN / "preserve-icon.sh", build / "darwin")
            output = build / "bin"
            output.mkdir()
            subprocess.run(prepare, cwd=output, check=True)

            bundle = output / "Kurlo.app"
            executable = bundle / "Contents/MacOS/kurlo"
            executable.parent.mkdir(parents=True)
            shutil.copy("/usr/bin/true", executable)
            icon = bundle / "Icon\r"
            icon.touch()
            resource = icon / "..namedfork/rsrc"
            resource.write_bytes(b"custom icon")
            subprocess.run(["xcrun", "SetFile", "-a", "C", bundle], check=True)

            for template, prepare_runs in (("Info.dev.plist", 2), ("Info.plist", 1), ("Info.dev.plist", 2)):
                with self.subTest(template=template):
                    for _ in range(prepare_runs):
                        subprocess.run(prepare, cwd=output, check=True)
                    plist = plistlib.loads((DARWIN / template).read_bytes(), fmt=plistlib.FMT_XML)
                    plist["CFBundleExecutable"] = "kurlo"
                    plist["CFBundleIdentifier"] = "dev.kurlo.icon-test"
                    (bundle / "Contents/Info.plist").write_bytes(plistlib.dumps(plist))
                    subprocess.run(["codesign", "--force", "--deep", "--sign", "-", executable], check=True)
                    subprocess.run(restore, cwd=output, check=True)
                    if template == "Info.dev.plist":
                        subprocess.run(["codesign", "--verify", bundle], check=True)
                        self.assertEqual(resource.read_bytes(), b"custom icon")
                        flags = subprocess.check_output(["xcrun", "GetFileInfo", "-aC", bundle])
                        self.assertEqual(flags.strip(), b"1")
                    else:
                        self.assertFalse(icon.exists())
                        subprocess.run(["codesign", "--verify", "--strict", bundle], check=True)

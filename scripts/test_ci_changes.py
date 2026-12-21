from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("classify-ci-changes.py").resolve()


class CIChangeTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.repo = self.root / "source"
        self.repo.mkdir()
        self.git("init", "--quiet")
        self.git("config", "user.name", "CI Test")
        self.git("config", "user.email", "ci@example.invalid")
        self.git("commit", "--allow-empty", "-qm", "base")
        self.base = self.git("rev-parse", "HEAD")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.repo, text=True).strip()

    def commit_files(self, *paths):
        for path in paths:
            file = self.repo / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text("test\n")
        self.git("add", "--all")
        self.git("commit", "-qm", "update files")
        return self.git("rev-parse", "HEAD")

    def classify(self, base, head, repo=None):
        output = self.root / "github-output"
        output.write_text("")
        subprocess.run(
            [sys.executable, str(SCRIPT), "--base", base, "--head", head, "--output", str(output)],
            cwd=repo or self.repo, capture_output=True, check=True,
        )
        return output.read_text().strip()

    def test_site_only_with_shallow_checkout(self):
        self.commit_files("README.md", "CONTRIBUTING.md", "apps/web/src/content/docs/changelog.md", "apps/web/src/pages/index.astro", "apps/web/src/styles/site.css", "apps/web/src/assets/screenshots/home.png", "apps/web/site.config.mjs")
        head = self.commit_files("apps/web/src/content/docs/docs/line\nbreak.md")
        shallow = self.root / "shallow"
        self.git("clone", "--quiet", "--depth=1", self.repo.as_uri(), str(shallow))
        self.assertEqual(self.classify(self.base, head, shallow), "site-only=true")

    def test_product_inputs(self):
        for path in [
            "CHANGELOG.md",
            "package-lock.json",
            "scripts/check-web-docs.mjs",
            ".github/workflows/ci.yml",
            "apps/website/index.html",
            "apps/web/package.json",
            "apps/web/public/schemas/kurlo-workspace-yaml-v1.schema.json",
            "apps/web/src/content/docs/docs/reference/kurlo-yaml-format/secrets.md",
        ]:
            with self.subTest(path=path):
                base = self.git("rev-parse", "HEAD")
                self.assertEqual(self.classify(base, self.commit_files(path)), "site-only=false")

    def test_all_commits_in_a_push(self):
        self.commit_files("apps/desktop/main.go")
        head = self.commit_files("README.md")
        self.assertEqual(self.classify(self.base, head), "site-only=false")

    def test_rename_from_product_to_docs_and_deletion(self):
        base = self.commit_files("product.txt", "other.txt")
        (self.repo / "product.txt").rename(self.repo / "README.md")
        head = self.commit_files()
        self.assertEqual(self.classify(base, head), "site-only=false")
        (self.repo / "other.txt").unlink()
        self.assertEqual(self.classify(head, self.commit_files("apps/web/src/content/docs/page.md")), "site-only=false")

    def test_empty_or_unavailable_diff(self):
        for base in [self.base, "0" * 40, "missing-base"]:
            with self.subTest(base=base):
                self.assertEqual(self.classify(base, self.base), "site-only=false")


if __name__ == "__main__":
    unittest.main()

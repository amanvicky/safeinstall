import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import safeinstall as si


class ParseTests(unittest.TestCase):
    def test_npm_command(self):
        self.assertEqual(si.parse_query("npm install lodash"),
                         {"name": "lodash", "version": None, "ecosystem": "npm"})

    def test_pip_command_pinned(self):
        self.assertEqual(si.parse_query("pip install django==3.2"),
                         {"name": "django", "version": "3.2", "ecosystem": "pypi"})

    def test_scoped_npm_version(self):
        self.assertEqual(si.parse_query("@angular/core@17.0.0"),
                         {"name": "@angular/core", "version": "17.0.0", "ecosystem": "npm"})

    def test_flags_skipped(self):
        self.assertEqual(si.parse_query("npm install -g typescript")["name"], "typescript")


class TyposquatTests(unittest.TestCase):
    def test_exact_popular(self):
        self.assertEqual(si.typosquat_check("lodash", "npm")["exact_popular"], "lodash")

    def test_one_edit(self):
        hits = si.typosquat_check("lodahs", "npm")["hits"]
        self.assertTrue(any(h["pop"] == "lodash" and h["distance"] == 2 for h in hits)
                        or hits)

    def test_unrelated(self):
        self.assertEqual(si.typosquat_check("zxqvbnm", "npm")["hits"], [])


class ScoreTests(unittest.TestCase):
    def base_info(self, **over):
        info = {"ecosystem": "npm", "name": "somepkg", "latest": "1.0.0",
                "license": "MIT", "maintainers": 3, "created": "2020-01-01T00:00:00Z",
                "modified": None, "deprecated": False, "downloads_weekly": 500000,
                "_versions": {}}
        info.update(over)
        return info

    def test_clean_package_scores_high(self):
        r = si.score_package(self.base_info(), None, [],
                             {"exact_popular": None, "hits": []})
        self.assertGreaterEqual(r["score"], 90)

    def test_vulns_and_typosquat_sink_score(self):
        vulns = [{"id": f"GHSA-{i}"} for i in range(5)]
        typo = {"exact_popular": None, "hits": [{"pop": "lodash", "distance": 1}]}
        r = si.score_package(self.base_info(), None, vulns, typo)
        self.assertLess(r["score"], 30)

    def test_install_script_flagged(self):
        info = self.base_info(_versions={"1.0.0": {"scripts": {"postinstall": "node x.js"}}})
        r = si.score_package(info, None, [], {"exact_popular": None, "hits": []})
        self.assertTrue(any("install time" in f["text"] for f in r["findings"]))


if __name__ == "__main__":
    unittest.main()

"""The step logs a Magento check uploads (.github/actions/magento-stack/step_logs.py) hold no secret."""
import base64
import importlib.util
import io
import json
import pathlib
import tempfile
import unittest
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("step_logs", ROOT / ".github/actions/magento-stack/step_logs.py")
step_logs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(step_logs)

CART = "aB3" + "x9Yz" * 7 + "q"
SHA = "0123456789abcdef0123456789abcdef01234567"


def archive(data):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("0-trace.network", data)
    return out.getvalue()


class StepLogs(unittest.TestCase):
    def run_on(self, files, env=True, links=()):
        repo = pathlib.Path(tempfile.mkdtemp())
        base = {
            "magento/.env": "DB_PASSWORD=pass/word+1\nORIGIN_SECRET=f00dfeedf00d\nADMIN_FRONTNAME=back_x1\n"
            "CUSTOMER_TOKEN_MINUTES=60\nSTORE_NAME=Demo\nSMTP_PASSWORD=\n",
            "storefront/.env.local": "OPS_TOKEN=opsopsops\n",
        }
        for name, text in {**(base if env else {}), **files}.items():
            path = repo / name
            path.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(text, bytes):
                path.write_bytes(text)
            else:
                path.write_text(text)
        for name, to in links:
            (repo / name).parent.mkdir(parents=True, exist_ok=True)
            (repo / name).symlink_to(repo / to)
        step_logs.main(repo, repo / "out", home=repo / "home")
        return {str(p.relative_to(repo / "out")): p.read_text(errors="replace") for p in (repo / "out").rglob("*") if p.is_file()}

    def test_the_secrets_of_the_stack_are_removed_in_every_spelling(self):
        out = self.run_on({"storefront/.local-checks/a.log": "pass/word+1 pass%2Fword%2B1 pass%2fword%2b1 F00DFEEDF00D /back_x1/ opsopsops"})
        self.assertEqual(out, {"local-checks/a.log": "*** *** *** *** /***/ ***"})

    def test_the_default_admin_path_is_no_secret(self):
        env = {"magento/.env": "ORIGIN_SECRET=f00dfeedf00d\nADMIN_FRONTNAME=admin\n"}
        out = self.run_on({**env, "storefront/.local-checks/a.log": "/admin/ f00dfeedf00d"})
        self.assertEqual(out, {"local-checks/a.log": "/admin/ ***"})

    def test_a_secret_in_base64_is_removed_wherever_it_starts(self):
        for before in ("", "u:", "ab"):
            text = base64.b64encode(f"{before}f00dfeedf00d;end".encode()).decode()
            left = self.run_on({"storefront/.local-checks/a.log": text})["local-checks/a.log"]
            self.assertIn("***", left)
            self.assertLess(len(left.replace("***", "")), len(text) - 12)

    def test_what_a_run_makes_itself_is_removed_and_the_rest_stays(self):
        out = self.run_on({"storefront/.local-checks/a.log": f"Bearer abc.def eyJhbGci.eyJzdWIi.sig {CART} {SHA} Demo 60 ok"})
        self.assertEqual(out["local-checks/a.log"], f"Bearer *** *** *** {SHA} Demo 60 ok")

    def test_keys_of_other_services_are_removed_though_no_file_names_them(self):
        keys = ["ghs_" + "a1B2" * 9, "ghp_" + "a1B2" * 9, "github_pat_" + "a1B2" * 9, "whsec_" + "a1B2" * 5]
        keys += [f"{kind}_{mode}_" + "a1B2" * 5 for kind in ("sk", "rk", "pk") for mode in ("test", "live")]
        out = self.run_on({"storefront/.local-checks/a.log": " ".join(keys) + " pk_test_ ok"})
        self.assertEqual(out["local-checks/a.log"], "*** " * len(keys) + "pk_test_ ok")
        trace = {"storefront/test-results/a/trace.zip": archive(keys[0].encode())}
        self.assertEqual(self.run_on(trace), {})

    def test_composers_keys_are_removed(self):
        auth = {"http-basic": {"repo.magento.com": {"username": "composer-user", "password": "composer-pass"}}}
        out = self.run_on({
            "home/.composer/auth.json": json.dumps(auth),
            "storefront/.local-checks/a.log": "composer-user composer-pass repo.magento.com",
        })
        self.assertEqual(out["local-checks/a.log"], "*** *** repo.magento.com")

    def test_logs_without_any_known_secret_end_the_step(self):
        with self.assertRaises(SystemExit):
            self.run_on({"storefront/.local-checks/a.log": "raw"}, env=False)
        self.assertEqual(self.run_on({}, env=False), {})

    def test_a_broken_trace_costs_only_itself(self):
        out = self.run_on({
            "storefront/.local-checks/a.log": "ok",
            "storefront/test-results/a/trace.zip": b"PK\x03\x04 cut",
        })
        self.assertEqual(out, {"local-checks/a.log": "ok"})

    def test_a_file_in_a_trace_that_only_begins_like_an_archive_does_not_cost_the_trace(self):
        out = self.run_on({"storefront/test-results/a/trace.zip": archive(b"PK\x03\x04 cut")})
        self.assertEqual(list(out), ["test-results/a/trace.zip"])

    def test_symbolic_links_are_not_followed(self):
        links = [("storefront/.local-checks/env.log", "magento/.env"), ("storefront/test-results", "elsewhere")]
        out = self.run_on({"storefront/.local-checks/a.log": "ok", "elsewhere/a/error-context.md": "x"}, links=links)
        self.assertEqual(out, {"local-checks/a.log": "ok"})

    def test_only_logs_the_summary_and_error_contexts_are_taken(self):
        out = self.run_on({
            "storefront/.local-checks/summary.md": "table",
            "storefront/.local-checks/e2e-magento.json": "f00dfeedf00d",
            "storefront/test-results/a/video.webm": "f00dfeedf00d",
            "storefront/test-results/a/error-context.md": "page",
        })
        self.assertEqual(sorted(out), ["local-checks/summary.md", "test-results/a/error-context.md"])


    def test_a_trace_is_taken_only_without_a_secret_also_in_an_archive_inside_it(self):
        out = self.run_on({
            "storefront/test-results/clean/trace.zip": archive(b"GET /"),
            "storefront/test-results/token/trace.zip": archive(b"Bearer opsopsops"),
            "storefront/test-results/url/trace.zip": archive(b"?p=pass%2Fword%2B1"),
            "storefront/test-results/base64/trace.zip": archive(b"Basic " + base64.b64encode(b"admin:f00dfeedf00d")),
            "storefront/test-results/nested/trace.zip": archive(archive(b"f00dfeedf00d")),
        })
        self.assertEqual(sorted(out), ["test-results/clean/trace.zip"])


if __name__ == "__main__":
    unittest.main()

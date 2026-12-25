"""Magento's own keys in app/etc/env.php are masked and removed from the public artifact (env_php.py, step_logs.py)."""
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

ACTION = pathlib.Path(__file__).resolve().parent.parent / ".github/actions/magento-stack"

# Made up, in the layout Magento writes: a rotated key (one a line, the newer form with its prefix), a quote and a
# backslash escaped, another `key` that is no secret of ours.
OLD, NEW, SALT = "0f1e2d3c4b5a69788796a5b4c3d2e1f0", "Zm9vYmFyLW1hZGUtdXAta2V5LTAwMDAwMDAwMDAwMDE=", "s%lt'made\\up0001"
ENV_PHP = f"""<?php
return [
    'backend' => ['frontName' => 'admin'],
    'cache' => [
        'graphql' => [
            'id_salt' => 's%lt\\'made\\\\up0001'
        ],
        'frontend' => ['default' => ['id_prefix' => 'abc_', 'key' => 'ordinary-word']]
    ],
    'crypt' => [
        'key' => '{OLD}
base64{NEW}'
    ],
    'db' => ['table_prefix' => '']
];
"""


class EnvPhp(unittest.TestCase):
    def repo(self, env_php):
        repo = pathlib.Path(tempfile.mkdtemp())
        if env_php is not None:
            path = repo / "magento/app/etc/env.php"
            path.parent.mkdir(parents=True)
            path.write_text(env_php)
        return repo

    def mask(self, env_php):
        run = subprocess.run([sys.executable, ACTION / "env_php.py", self.repo(env_php)], capture_output=True, text=True)
        masks = [line.removeprefix("::add-mask::") for line in run.stdout.splitlines() if line.startswith("::add-mask::")]
        rest = "\n".join(line for line in run.stdout.splitlines() if not line.startswith("::add-mask::")) + run.stderr
        return run.returncode, masks, rest

    def test_each_line_of_the_key_and_the_salt_are_masked_and_nothing_else(self):
        for layout in (ENV_PHP, re.sub(r"\]", ")", ENV_PHP.replace("[", "array ("))):
            code, masks, rest = self.mask(layout)
            self.assertEqual(code, 0)
            self.assertEqual(masks, [OLD, f"base64{NEW}", NEW, SALT.replace("%", "%25")])
            for secret in (OLD, NEW, SALT):
                self.assertNotIn(secret, rest)

    def test_no_env_php_is_no_error(self):
        self.assertEqual(self.mask(None)[:2], (0, []))

    def test_a_file_without_its_key_stops_the_run_and_prints_none_of_it(self):
        code, masks, rest = self.mask("<?php return ['db' => ['password' => 'made-up-password']];")
        self.assertEqual((code, masks), (1, []))
        self.assertIn("no encryption key found", rest)
        self.assertNotIn("made-up-password", rest)

    def test_they_are_removed_from_the_artifact(self):
        repo = self.repo(ENV_PHP)
        (repo / "magento/.env").write_text("ORIGIN_SECRET=f00dfeedf00d\n")
        log = repo / "storefront/.local-checks/a.log"
        log.parent.mkdir(parents=True)
        log.write_text(f"{NEW} {SALT} ordinary-word")
        subprocess.run([sys.executable, ACTION / "step_logs.py", repo, repo / "out"], check=True, capture_output=True)
        self.assertEqual((repo / "out/local-checks/a.log").read_text(), "*** *** ordinary-word")


if __name__ == "__main__":
    unittest.main()

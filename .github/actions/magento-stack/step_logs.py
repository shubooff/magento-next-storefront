"""Copies the step logs of a run with local Magento, with their secrets removed, for a public artifact (#64).

  python3 step_logs.py <repository> <output folder>

The repository is public, and so is every artifact.

Taken: check:local's `*.log` files and `summary.md`, and Playwright's `error-context.md` and `trace.zip` of a
failed test. Symbolic links are not followed.

Removed from the texts: every secret value of magento/.env, storefront/.env.local, Magento's own keys in
its app/etc/env.php (env_php.py) and Composer's auth.json, where
there is one, every key of GitHub or Stripe, and what looks like a token a run makes itself (a JWT, a Bearer value,
Magento's 32-character tokens and cart IDs). On the runners there is no auth.json, so Composer's keys are not known
here: they reach only the step that installs Magento, in COMPOSER_AUTH, and neither these logs nor a file.

A trace is an archive of what the browser sent and got, and is not rewritten. One that holds such a secret value or
key, or that cannot be read, is left out and named. A kept one can hold sessions of the runner's own shop.

Values are found in any case (`%2f` is `%2F`). When none is known, the step fails with nothing to upload.
"""
import base64
import importlib.util
import io
import json
import pathlib
import re
import shutil
import sys
import urllib.parse
import zipfile

# By its path: the tests load this file from another folder.
_spec = importlib.util.spec_from_file_location("env_php", pathlib.Path(__file__).with_name("env_php.py"))
env_php = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(env_php)

SECRET_NAME = re.compile(r"SECRET|PASSWORD|TOKEN|KEY|^ADMIN_FRONTNAME$")
NOT_SECRET = {"CUSTOMER_TOKEN_MINUTES"}
# The default admin path (D-226): no secret, and a word of ordinary logs.
DEFAULT_ADMIN_PATH = ("ADMIN_FRONTNAME", "admin")
KEYS = re.compile(
    r"\bgh[a-z]_[A-Za-z0-9_.-]{16,}|\bgithub_pat_[A-Za-z0-9_]{16,}|\bwhsec_[A-Za-z0-9+/=]{8,}"
    r"|\b[a-z]k_(?:test|live)_[A-Za-z0-9]{8,}"
)
MADE_BY_THE_RUN = [
    re.compile(r"\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?"),
    re.compile(r"(?<=Bearer )[^\s\"',]+"),
    re.compile(r"(?<![A-Za-z0-9])(?=[A-Za-z]*[0-9])(?=[0-9]*[A-Za-z])[A-Za-z0-9]{32}(?![A-Za-z0-9])"),
]


def in_base64(value):
    """The characters a value has in base64, wherever it starts in the encoded text and in both alphabets."""
    data = value.encode()
    for before in range(3):
        # Only whole characters of the value: those shared with a neighbour's byte are cut at both ends.
        start, end = -(-before * 8 // 6), (before + len(data)) * 8 // 6
        text = base64.b64encode(bytes(before) + data).decode()[start:end]
        if len(text) >= 8:
            yield text
            yield text.replace("+", "-").replace("/", "_")


def secrets(repo, home):
    found = set()
    for name in ("magento/.env", "storefront/.env.local"):
        path = repo / name
        if not path.is_file():
            continue
        for line in path.read_text().splitlines():
            key, separator, value = line.partition("=")
            if separator and value and SECRET_NAME.search(key) and key not in NOT_SECRET and (key, value) != DEFAULT_ADMIN_PATH:
                found.add(value)
    for value in list(found | composer_keys(home) | env_php.secrets(repo)):
        found.update({value, urllib.parse.quote(value, safe=""), json.dumps(value)[1:-1], *in_base64(value)})
    return sorted(found, key=len, reverse=True)


def composer_keys(home):
    """Every user name, password and token of Composer's auth.json, when there is one."""
    path = home / ".composer/auth.json"
    if not path.is_file():
        return set()

    def strings(node):
        if isinstance(node, dict):
            return set().union(*map(strings, node.values())) if node else set()
        return {node} if isinstance(node, str) and len(node) >= 8 else set()

    return strings(json.loads(path.read_text()))


def scrub(text, values):
    for value in values:
        text = re.sub(re.escape(value), "***", text, flags=re.IGNORECASE)
    for pattern in [KEYS, *MADE_BY_THE_RUN]:
        text = pattern.sub("***", text)
    return text


def holds(archive, values):
    """Whether a file of a zip archive, or of one inside it, holds one of the values or a key."""
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            data = z.read(name)
            if any(value.lower().encode() in data.lower() for value in values) or KEYS.search(data.decode(errors="replace")):
                return True
            # What only begins like an archive has been searched as it is, above.
            if zipfile.is_zipfile(io.BytesIO(data)) and holds(io.BytesIO(data), values):
                return True
    return False


def main(repo, out, home=None):
    repo, out = pathlib.Path(repo).resolve(), pathlib.Path(out)
    values = secrets(repo, pathlib.Path(home or pathlib.Path.home()))
    checks, results = repo / "storefront/.local-checks", repo / "storefront/test-results"
    files = [*checks.glob("*.log"), *checks.glob("summary.md"), *results.rglob("error-context.md")]
    files, traces = ([f for f in found if f.resolve() == f] for found in (files, results.rglob("trace.zip")))
    if (files or traces) and not values:
        sys.exit("no secret value is known, so none could be removed: nothing is uploaded")
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)

    def target_of(file):
        target = out / file.relative_to(repo / "storefront").as_posix().lstrip(".")
        target.parent.mkdir(parents=True, exist_ok=True)
        return target

    for file in files:
        text = scrub(file.read_text(errors="replace"), values)
        target_of(file).write_text(text)
    for trace in traces:
        try:
            why = "it holds a secret" if holds(trace, values) else None
        except Exception as error:  # whatever is wrong with one archive must not cost the logs
            why = f"it cannot be read ({type(error).__name__})"
        if why:
            print(f"left out, {why}: {trace.relative_to(results)}")
        else:
            shutil.copyfile(trace, target_of(trace))
    print(f"{len(files)} step logs copied")


if __name__ == "__main__":
    main(*sys.argv[1:])

"""Copies the step logs of a Magento check, with their secrets removed, for a public artifact (#64).

  python3 step_logs.py <repository> <output folder>

The repository is public, and so is every artifact. Taken: check:local's `*.log` files and `summary.md`, and
Playwright's `error-context.md` of a failed test. Never taken: Playwright's traces, whose archives hold the
requests' headers, and anything else. Removed: every secret value of magento/.env and storefront/.env.local, and
what looks like a token a run makes itself (a JWT, a Bearer value, Magento's 32-character tokens and cart IDs).
A log that still holds a secret value ends the step, with nothing to upload.
"""
import json
import pathlib
import re
import shutil
import sys
import urllib.parse

SECRET_NAME = re.compile(r"SECRET|PASSWORD|TOKEN|KEY|^ADMIN_FRONTNAME$")
NOT_SECRET = {"CUSTOMER_TOKEN_MINUTES"}
MADE_BY_THE_RUN = [
    re.compile(r"\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?"),
    re.compile(r"(?<=Bearer )[^\s\"',]+"),
    re.compile(r"(?<![A-Za-z0-9])(?=[A-Za-z]*[0-9])(?=[0-9]*[A-Za-z])[A-Za-z0-9]{32}(?![A-Za-z0-9])"),
]


def secrets(repo):
    found = set()
    for name in ("magento/.env", "storefront/.env.local"):
        path = repo / name
        if not path.is_file():
            continue
        for line in path.read_text().splitlines():
            key, separator, value = line.partition("=")
            if separator and value and SECRET_NAME.search(key) and key not in NOT_SECRET:
                found.update({value, urllib.parse.quote(value, safe=""), json.dumps(value)[1:-1]})
    return sorted(found, key=len, reverse=True)


def scrub(text, values):
    for value in values:
        text = text.replace(value, "***")
    for pattern in MADE_BY_THE_RUN:
        text = pattern.sub("***", text)
    return text


def main(repo, out):
    repo, out = pathlib.Path(repo), pathlib.Path(out)
    values = secrets(repo)
    checks, results = repo / "storefront/.local-checks", repo / "storefront/test-results"
    files = [*checks.glob("*.log"), *checks.glob("summary.md"), *results.rglob("error-context.md")]
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    for file in files:
        text = scrub(file.read_text(errors="replace"), values)
        if any(value in text for value in values):
            shutil.rmtree(out)
            sys.exit(f"{file.name} still holds a secret: nothing is uploaded")
        target = out / file.relative_to(repo / "storefront")
        target = target.parent.with_name(target.parent.name.lstrip(".")) / target.name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)
    print(f"{len(files)} step logs copied")


if __name__ == "__main__":
    main(*sys.argv[1:])

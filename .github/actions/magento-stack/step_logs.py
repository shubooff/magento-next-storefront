"""Copies the step logs of a run with local Magento, with their secrets removed, for a public artifact (#64).

  python3 step_logs.py <repository> <output folder>

The repository is public, and so is every artifact. Taken: check:local's `*.log` files and `summary.md`, and
Playwright's `error-context.md` and `trace.zip` of a failed test. A trace is an archive of what the browser sent
and got, which is not rewritten: one that holds a secret value anywhere is left out, and named. Removed: every secret value of magento/.env and storefront/.env.local, and
what looks like a token a run makes itself (a JWT, a Bearer value, Magento's 32-character tokens and cart IDs).
A log that still holds a secret value ends the step, with nothing to upload.
"""
import base64
import io
import json
import pathlib
import re
import shutil
import sys
import urllib.parse
import zipfile

SECRET_NAME = re.compile(r"SECRET|PASSWORD|TOKEN|KEY|^ADMIN_FRONTNAME$")
NOT_SECRET = {"CUSTOMER_TOKEN_MINUTES"}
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
                found.update(in_base64(value))
    return sorted(found, key=len, reverse=True)


def scrub(text, values):
    for value in values:
        text = text.replace(value, "***")
    for pattern in MADE_BY_THE_RUN:
        text = pattern.sub("***", text)
    return text


def holds(archive, values):
    """Whether a file of a zip archive, or of one inside it, holds one of the values."""
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            data = z.read(name)
            if any(value.encode() in data for value in values):
                return True
            if data[:4] == b"PK\x03\x04" and holds(io.BytesIO(data), values):
                return True
    return False


def main(repo, out):
    repo, out = pathlib.Path(repo), pathlib.Path(out)
    values = secrets(repo)
    checks, results = repo / "storefront/.local-checks", repo / "storefront/test-results"
    files = [*checks.glob("*.log"), *checks.glob("summary.md"), *results.rglob("error-context.md")]
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)

    def target_of(file):
        target = out / file.relative_to(repo / "storefront").as_posix().lstrip(".")
        target.parent.mkdir(parents=True, exist_ok=True)
        return target

    for file in files:
        text = scrub(file.read_text(errors="replace"), values)
        if any(value in text for value in values):
            shutil.rmtree(out)
            sys.exit(f"{file.name} still holds a secret: nothing is uploaded")
        target_of(file).write_text(text)
    for trace in results.rglob("trace.zip"):
        if holds(trace, values):
            print(f"left out, it holds a secret: {trace.relative_to(results)}")
        else:
            shutil.copyfile(trace, target_of(trace))
    print(f"{len(files)} step logs copied")


if __name__ == "__main__":
    main(*sys.argv[1:])

"""The secrets Magento itself keeps in app/etc/env.php: its encryption keys and its GraphQL cache salt.

  python3 env_php.py <repository>

Tells GitHub to mask them in the job's log (`::add-mask::`, a line GitHub reads and does not show).
GitHub masks whole values only: a part of one, printed alone, still shows. step_logs.py imports secrets() to remove them from the public artifact. Read as text, since a runner need not have PHP, and never
printed otherwise: a problem is reported without the file's words.

`crypt/key` holds one key a line once it was rotated; each line is a secret by itself, with and without the `base64`
that Magento writes before a key of its newer form.
"""
import pathlib
import re
import sys

STRING = r"'((?:[^'\\]|\\.)*)'"
CRYPT_KEY = re.compile(r"'crypt'\s*=>\s*(?:\[|array\s*\()\s*(?:'(?!key')\w+'\s*=>\s*" + STRING + r"\s*,\s*)*'key'\s*=>\s*" + STRING, re.S)
SALT = re.compile(r"'id_salt'\s*=>\s*" + STRING, re.S)
# Shorter than any key or salt Magento makes: masking such a value would blank ordinary words.
SHORTEST = 8


def values(text):
    """(the encryption keys, the salts), each line of a value by itself."""
    def lines(pattern):
        for match in pattern.finditer(text):
            value = re.sub(r"\\([\\'])", r"\1", match.group(match.lastindex))
            for line in map(str.strip, value.splitlines()):
                for part in (line, line.removeprefix("base64")):
                    if len(part) >= SHORTEST:
                        yield part

    return list(dict.fromkeys(lines(CRYPT_KEY))), list(dict.fromkeys(lines(SALT)))


def secrets(repo):
    path = pathlib.Path(repo) / "magento/app/etc/env.php"
    if not path.is_file():
        return set()
    keys, salts = values(path.read_text(errors="replace"))
    return {*keys, *salts}


def main(repo):
    path = pathlib.Path(repo) / "magento/app/etc/env.php"
    if not path.is_file():
        print("no app/etc/env.php: nothing to mask")
        return
    keys, salts = values(path.read_text(errors="replace"))
    for value in [*keys, *salts]:
        print("::add-mask::" + value.replace("%", "%25"))
    if not salts:
        print("::warning title=env.php::no GraphQL cache salt found in app/etc/env.php, so none is masked")
    if not keys:
        sys.exit("::error title=env.php::no encryption key found in app/etc/env.php, so none could be masked")
    print(f"{len(keys) + len(salts)} values of app/etc/env.php masked")


if __name__ == "__main__":
    main(*sys.argv[1:])

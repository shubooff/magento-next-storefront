"""THROWAWAY (#101): what the module adds, by name only, from its XML and schema files. No code is printed."""
import json, os, re, sys, glob
import xml.etree.ElementTree as ET

root, out = sys.argv[1], sys.argv[2]
def rel(p): return os.path.relpath(p, root)
def files(name): return sorted(p for p in glob.glob(root + "/**/" + name, recursive=True) if "/Test/" not in p)
def tree(p):
    try: return ET.parse(p).getroot()
    except ET.ParseError as e:
        print("unreadable", rel(p), e)
        return ET.Element("unreadable")

c = json.load(open(root + "/composer.json"))
print("package", c.get("name"), c.get("version"), "licence", c.get("license"))
print("requires", json.dumps(c.get("require", {})))
print("licence files", [rel(p) for p in glob.glob(root + "/**/LICENSE*", recursive=True)][:10])
for p in files("module.xml"):
    print("module", (tree(p).find("module").get("name") if tree(p).find("module") is not None else "?"), "after", ",".join(m.get("name") for m in tree(p).findall("module/sequence/module")))
for p in files("db_schema.xml"):
    for t in tree(p).findall("table"):
        print("table", t.get("name"), "columns", ",".join(x.get("name") or "" for x in t.findall("column")))
for p in files("crontab.xml"):
    for j in tree(p).iter("job"): print("cron", j.get("name"), (j.findtext("schedule") or j.findtext("config_path") or "").strip())
for p in files("di.xml"):
    r = tree(p)
    for t in r.iter("preference"):
        if "Stripe" not in (t.get("for") or ""): print("preference", rel(p), t.get("for"))
    for t in r.iter("type"):
        for g in t.findall("plugin"):
            if "Stripe" not in t.get("name"): print("plugin", rel(p), t.get("name"), g.get("name"))
for p in files("events.xml"):
    for e in tree(p).iter("event"): print("observer", rel(p), e.get("name"))
for p in files("routes.xml"):
    for e in tree(p).iter("route"): print("route", rel(p), e.get("frontName"))
for p in files("webapi.xml"):
    for e in tree(p).iter("route"): print("rest", e.get("method"), e.get("url"))
for p in files("csp_whitelist.xml"):
    for pol in tree(p).iter("policy"): print("csp", pol.get("id"), " ".join((v.text or "").strip() for v in pol.iter("value")))
for p in glob.glob(root + "/**/Controller/Webhooks/*.php", recursive=True): print("webhook controller", rel(p))
print("setup patches", [os.path.basename(p) for p in glob.glob(root + "/**/Setup/Patch/*/*.php", recursive=True)])
for p in files("schema.graphqls"):
    s = re.sub(r'"""(.|\n)*?"""|@\w+\([^)]*\)', "", open(p).read())
    for kind, name, body in re.findall(r"^\s*(type|input|interface|enum)\s+(\w+)[^{]*\{([^}]*)\}", s, re.M):
        print("graphql", kind, name, "fields", ",".join(re.findall(r"^\s*(\w+)\s*(?:\(|:)", body, re.M)))
found = {}
for p in files("system.xml"):
    def walk(node, path):
        for n in node:
            if n.tag == "include":
                # Vendor_Module::rest is <module>/etc/adminhtml/rest
                rest = (n.get("path") or "").split("::")[-1]
                hits = [q for q in glob.glob(root + "/**/*.xml", recursive=True) if q.endswith("/etc/adminhtml/" + rest)]
                print("include", rest, "found" if hits else "NOT FOUND in this package")
                for q in hits: walk(tree(q), path)
            if n.tag in ("section", "group", "system"): walk(n, path + [n.get("id")])
            elif n.tag == "field":
                full = (n.findtext("config_path") or "/".join(path + [n.get("id")])).strip()
                i = n.get("id")
                print("setting", full, "backend", (n.findtext("backend_model") or "-").strip().split("\\")[-1])
                for key, pat in (("mode", r"stripe_mode$"), ("pk", r"test_pk$"), ("sk", r"test_sk$")):
                    if re.search(pat, i): found.setdefault(key, set()).add(full)
                if i == "active" and "basic" not in full and re.search(r"payment/stripe_payments/active$", full): found["active"] = {full}
    r = tree(p)
    if r is not None: walk(r.find("system") if r.find("system") is not None else r, [])
for p in files("config.xml"):
    d = tree(p).find("default")
    def flat(n, path):
        if len(n) == 0:
            if re.search(r"active|order|status|action|webhook|expire|cron", path) : print("default", path, "=", (n.text or "").strip()[:60])
        for k in n: flat(k, path + "/" + k.tag)
    if d is not None:
        for k in d: flat(k, k.tag)
# One candidate or none: with two, the run stops and the log shows both.
print("candidate paths", {k: sorted(v) for k, v in found.items()})
json.dump({k: next(iter(v)) for k, v in found.items() if len(v) == 1}, open(out, "w"))

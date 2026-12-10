"""Independent structural check of a Pileup test set (lead-owned; does not print ticket text)."""
import json, re, sys, collections
s = sys.argv[1]
d = json.load(open(f"data/{s}/raw.json"))
T, L, G = d["tickets"], d["labels"], d["groups"]
ok = True
def fail(m):
    global ok; ok = False; print("FAIL", m)
ids = [t["id"] for t in T]
if len(set(ids)) != len(ids): fail("duplicate ids")
if set(ids) != set(L): fail(f"ids vs labels differ: {set(ids)^set(L)}")
if [t["created"] for t in T] != sorted(t["created"] for t in T): fail("not sorted by created")
sizes = collections.Counter(L[i]["group"] for i in ids if L[i]["group"])
for g in G:
    if sizes[g] < 2: fail(f"group {g} has {sizes[g]} tickets")
for g in sizes:
    if g not in G: fail(f"label group {g} missing from groups")
oneoff = sum(1 for i in ids if not L[i]["group"])
FR = set("le la les des du de un une et est pas on nous vous je mon ma mes ce cette sur pour avec sans mais encore depuis toujours commande commandes étiquette bloquée personne client qui quoi comment où faut".split())
ES = set("el la los las del un una y es no hay nosotros mi mis este esta sobre para con sin pero todavía desde pedido pedidos etiqueta cliente que cómo dónde sigue ayer hoy".split())
EN = set("the a an and is not we you i my our this that on for with without but still since order orders label customer who what how where why".split())
lang = collections.Counter()
for t in T:
    w = re.findall(r"[a-zà-ÿ']+", (t["summary"] + " " + t["description"]).lower())
    sc = {"fr": sum(x in FR for x in w), "es": sum(x in ES for x in w), "en": sum(x in EN for x in w)}
    lang[max(sc, key=sc.get)] += 1
# first heuristic (>=2 hits of a short list) undercounted French badly; this word-list vote matches a hand read of 12 samples
leak = [t["id"] for t in T if re.search(r"\bG-[a-z0-9-]+", t["summary"] + t["description"])]
if leak: fail(f"label leak in {leak}")
orgs = collections.defaultdict(set)
for t in T:
    if L[t["id"]]["group"]: orgs[L[t["id"]]["group"]].add(t["requester"]["org"])
carriers = collections.Counter(G[g].get("carrier") for g in G)
print(f"{s}: {len(T)} tickets, {len(G)} groups, one-offs {oneoff} ({100*oneoff//len(T)}%)")
print("group sizes:", sorted(sizes.values(), reverse=True))
print("orgs per group:", sorted((len(v) for v in orgs.values()), reverse=True))
print("carriers across groups:", dict(carriers))
print("lang estimate:", dict(lang))
print("span:", T[0]["created"][:16], "→", T[-1]["created"][:16])
print("PASS" if ok else "HAS FAILURES")

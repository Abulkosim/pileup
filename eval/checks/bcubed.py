"""Independent B-cubed recompute from a results file + labels (lead's slow twin for the scorer)."""
import json, sys
s, m = sys.argv[1], sys.argv[2]
L = json.load(open(f"data/{s}/raw.json"))["labels"]
R = json.load(open(f"eval/results/{s}-{m}.json"))
pred = {}
for i, c in enumerate(R["clusters"]):
    for t in c: pred[t] = i
n = len(L)
for t in L: pred.setdefault(t, f"solo-{t}")   # tickets absent from clusters are singletons
gold = {t: (L[t]["group"] or f"one-{t}") for t in L}
P = Rr = 0.0
for t in L:
    pc = {u for u in L if pred[u] == pred[t]}
    gc = {u for u in L if gold[u] == gold[t]}
    inter = len(pc & gc)
    P += inter / len(pc); Rr += inter / len(gc)
P /= n; Rr /= n; F = 2 * P * Rr / (P + Rr)
cross = sum(1 for c in R["clusters"] if len({gold[t] for t in c if L[t]["group"]}) > 1)
print(f"{s}-{m}: B3 P {100*P:.1f} R {100*Rr:.1f} F1 {100*F:.1f} | clusters mixing true groups: {cross}")

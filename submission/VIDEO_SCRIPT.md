# Pileup: demo video script (draft 1)

Target: 4:15. Hard limit: under 5:00 (judges stop at 5:00). Spoken English, calm. Screen recorded on the demo site with the seeded data.
[OWNER] marks a line that uses facts from the owner's real desk. Each one needs the owner's yes, or the generic fallback is used.

## 0:00–0:30 The problem (our desk)
- Voice: "I work at a company that runs warehouse and shipping software. Our customers raise requests in Jira Service Management, about seven a day."
- [OWNER] Voice: "After one of our releases, nine customers filed nine separate requests in three days. Same cause: a permission change. Different people, different words, French and English. We answered them one by one."
- Generic fallback: "When a carrier changes a rule, customers file separate requests over several days. Different words, different languages, one cause."
- Screen: the JSM queue, a plain list of requests that look unrelated.

## 0:30–0:50 Why nothing catches it
- Voice: "Jira can show similar requests one at a time. Storm detectors need a spike. A slow pile has no spike: one or two requests a day, across request types and languages. You only see it when it's too late."
- Screen: the same queue, with the slow pile's requests highlighted one by one across days.

## 0:50–2:40 Pileup, live
1. 0:50 Open the Pileup queue page.
   - Voice: "Pileup reads every request and shows causes over time."
   - Point at the GLS Germany storm (thick band) and the Colissimo US duties-paid slow pile (thin band over 3 days).
2. 1:10 Open the slow pile.
   - Voice: "Nine requests, six clients, three days. Here's why they belong together: Colissimo in nine of nine, a US destination, duties paid, and two customers quote the same refusal."
   - Show the blast radius.
3. 1:35 Pull a request out to show the agent stays in charge. Undo.
4. 1:45 Send one update.
   - Voice: "One message, written once, sent to every requester in their own language."
   - Show the FR, EN and ES tabs, then Send. Progress fills.
5. 2:05 Switch to the customer portal, logged in as a customer.
   - They see "Your request is part of a known problem" in French and click "My orders are moving".
6. 2:20 Back in the queue: that request turns verified.
   - Voice: "Nothing closes on a guess. A request clears when its order moves."
7. 2:30 Ask the Rovo agent: "Which piles are hurting orders right now?" It answers from Pileup's actions.

## 2:40–3:40 How it works, and the proof
- Voice: "Two layers. Each new request is placed in seconds by a small model. Then a stronger model re-reads the whole week and proposes merges, moves and splits, each with a reason. Code rules decide what applies by itself; the rest waits for an agent. It all runs on Forge, with Forge LLM, Forge SQL and no data leaving Atlassian."
- Screen: a held proposal note ("Held for you: countries differ").
- Voice: "We measured it on 436 invented tickets in three sets written by a different AI. On the two it never saw: 100 and 98.9 F1, zero merges of different causes. Without the second layer, the holdout set dropped to 95 and missed two of six piles."
- [OWNER] "And on 100 real requests from our own desk, our team checked every pile it found: N of 9 were right."
- Screen: the eval table.

## 3:40–4:15 Why it matters
- Voice: "One incident instead of nine tickets. Customers hear the cause early, in their language. And no request is closed while its parcel is still stuck. At our volume the AI costs about three cents a day."
- Close on the queue page: "Pileup. One cause, many tickets."

## Recording notes
- Seed the demo site with `PILEUP_DEMO=1` and the `--anchor` mode so "now" falls when the storm and the slow pile are both visible.
- Record at 1440x900. Hide personal browser chrome. No music without a licence.
- Third-party marks: carrier names appear only as data in requests. Ask the owner whether to blur them.

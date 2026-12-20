# Pileup: demo video script (draft 2)

Target: 4:00. Hard limit: under 5:00. Narration: Kokoro `af_heart`, calm, about 150 words a minute. Screens are real captures from the live production install on the demo site. Every request on screen is invented demo data.

The cold open is the owner's story, told in their words on text cards, with no voice. The synthetic voice never says "I" for the owner; it narrates the product. Everything in the story is true: the October 27 release, nine requests over three days, French and English, answered one by one. No customer words are quoted.

## 0:00–0:28 Cold open: the desk (text cards, no voice)
Quiet room tone. Nine plain request cards drop onto a three-day timeline, one or two at a time, unreadable on purpose: only "Day 1 · FR", "Day 2 · EN" and so on.
1. "October 27. We shipped a release."
2. "Over the next three days, nine customers wrote to us. In French and in English. Each in their own words."
3. "It was one cause. We answered them one by one."
4. "By the third day we knew the cause. The last of them were still waiting to hear it."
5. Title card: "Pileup. Answer once. Nobody's the last to know."

## 0:28–0:55 What a slow pile costs
- Screen: a plain JSM queue of the demo desk, a long list that looks unrelated.
- Voice: "Behind every logistics request is something that isn't moving. Labels that won't print. Orders that won't leave the warehouse. A shop explaining the delay to its own customers. The cost of a slow pile isn't the tickets. It's the people waiting, each one thinking they're alone."
- Voice: "Storm detectors catch a spike. A slow pile has none. One or two requests a day, in different words, in different languages."

## 0:55–1:25 Watch piles form
- Screen: an empty project, Queues, Pileup, "Load demo requests". Speed up the load; bands thicken on the timeline as requests arrive.
- Voice: "Pileup lives in the service desk queue. On an empty project it loads an invented week of a logistics desk, a hundred and fifty requests in three languages, and you watch it read them."
- Hold on the headline: "N of M requests come from K causes", and the line under it: people not told yet, and the longest wait.
- Voice: "It doesn't count tickets first. It counts people who haven't heard from us, and how long the longest has waited."

## 1:25–2:05 One pile, and why
- Screen: open the Colissimo pile (thin band over days), then its "why" list and the blast radius.
- Voice: "Nine requests, several clients, three days. Pileup says why they belong together, in logistics words: the carrier, the destination, the error two customers quote. Not matching text. The same cause."
- Screen: pull one request out, then undo.
- Voice: "The agent stays in charge. Fold it, pull a request out, accept or decline what Pileup proposes."

## 2:05–2:45 Answer once
- Screen: "Send update". Write it once, open the French and English tabs, Send. The ten-second undo bar, then "Update posted on N of N". A parent incident is linked to every request.
- Voice: "This is the part we wished we'd had. One answer, written once, sent to every one of them in their own language. Nobody hears it on day three because they wrote on day three."

## 2:45–3:10 The customer's side
- Screen: the customer portal, signed in as a requester. "You're not the only one: N other customers reported this," the latest update, and "My orders are moving again."
- Voice: "On the portal, the customer sees they're not alone, and what we know. When their orders move, they say so. Nothing closes on a guess."
- Screen: back in the queue, that request turns Verifying.

## 3:10–3:25 Ask Rovo
- Screen: "@Pileup which piles are hurting orders right now?" and its answer.
- Voice: "A Rovo agent answers from the same piles, and can draft an update. It can't send one. That stays with a person."

## 3:25–3:50 How we know it works
- Screen: the eval table.
- Voice: "Two layers. A small model places each request in seconds. A stronger one rereads the whole week and proposes merges and splits, each with a reason. All on Forge, nothing leaves Atlassian."
- Voice: "On test sets it never saw, it found every pile, with zero merges of different causes. And on a hundred real requests from our own desk, the same kind of review proposed nine piles. We checked every one. All nine were right."

## 3:50–4:05 Close
- Screen: the queue page, piles answered, then the title card.
- Voice: "Answer once. Nobody's the last to know."
- Card: "Pileup, for Jira Service Management. Built on Forge."

## Production notes
- Capture at 1440x900 from the logged-in headless browser on the production install. No personal browser chrome.
- Carrier names appear only as invented request data.
- No music without a licence; room tone or silence for the cold open.
- Fill N, M and K from the live screens before generating the voice.

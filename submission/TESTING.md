# Testing Pileup (for judges)

Pileup runs inside Jira Service Management. Plan about 40 minutes: creating the demo takes 6, Pileup reads its 150 requests over about 20 more, and a final review comes 10 minutes later. Piles grow while you look around.

## 1. Install
1. Open the installation link: https://developer.atlassian.com/console/install/0167eed5-10fb-4152-bb1c-fe438eb550ac?signature=AYABeMcu8AtvD5KRvAgkcQbOUeIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB%2BfyXWNtXXMrdbbd2Yk%2BiKgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDN0WOeaXdyNWpbUYmgIBEIA7sFXi%2FETMVLk9%2B42J8KGjDpWxAHFJrwnS8qTCk0BOEIfaVl3v3YG%2FMmaAGDhBEd5f00PqlIsItUQ64pYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFAm4%2BcqAi%2BDlU0GeWTx0%2BeAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMZnUIX5ASlTCVU9ZfAgEQgDvU1HxU91DxfcFBFsHJ8SFdIaiZYGVz8zfHhRn65Q2Uz5qJ65hQMkH6gby2TWRs6U2abtQjUSS1J3GMAAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXyAqditEO5u0p4%2FpBJDzqwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAypRwTp7TWU7jMZhJ8CARCAOwQbvU4Q2PR0XZldUNc9v8jWxbf0wyNGdqiRekeB3AOvtfaDaEtXOX8BUirppMwbj%2B7wB2e6jX4B6DDdAgAAAAAMAAAQAAAAAAAAAAAAAAAAAOS7rcaFHo6b4CBCKuMiMPD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLBS%2FkoVwwZW3Y8TVmHjDBltqNQmzu55W3ha4KBYtegNX0lxtn0RlFqU%2BldGpjaIh0RoUPcIFzRJZXbwowxxO%2BPWOU%3D&product=jira and install Pileup on your Jira site. The site needs Jira Service Management. Rovo is needed only for step 6. Right after install, Pileup may say "Pileup is getting ready" for a few minutes while it sets up its storage; the page checks again by itself.
2. Create a new, empty service project, for example: Projects → Create project → Service management → **Customer service management** (any service template works). Pileup offers its demo only in an empty project, so it never mixes with real requests.

## 2. Load the demo
1. In the new project's sidebar, open **Queues → Pileup**.
2. Click **Load demo requests**. Pileup creates 150 invented requests from a logistics service desk, written over several days in French, English and Spanish, as you. **Keep the page open** while it shows "Creating demo requests: N of 150". If you leave, it continues when you come back.
3. Watch the piles form on the timeline as Pileup reads the requests, oldest first (about 7 a minute). About 10 minutes after the last one is read, Pileup's review pass may propose merges ("N proposals to review"). Accept or decline them: nothing is merged without an agent.

## 3. Read a pile
- Click a pile, for example **Colissimo US labels failing**, a slow pile: 9 requests from 6 clients over 3 days, with no spike.
- **Why:** what the requests share (carrier, destination, terms, the quoted error), and how many requests show each fact.
- **Blast radius:** requests, requesters, clients, sites, orders named.
- Pull a request out with the cross at the end of its row, then Undo.

## 4. Tell everyone once
1. Click **Fold into one incident**.
2. Open each language tab of the draft (French, English, Spanish). Pileup asks you to read every language before sending.
3. Click **Send to N requesters**. You have 10 seconds to undo. Each request gets one public comment in its requester's language, linked to one parent incident.

## 5. The request panel and the customer portal
- Open any request in the pile. The **Pileup** panel on the right says the request is in a pile, and why.
- On that request, click **View request in portal**, then **Is your order moving?**. You raised the demo requests, so you can answer as the customer: **My orders are moving**. Back on the Pileup page, the pile moves to **Verifying** and that request counts as verified. A pile clears only when every order is confirmed moving.

## 6. Ask the Rovo agent
Open **Ask Rovo**, type `@Pileup`, pick the Pileup agent, and ask: "Which piles in project KEY are hurting the most orders right now?" (use your project key). It can also explain why a request is in a pile and draft an update. It never sends or moves anything itself. The same four actions are exposed over MCP (`rovo:mcp`).

## Notes
- All data in the demo is invented: clients, sites, orders and people. Carrier names appear only as text written by the fictional customers.
- The AI is Forge LLM (Claude Haiku 5.5 and Sonnet 5.5), billed to the app's developer, not to your site. Nothing leaves Atlassian. Each site has a daily AI budget; if it is used up, the page says so and new requests wait until the next day (UTC).

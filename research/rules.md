# Codegeist 2026: rules and field (research as of 2026-12-10)

Primary sources only. Quotes are verbatim. Anything not found is marked **unknown**.

Note on the URL: the 2026 hackathon is at **codegeist2026.devpost.com**. `codegeist.devpost.com` is the 2024 edition (per the Devpost API). WebFetch got HTTP 403 from Devpost, so I fetched the pages with curl using a browser user agent. All of them loaded.

Main sources:
- Overview: https://codegeist2026.devpost.com/
- Rules: https://codegeist2026.devpost.com/rules
- Schedule: https://codegeist2026.devpost.com/details/dates
- Resources: https://codegeist2026.devpost.com/resources
- Updates: https://codegeist2026.devpost.com/updates
- Discussions: https://codegeist2026.devpost.com/forum_topics
- Gallery: https://codegeist2026.devpost.com/project-gallery
- Devpost API: https://devpost.com/api/hackathons?search=codegeist
- Atlassian forum tag: https://community.developer.atlassian.com/tag/codegeist-2026
- Kickoff post: https://community.developer.atlassian.com/t/heads-up-developers-codegeist-2026-is-officially-open/103506

Full title: "Codegeist 2026: Build with context. Ship with confidence." Sponsor: "Atlassian Pty Ltd". Administrator: "Devpost, Inc." Devpost hackathon ID: 31572.

---

## 1. Dates

From the Rules (section 1, "Dates and Timing"):

> Registration Period: Tuesday, October 27, 2026 (9:00 am Pacific Time) – Tuesday, December 22, 2026 (12:00 pm Pacific Time)

> Submission Period: Tuesday, October 27, 2026 (9:00 am Pacific Time) – Tuesday, December 22, 2026 (12:00 pm Pacific Time) ("Submission Period").

> Judging Period: Tuesday, January 5, 2027 (1:00 pm Pacific Time) – Wednesday, February 3, 2027 (5:00 pm Pacific Time) ("Judging Period").

> Winners Announced: On or around Monday, February 15, 2027 (9:00 am Pacific Time).

From the Overview header: "Deadline: Dec 22, 2026 @ 12:00pm PST".

The Schedule page (/details/dates) says: Submissions "October 27 at 9:15am PDT" to "December 22 at 12:00pm PST". Its Judging row has no dates. Winners Announced: "February 15 at 9:00am PST". (The start time differs from the Rules by 15 minutes. The Rules govern: "If there is any discrepancy ... the terms and conditions of the Official Rules shall prevail.")

- **Deadline:** Tue Dec 22, 2026, 12:00 PST = 20:00 UTC = **Wed Dec 23, 01:00 in Tashkent (UTC+5)**. (The conversion is mine.)
- **Edits after the deadline:** "Once the Submission Period has ended, you may not make any changes or alterations to your Submission, but you may continue to update the Project in your Devpost portfolio."

## 2. Prizes

The total is $120,000 in cash. Source: Overview "Prizes" section and Rules section 8.

| Prize | Amount | Winners | Rules wording on who is eligible |
|---|---|---|---|
| First Place | $15,000 USD + "2 tickets per winning team to Team 2027 (AMER) for first-place winners (travel not included)" + "Recognition on Atlassian's blog" + "Signed limited edition Atlassian Williams Racing swag" | "3 (1 per Category)" | All Eligible Submissions |
| Second Place | $8,000 USD + "Opportunity to be featured on the winner announcement on the Atlassian blog" | "3 (1 per Category)" | All Eligible Submissions |
| Third Place | $5,000 USD + same blog opportunity | "3 (1 per Category)" | All Eligible Submissions |
| Best Agents - Rovo/Assignable agents | $1,500 USD | 6 | "All Eligible Submissions that's a Forge app that uses the rovo:agent module, the rovo:agentConnector module, or apps with reusable rovo:skill rovo:action that other agents can invoke as tools." |
| Best app with Atlassian MCP | $1,500 USD | 6 | "All Eligible Submissions that's a Forge app that exposes tools via the Atlassian MCP server using the rovo:mcp module. These can also be combined with open-source skill.md files which users can add to their third party agents." |
| Best apps with Teamwork Graph integration | $1,500 USD | 6 | "All Eligible Submissions that connects data into the graph and/or consumes data from the Teamwork Graph API." |
| Best Marketplace published app | $1,500 USD | 6 | "All Eligible Submissions that are published to the Marketplace or submitted for listing. Provide either the link to the listing or link to the Marketplace review ticket." |
| Participation Prize | "Atlassian Developer Swag Pack" | 300 | "Awarded on a first-come, first-serve basis to Entrants of Eligible Submissions, including participating members of a Team or Organization, while supplies last (max 4 per Submission)" |

**Categories (tracks)**, quoted from the Rules:
- "Apps for Software Teams - Give dev teams the context to ship with confidence. Think smarter code reviews, deployment awareness, issue triage that actually understands what matters."
- "Apps for Business Teams - Give business teams the context to act decisively. Help colleagues in marketing, sales, HR, finance, support, or legal move faster with the right information in front of them."
- "Apps for Specialized Industries - Give experts in healthcare, finance, manufacturing, automotive, or other fields the context to do their best work. Turn insider knowledge into solutions built for your world."

**Can one project win more than one prize?** Rules section 8, "IMPORTANT NOTES ON MULTIPLE PRIZE ELIGIBILITY":
> The same Submission can win up to one Grand Prize and one Bonus Prize.
> The same Entrant can submit multiple unique Submissions.
> The same Entrant can only win up to one Participation Prize no matter how many unique Submissions.
> Participation Prizes are available to the first 300 Entrants who submit an Eligible Submission (limit 4 per Submission)

So the most one project can win is $15,000 + $1,500 = $16,500.

Also: "The Sponsor and Administrator reserve the right to reassign an Project from one Category or Bonus Prize to another if applicable." And: "Sponsor will not award a prize if there are no eligible Submissions entered in the Hackathon, or if there are no eligible Entrants or Submissions for a specific prize."

The wording of the MCP bonus differs between pages:
- Overview: "$1500 to 6 projects that use a Forge app exposing an MCP server."
- Rules: "exposes tools via the Atlassian MCP server using the rovo:mcp module"
- Resources: "exposes tools via the Rovo MCP server using the rovo:mcp module"

The Rules prevail, so build it with `rovo:mcp`.

Payment (Rules section 8):
- Prizes are paid after the "Required Forms" are verified. The forms are due "ten (10) business days after the Required Forms are sent".
- Prizes are "delivered within 60 days" of receipt.
- "residents of other countries may be required to provide a completed W-8BEN form".
- Winners pay "wiring fees or currency exchange fees".
- The Sponsor and Devpost "reserves the right to withhold a portion of the prize amount to comply with the tax laws".

## 3. Judging

Who judges (Rules section 6):
> Eligible Submissions will be evaluated by a panel of judges selected by the Sponsor (the "Judges"). Judges may be employees of the Sponsor or third parties, may or may not be listed individually on the Hackathon Website, and may change before or during the Judging Period. Judging may take place in one or more rounds with one or more panels of Judges, at the discretion of the Sponsor.

The Overview "Judges" section says only "A qualified panel of judges". No judges are named.

**Stage One (pass/fail), verbatim:**
> The first stage will determine via pass/fail whether the ideas meet a baseline level of viability, in that the Project reasonably fits the theme and reasonably applies the required APIs/SDKs featured in the Hackathon.

**Stage Two:** "evaluated in Stage Two based on the following equally weighted criteria". The Overview shows each at **20%**. Criteria, verbatim:
- **Technological Implementation (20%):** "Does the app feel like a genuine, working, non-trivial implementation when tested, not just a shallow wrapper or a single hardcoded demo path?"
- **Design (20%):** "Does the project deliver a complete, coherent product experience — not just a technical proof of concept?"
- **Potential Impact (20%):** "Does the project make a credible, specific case for solving a real problem for a real audience — and does the solution actually address that problem based on what's demonstrated?"
- **Innovation/Idea (20%):** "How creative and novel is the concept and does the project differ from existing concepts?"
- **Presentation (20%):** "Does the video clearly demonstrate the project working end-to-end? Does the pitch communicate what problem is solved, who it's for, and why it matters? Is the overall presentation easy to follow?"

**Tie-break:** the higher score wins on the first criterion in the list (Technological Implementation), then the next, and so on: "If two or more Submissions are tied on all applicable criteria, the panel of Judges will vote on the tied Submissions."

How bonus prizes are scored is not stated separately. The Rules say only that the highest scores "based on the applicable Judging Criteria" win each prize. Whether bonus prizes use a separate scoring pass is **unknown**.

**Judges' test environment.** These are answers from organisers. They are not part of the Rules.
- Janet Fang (Devpost "Manager"), forum topic 45901, about 2026-11-16: "judges reviewing Rovo entries will have test sites with Rovo enabled. Atlassian has also confirmed that judges' sites will have Rovo, the Teamwork Graph API and Forge LLMs available. In your testing instructions, list what the app needs (for example, "Requires Atlassian Cloud site with Rovo enabled") and any setup steps." https://codegeist2026.devpost.com/forum_topics/45901-will-judges-test-environments-have-rovo-enabled
- Adam Moore (Atlassian Staff), 2026-12-09, https://community.developer.atlassian.com/t/codegeist-2026-questions-about-judges-sites-and-rules-access-review-app/104621:
  - "Judges will be testing on the One Atlassian demo sites which are pre-populated with users teams etc."
  - On the Software/Business category question for an access-review app: "I think you could choose either".
  - App-created practice data with a remove button: "Yes that's fine".
  - Teamwork Graph on judges' sites, and installs as org admin: "Yes".
  - For the Teamwork Graph bonus, read-only asUser queries: "Querying is fine".
  - On preview modules: "Yes all preview features are fine. We encourage people to adopt them".
  - On changing scopes after submitting: "As long as judges have access to the latest link thats fine - but I'd encourage you to submit with all the permissions you think you might need".
  - A short screen capture of Atlassian product UI in the video: "Yes".
- Adam Moore (Atlassian Staff), 2026-12-06: "Yes, Forge remote is fine." https://community.developer.atlassian.com/t/is-forge-remote-allowed-for-codegeist-2026/104565
- Adam Moore (Atlassian Staff), 2026-11-23: "The Cloud developer site does not include Rovo. We recommend using a demo site instead" (`forge site provision`). https://community.developer.atlassian.com/t/rovo-agents-chat-not-appearing-on-new-cloud-developer-bundle-site-cant-test-forge-rovo-agent-rovo-mcp-app-for-codegeist/104157

## 4. Submission requirements

**What to build** (Rules, "Project Requirements"):
> Entrants must build an app using Atlassian's Forge platform and integrate with at least one Atlassian product or platform capability (Jira, Confluence, Jira Service Management, Bitbucket, Teamwork Graph, Rovo) (each, a "Project") in one of the following categories

> Functionality: The Project must be capable of being successfully installed in a judge's test environment via an installation link, it must run consistently on the platform for which it is intended, and it must function as depicted in the video and/or expressed in the text description.

> Platforms: A submitted Project must run on Atlassian Forge as specified in the Submission Requirements.

> Third Party Integrations: If a Project integrates any third-party SDK, APIs and/or data, Entrant must be authorized to use them in accordance with any terms and conditions or licensing requirements of the tool.

**Submission Requirements, verbatim:**
> - Include a Project that is built with the required developer tools and meets the above Project Requirements.
> - Include a demonstration video of your Project. The video portion of the Submission:
>   - should be less than five (5) minutes. Judges are not required to watch beyond five minutes;
>   - should include footage that shows the Project functioning on the device for which it was built;
>   - must be uploaded to and made publicly visible on YouTube, and a link to the video must be provided on the submission form on the Hackathon Website; and
>   - must not include third party trademarks, or copyrighted music or other material unless the Entrant has permission to use such material.
> - Be the original work of the Entrant, be solely owned by the Entrant, and not violate the IP rights of any other person or entity.
> - Provide access to an installation link for the judges and review team to test your application. To create an installation link, follow the instructions to start sharing your app: https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app
> - Include all necessary instructions to get the app working properly in a judges environment. Detailed instructions must be provided for all configuration steps that must be taken, and any integrations that must be installed and configured.
> - Include a text description that should explain the features and functionality of your Project.
> - Explain how your project meets the main technology requirement.
> - Select the Category and Bonus Prizes the Project is submitted into. Provide any applicable write-up associated with the Bonus Prize selected.

Overview "What to Submit" says: "Include a video (under 5 minutes) that demonstrates your project and any relevant bonus prize specifics. Videos must be uploaded to YouTube and made public."

**Language:** "All Submission materials must be in English or, if not in English, the Entrant must provide an English translation of the demonstration video, text description, and testing instructions as well as all other materials submitted."

The specific questions:

- **Video:** under 5 minutes. It must be on YouTube and public. No other host is allowed.
- **Repo / code access:** **Not required.** The Rules, Overview and Resources do not mention a code repository or source access. Judges test through the installation link.
- **Installation link:** required. It is made with Forge "Start sharing your app" (production environment). For an app already listed on the Marketplace with licensing, Janet Fang (Devpost Manager), 2026-11-24, said: "Please provide the unlicensed copy... give judges an unlicensed copy of the app through an installation link, and include all setup steps in your testing instructions." https://codegeist2026.devpost.com/forum_topics/45952-installation-link-for-apps-that-are-already-listed-on-the-marketplace
- **Test credentials:** not mentioned. Only "all necessary instructions" and configuration steps are required. Judges install on their own sites, so they do not need logins to your site.
- **Marketplace listing:** not required, except for the Best Marketplace published app bonus. That bonus needs "the link to the listing or link to the Marketplace review ticket". An update tip: "Submit your listing early so the review ticket link is ready when you submit." https://codegeist2026.devpost.com/updates/47933-24-bonus-prizes-is-your-app-eligible
- **"Runs on Atlassian":** **not mentioned** anywhere in the Rules, Overview, Resources or Updates. I grepped all of them. It is not an eligibility requirement.
- **Rovo / Forge LLM / specific products:** none is required. The app must integrate with at least one of "Jira, Confluence, Jira Service Management, Bitbucket, Teamwork Graph, Rovo". On Forge LLMs, the Overview says: "Note: Using Forge LLMs is completely optional, and you do not need them to enter or win. Forge LLMs are not turned on by default when you install the Forge CLI, and you are only charged if your app's code calls the Forge LLM APIs. Codegeist does not provide credits for Forge LLM usage. Many AI-powered use cases can be built with Rovo instead." Compass and Loom are not in the list of qualifying integrations, although Compass appears among the sample apps in Resources.
- **Devpost form fields:** **unknown in detail.** The form at /challenges/start_a_submission needs a login and redirects. From the Rules, the form takes a YouTube video link, the installation link and instructions, a text description, the technology explanation, a Category selection, Bonus Prize selection(s) and the bonus write-ups. Devpost's standard project fields can be seen on public entries, for example https://devpost.com/software/buzzword-bingo-2k1uji: tagline, "Inspiration", "What it does", "How we built it", "Challenges we ran into", "Accomplishments that we're proud of", "Built With" tags, plus images and "Try it out" links. The exact custom questions are unknown.

**How to enter** (Rules section 4): "Sign up for a free Atlassian Cloud Developer License (https://developer.atlassian.com/cloud/) to access the Forge platform". Use of the developer tools is "subject to the Atlassian developer terms".

## 5. Eligibility

Open to (Rules section 3):
> Individuals who are at least the age of majority where they reside as of the time of entry ("Eligible Individuals"); Teams of Eligible Individuals ("Teams"); and Organizations ...

> An Eligible Individual may join more than one Team or Organization and an Eligible Individual who is part of a Team or Organization may also enter the Hackathon on an individual basis.

A team or organization must appoint one "Representative", who "must meet the eligibility requirements above". The Rules set no maximum team size. The participation prize allows "max 4 per Submission".

Not open to:
> Individuals who are residents of, or Organizations domiciled in, a country, state, province or territory where the laws of the United States or local law prohibits participating or receiving a prize in the Hackathon (including, but not limited to, Brazil, Quebec, Russia, Belarus, Crimea, Cuba, Iran, North Korea, Syria, Sudan, Myanmar and any other country designated by the United States Treasury's Office of Foreign Assets Control)

The Overview widget "Specific countries/territories excluded" lists: Belarus, Brazil, Crimea, Cuba, Iran Islamic Republic of, Korea Democratic People's Republic of, Myanmar, Quebec, Russia, Sudan, Syrian Arab Republic.

The Rules also exclude:
- people on US Denied Persons, Entity, Unverified or SDN lists
- Promotion Entities (Atlassian, Devpost and others), their employees and agents, and their immediate family or household
- Judges and anyone employing a judge
- affiliates of the above
- anyone whose entry would create a "real or apparent conflict of interest"

**Uzbekistan:** **eligible as written.** It is not in the named list or the Devpost excluded-countries widget. It is also not named on OFAC's sanctions programs page (https://ofac.treasury.gov/sanctions-programs-and-country-information, checked 2026-12-10). Two caveats:
1. The clause on "local law" prohibiting participation or prize receipt still applies. I did not check Uzbek law.
2. Winners must pass identity verification and fill in a W-8BEN.

**New vs existing code.** The Submission Period starts Tue Oct 27, 2026, 9:00 am PT. Verbatim:
> New & Existing: Projects must be either newly created by the Entrant, not yet published prior to The Hackathon Submission Period, or, if the Project existed prior to the Hackathon Submission Period, must have been updated or rebuilt in the Forge platform after the start of the Hackathon Submission Period and must have a Forge manifest file and include at least one Forge module.

Update of 2026-11-12: "Building on an existing app? It needs to be updated or rebuilt on Forge during the submission period." https://codegeist2026.devpost.com/updates/47688-build-live-with-atlassian-on-nov-17-plus-how-to-plan-your-project

So existing code is allowed if it is updated or rebuilt on Forge after Oct 27. Open source is allowed with conditions:
> An Entrant may submit a Submission that includes the use of open source software or hardware, provided the Entrant complies with applicable open source licenses and, as part of the Submission, creates software that enhances and builds upon the features and functionality included in the underlying open source product.

Outside help is allowed: "An Entrant may contract with a third party for technical assistance to create the Submission provided the Submission components are solely the Entrant's work product and the result of the Entrant's ideas and creativity, and the Entrant owns all rights to them."

**AI coding assistants:** the Rules say nothing about them. A Devpost thread asking about them (topic 46113, opened about 2026-12-06) had **no organiser answer** as of 2026-12-10. https://codegeist2026.devpost.com/forum_topics/46113-use-of-ai-coding-assistants-in-codegeist-2026

## 6. What disqualifies (each rule)

See the checklist at the end. Sources: Rules sections 3, 4, 5, 6, 8 and 11.

## 7. State of the field

- **Registered participants:** **9,362** on the Overview, Devpost API `registrations_count` and the tab label on 2026-12-10. The participants page showed **9,363** a few minutes later. For comparison (Devpost API): Codegeist 2024 had 3,704 and Unleashed 2023 had 1,686.
- **Gallery:** **not published.** The page says: "The hackathon managers haven't published this gallery yet, but hang tight!" Zero entries are visible there.
- **Entries already submitted (lower bound): at least 1,098.** The project pages are public even though the gallery is not. Each Devpost project page shows a "Submitted to" block with a link to codegeist2026.devpost.com.
  - How I found them: Devpost project search (`devpost.com/software/search`, a JSON endpoint) with the queries "codegeist 2026", "codegeist", "forge rovo", "atlassian forge" and "rovo". The "rovo" query was walked through all 219 pages, about 1,300 hits. I then fetched every candidate page and kept only those with the Codegeist 2026 block. Among the candidates that were not 2026, 141 were Codegeist 2025 ("codegeistxawr") and 39 were Codegeist 2024.
  - It is a lower bound: an entry that does not mention Rovo or Codegeist, and is not tagged with them, would be missed.
  - About 23 days remain until the deadline, so the final number will likely be higher.
  - Built-With tags across the 1,098 (entrants' own tags):
    - rovo 890, jira 885, confluence 489
    - mcp 443 (+ rovo-mcp 69, atlassian-mcp 55)
    - teamwork-graph 230, jira-service-management 107
    - rovo-agent 53, forge-llm 40
  - In short: most entries claim Rovo and many claim MCP, so the Agents and MCP bonuses (6 winners each) will be crowded. Fewer entries tag Teamwork Graph. How many are going for the Marketplace bonus is unknown, because tags do not show it.
  - The full list of titles and one-line taglines is in **/home/dev/work/codegeist/research/field.md**.
- Recurring themes I saw in the list:
  - decision and ADR ledgers that flag drift: Already Decided, Decision Ledger, Decision Catch, Threadline, Precedent
  - incident and runbook drills: RunbookDrill, Ghostlight, The Page Is Lying
  - release-readiness gates: Fair Copy, ScopeGuard AI, Safety Trace, MedTrace IQ
  - bus-factor and expertise maps: Standby, Keystone
  - promise and commitment trackers: Said & Done, PromiseProof, Fides
- Entries discussed on forums, as described by their authors:
  - Fair Copy: a release sign-off brief and sealed record
  - Golden Set: JSM answers tied to help articles, flagged when an article changes
  - Cold Read: a handoff-page reader check
  - RunbookDrill: incident drills that find runbook gaps
  - Modelpin: tracks AI model retirement dates as Jira work items
  - Fencepost: Bitbucket merge check that protects lines added after incidents
  - Advisory Radar: CISA ICS advisories matched to devices in Jira
  - GateProbe: deployment access evidence review
  - Precedent: checks work against ADRs
  - Proof of Done: blocks Done when a PR weakens its tests
  - CargoPivot: supply-chain rerouting
  - Buzzword Bingo: a Confluence game
  - Sources: https://community.developer.atlassian.com/t/codegeist-2026-swap-a-10-minute-install-test-my-link-in-your-site-yours-in-mine/103885 and https://codegeist2026.devpost.com/forum_topics/46002-swap-a-10-minute-install-test-i-ll-install-yours-on-my-site-the-same-day
- What I noticed in the field: many entrants share "JUDGES.md" guides with expected numbers and trade install tests. Several posts say an AI assistant drove the browser or wrote the post ("Posted on Sangnan's behalf by Claude").

## 8. Official themes, ideas and emphases

- **Challenge statement (Overview):** "AI can think. But knowing what to do – really knowing – takes context. Atlassian's Teamwork Graph connects goals, work, people, decisions, and outcomes like associative memory for your organization ... Build an app on Atlassian's Forge platform that uses that context to help teams ship with confidence – whether that's surfacing the right knowledge at the right moment, connecting work across silos, or turning organizational data into a decision that actually moves work forward."
- **Kickoff post (Lars Klint, 2026-10-28):** "If you've been looking for an excuse to get hands-on with Forge, build autonomous Rovo Agents, or explore Atlassian MCP, this is your playground." https://community.developer.atlassian.com/t/heads-up-developers-codegeist-2026-is-officially-open/103506
- **Ideation hint** (update of 2026-11-12): "Think about the six types of context a company runs on: knowledge, work, people, communication, code, and assets. The best apps make at least one of them more accessible, actionable, or connected."
- **Assignable agents push:** a Dec 3 webinar on "Forge Remote Agents" (`rovo:agentConnector`, the A2A protocol). Starter repo "explore-forge-remote-agent". https://codegeist2026.devpost.com/updates/48039-still-deciding-what-to-build-for-the-assignable-agents-bonus-category-for-this-year-s-codegeist and https://community.developer.atlassian.com/t/codegeist-2026-explore-assignable-agents-with-forge-remote-agents/104208
- **Preview features encouraged:** "Yes all preview features are fine. We encourage people to adopt them" (Adam Moore, Atlassian Staff, 2026-12-09).
- **Demo video tips** (update of about 2026-12-08): "Keep it under five minutes. Show your real app working in the Atlassian product you integrated with. Call out how you use Forge, plus any bonus prize features. Make it public on YouTube and upload early."
- **Resources page:**
  - Dev environment: `forge site provision` gives "a free, pre-configured development site with Jira, Confluence, Jira Service Management, Rovo Enterprise, Studio, and seeded demo data", available for 90 days. Install with `forge install --demo-site`.
  - Sample apps by product: Jira, JSM, Confluence, Bitbucket, Compass, Rovo. Also "Confluence page summarizer and space index organizer", "Forge Bulk Issue Ops" and "Forge AI Sprint Builder" (github.com/dugaldmorrow).
  - "Forge Realtime EAP" is mentioned as "one of Forge's newest and most highly requested services".
  - The suggested Marketplace categories for inspiration are Software Development, IT Support, Sales and customer relations, and Artificial Intelligence apps.
- **Products:** Jira Service Management is in the integration list. Compass appears only as a sample-app product. **Loom is not mentioned anywhere.**
- **Forge LLMs:** optional, with no credits provided (see section 4).
- **Rovo `rovo:skill`:** a participant (not staff) reports it is in Preview and deployable to production. "From 5 January 2027, apps with rovo:skill or rovo:mcp must define the new app.rovo field". That date falls inside the judging period, so it is worth checking against the Forge changelog. https://community.developer.atlassian.com/t/can-judges-install-a-codegeist-app-that-uses-rovo-skill-eap-development-environments-only/104416

---

## Disqualifiers checklist

You are out, or your entry fails, if any of these is true:

- [ ] You are a resident of an excluded place: Brazil, Quebec, Russia, Belarus, Crimea, Cuba, Iran, North Korea, Syria, Sudan, Myanmar, any OFAC-designated country, or anywhere local or US law bars entry or prizes.
- [ ] You are on the US Denied Persons, Entity, Unverified or SDN/Consolidated Sanctions lists.
- [ ] You are under the age of majority where you live.
- [ ] You are an employee, agent or family/household member of Atlassian, Devpost or another Promotion Entity, a judge or judge's employer, an affiliate of these, or otherwise in a conflict of interest.
- [ ] The app is not built on Forge, or does not integrate with Jira, Confluence, JSM, Bitbucket, Teamwork Graph or Rovo.
- [ ] The app cannot be installed on a judge's site from an installation link, does not run consistently, or does not work as shown in the video or text.
- [ ] An existing project was not updated or rebuilt on Forge after Oct 27, 2026 9:00 am PT, or lacks a Forge manifest and at least one Forge module. A project published before the period that was not updated also fails.
- [ ] You use a third-party SDK, API or data without authorization.
- [ ] The video is not on YouTube or is not public, or has no link in the form. The video uses third-party trademarks or copyrighted music without permission. A forum user (not staff) reads plain-text brand names as trademarks. Judges need not watch past 5 minutes.
- [ ] The work is not original or not solely owned, or it infringes IP, privacy or publicity rights. You use open source without complying with its license or without building on it.
- [ ] Required parts are missing: installation link, full setup instructions, text description, technology explanation, Category selection, or the bonus write-up and Marketplace link for a bonus you claim.
- [ ] Materials are not in English and have no English translation.
- [ ] A second entry from you is not "substantially different" from your others.
- [ ] The project was built with funding, a contract or a commercial license from Atlassian or Devpost before the period ends.
- [ ] The entry fails Stage One: it does not "reasonably fit the theme" or "reasonably apply the required APIs/SDKs".
- [ ] It contains malicious code (the Rules require a warranty against it).
- [ ] You tamper with the process, act unsportsmanlike or "inappropriate", or break any law.
- [ ] A winner does not return the affidavit, tax form and other Required Forms within 10 business days, or gives wrong information. The prize may then be forfeited.
- [ ] For the Marketplace bonus: an app with Marketplace licensing has no sharing install link. Organisers said to give judges an unlicensed copy through an install link.
- [ ] You submit after Dec 22, 2026 12:00 pm PT. No changes are allowed after the deadline.

## Things still unknown

- The exact Devpost submission form fields and custom questions. The form needs a login.
- Whether bonus prizes are scored separately or on the same Stage Two scores.
- The judges' names and how many there are.
- Whether AI coding assistants are allowed or must be disclosed. The question is open and unanswered on Devpost.
- Whether a project with two installation links (for example Jira + Bitbucket) is accepted. No organiser has answered.
- Which Bitbucket plan the judges' sites have.
- Whether the judges' "One Atlassian demo sites" return pre-populated Teamwork Graph team data. The follow-up question was unanswered as of 2026-12-10.
- Whether `allowImpersonation` (offline user) scopes are acceptable for judging installs. Unanswered.
- The exact total number of submissions so far. The figure above is a lower bound from public project pages, and the gallery is unpublished.
- Whether Uzbek local law restricts prize receipt. Not checked, outside the sources in scope.
- No Codegeist 2026 post on atlassian.com/blog/developers was found by search. Only 2025 posts came up.

# Codegeist winners: 2025 and 2024

Researched 2026-12-10. Sources are primary only:

- Atlassian blog, 2025 winners: https://www.atlassian.com/blog/developer/meet-the-winners-of-codegeist-2025-atlassian-williams-racing-edition (Feb 9, 2026, Karen White)
- Atlassian blog, 2024 winners: https://www.atlassian.com/blog/developers/codegeist-2024-winners (Jan 29, 2025)
- Atlassian blog, mid-contest 2025 post: https://www.atlassian.com/blog/development/codegeist-2025-forge-app-examples (Corey L Weathers)
- Devpost rules and galleries: https://codegeistxawr.devpost.com (2025), https://codegeist.devpost.com (2024)
- Each project's Devpost page (linked below)
- Atlassian Community post announcing the winners' webinar (names the 1st-place companies): https://community.atlassian.com/forums/App-Central-articles/…/ba-p/3203319

How I got the data. I downloaded every gallery page and every winner's page and parsed them. The 2025 gallery has 308 public entries over 13 pages; the 2024 gallery has 143 over 6 pages. I read all 37 winner pages and 15 non-winner pages.

Limits of the data:
- **Videos were not watched.** YouTube served a consent page, so I couldn't get durations. Video titles come from oEmbed, and Vimeo oEmbed gave durations for three videos. Anything I say a page "did well" comes from the Devpost page text, not the video.
- **Neither blog post gives judges' reasons.** Both posts give one blurb per winner, quoted below. Those blurbs are the only stated "why". The 2025 bonus winners get one shared sentence per track. The 2024 bonus winners get only names.
- **Team size** is the count of members listed on Devpost. It includes "Private user" entries and, for Risk Manager, one organization account.

## Contest facts (from the Devpost rules pages)

| | 2025 "Atlassian Williams Racing Edition" | 2024 |
|---|---|---|
| Submission window | Oct 27 – Dec 22, 2025 | Oct 15 – Dec 10, 2024 |
| Winners announced | Feb 9, 2026 | Jan 29, 2025 |
| Registered participants (Devpost counter) | 3,495 | 3,704 |
| Public gallery entries | 308 | 143 |
| Categories | Software Teams, Business Teams, Specialized Industries | Teamwork Foundations, World-Class Software Development, High-Velocity Service Management, Executive Strategy and Planning |
| Grand prizes | 1st $15,000 + 2 TEAM '26 tickets + Atlas Camp recognition + swag; 2nd $8,000; 3rd $5,000 | 1st $20,000 + 4 TEAM '25 tickets + meeting with Atlassian devs + blog post; 2nd $12,000; 3rd $8,000 |
| Bonus prizes | Runs on Atlassian ×6, Rovo Apps ×6, Built with Rovo Dev ×6, $2,000 each | Runs on Atlassian ×4, Connect→Forge ×3, Rovo ×3, $1,000 each |

The judging criteria were the same both years. Stage One is pass/fail on whether the app "reasonably fits the theme and reasonably applies the required APIs/SDKs". Stage Two scores three criteria with equal weight:
- "Quality of the Idea: Includes creativity and originality of the idea."
- "Implementation of the Idea: Includes how well the idea was executed by the developer."
- "Potential Impact: Includes the extent to which the solution can help the most Atlassian users."

Two rules matter for how you present an entry:
- The video "should be less than five (5) minutes. Judges are not required to watch beyond five minutes".
- In 2025: "Judges are not required to test the Project and may choose to judge based solely on the text description, images, and video provided in the Submission."

Bonus track rules (2025):
- **Rovo:** requires the "Forge rovo:agent and action modules".
- **Rovo Dev:** requires a write-up of how Rovo Dev was used plus a social media post.
- **Runs on Atlassian:** requires meeting the Runs on Atlassian program requirements.
- **2024 version of Runs on Atlassian:** "do not egress data to any external domains or services and exclusively store data using Forge hosted storage".

---

## 2025 winners

### 1st Place, Software Teams: Secure Notes for Jira
- **Devpost:** https://devpost.com/software/secure-notes-for-jira-coegvb
- **Team:** 3 (Vasyl Zakharchenko, Kseniya Moskalenko, Alina Tsabai). The Community webinar post names the entrant as **Tempo**.
- **Products and features:**
  - Jira issue panel, modal dialogs and a global page, all Custom UI (React/Vite)
  - Forge SQL with a custom Drizzle-based ORM
  - `@forge/kvs` `setSecret` for the encrypted content
  - `@forge/realtime`, Forge events, and a scheduled trigger that cleans expired notes every 5 minutes
  - A **Rovo agent** that reports the audit trail in natural language
- **Runs on Atlassian:** claimed ("Kept the entire system Forge-native without any external services or servers").
- **Not used:** Forge LLM, Teamwork Graph.
- **Marketplace:** not yet; "Marketplace listing with free and Pro editions" is listed as next.
- **Code:** open source (MIT) on GitHub.
- **Problem:** people paste credentials, tokens and incident details into Jira comments and chats, and Jira has "no private, ephemeral channel". The app gives zero-trust, client-side AES-GCM, burn-after-reading notes to named recipients. Admins get an audit trail that shows who, when and which issue, but never the secret.
- **What the page did well:**
  - It states three design principles up front: zero-trust, burn-after-reading, no recovery.
  - It anticipates the obvious objection (auditors still need accountability) and answers it with the audit dashboard.
  - It lists newly released Forge features it used, such as realtime and Forge SQL.
  - It has two videos. One is the Codegeist demo. The other, "Zero Trust Credential Sharing for Jira Service Management Portal(JSM)", shows a second use case.
- **Blog's stated reason:** "Secure Notes for Jira helps software teams capture sensitive context right where work lives, without sacrificing governance or speed. Instead of scattering credentials, incident details, or internal runbook notes across disparate tools, teams can keep everything in Jira with the right access controls and auditability built in."
- **Atlassian praised it before judging.** In the mid-contest blog post (Corey Weathers), it was one of three submissions singled out: "Most 'secure' solutions store keys server-side, which defeats the purpose. Client-side encryption changes the equation. The keys stay in your browser, the encrypted data lives in Jira, and nobody in between can decrypt it."

### 1st Place, Business Teams: Frank.
- **Devpost:** https://devpost.com/software/mystery-nt6xau
- **Team:** 8. The YouTube channel is "Avisi Apps", and the Community post names Avisi. Roles listed: product lead, 3 developers, designer, product marketer, marketer, founder. One developer notes "We had a lot of help from Claude Opus".
- **Products and features:**
  - Jira: each employee is a work item, with custom fields, workflows and automations
  - Confluence: a dedicated onboarding space, and onboarding documents generated per hire
  - A **Rovo agent plus Rovo actions**, answering employees' HR questions with permission-aware links
  - Forge UI Kit and Custom UI, KVS, SQL, async events
  - Permission groups for sensitive HR data
- **Runs on Atlassian:** claimed ("built entirely on Forge and fully Runs on Atlassian").
- **Not used:** Forge LLM. Teamwork Graph is mentioned only as a future plan.
- **Marketplace:** planned next.
- **Problem:** HR staff answer the same questions about leave, onboarding and policy again and again, for each employee. People data is fragmented, and companies don't want "another HR system".
- **What the page did well:**
  - The idea is grounded in conversations with HR professionals and Solution Partners.
  - The setup is built for judges: the app's configuration auto-creates a Jira project, a Confluence space and sample employees plus an onboarding flow, "so the app is not empty when you start".
  - A Loom walkthrough of setup is linked under "Onboarding experience (please read)".
  - It sticks to one clear trust model: "permissions are correct by default".
- **Blog's stated reason:** "Frank is built for teams who live in Atlassian. It keeps People and HR info on the pit wall: profiles, teams, and documents in Jira and Confluence, with HR-safe permissions so sensitive info stays locked down. Onboarding runs like a clean race plan, turning Confluence docs into tasks automatically. And when questions come in, Frank answers in Rovo with permission-aware info and links."
- **Also won:** Bonus, Best Rovo Apps.

### 1st Place, Specialized Industries: FleetOps | Smart incident reporting for fleet operations
- **Devpost:** https://devpost.com/software/fleetops-smart-incident-reporting-for-fleet-operations
- **Team:** 6, from Deiser (part of Devoteam). It's the same core people who won 2nd place in 2024 with Budgety.
- **Products and features:**
  - JSM and **Jira Assets**: at install, a full fleet object schema plus more than 50 sample vehicles are auto-provisioned through Forge queues on `lifecycle:installed`
  - AQL lookup of vehicles by licence plate
  - Entity properties, the Forge Storage API, UI Kit 2, the Forge events queue
  - A **Rovo agent** that draws charts inside its answers
- **AI:** OpenAI GPT-4o Vision, called externally, does the photo analysis and plate OCR. This means it is **not** Runs on Atlassian. The page says they will move to **Forge LLM** "as soon as it provides support for image analysis", and that this would qualify it for Runs on Atlassian.
- **Teamwork Graph:** not used.
- **Quality:** 85% test coverage with Jest. The idea was picked with Jira Product Discovery and the RICE framework.
- **Problem:** drivers report incidents with photos. Today staff create tickets by hand, classify them, find the vehicle and chase missing details. FleetOps reads the photo, classifies the incident and rates its criticality, links or creates the Asset, asks the assignee for missing details, and leaves recommendations.
- **What the page did well:**
  - Zero-setup demo data.
  - A step-by-step install tutorial.
  - Eleven example questions to ask the Rovo agent.
  - An honest list of platform limits it hit, such as being unable to bind an Asset custom field to an object type through the API.
  - A "Bonus track" section explaining the logo.
- **Blog's stated reason:** "FleetOps translates the urgency of track‑side decision‑making to the world of fleet operations. By streamlining incident reporting, capturing structured data, and anchoring everything to Atlassian tools, FleetOps helps distributed teams respond like a synchronized pit crew—logging events quickly, coordinating stakeholders, and learning from every incident to drive continuous improvement."
- **Also won:** Bonus, Best Rovo Apps.

### 2nd Place, Software Teams: Sherlock Sync — Decode your code, illuminate your docs
- **Devpost:** https://devpost.com/software/copycat-la20vz. The blog's link for this entry points to a judges-only review URL; the public slug is "copycat".
- **Team:** 2 (Tanisi Chugh, Manoranjan Maharana). This was their first Forge project.
- **Products and features:**
  - **Bitbucket** merge events arrive through a Forge web trigger and go into a Forge queue, which gets around the 55-second web trigger limit
  - The queue job calls AWS API Gateway, then Lambda, then **AWS Bedrock (Claude Sonnet 4.5)**
  - The result updates the **Confluence** page through REST, including sequence diagrams
  - Slack webhook notifications; a Custom UI config screen; Forge KV storage
- **Rovo:** not used. The page says "Rovo wasn't accessible during implementation".
- **Not used:** Runs on Atlassian (it calls external services), Forge LLM.
- **Problem:** documentation goes stale the moment code changes. This app regenerates service docs on every merge.
- **Page and video:**
  - The page has a detailed architecture write-up and a list of the problems they solved, such as the web trigger timeout and converting HTML images into Confluence XHTML.
  - The Vimeo video, "FinalPresentation_Codegeist2025", runs **345 s, longer than the 5-minute guideline**.
  - Only two gallery images.
- **Blog's stated reason:** "Sherlock Sync turns hidden tribal knowledge in codebases into discoverable, living documentation. For software teams, that means fewer blind corners when onboarding to a service or debugging a critical issue."

### 2nd Place, Business Teams: Sidekick4All Connecting Teams Across Jira and Calendars
- **Devpost:** https://devpost.com/software/sidekick4all-time-tracking-and-capacity-management
- **Team:** 3. YouTube channel: ONETEEM.
- **Already on Marketplace:** the page opens with "NOW available on the Atlassian Marketplace".
- **Products and features:**
  - Jira issue events and entity properties
  - Forge SQL and Custom UI
  - Google Calendar API and Microsoft Graph API over OAuth (external)
- **Rovo:** it won the Rovo bonus, yet its own "What's next" lists "Rovo agents with multiple actions". The page's Rovo use is thin.
- **Problem:** "Work is planned in Jira, but it happens in calendars." The app syncs both ways: Jira issues become focus blocks on the calendar, and meetings become Jira worklogs.
- **What the page did well:** it states the problem as a single sentence, and its sections are short.
- **Blog's stated reason:** "Sidekick4All bridges the gap between Jira and calendars so cross‑functional teams can actually see how work and time line up. It reduces friction in coordination—lining up standups, releases, and key milestones—so teams can spend less time jockeying schedules and more time executing."
- **Also won:** Bonus, Best Rovo Apps.

### 2nd Place, Specialized Industries: YardMaster
- **Devpost:** https://devpost.com/software/test-6y0chd. The slug is literally "test".
- **Team:** 2 (Priyanshu Agrawal, Shubham Pitekar).
- **Products and features:**
  - Jira: each vehicle is an issue, and its physical movement maps to workflow transitions (At Gate → Parked/Docked → Gate Out)
  - A Forge app that generates QR codes of issue keys for mobile scanning, plus dock and parking allotment logic
  - **Confluence** for shift reports and manifests
  - **JSM** for exceptions
  - A **Rovo agent** acting as a "virtual yard assistant"
- **Not used:** Forge LLM, Teamwork Graph. Runs on Atlassian is not claimed.
- **Problem:** yards and warehouses run on paper and radio. Nobody can see dock and parking availability, and docks get double-booked.
- **Page and video:**
  - 16 gallery images, the most of any 2025 podium page.
  - The Vimeo video, "Yardmaster ai", runs 309 s, just over 5 minutes.
- **Blog's stated reason:** "YardMaster brings structure and visibility to complex yard and logistics operations. Think of it as a race strategist for physical assets—helping teams orchestrate movements, reduce idle time, and keep operations flowing smoothly even when conditions change."
- **Also won:** Bonus, Best Rovo Apps.

### 3rd Place, Software Teams: AI Backlog for Jira
- **Devpost:** https://devpost.com/software/ai-backlog-for-jira
- **Team:** 1 (Olivier Stiévenart). YouTube channel: OST Consulting.
- **Products and features:**
  - Forge **Remote** to their own backend on DigitalOcean, running OpenAI embeddings plus chat models
  - Custom UI with Atlaskit
  - Rovo Chat ("a first for us")
- **Forge LLM:** mentioned only as future. Not Runs on Atlassian.
- **Problem:** backlog grooming eats hours, and sprint plans drift from strategy. Users define strategy categories, the AI classifies the backlog into them, and it drafts sprints that respect capacity, allocation percentages and dependencies.
- **Page:** short at 464 words. The author says they "had to cut the video quite hard to make it fit the 5 minutes" and links a longer Loom.
- **Blog's stated reason:** "AI Backlog for Jira uses AI to help teams prioritize and refine issues, turning an overwhelming queue into a clear race plan. By suggesting groupings, next steps, and focus areas, it helps product and engineering teams keep their roadmap aligned with the fastest path to value."
- **Also won:** Bonus, Best Rovo Apps.

### 3rd Place, Business Teams: File Field Cloud
- **Devpost:** https://devpost.com/software/file-field-cloud
- **Team:** 5, from Apwide. Several of the same people won 2nd in 2024 with Apwide Booking.
- **Products and features:**
  - **Forge Object Storage (EAP)**
  - Forge custom fields for Jira and JSM, including the customer portal
  - A Jira full-page module (preview)
  - Rovo Dev used to speed up parts of the build
- **Runs on Atlassian:** yes. Files stay in the customer's instance, and they refused to generate thumbnails externally because that would break Runs on Atlassian.
- **Marketplace:** has a listing; GA is waiting on Object Storage GA.
- **Problem:** teams need dedicated attachment fields with rules (file types, size limits, required before a workflow transition, usable in Automation), not one generic attachment section.
- **Back story:** this is a Cloud port of a Server app that has existed since 2017. The page says the requests "came back from Cloud users" and that new Forge capability finally made the port possible.
- **Blog's stated reason:** "File Field Cloud gives business teams a more flexible, reliable way to manage files directly in Jira. By reducing friction around attachments and document context, it helps teams keep their 'garage' organized—everything in its place and ready when the next task hits the board."
- **Also won:** Bonus, Best Runs on Atlassian.

### 3rd Place, Specialized Industries: Compliant Workflows for Jira
- **Devpost:** https://devpost.com/software/compliant-workflows-for-jira
- **Team:** 1 (Aaron Morris). YouTube channel: "Jira for Life Sciences (by agile-innovations.tech)". The try-it link goes to jira-compliance.com.
- **Products and features:**
  - Jira admin page in Custom UI (React/Atlaskit)
  - Reads live workflow configuration through REST
  - A rules engine with guided auto-fixes
  - Audit-ready workflow reports
  - No data storage at all
- **Runs on Atlassian:** yes ("No customer data leaves Atlassian's environment").
- **Not used:** Rovo.
- **Problem:** pharma, medtech and fintech teams don't trust Jira Cloud configuration. Jira admins don't know FDA or ISO rules, and QA staff don't know Jira, so the same anti-patterns repeat (closed records left editable, permissive transitions, no configuration documentation).
- **What the page did well:** the problem comes from the author's own consulting experience, the target user is narrow, and the output is concrete (audit-ready reports).
- **Blog's stated reason:** "Compliant Workflows for Jira brings guardrails and governance into everyday workflows. For regulated or highly audited industries, it's like ensuring every lap meets spec—without slowing the team down."

### 2025 bonus: Best Runs on Atlassian Apps ($2,000 each)

The blog's one shared sentence for this track: "Across these projects, we saw a clear pattern: when apps stay close to Atlassian's platform, teams get simpler operations, better performance, and fewer operational risks without compromising on capability."

- **Graph Goose — Your Teamwork Graph mapped to the real world!** https://devpost.com/software/graph-goose-your-teamwork-graph-mapped-to-the-real-world
  - Team: 1 (Julian Wolf, who also won 2024 1st place with Runbook Rabbit).
  - What it does: maps **Teamwork Graph** entities to parts of 3D OBJ models, which are stored in **Forge Object Store**. It spans several Forge modules, including a dashboard gadget, and uses Rovo-generated JQL filters.
  - **This is the only winner in either year that is built around Teamwork Graph.**
  - Problem: manufacturing and automotive teams can't see which physical parts a task touches.
- **Asset QR Manager:** https://devpost.com/software/asset-qr-manager
  - Team: 5.
  - What it does: generates and scans QR labels for **Jira Assets** that auto-update asset fields on scan, with a scan history. Uses the Storage API and React/MUI.
  - Problem: QR codes only identify assets, so updates still happen by hand.
- **Immutable Ledger for Jira: Verifiable Audit:** https://devpost.com/software/immutable-ledger
  - Team: 1 (Paul Cutting; YouTube channel ChasingAgility).
  - What it does: a hash-chained audit trail with legal-hold deletion tracking and GDPR-safe erasure, built only on Forge.
  - Problem: Jira's native history can be changed, and it loses context when issues are deleted.
- **Manufacturing 3d visualizer:** https://devpost.com/software/manfucaturing-3d-visualizer
  - Team: 1 (Patricia Ibarrondo).
  - What it does: a Confluence macro with a three.js STL viewer, in Custom UI.
  - Problem: reviewers have to download STL files and open them in CAD software.
  - The Devpost tagline still reads "Will fill later", and the title is misspelled.
- **PitStop — Comment Manager for Your Team that Runs on Atlassian:** https://devpost.com/software/pitstop-comment-manager-for-your-team-that-runs-on-atlassian
  - Team: 2.
  - What it does: comment intelligence (spam detection, intent, bulk actions, reminders) with UI Kit and triggers.
  - They considered the Forge LLM API and rejected it, citing latency, token cost for bulk comments, and "lack of GA".
  - Explicitly designed "not to step on Rovo's toes".
- **File Field Cloud** (also 3rd place; see above).

### 2025 bonus: Best Rovo Apps ($2,000 each)

The blog's shared sentence: "Collectively, these apps showed us how Rovo can help teams see around corners, anticipating issues, suggesting next steps, and turning raw data into actionable insight."

- AI Backlog for Jira, FleetOps, Frank., Sidekick4All, YardMaster (all above).
- **Smart Data Generator for Jira:** https://devpost.com/software/smart-data-generator-for-jira
  - Team: 3 (Apps Dynamic). Already on Marketplace.
  - What it does: generates realistic Jira test data (projects, issues, sprints, worklogs), with a Rovo agent.
  - Problem: vendors need large, realistic Jira test sites. They built it as an internal tool and found nothing like it on Marketplace.

### 2025 bonus: Best Apps Built Using Rovo Dev ($2,000 each)

The blog's shared sentence: "Across these entries, we saw Rovo Dev used not just as a coding assistant, but as an orchestrator of entire workflows—helping teams automate repetitive steps and keep the whole development 'car' running smoothly from planning to production."

- **Sync for Confluence:** https://devpost.com/software/sync-for-confluence
  - Team: 1 (Jens Schumacher, of Released).
  - What it does: syncs Confluence pages into a Zendesk knowledge base.
  - The author is "a Product Manager who hasn't written code in years" and used Rovo Dev to build it. The idea came from a real customer request.
- **Risk Manager:** https://devpost.com/software/risk-manager-lgm9o5
  - Team: 4 (Optimizory).
  - What it does: a risk matrix and auto-calculated risk levels inside Jira.
  - The idea came from a client of their existing Links Explorer app.
- **EpicStory:** https://devpost.com/software/epicstory
  - Team: 2 (both private).
  - What it does: turns an epic description into user stories with acceptance criteria and subtasks.
- **PitstopX:** https://devpost.com/software/pitstopx
  - Team: 1.
  - What it does: incident automation and Confluence "war rooms"; built with Gemini and Kiro.
  - The page notes that Rovo agents were "not available for personal email id accounts".
- **Rovo Autonomous Team Orchestrator:** https://devpost.com/software/rovo-autonomous-team-orchestrator
  - Team: 2.
  - What it does: multiple agents named Auto-Fix, Smart Assign and Chaos Monkey; uses MCP.
- **DevOps Commander:** https://devpost.com/software/devops-commander
  - Team: 1.
  - What it does: a `rovo:agent` that reads Kubernetes and GitOps signals and produces remediation plans.

---

## 2024 winners

### 1st Place, Teamwork Foundations: Capable Images for Confluence
- **Devpost:** https://devpost.com/software/capable-images-for-confluence-asset-library-image-manager
- **Team:** 3 (lead developer, product marketer, product manager), from the vendor Capable. Already has a Marketplace listing.
- **Products and features:**
  - The Confluence **Custom Content** Forge module, so images are stored as first-class Confluence entities
  - Editor insertion with text wrapping and captions
  - Folders
  - Unsplash integration (external); "amazon-web-services" appears in its built-with list
- **Rovo:** not used. Runs on Atlassian is not claimed.
- **Problem:** images are scattered across laptops, Drive, Slack and pages, so finding one is "a scavenger hunt".
- **Page:** three videos, including an "Introduction" and a "Retrospective".
- **Blog's stated reason:** "The team at Capable Images envisioned a tool that would make image management seamless within Confluence, allowing users to store images securely in a centralized location, effortlessly access and reuse images, and enhance Confluence pages."

### 1st Place, World-Class Software Development: Compass Whiteboard
- **Devpost:** https://devpost.com/software/compass-whiteboard
- **Team:** 4. Code on GitHub. This was the lead's first Forge project.
- **Products and features:** **Compass**, React Flow, Forge Storage, Atlaskit.
- **Runs on Atlassian:** yes (won that bonus too).
- **Problem:** Compass shows only direct dependencies and only one relationship type. This adds a whiteboard of transitive dependencies with C4-style views, scorecards, filters, and analysis for orphan nodes and spanning trees.
- **Page:** 12 images.
- **Blog's stated reason:** "This tool enhances Compass by incorporating a whiteboard that allows users to visualize component dependencies in one place. With Compass Whiteboard, users can create relationships between components, view component scorecards, display only certain types of components, or even launch an analysis to view potential issues."

### 1st Place, High-Velocity Service Management: Runbook Rabbit - Let Rovo be your Jira agent's new assistant
- **Devpost:** https://devpost.com/software/runbook-rabbit-let-rovo-be-your-jira-agent-s-new-assistant
- **Team:** 1 (Julian Wolf).
- **Products and features:**
  - **JSM**, Jira Automation (triggers on issue create, comment and field update)
  - **Rovo**
  - ADF traversal, used to highlight the exact runbook sentences the AI relied on
- **Runs on Atlassian:** yes ("no egress!").
- **Problem:** runbooks sit outside JSM. Agents don't read them, and an AI summary alone can't be trusted.
- **What the page did well:** the human-in-the-loop design (highlighting the source text) answers the trust objection. The page is short and personal ("built this app on a backpacking tour through Laos").
- **Blog's stated reason:** "This tool leverages Atlassian Rovo and allows users to integrate runbooks into Jira Service Management, link them to projects and request types, analyze issue context, and suggest actionable next steps based on updates or comments to streamline workflows."
- **Also won:** Bonus, Rovo.

### 1st Place, Executive Strategy and Planning: Campaign Analyser
- **Devpost:** https://devpost.com/software/marketing-campaign-tracker
- **Team:** 3 (SaaSJet, a vendor).
- **Products and features:**
  - **Google Analytics API** through Forge external auth providers (external)
  - Jira API, Custom Entity Store, Custom UI with Redux
  - **Rovo** recommendations
- **Problem:** Google Analytics shows campaign results but not the effort spent, which lives in Jira. Leaders can't connect the two.
- **Blog's stated reason:** "This tool allows users to bring Google Analytics and Jira data together to analyze campaign performance, track team efforts, and optimize resources. With Rovo AI recommendations, leaders can set strategies, plan effectively, and drive campaigns that deliver maximum value."
- **Also won:** Bonus, Rovo.

### 2nd Place, Teamwork Foundations: File Approvals for Jira
- **Devpost:** https://devpost.com/software/file-approvals-for-jira
- **Team:** 2. YouTube channel: Bebapps.
- **Products and features:** PDF.js markup; approval statuses that are searchable in Jira; comments that reuse native Jira comments.
- **Runs on Atlassian:** yes (won that bonus).
- **Problem:** there's no "point at the screen" feedback on files inside Jira. Existing Marketplace apps only manage attachments.
- **Blog's stated reason:** "This tool enables users to leave feedback and markup files directly within Jira, making collaboration easier for teams."

### 2nd Place, World-Class Software Development: Integrate with AWS for Jira
- **Devpost:** https://devpost.com/software/integrate-with-aws-for-jira
- **Team:** 3 (Utoolity, an AWS-focused partner).
- **Architecture:** a Forge frontend over an AWS serverless backend (API Gateway, DynamoDB, EventBridge, Lambda, Step Functions, Resource Explorer, CDK). Heavily external.
- **Back story:** a sibling of the team's existing "Integrate with AWS for Compass" app.
- **Problem:** link AWS resources to Jira projects and issues, and audit their health and compliance from Jira.
- **Blog's stated reason:** "This tool allows users to connect and track AWS resources in Jira, link environments via CloudFormation, configure Resource Explorer views, tag resources to Jira issues, and follow deep links to monitor resource health and compliance—all within DevOps workflow."

### 2nd Place, High-Velocity Service Management: Apwide Booking
- **Devpost:** https://devpost.com/software/apwide-booking
- **Team:** 4 (Apwide). Marketplace link.
- **Products and features:** UI Kit, a **Rovo agent**, 8 templates that auto-configure Jira, conflict detection.
- **Problem:** customers were hacking booking systems together with ScriptRunner or Automation, and those broke when the admin who built them left.
- **Blog's stated reason:** "This tool allows users to transform Jira into a resource management system with automated conflict detection, eight pre-built booking templates, AI-powered assistance via the Booking Rovo Agent, and seamless resource scheduling—all within Jira workflows"

### 2nd Place, Executive Strategy and Planning: Budgety – Financial Management Assistant
- **Devpost:** https://devpost.com/software/budgety-financial-management-assistant
- **Team:** 4 (Deiser).
- **Products and features:** a **Rovo agent** that categorises costs, separates direct from indirect, and puts charts in its answers.
- **Back story:** the page says they had been working on the agent since August, before the contest, and refined it during the hackathon.
- **Problem:** managers need budget reports inside Jira.
- **Blog's stated reason:** "This Rovo agent is designed to empower decision-makers with critical financial insights. By providing detailed budget analyses, categorization of costs, and cumulative tracking, it enables executives to make informed, data-driven decisions."
- **Also won:** Bonus, Rovo.

### 3rd Place, Teamwork Foundations: JiraDoc AI
- **Devpost:** https://devpost.com/software/jiradoc-ai
- **Team:** 2.
- **Products and features:** fetches epics down to subtasks with JQL; a **Rovo agent** writes Confluence documentation; interactive refinement.
- **Problem:** turning tracked work into documentation takes hours by hand.
- **Blog's stated reason:** "With the power of Rovo, this tool helps users translate the wealth of information found in Jira into meaningful documentation."

### 3rd Place, World-Class Software Development: FlowSense - Intelligent Flowboards
- **Devpost:** https://devpost.com/software/flowsense-intelligent-fowboards
- **Team:** 2.
- **Products and features:** Custom UI canvas plus grid; AI-generated flows and maps through **OpenAI on AWS Lambda** (external); a **Rovo agent**; links into Jira.
- **Problem:** product teams moving from discovery to definition; positioned as "Miro AI for Atlassian users who prefer structure".
- **Blog's stated reason:** "With Flowsense, product teams are equipped with a visual collaboration tool designed to simplify the process of visualizing user journeys, flows, and maps."

### 3rd Place, High-Velocity Service Management: SLA Insights and Bottleneck Analytics for JSM
- **Devpost:** https://devpost.com/software/sla-insights-and-bottleneck-analytics-for-jsm
- **Team:** 1 (Roman, Simplify Software). Marketplace link.
- **Products and features:** JSM SLA data shown with Chart.js.
- **Rovo:** none in any meaningful sense.
- **Problem:** native SLA reporting lacks trends, comparisons and predictions.
- **Blog's stated reason:** "This tool allows users to analyze, compare, and predict SLA performance in JSM with detailed metrics, interactive charts, and trend analysis."

### 3rd Place, Executive Strategy and Planning: Team Stress Analytics and Insights for Jira
- **Devpost:** https://devpost.com/software/stress-vx1inl
- **Team:** 1 (the same Roman / Simplify Software, which won two 3rd places in 2024). Marketplace link.
- **Products and features:** workload, deadline and SLA metrics, thresholds and "stress flags".
- **Runs on Atlassian:** yes (won that bonus).
- **Problem:** burnout is invisible until it's too late.
- **Blog's stated reason:** "It visualizes data in reports to help identify stress triggers, enabling teams to take actionable steps like redistributing tasks or scheduling breaks to promote team well-being."

### 2024 bonus winners (the blog gives names only)

- **Runs on Atlassian:** Compass Whiteboard, Team Stress Analytics, File Approvals (all above), and:
  - **Projects Insight Edge:** https://devpost.com/software/projects-insight-edge. Team of 2. A composite "PIE score" for the whole project landscape, a Rovo agent with actions, 16 images.
- **Connect to Forge:**
  - **Metaview:** https://devpost.com/software/metaview-epwa0s. Team of 2. Dashboard-like views with 40+ widgets; Marketplace.
  - **Issue Merger for Jira with Rovo agent:** https://devpost.com/software/issue-merger-for-jira-b6uxk7. Team of 4 (Appsvio). A Connect→Forge migration plus a "Merge Issues" Rovo agent.
  - **See All Unresolved Comments:** https://devpost.com/software/see-all-unresolved-comments. Team of 1. Rebuilt in UI Kit using the dynamic content byline; an existing Marketplace app.
- **Rovo:** Budgety, Runbook Rabbit, Campaign Analyser (all above).

---

## Non-winners sampled for contrast (15)

I picked these from the crowded themes and from near-duplicates of winners.

| Entry | Year | Team | What it is | Notes |
|---|---|---|---|---|
| [Pit Wall Strategist](https://devpost.com/software/pit-wall-strategist) | 2025 | 1 | F1-themed "AI Race Engineer" for sprint risk, WIP and burnout | 13 images, Rovo; one of ~40 sprint-health dashboards |
| [Sprintly](https://devpost.com/software/sprintly-aqj7pd) | 2025 | 1 | "Sprint pit-wall" for blockers, WIP, scope creep | Same cluster |
| [ForgeAnalytrics](https://devpost.com/software/forgeanalytrics) | 2025 | 1 | Daily standup report from comments, plus duplicate detection | Express/Node backend, not really Forge |
| [RetroVision](https://devpost.com/software/atlastrace) | 2025 | 4 | Jira gadget that auto-generates retro insights | Long page (2,800 words) |
| [MeetingMind](https://devpost.com/software/meetingmind-gnjamu) | 2025 | 1 | Paste a transcript, get Jira tasks (OpenAI) | 1 image |
| [PR Guard](https://devpost.com/software/pr-guard) | 2025 | 2 | Blocks Jira transitions until linked GitHub PRs are ready; Rovo explains | Problem sourced from Community threads |
| [Incident Pit Stop](https://devpost.com/software/incident-pit-stop) | 2025 | 1 | Rovo agent "panic button" for Sev-1 incidents | 1 image |
| [TriageNinja](https://devpost.com/software/triageninja-for-jira) | 2025 | 1 | Ticket triage on **Forge LLM** (Claude via Forge LLM API) | The only Forge-LLM-first entry I sampled |
| [Heatmap Insights](https://devpost.com/software/teamwork-insight-heatmap) | 2025 | 3 | Contribution heatmap "built on Teamwork Graph principles" | No try-it link |
| [Onboarding Grand Prix](https://devpost.com/software/onboarding-grand-prix) | 2025 | 2 | Gamified onboarding on Jira + Confluence + Rovo | Same space as Frank |
| [Model Viewer for Jira](https://devpost.com/software/model-viewer-for-jira) | 2025 | 4 | 70+ CAD formats in Jira and Confluence (Move Work Forward) | Same space as Manufacturing 3D Visualizer, which won a bonus; uses the external Autodesk APS service |
| [Smart Vault for JSM](https://devpost.com/software/smart-vault-for-jsm) | 2025 | 1 | Rovo + AES-256 to secure credentials pasted into JSM | Same idea as Secure Notes (1st); no try-it link |
| [Data Encryption for Confluence](https://devpost.com/software/data-encryption-for-confluence) | 2024 | 2 | Secret/password encryption in Confluence; on Marketplace | Same idea space, didn't place in 2024 |
| [AI Meeting Summarizer](https://devpost.com/software/ai-meeting-summarizer) | 2024 | 1 | Flask app, transcription → Confluence/Jira | Not built on Forge |
| [Retro Notes](https://devpost.com/software/retro-notes) | 2024 | 1 | Notes on tickets pulled into retros, Rovo agent; on Marketplace | |

Page mechanics (image count, word count, install section, try-it link) **did not separate winners from these 15**. Both groups typically had 4–8 images, 400–1,000 words and an install section. The difference lies in the idea and who built it, as the next section shows.

---

## Patterns

### 1. Established Marketplace vendors take most podium spots
- **All three 2025 first places were companies.** The Community webinar post names them: Tempo (Secure Notes), Avisi (Frank) and Deiser / Devoteam (FleetOps).
- **At least 15 of the 21 podium places across both years** went to entrants with a company YouTube channel, a Marketplace listing at submission time, or an existing product line:
  - 2025: Tempo, Avisi, Deiser, ONETEEM, Apwide, agile-innovations.tech, OST Consulting.
  - 2024: Capable, SaaSJet, Utoolity, Bebapps, Apwide, Deiser, Simplify ×2.
- **The same people come back and win again:**
  - Deiser: 2024 2nd + Rovo bonus → 2025 1st + Rovo bonus, with the same four core people.
  - Apwide: 2024 2nd → 2025 3rd + Runs on Atlassian bonus.
  - Julian Wolf: 2024 1st + Rovo bonus → 2025 Runs on Atlassian bonus.
  - Simplify Software: two 2024 3rd places.
- **Several winners were existing products extended or ported:**
  - File Field Cloud: a 2017 Server app ported to Cloud.
  - Sidekick4All and Smart Data Generator: already on Marketplace.
  - Budgety: agent work started in August, before the contest.
  - Integrate with AWS: sibling of an existing app.
  - All three 2024 Connect→Forge winners: migrations by design.
- **The rules allow this.** Existing projects are eligible if "updated or rebuilt in the Forge platform" during the contest.
- **Solo and small teams do win**: Runbook Rabbit (1st, solo), AI Backlog, Compliant Workflows, Sherlock Sync, YardMaster. But almost all of them still pitch a specific, practitioner-sourced problem.

### 2. Winners solve one concrete, sourced problem for a named user
Nearly every winning page opens with a specific person who has a specific pain, often with evidence:

| Winner | Who has the problem | Evidence on the page |
|---|---|---|
| Frank | HR answering the same questions per employee | Interviews with HR professionals and Solution Partners |
| Compliant Workflows | Life-sciences QA teams | Author's consulting work: "I've helped fix these issues repeatedly" |
| Apwide Booking | Customers repurposing the vendor's own tool | Booking systems that broke when the admin left |
| Sync for Confluence / Risk Manager | A real customer | Direct customer request |
| File Field | Customers | 10 years of customer requests |

Most non-winners open with a generic pain ("teams fail sprints", "meetings are chaotic").

### 3. "Make Jira/Confluence do a missing primitive natively" wins repeatedly
- **Files and images:**
  - Capable Images (2024 1st)
  - File Approvals (2024 2nd)
  - File Field Cloud (2025 3rd)
- **Secure data:**
  - Secure Notes (2025 1st)
  - Immutable Ledger (2025 bonus)
- **Compliance or workflow config:**
  - Compliant Workflows (2025 3rd)
- **Native visualisation:**
  - Compass Whiteboard (2024 1st)
  - Graph Goose (2025 bonus)
  - Manufacturing 3D Visualizer (2025 bonus)

These are unglamorous, platform-deep utilities. The 2025 blog says so directly: "Others stayed grounded in everyday business reality: focusing on the (sometimes) unglamorous but critical workflows".

### 4. Non-software and vertical domains are overrepresented among winners
- **2024 podium:** marketing (Campaign Analyser), finance (Budgety), resource booking (Apwide).
- **2025 podium:** HR (Frank), fleet (FleetOps), yard logistics (YardMaster), regulated life sciences (Compliant Workflows), calendars (Sidekick4All).
- **2025 Runs on Atlassian bonus:** manufacturing and physical assets (Asset QR Manager, Manufacturing 3D Visualizer, Graph Goose).

A common move among winners is modelling a real-world object as a Jira work item or Asset: an employee in Frank, a vehicle in FleetOps and YardMaster, a physical asset in Asset QR Manager.

### 5. Rovo: valuable, but as a grounded agent over the app's own data
- **Rovo agents in winners:**
  - 2025 podium: 6 of 9 use a Rovo agent (Frank, FleetOps, YardMaster, Sidekick4All, AI Backlog, Secure Notes).
  - 2024 podium: 7 of 12 use Rovo (Runbook Rabbit, Campaign Analyser, Apwide Booking, Budgety, JiraDoc AI, FlowSense, Team Stress).
- **The winning pattern is an agent grounded in structured data the app owns or creates**, such as fleet Assets, employee records, budgets, runbooks or audit logs, often with charts in the answers (FleetOps, Budgety).
- **Generic "AI assistant for Jira" entries were everywhere and did not place.** About 135 of the 308 2025 taglines mention AI, an agent, a copilot or Rovo.
- **Rovo is not required:** 3 of 9 2025 podium apps (Sherlock Sync, File Field Cloud, Compliant Workflows) and 5 of 12 2024 podium apps (Capable Images, Compass Whiteboard, Integrate with AWS, File Approvals, SLA Insights) have no Rovo. Sherlock Sync placed 2nd without Rovo access at all.

### 6. Forge LLM and Teamwork Graph: not yet differentiators
- **No winner in either year runs its AI on Forge LLM.**
  - FleetOps and AI Backlog name it as a future step.
  - PitStop rejected it as "not GA", too slow and too costly in tokens.
  - TriageNinja, which is built on Forge LLM, did not place.
  - Winners that needed an LLM called OpenAI or Bedrock externally and accepted losing Runs on Atlassian.
- **Teamwork Graph appears in exactly one winner**, Graph Goose, which won a bonus. Frank mentions it only as future work. Heatmap Insights claimed "Teamwork Graph principles" and did not place.

### 7. Runs on Atlassian helps but isn't decisive
- 4 of 9 2025 podium apps claim Runs on Atlassian: Secure Notes, Frank, File Field and Compliant Workflows.
- FleetOps (1st), Sherlock Sync (2nd) and AI Backlog (3rd) are openly external.
- In 2024, 4 of 12 podium apps were Runs on Atlassian bonus winners.
- What does seem to count is **using new platform features in earnest**:
  - Forge Object Storage EAP (File Field, Graph Goose)
  - `@forge/realtime` and Forge SQL (Secure Notes)
  - Assets auto-provisioning (FleetOps)
  - The Custom Content module (Capable Images)
  - The dynamic content byline (See All Unresolved Comments)

### 8. Making the app easy for judges to evaluate
The rules say judges may never install the app. Winners still reduced friction:
- Frank and FleetOps auto-create projects, spaces, schemas and sample data at install.
- AI Backlog and Frank link a Loom walkthrough beyond the 5-minute video.

Two podium videos ran over the 5-minute limit, so overlength isn't fatal: Sherlock Sync (345 s) and YardMaster (309 s).

Several winners have rough pages and still won:
- YardMaster's slug is "test-6y0chd".
- Manufacturing 3D Visualizer's tagline is "Will fill later".

So polish is not the deciding factor. Problem and fit are.

### 9. The F1 theme did not need to be in the product
- About 75 of the 308 2025 entries used racing or pit-stop language in their name or tagline (rough regex count).
- **No podium app is racing-themed.** The racing metaphors in the winners' blog blurbs ("pit wall", "garage", "race plan") were written by Atlassian.
- The racing-named entries that won anything won bonuses only: PitStop Comment Manager (Runs on Atlassian), PitstopX (Rovo Dev) and Rovo Autonomous Team Orchestrator (Rovo Dev; "pit crew" appears only in its tagline).

### Crowded idea spaces

Counts come from my hand read of all 308 names and taglines for 2025 (numbers are row positions in the gallery order) and all 143 for 2024. They are approximate because taglines can be vague.

| Theme | 2025 entries | 2025 prizes | 2024 entries | 2024 prizes |
|---|---|---|---|---|
| **AI sprint health / delivery risk / "race engineer" dashboard** (e.g. Pit Wall Strategist, Sprintly, PitWall AI, Rovo Race Engineer, Sprint Doctor, AI Sprint Risk Predictor, Pitwallz, Sprint Telemetry…) | **~40** (rows 24, 26, 27, 31, 52, 53, 57, 59, 65, 69, 71, 72, 74, 77, 81, 95, 98, 114, 116, 133, 139, 144, 148, 151, 153, 158, 190, 193, 203, 206, 216, 222, 232, 240, 269, 272, 278, 279, 289, 302) | **0** | a few (Forecast gadget, SprintGenie, Focus Flow) | 0 podium (Projects Insight Edge won a Runs on Atlassian bonus with a project-health score) |
| **PR / code review / CI pipeline bots** | ~25 | **0** | ~7 (Stacks, ReviewReady, Git it, GitAuto, IntelliReview, deX AI, Repotopia) | 0 |
| **Security / compliance / audit / secrets** | ~25 | **4** (Secure Notes 1st, Compliant Workflows 3rd, Immutable Ledger and Risk Manager bonuses) | ~6 (Data Encryption, AI Vendor Risk, QC Compliance, File Type Checker, Project Access Review, Policy officer) | 0 |
| **Physical world / industry vertical** (fleet, yard, manufacturing, CAD, healthcare, maritime, energy) | ~20 | **5** (FleetOps 1st, YardMaster 2nd, three bonuses) | ~2 | 0 (Apwide Booking 2nd, if you count devices and rooms) |
| **Incident / war-room / MTTR AI agents** | ~13 | 3, all Rovo Dev bonuses (PitstopX, DevOps Commander, Rovo Autonomous Team Orchestrator); 0 podium | ~3 (FaiLED, Post-Incident Assist, MiniGenie) | Runbook Rabbit 1st (runbooks rather than incident orchestration) |
| **Ticket quality / epic→stories / triage / duplicates** | ~14 | AI Backlog 3rd; EpicStory Rovo Dev bonus | ~8 | Issue Merger, Connect→Forge bonus only |
| **HR / onboarding / people** | ~12 | Frank 1st | ~4 (Career Path Map, Skills Perspective, Sparqly, Jira Skill Tagger) | 0 |
| **Docs from code or Jira (AI-generated Confluence docs)** | ~10 | Sherlock Sync 2nd; Sync for Confluence Rovo Dev bonus | ~5 | JiraDoc AI 3rd |
| **Meetings → tasks / meeting summarizers** | ~8 | **0** | ~4 | **0** |
| **Retrospective bots** | 3 (SprintGPT, RetroVision, Multi-team Retros) | **0** | 2 (Retro Notes, devActivity) | **0** |
| **AI standup summaries** | 1–2 (ForgeAnalytrics, Devlog) | **0** | 0 explicit | 0 |
| **Burnout / wellbeing / mood** | ~5 | 0 | ~4 (Sprint Pulse, Nexus, Low Carbon Work) | Team Stress Analytics 3rd |
| **Off-topic or placeholder entries** (car price prediction, hotel booking, fitness app, "harsh sharma.ai", "Draft", "aaa") | ~20 | 0 | ~4 | 0 |

**Themes that won repeatedly:**
- Native primitives for files, images and secrets.
- Grounded Rovo agents for non-software business functions (finance, marketing, HR, fleet).
- Compliance and trust.
- Physical-world verticals modelled in Jira or Assets.
- AI-generated documentation (JiraDoc AI 2024, Sherlock Sync 2025).

**Themes that never placed on a podium despite many entries:**
- **AI sprint-health / delivery-risk dashboards**: ~40 entries in 2025, none won anything, which makes it the most crowded idea space in 2025.
- **PR / code-review bots**: ~32 entries over two years, none won anything.
- **Meeting-to-tasks summarizers**: ~12 entries over two years, none won anything.
- **Retro and standup bots**: few entries, none won anything.
- **Incident war-room agents**: about 16 entries over two years. Runbook Rabbit (2024 1st) is runbook guidance rather than incident orchestration. The 2025 war-room agents won only Rovo Dev bonuses.
- **Generic "AI assistant / copilot for Jira" entries**: very common, none won anything.

The "AI standup summary" and "sprint retro" spaces were less crowded than expected (1–3 entries a year). They are just never rewarded. The truly crowded loser space in 2025 was the F1-themed sprint-risk dashboard.

**Same idea, different result.** Several ideas appear among both winners and losers, so execution and who built it matter:
- Secure Notes (1st) vs Smart Vault for JSM (solo, no try-it link) and 2024's Data Encryption for Confluence.
- Manufacturing 3D Visualizer (bonus) vs Model Viewer for Jira (vendor, external APS service).
- Frank (1st) vs Onboarding Grand Prix.
- Campaign Analyser (2024 1st) vs CampaignAnalyzerPro (2025, no prize).

Where the winner's page differs, it differs in trust design (zero-trust crypto, permission model), in staying on-platform, and in having a real customer behind it.

---

## Gaps and failures
- WebFetch returned 403 for codegeist.devpost.com. Fetching the Devpost pages directly with curl worked, and every page listed here loaded.
- No judge comments or scoring rationale are published for either year. The "stated reasons" above are the winners-post blurbs only.
- Video content was not reviewed. YouTube durations were unavailable because of a consent wall.
- The team-size and vendor attributions come only from the Devpost team list, the video channel names and the Community post. I did not verify vendor status anywhere else.

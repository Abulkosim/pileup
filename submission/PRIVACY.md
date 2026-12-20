# Pileup privacy policy

Last updated: 2026-12-20

Pileup is a Forge app for Jira Service Management. It runs entirely on Atlassian's Forge platform ("Runs on Atlassian"): it has no servers of its own and sends no data outside Atlassian.

## What Pileup stores

For each request in a service project where Pileup is installed, Pileup stores in the app's Forge SQL database on that site:

- the request key and id, summary, description and creation time;
- the reporter's display name, email address (when Jira returns it), account id and JSM organizations;
- the facts Pileup extracts from the request (carrier, destination, error, order references, language) and the pile it belongs to;
- the updates agents send through Pileup and their delivery state, and the answers customers give through the portal action.

## How it is processed

Request text is read by Forge LLMs (Anthropic Claude models hosted by Atlassian) to extract the facts above and to group requests. Forge LLMs process data within Atlassian's platform, under Atlassian's terms for Forge LLMs.

## Who can see it

Only people who can already open the requests in Jira. Pileup checks each agent's Jira permissions before showing a request, and customers see only their own request.

## Retention and deletion

Data stays in the site's Forge SQL database while the app is installed. Deleting a request removes it from Pileup. Uninstalling the app deletes all of its stored data.

## Contact

Questions: open an issue at the address given on the app's Devpost page.

/**
 * Open a request in Jira. Inside the Forge iframe the host navigates; in the local
 * preview there is no host (the bridge throws on load), so this resolves false and
 * the page says what would happen. The bridge is imported lazily for that reason.
 */
export async function openRequest(key: string): Promise<boolean> {
	try {
		const { router } = await import('@forge/bridge');
		await router.navigate(`/browse/${encodeURIComponent(key)}`);
		return true;
	} catch {
		return false;
	}
}

/** Open the Pileup queue page (module pileup-queue) of a project. False in the local preview. */
export async function openQueuePage(projectKey?: string): Promise<boolean> {
	try {
		const { router } = await import('@forge/bridge');
		await router.navigate({ target: 'module', moduleKey: 'pileup-queue', ...(projectKey ? { projectKey } : {}) });
		return true;
	} catch {
		return false;
	}
}

import { createRoot } from 'react-dom/client';

import AppProvider from '@atlaskit/app-provider';
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';
import { view } from '@forge/bridge';

import { App, MODULE_SURFACE, type Surface } from './App';
import { forgePostCustomerAnswer, forgeRequestStatus, forgeSource } from './data/forgeSource';
import './base.css';

/**
 * Forge Custom UI entry. One bundle serves three modules (manifest.yml):
 * pileup-queue (queue page), pileup-request-panel (issue context), pileup-portal-status (customer portal action).
 * The Jira host owns the theme: view.theme.enable() follows the user's light or dark setting. Whether the host
 * serves Atlassian Sans inside the iframe is unverified until tested on a Jira site.
 */
async function boot() {
	try {
		await view.theme.enable();
	} catch {
		await setGlobalTheme({ light: 'light', dark: 'dark', colorMode: 'auto', typography: 'typography', spacing: 'spacing', shape: 'shape' });
	}
	const ctx = await view.getContext();
	const ext = (ctx.extension ?? {}) as { issue?: { key?: string }; project?: { key?: string }; request?: { key?: string } };
	const kind = MODULE_SURFACE[ctx.moduleKey] ?? 'queue';
	const requestKey = ext.request?.key ?? '';
	const surface: Surface =
		kind === 'panel'
			? { kind, issueKey: ext.issue?.key ?? '', projectKey: ext.project?.key }
			: kind === 'portal'
				? { kind, locale: ctx.locale, loadStatus: forgeRequestStatus, answer: (body) => forgePostCustomerAnswer(requestKey, body) }
				: { kind: 'queue' };
	// The portal action never loads agent data: its resolver function exposes only getRequestStatus.
	const source = await forgeSource();
	createRoot(document.getElementById('root')!).render(
		<AppProvider UNSAFE_isThemingDisabled>
			<App surface={surface} source={source} />
		</AppProvider>,
	);
}

void boot();

import { createRoot } from 'react-dom/client';

import AppProvider from '@atlaskit/app-provider';
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';
import { view } from '@forge/bridge';

import { App } from './App';
import './base.css';

/**
 * Forge Custom UI entry (jiraServiceManagement:queuePage).
 * The Jira host owns the theme: view.theme.enable() follows the user's light or dark
 * setting. The typography theme (Atlassian Sans) is requested here too; whether the
 * host serves the font inside the iframe is unverified until tested on a Jira site.
 */
async function boot() {
	try {
		await view.theme.enable();
	} catch {
		await setGlobalTheme({ light: 'light', dark: 'dark', colorMode: 'auto', typography: 'typography', spacing: 'spacing', shape: 'shape' });
	}
	createRoot(document.getElementById('root')!).render(
		<AppProvider UNSAFE_isThemingDisabled>
			<App />
		</AppProvider>,
	);
}

void boot();

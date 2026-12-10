import Heading from '@atlaskit/heading';
import LockLockedIcon from '@atlaskit/icon/core/lock-locked';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';

import { deniedProject } from '../data/denied';

const wrap = xcss({ padding: 'space.300', maxWidth: '560px', textWrap: 'pretty' });
const compact = xcss({ padding: 'space.200', textWrap: 'pretty' });

/**
 * What a non-agent sees on an agent surface (queue page, request panel) when the backend refuses them:
 * who Pileup is for, the backend's own words, and what to do about it. Never a stack trace.
 */
export function DeniedState({ message, size = 'page' }: { message: string; size?: 'page' | 'panel' }) {
	const project = deniedProject(message);
	return (
		<Box xcss={size === 'page' ? wrap : compact} role="status" data-state="denied">
			<Stack space="space.150">
				<Inline space="space.100" alignBlock="center">
					<LockLockedIcon label="" color="currentColor" />
					<Heading size={size === 'page' ? 'medium' : 'xsmall'} as={size === 'page' ? 'h1' : 'h2'}>
						Pileup is for {project ? `${project} agents` : 'this project’s agents'}
					</Heading>
				</Inline>
				<Text as="p">{/[.!]$/.test(message) ? message : `${message}.`}</Text>
				<Text as="p" color="color.text.subtle">
					Pileup shows requests and their customers, so it opens only for people who work this service desk. If you do, ask a Jira admin to add you to the project’s agents.
				</Text>
			</Stack>
		</Box>
	);
}

import ProgressBar from '@atlaskit/progress-bar';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';

import type { DemoLoad } from '../lib/useDemoLoad';

const barWide = xcss({ width: '100%', maxWidth: '480px' });
const barSlim = xcss({ width: '160px', flexShrink: 0 });
const nowrap = xcss({ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' });

const progressText = (d: DemoLoad) => `Creating demo requests: ${d.status?.loaded ?? 0} of ${d.status?.total ?? 0}`;

/** "Creating demo requests: 40 of 150" with a bar. `slim`: one line, for the header while piles are on screen. */
export function DemoProgress({ demo, slim = false }: { demo: DemoLoad; slim?: boolean }) {
	const st = demo.status;
	const value = st && st.total ? st.loaded / st.total : 0;
	const text = progressText(demo);
	if (slim) {
		return (
			<Box data-demo-progress>
				<Inline space="space.150" alignBlock="center" shouldWrap>
					<Box xcss={barSlim}>
						<ProgressBar value={value} ariaLabel={text} />
					</Box>
					<Box xcss={nowrap} role="status">
						<Text size="small" color="color.text.subtle">
							{text}
						</Text>
					</Box>
					<Text size="small" color="color.text.subtlest">
						Keep this page open
					</Text>
				</Inline>
			</Box>
		);
	}
	return (
		<Box data-demo-progress>
			<Stack space="space.100">
				<Box xcss={barWide}>
					<ProgressBar value={value} ariaLabel={text} />
				</Box>
				<Box xcss={nowrap} role="status">
					<Text weight="medium">{text}</Text>
				</Box>
			</Stack>
		</Box>
	);
}

/** The load stopped: say where, in the server's words, and offer to go on. Trying again never creates a request twice. */
export function DemoError({ demo }: { demo: DemoLoad }) {
	const st = demo.status;
	return (
		<SectionMessage
			appearance="warning"
			title={st && st.loaded > 0 ? `The demo load stopped at ${st.loaded} of ${st.total}` : 'The demo load did not start'}
			actions={[
				<SectionMessageAction key="retry" onClick={demo.start}>
					Try again
				</SectionMessageAction>,
			]}
		>
			<Text as="p">
				{demo.error} Requests already created stay, and trying again never creates one twice.
			</Text>
		</SectionMessage>
	);
}

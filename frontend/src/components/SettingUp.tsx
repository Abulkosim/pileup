import { useEffect } from 'react';

import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Stack, Text, xcss } from '@atlaskit/primitives';

const wrap = xcss({ padding: 'space.300', maxWidth: '560px', textWrap: 'pretty' });
const compact = xcss({ padding: 'space.200', textWrap: 'pretty' });

/**
 * Right after install, the backend is still creating its storage. Say that plainly, say what happens next,
 * and offer to check again. Not an error, not an empty queue.
 */
export function SettingUp({ size = 'page', onCheck }: { size?: 'page' | 'panel'; onCheck: () => void }) {
	// Checks again by itself every 20 s, so nobody has to keep clicking.
	useEffect(() => {
		const id = setInterval(onCheck, 20_000);
		return () => clearInterval(id);
	}, [onCheck]);
	return (
		<Box xcss={size === 'page' ? wrap : compact} role="status" data-state="setting-up">
			<Stack space="space.150">
				<Heading size={size === 'page' ? 'medium' : 'xsmall'} as={size === 'page' ? 'h1' : 'h2'}>
					Pileup is getting ready
				</Heading>
				<Text as="p">
					It is setting up its storage, which takes a minute or two after install. Then it reads the requests in this project; new requests
					appear a few minutes after they arrive.
				</Text>
				<Box>
					<Button onClick={onCheck}>Check again</Button>
				</Box>
			</Stack>
		</Box>
	);
}

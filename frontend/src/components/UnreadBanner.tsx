import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import { Box, Text, xcss } from '@atlaskit/primitives';

import type { OneOffView } from '../data/types';
import { plural, type Format } from '../lib/format';

const listStyles = xcss({ listStyle: 'none', margin: 'space.0', padding: 'space.0' });
const rowStyles = xcss({ display: 'flex', flexWrap: 'wrap', columnGap: 'space.100', minWidth: '0' });

/** The reader failed on some requests. They are listed here, not grouped, so nobody loses them. */
export function UnreadBanner({ unread, fmt, onRetry }: { unread: OneOffView[]; fmt: Format; onRetry?: () => void }) {
	return (
		<SectionMessage
			appearance="warning"
			title={`Couldn’t read ${plural(unread.length, 'request')}, so ${unread.length === 1 ? 'it is' : 'they are'} in no pile`}
			actions={[
				<SectionMessageAction key="retry" onClick={onRetry ?? (() => window.location.reload())}>
					Try reading again
				</SectionMessageAction>,
			]}
		>
			<Box as="ul" xcss={listStyles}>
				{unread.map((u) => (
					<Box as="li" key={u.id} xcss={rowStyles}>
						<Text weight="medium">{u.id}</Text>
						<Text>{u.summary}</Text>
						<Text color="color.text.subtle">
							{u.org} · {u.lang} · {fmt.dayTime(u.at)}
						</Text>
					</Box>
				))}
			</Box>
		</SectionMessage>
	);
}

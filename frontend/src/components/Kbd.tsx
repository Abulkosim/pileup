import type { ReactNode } from 'react';

import { Box, xcss } from '@atlaskit/primitives';

const kbdStyles = xcss({
	display: 'inline-flex',
	alignItems: 'center',
	justifyContent: 'center',
	minWidth: '20px',
	height: '20px',
	paddingInline: 'space.050',
	font: 'font.body.small',
	fontWeight: 'font.weight.medium',
	color: 'color.text.subtle',
	backgroundColor: 'elevation.surface',
	borderWidth: 'border.width',
	borderStyle: 'solid',
	borderColor: 'color.border',
	borderBlockEndWidth: 'border.width.selected',
	borderRadius: 'radius.small',
});

/** A key cap. Atlaskit has no public keyboard-key component, so this is drawn with tokens. */
export function Kbd({ children }: { children: ReactNode }) {
	return (
		<Box as="kbd" xcss={kbdStyles}>
			{children}
		</Box>
	);
}

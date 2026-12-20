import { token } from '@atlaskit/tokens';

import type { MemberState, PileState } from '../data/types';

/**
 * Two colour systems, each with one meaning:
 *
 * Lozenges say the lifecycle step, so each state reads differently:
 *   forming = warning (proposed, needs a decision), incident = danger (folded, nobody told),
 *   update sent = information (told, waiting on the fix), verifying = discovery (checking orders),
 *   cleared = success.
 *
 * The drawn strip and stack say the orders, the thing customers feel:
 *   red (chart.danger) = orders still stuck in an open pile, green (chart.success.bold) = orders verified moving,
 *   grey (chart.neutral) = one-offs. A pile still forming is only a proposal, so it is drawn as an outline
 *   (chart.warning.bold) around a pale fill (background.warning), not as a solid mass: it differs from a red
 *   incident by shape as well as hue, and a page of forming piles stays calm.
 * So a blue "Update sent" lozenge sits on a red band: the lead has spoken, the orders are still stuck.
 */
export const STATE_LABEL: Record<PileState, string> = {
	forming: 'Forming',
	incident: 'Incident',
	update_sent: 'Update sent',
	verifying: 'Verifying',
	cleared: 'Cleared',
};

export type LozengeTone = 'warning' | 'danger' | 'information' | 'discovery' | 'success' | 'neutral';

export const STATE_TONE: Record<PileState, LozengeTone> = {
	forming: 'warning',
	incident: 'danger',
	update_sent: 'information',
	verifying: 'discovery',
	cleared: 'success',
};

/** Chart tokens for the drawn parts (bands, slivers, ticks). Bold variants where the plain one is under 3:1 on the surface. */
export const INK = {
	forming: token('color.chart.warning.bold'),
	open: token('color.chart.danger'),
	verified: token('color.chart.success.bold'),
	oneOff: token('color.chart.neutral'),
} as const;

/** The pale inside of a forming band (its outline is INK.forming). */
export const FORMING_FILL = token('color.background.warning');

/** Opacity of a band after its last request, once the pile has been quiet for a day: still there, no longer loud. */
export const QUIET_OPACITY = 0.35;

export function memberInk(state: MemberState): string {
	if (state === 'proposed') return INK.forming;
	return state === 'verified' ? INK.verified : INK.open;
}

export function pileInk(state: PileState): string {
	if (state === 'forming') return INK.forming;
	if (state === 'cleared') return INK.verified;
	return INK.open;
}

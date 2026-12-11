/** Progress of one background send, per request (getSendStatus, SendStatusView in src/forge/contract.ts). */
export interface SendStatus {
	state: 'queued' | 'sending' | 'done' | 'failed';
	total: number;
	posted: number;
	failed: number;
	/** No longer sent: the request left the pile, or was deleted or moved. */
	cancelled: number;
	error?: string;
	/** The status could not be read this time (a lost response). The send itself may be fine: read again. */
	unreadable?: boolean;
}

export const sendActive = (s: SendStatus) => s.state === 'queued' || s.state === 'sending';

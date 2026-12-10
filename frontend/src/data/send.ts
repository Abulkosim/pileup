/** Progress of one background send, per request (getSendStatus). */
export interface SendStatus {
	state: 'queued' | 'sending' | 'done' | 'failed';
	total: number;
	posted: number;
	failed: number;
	error?: string;
}

export const sendActive = (s: SendStatus) => s.state === 'queued' || s.state === 'sending';

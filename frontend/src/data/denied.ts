/**
 * The backend refuses non-agents with "Only agents of X can use Pileup here." (and shorter forms from the module
 * checks). The page turns that into a designed state instead of an error.
 */
export function isDenied(message: string | null | undefined): boolean {
	return !!message && /only agents of|agents only|not available in|no project in context/i.test(message);
}

/** "Only agents of SUP can use Pileup here." gives SUP. */
export function deniedProject(message: string): string | null {
	return /only agents of ([A-Z][A-Z0-9_]*)/i.exec(message)?.[1] ?? null;
}

export class DeniedError extends Error {}

/** Right after install the backend answers "Pileup is (still) setting up its storage…". */
export function isSettingUp(message: string | null | undefined): boolean {
	return !!message && /setting up its storage/i.test(message);
}

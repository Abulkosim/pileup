import { useEffect, useRef, useState } from 'react';

import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';
import SectionMessage from '@atlaskit/section-message';
import Skeleton from '@atlaskit/skeleton';
import { token } from '@atlaskit/tokens';

import TextArea from '@atlaskit/textarea';

import { DeniedError, isSettingUp } from '../data/denied';

/** A submission id: crypto.randomUUID where the frame allows it, a random string otherwise. */
function newId(): string {
	try {
		return crypto.randomUUID();
	} catch {
		return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
	}
}
import { isUnknown, type PortalAnswer, type PortalSource, type RequestStatus } from '../data/source';

type Lang = 'en' | 'fr' | 'es';

/**
 * Customer copy, in the customer's language. Plain and calm, no promised times:
 * only what the customer was already told, and the rule that the request stays open until orders move.
 */
const COPY: Record<Lang, {
	knownTitle: string;
	/** How many other customers reported the same problem: a count, never who. */
	others: (n: number) => string;
	known: (n: number, last: string | null) => string;
	knownNoUpdate: string;
	ownTitle: string;
	own: string;
	ask: string;
	moving: string;
	blocked: string;
	thanksMoving: string;
	thanksBlocked: string;
	failed: string;
	loadFailed: string;
	note: string;
	noteHelp: string;
	notePosted: string;
	recordedNotPosted: string;
	unconfirmed: string;
	settingUp: string;
	deniedTitle: string;
	denied: string;
}> = {
	en: {
		knownTitle: 'Your request is part of a known problem',
		others: (n) =>
			n > 0
				? `You’re not the only one: ${n === 1 ? '1 other customer' : `${n} other customers`} reported this. The team is working on it as one.`
				: 'The team knows about this problem and is working on it.',
		known: (n, last) => `You have ${n === 1 ? 'one update' : `${n} updates`} from us${last ? `, the latest on ${last}` : ''}.`,
		knownNoUpdate: 'News about it will appear in this request.',
		ownTitle: 'Your request is handled on its own',
		own: 'The team is looking at it directly. Replies appear in this request.',
		ask: 'Are your orders moving now?',
		moving: 'My orders are moving',
		blocked: 'Still blocked',
		thanksMoving: 'Thank you, the team knows your orders are moving.',
		thanksBlocked: 'Thank you, the team knows your orders are still blocked.',
		failed: 'That didn’t reach the team. Please write it as a reply to your request.',
		loadFailed: 'We couldn’t load the status of your request. Replies from the team still appear in this request.',
		note: 'Anything to add, such as an order number? (optional)',
		noteHelp: 'Your answer and this note are added to your request as a comment that you and the team can see.',
		notePosted: 'It is on your request as a comment.',
		recordedNotPosted: 'The team has your answer, but it could not be added to your request as a comment. Your note is below if you want to send it as a reply.',
		unconfirmed: 'We couldn’t confirm your answer reached the team. Look at your request’s comments: if it isn’t there, answer again.',
		settingUp: 'This service is still getting ready, so your answer wasn’t recorded. Please try again in a minute.',
		deniedTitle: 'This status is for the person who raised the request',
		denied: 'Sign in as the customer who raised this request to see it. Replies from the team appear in the request itself.',
	},
	fr: {
		knownTitle: 'Votre demande fait partie d’un problème connu',
		others: (n) =>
			n > 0
				? `Ce n’est pas un cas isolé : ${n === 1 ? '1 autre client a signalé' : `${n} autres clients ont signalé`} ce problème. L’équipe le traite en une seule fois.`
				: 'L’équipe connaît ce problème et s’en occupe.',
		known: (n, last) => `Vous avez reçu ${n === 1 ? 'une mise à jour' : `${n} mises à jour`} de notre part${last ? `, la dernière le ${last}` : ''}.`,
		knownNoUpdate: 'Les nouvelles arriveront dans cette demande.',
		ownTitle: 'Votre demande est traitée à part',
		own: 'L’équipe s’en occupe directement. Les réponses arrivent dans cette demande.',
		ask: 'Vos commandes partent-elles maintenant ?',
		moving: 'Mes commandes partent',
		blocked: 'Toujours bloqué',
		thanksMoving: 'Merci, l’équipe sait que vos commandes partent.',
		thanksBlocked: 'Merci, l’équipe sait que vos commandes sont toujours bloquées.',
		failed: 'Le message n’est pas parti. Merci de répondre directement dans votre demande.',
		loadFailed: 'Nous n’avons pas pu charger l’état de votre demande. Les réponses de l’équipe arrivent toujours dans cette demande.',
		note: 'Quelque chose à ajouter, par exemple un numéro de commande ? (facultatif)',
		noteHelp: 'Votre réponse et cette note sont ajoutées à votre demande, en commentaire visible par vous et par l’équipe.',
		notePosted: 'Elle figure dans votre demande, en commentaire.',
		recordedNotPosted: 'L’équipe a votre réponse, mais elle n’a pas pu être ajoutée à votre demande en commentaire. Votre note est ci-dessous si vous voulez l’envoyer en réponse.',
		unconfirmed: 'Nous n’avons pas pu confirmer que votre réponse est arrivée. Regardez les commentaires de votre demande : si elle n’y est pas, répondez de nouveau.',
		settingUp: 'Ce service se prépare encore, votre réponse n’a donc pas été enregistrée. Merci de réessayer dans une minute.',
		deniedTitle: 'Cet état est réservé à la personne qui a fait la demande',
		denied: 'Connectez-vous avec le compte qui a fait cette demande pour le voir. Les réponses de l’équipe arrivent dans la demande elle-même.',
	},
	es: {
		knownTitle: 'Su solicitud forma parte de un problema conocido',
		others: (n) =>
			n > 0
				? `No es un caso aislado: ${n === 1 ? 'otro cliente informó' : `otros ${n} clientes informaron`} del mismo problema. El equipo lo trata como uno solo.`
				: 'El equipo conoce este problema y se está ocupando de él.',
		known: (n, last) => `Le hemos enviado ${n === 1 ? 'una actualización' : `${n} actualizaciones`}${last ? `, la última el ${last}` : ''}.`,
		knownNoUpdate: 'Las novedades llegarán en esta solicitud.',
		ownTitle: 'Su solicitud se trata por separado',
		own: 'El equipo se ocupa directamente. Las respuestas llegan en esta solicitud.',
		ask: '¿Sus pedidos ya salen?',
		moving: 'Mis pedidos ya salen',
		blocked: 'Siguen bloqueados',
		thanksMoving: 'Gracias, el equipo sabe que sus pedidos ya salen.',
		thanksBlocked: 'Gracias, el equipo sabe que sus pedidos siguen bloqueados.',
		failed: 'El mensaje no llegó al equipo. Escríbalo como respuesta en su solicitud.',
		loadFailed: 'No pudimos cargar el estado de su solicitud. Las respuestas del equipo siguen llegando en esta solicitud.',
		note: '¿Algo que añadir, como un número de pedido? (opcional)',
		noteHelp: 'Su respuesta y esta nota se añaden a su solicitud como un comentario que usted y el equipo pueden ver.',
		notePosted: 'Está en su solicitud como comentario.',
		recordedNotPosted: 'El equipo tiene su respuesta, pero no se pudo añadir a su solicitud como comentario. Su nota está abajo por si quiere enviarla como respuesta.',
		unconfirmed: 'No pudimos confirmar que su respuesta llegó al equipo. Mire los comentarios de su solicitud: si no está, responda de nuevo.',
		settingUp: 'Este servicio aún se está preparando, así que su respuesta no se registró. Inténtelo de nuevo en un minuto.',
		deniedTitle: 'Este estado es solo para quien hizo la solicitud',
		denied: 'Inicie sesión con la cuenta que hizo esta solicitud para verlo. Las respuestas del equipo llegan en la propia solicitud.',
	},
};

export function portalLang(locale?: string): Lang {
	const l = (locale ?? '').slice(0, 2).toLowerCase();
	return l === 'fr' || l === 'es' ? l : 'en';
}

const wrap = xcss({ padding: 'space.300', maxWidth: '600px', textWrap: 'pretty' });

/**
 * Customer portal action (pileup-portal-status), about 600 px wide. Shows only what the customer was already
 * told (getRequestStatus) and records their answer with answerRequestStatus on the portal resolver.
 */
export function PortalStatus({ portal, locale }: { portal: PortalSource; locale?: string }) {
	const lang = portalLang(locale);
	const t = COPY[lang];
	const [status, setStatus] = useState<RequestStatus | null>(null);
	const [loadError, setLoadError] = useState<'denied' | 'failed' | null>(null);
	const [sent, setSent] = useState<{ answer: PortalAnswer; posted: boolean; note: string } | null>(null);
	const [busy, setBusy] = useState<PortalAnswer | null>(null);
	const [failed, setFailed] = useState<'refused' | 'unconfirmed' | 'setup' | null>(null);
	// One id per answer, reused when the same answer is retried after an unconfirmed send, so it is never posted twice.
	const submission = useRef<{ answer: PortalAnswer; note: string; id: string } | null>(null);
	const [note, setNote] = useState('');
	useEffect(() => {
		portal
			.status()
			.then(setStatus)
			.catch((e) => setLoadError(e instanceof DeniedError ? 'denied' : 'failed'));
	}, [portal]);

	const day = (iso: string) =>
		new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

	const say = async (which: PortalAnswer) => {
		setBusy(which);
		const retrying = failed === 'unconfirmed' && submission.current?.answer === which && submission.current.note === note.trim();
		if (!retrying) submission.current = { answer: which, note: note.trim(), id: newId() };
		setFailed(null);
		const r = await portal.answer(which, note, submission.current!.id).catch(() => ({ ok: false as const, error: '', unknown: true as const }));
		setBusy(null);
		// Recorded and posted are two facts: the answer can reach the team without becoming a comment.
		if (r.ok && r.recorded) setSent({ answer: which, posted: r.posted, note });
		else setFailed(!r.ok && isUnknown(r) ? 'unconfirmed' : !r.ok && isSettingUp(r.error) ? 'setup' : 'refused');
	};

	if (loadError === 'denied') {
		return (
			<Box xcss={wrap} lang={lang} data-state="denied">
				<Stack space="space.150">
					<Heading size="medium" as="h1">
						{t.deniedTitle}
					</Heading>
					<Text as="p" size="large">
						{t.denied}
					</Text>
				</Stack>
			</Box>
		);
	}
	if (loadError) {
		return (
			<Box xcss={wrap} lang={lang}>
				<SectionMessage appearance="warning">
					<Text as="p">{t.loadFailed}</Text>
				</SectionMessage>
			</Box>
		);
	}
	if (!status) {
		return (
			<Box xcss={wrap} aria-busy="true">
				<Stack space="space.150">
					<Skeleton width="60%" height={24} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width="95%" height={14} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width="80%" height={14} borderRadius={token('radius.small')} isShimmering />
				</Stack>
			</Box>
		);
	}

	return (
		<Box xcss={wrap} lang={lang}>
			<Stack space="space.200">
				<Heading size="medium" as="h1">
					{status.grouped ? t.knownTitle : t.ownTitle}
				</Heading>
				<Text as="p" size="large">
					{status.grouped
						? `${t.others(status.others ?? 0)} ${status.updates ? t.known(status.updates, status.lastUpdateAt ? day(status.lastUpdateAt) : null) : t.knownNoUpdate}`
						: t.own}
				</Text>
				{status.grouped &&
					(sent ? (
						<Stack space="space.100">
							<SectionMessage appearance={sent.posted ? 'success' : 'warning'}>
								<Text as="p" aria-live="polite">
									{sent.answer === 'moving' ? t.thanksMoving : t.thanksBlocked} {sent.posted ? t.notePosted : t.recordedNotPosted}
								</Text>
							</SectionMessage>
							{!sent.posted && sent.note.trim() && (
								<TextArea aria-label={t.note} value={sent.note} isReadOnly minimumRows={2} resize="vertical" />
							)}
						</Stack>
					) : (
						<Stack space="space.100">
							<Heading size="xsmall" as="h2">
								{t.ask}
							</Heading>
							<TextArea aria-label={t.note} aria-describedby="pileup-note-help" placeholder={t.note} value={note} onChange={(e) => setNote(e.currentTarget.value)} minimumRows={2} maxHeight="20vh" resize="vertical" isDisabled={!!busy} />
							<Text size="small" color="color.text.subtlest" id="pileup-note-help">
								{t.noteHelp}
							</Text>
							<Inline space="space.100" shouldWrap>
								<Button appearance="primary" isLoading={busy === 'moving'} isDisabled={!!busy} onClick={() => void say('moving')}>
									{t.moving}
								</Button>
								<Button isLoading={busy === 'blocked'} isDisabled={!!busy} onClick={() => void say('blocked')}>
									{t.blocked}
								</Button>
							</Inline>
							{failed && (
								<Text color={failed === 'refused' ? 'color.text.danger' : 'color.text.warning'} aria-live="polite">
									{failed === 'unconfirmed' ? t.unconfirmed : failed === 'setup' ? t.settingUp : t.failed}
								</Text>
							)}
						</Stack>
					))}
			</Stack>
		</Box>
	);
}

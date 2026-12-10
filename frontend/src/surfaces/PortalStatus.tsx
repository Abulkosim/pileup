import { useEffect, useState } from 'react';

import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';
import SectionMessage from '@atlaskit/section-message';
import Skeleton from '@atlaskit/skeleton';
import { token } from '@atlaskit/tokens';

import TextArea from '@atlaskit/textarea';

import { DeniedError } from '../data/denied';
import type { PortalAnswer, PortalSource, RequestStatus } from '../data/source';

type Lang = 'en' | 'fr' | 'es';

/**
 * Customer copy, in the customer's language. Plain and calm, no promised times:
 * only what the customer was already told, and the rule that the request stays open until orders move.
 */
const COPY: Record<Lang, {
	knownTitle: string;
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
	deniedTitle: string;
	denied: string;
}> = {
	en: {
		knownTitle: 'Your request is part of a known problem',
		known: (n, last) =>
			`Other customers reported the same problem, and the team is working on it as one. You have ${n === 1 ? 'one update' : `${n} updates`} from us${last ? `, the latest on ${last}` : ''}. Your request stays open until your orders move.`,
		knownNoUpdate: 'Other customers reported the same problem, and the team is working on it as one. News about it will appear in this request.',
		ownTitle: 'Your request is handled on its own',
		own: 'The team is looking at it directly. Replies appear in this request.',
		ask: 'Are your orders moving now?',
		moving: 'My orders are moving',
		blocked: 'Still blocked',
		thanksMoving: 'Thank you, the team knows. They check your orders before closing your request.',
		thanksBlocked: 'Thank you, the team knows your orders are still blocked. Your request stays open.',
		failed: 'That didn’t reach the team. Please write it as a reply to your request.',
		loadFailed: 'We couldn’t load the status of your request. Replies from the team still appear in this request.',
		note: 'Anything to add, such as an order number? (optional)',
		deniedTitle: 'This status is for the person who raised the request',
		denied: 'Sign in as the customer who raised this request to see it. Replies from the team appear in the request itself.',
	},
	fr: {
		knownTitle: 'Votre demande fait partie d’un problème connu',
		known: (n, last) =>
			`D’autres clients ont signalé le même problème, et l’équipe le traite en une seule fois. Vous avez reçu ${n === 1 ? 'une mise à jour' : `${n} mises à jour`} de notre part${last ? `, la dernière le ${last}` : ''}. Votre demande reste ouverte jusqu’à ce que vos commandes partent.`,
		knownNoUpdate: 'D’autres clients ont signalé le même problème, et l’équipe le traite en une seule fois. Les nouvelles arriveront dans cette demande.',
		ownTitle: 'Votre demande est traitée à part',
		own: 'L’équipe s’en occupe directement. Les réponses arrivent dans cette demande.',
		ask: 'Vos commandes partent-elles maintenant ?',
		moving: 'Mes commandes partent',
		blocked: 'Toujours bloqué',
		thanksMoving: 'Merci, l’équipe est prévenue. Elle vérifie vos commandes avant de fermer la demande.',
		thanksBlocked: 'Merci, l’équipe sait que vos commandes sont toujours bloquées. Votre demande reste ouverte.',
		failed: 'Le message n’est pas parti. Merci de répondre directement dans votre demande.',
		loadFailed: 'Nous n’avons pas pu charger l’état de votre demande. Les réponses de l’équipe arrivent toujours dans cette demande.',
		note: 'Quelque chose à ajouter, par exemple un numéro de commande ? (facultatif)',
		deniedTitle: 'Cet état est réservé à la personne qui a fait la demande',
		denied: 'Connectez-vous avec le compte qui a fait cette demande pour le voir. Les réponses de l’équipe arrivent dans la demande elle-même.',
	},
	es: {
		knownTitle: 'Su solicitud forma parte de un problema conocido',
		known: (n, last) =>
			`Otros clientes informaron del mismo problema y el equipo lo trata como uno solo. Le hemos enviado ${n === 1 ? 'una actualización' : `${n} actualizaciones`}${last ? `, la última el ${last}` : ''}. Su solicitud sigue abierta hasta que sus pedidos salgan.`,
		knownNoUpdate: 'Otros clientes informaron del mismo problema y el equipo lo trata como uno solo. Las novedades llegarán en esta solicitud.',
		ownTitle: 'Su solicitud se trata por separado',
		own: 'El equipo se ocupa directamente. Las respuestas llegan en esta solicitud.',
		ask: '¿Sus pedidos ya salen?',
		moving: 'Mis pedidos ya salen',
		blocked: 'Siguen bloqueados',
		thanksMoving: 'Gracias, el equipo está avisado. Revisará sus pedidos antes de cerrar la solicitud.',
		thanksBlocked: 'Gracias, el equipo sabe que sus pedidos siguen bloqueados. Su solicitud sigue abierta.',
		failed: 'El mensaje no llegó al equipo. Escríbalo como respuesta en su solicitud.',
		loadFailed: 'No pudimos cargar el estado de su solicitud. Las respuestas del equipo siguen llegando en esta solicitud.',
		note: '¿Algo que añadir, como un número de pedido? (opcional)',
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
	const [sent, setSent] = useState<PortalAnswer | null>(null);
	const [busy, setBusy] = useState<PortalAnswer | null>(null);
	const [failed, setFailed] = useState(false);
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
		setFailed(false);
		const r = await portal.answer(which, note).catch(() => ({ ok: false as const, error: '' }));
		setBusy(null);
		if (r.ok) setSent(which);
		else setFailed(true);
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
					{status.grouped ? (status.updates ? t.known(status.updates, status.lastUpdateAt ? day(status.lastUpdateAt) : null) : t.knownNoUpdate) : t.own}
				</Text>
				{status.grouped &&
					(sent ? (
						<SectionMessage appearance="success">
							<Text as="p" aria-live="polite">
								{sent === 'moving' ? t.thanksMoving : t.thanksBlocked}
							</Text>
						</SectionMessage>
					) : (
						<Stack space="space.100">
							<Heading size="xsmall" as="h2">
								{t.ask}
							</Heading>
							<TextArea aria-label={t.note} placeholder={t.note} value={note} onChange={(e) => setNote(e.currentTarget.value)} minimumRows={2} maxHeight="20vh" resize="vertical" isDisabled={!!busy} />
							<Inline space="space.100" shouldWrap>
								<Button appearance="primary" isLoading={busy === 'moving'} isDisabled={!!busy} onClick={() => void say('moving')}>
									{t.moving}
								</Button>
								<Button isLoading={busy === 'blocked'} isDisabled={!!busy} onClick={() => void say('blocked')}>
									{t.blocked}
								</Button>
							</Inline>
							{failed && (
								<Text color="color.text.danger" aria-live="polite">
									{t.failed}
								</Text>
							)}
						</Stack>
					))}
			</Stack>
		</Box>
	);
}

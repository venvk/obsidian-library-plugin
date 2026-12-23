import { App, requestUrl, requireApiVersion } from 'obsidian'
import { gamesFromPage, steamStats, unlocksFromPage, type SteamSession } from './steamLibrary'

// Steam on a phone, where there is no window to sign in with: the sign-in is approved in the Steam app, and the
// pages the desktop window reads are asked for with the session that gives.
const AUTH = 'https://api.steampowered.com/IAuthenticationService'
const WEB = 'https://steamcommunity.com'
const DEVICE = 'Library for Obsidian'
// Steam serves a phone another layout, without the data the import reads.
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

export interface SteamApproval {
	client: string
	request: string
	// The page that opens the Steam app on the approval.
	url: string
	interval: number
}

export interface SteamPhoneAccount {
	steamId: string
	refresh: string
}

async function ask(method: string, input: Record<string, unknown>): Promise<Record<string, unknown> | null> {
	try {
		const resp = await requestUrl({
			url: `${AUTH}/${method}/v1/`,
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: `input_json=${encodeURIComponent(JSON.stringify(input))}`,
			throw: false,
		})
		if (resp.status !== 200) return null
		return (resp.json as { response?: Record<string, unknown> }).response ?? null
	} catch {
		// not the error itself: a request that carries a token failed
		console.error('Library: Steam sign-in request failed', method)
		return null
	}
}

const text = (value: unknown): string => typeof value === 'string' ? value : ''

// Only Steam's own approval page is ever opened.
const approvalUrl = (value: unknown): string => /^https:\/\/s\.team\/q\/\d+\/\d+$/.test(text(value)) ? text(value) : ''

export async function steamApproval(): Promise<SteamApproval | null> {
	const answer = await ask('BeginAuthSessionViaQR', { device_details: { device_friendly_name: DEVICE, platform_type: 1 } })
	const client = text(answer?.client_id)
	const request = text(answer?.request_id)
	const url = approvalUrl(answer?.challenge_url)
	return client && request && url ? { client, request, url, interval: Math.max(Number(answer?.interval) || 5, 2) } : null
}

// The account once approved, 'wait' until then, null when the approval is gone. Steam renews the page's address
// while it waits, so the approval is brought up to date.
export async function steamApproved(approval: SteamApproval): Promise<SteamPhoneAccount | 'wait' | null> {
	const answer = await ask('PollAuthSessionStatus', { client_id: approval.client, request_id: approval.request })
	if (!answer || Object.keys(answer).length === 0) return null
	approval.client = text(answer.new_client_id) || approval.client
	approval.url = approvalUrl(answer.new_challenge_url) || approval.url
	const refresh = text(answer.refresh_token)
	if (!refresh) return 'wait'
	const steamId = tokenField(refresh, 'sub')
	return typeof steamId === 'string' && /^7656119\d{10}$/.test(steamId) ? { steamId, refresh } : null
}

export function tokenField(token: string, field: string): unknown {
	try {
		const body = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/')
		return (JSON.parse(atob(body)) as Record<string, unknown>)[field]
	} catch {
		return null
	}
}

// The refresh token opens the whole account: it stays in Obsidian's secret storage on this device, never in data.json.
export class SteamPhone {
	private access = new Map<string, string>()

	constructor(private app: App) {}

	private refreshOf(steamId: string): string {
		if (requireApiVersion('1.11.4')) return this.app.secretStorage.getSecret(`library-steam-${steamId}`) ?? ''
		return ''
	}

	has(steamId: string): boolean {
		return steamId !== '' && this.refreshOf(steamId) !== ''
	}

	private store(steamId: string, refresh: string): void {
		this.access.delete(steamId)
		if (requireApiVersion('1.11.4')) this.app.secretStorage.setSecret(`library-steam-${steamId}`, refresh)
	}

	keep(account: SteamPhoneAccount): void {
		this.store(account.steamId, account.refresh)
	}

	async forget(steamId: string): Promise<void> {
		const refresh = this.refreshOf(steamId)
		if (!refresh) return
		this.store(steamId, '')
		await ask('RevokeToken', { token: refresh, revoke_action: 1 })
	}

	private async token(steamId: string): Promise<string> {
		const kept = this.access.get(steamId)
		if (kept && Number(tokenField(kept, 'exp')) * 1000 > Date.now() + 300000) return kept
		const refresh = this.refreshOf(steamId)
		if (!refresh) return ''
		const token = text((await ask('GenerateAccessTokenForApp', { refresh_token: refresh, steamid: steamId }))?.access_token)
		if (token) this.access.set(steamId, token)
		return token
	}

	async session(steamId: string): Promise<SteamSession | null> {
		if (!/^7656119\d{10}$/.test(steamId)) return null
		const token = await this.token(steamId)
		if (!token) return null
		const page = async (path: string): Promise<string> => {
			try {
				const resp = await requestUrl({
					url: `${WEB}/profiles/${steamId}/${path}`,
					headers: { Cookie: `steamLoginSecure=${encodeURIComponent(`${steamId}||${token}`)}`, 'User-Agent': USER_AGENT },
					throw: false,
				})
				return resp.status === 200 ? resp.text : ''
			} catch {
				console.error('Library: Steam page failed')
				return ''
			}
		}
		const unlocks = async (appId: number): Promise<Map<number, number> | null> =>
			Number.isSafeInteger(appId) && appId > 0 ? unlocksFromPage(await page(`stats/${String(appId)}?l=english`), appId) : null
		return {
			games: async () => gamesFromPage(await page('games/?tab=all')),
			unlocks,
			stats: (appId) => steamStats(appId, unlocks(appId)),
			// ponytail: the inventory block stays on desktop until someone asks for it on a phone
			inventoryApps: () => Promise.resolve(null),
			inventory: () => Promise.resolve(null),
			close: () => { /* no window to close */ },
		}
	}
}

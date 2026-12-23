import { App, requestUrl, requireApiVersion } from 'obsidian'
import { gamesFromPage, steamStats, unlocksFromPage, type SteamSession } from './steamLibrary'

// Steam on a phone, where there is no window to sign in with: an account name and password, or an approval in the
// Steam app, and the pages the desktop window reads are asked for with the session that gives.
const AUTH = 'https://api.steampowered.com/IAuthenticationService'
const WEB = 'https://steamcommunity.com'
// The mobile kind of sign-in: Steam renews no other kind over plain requests.
const DEVICE = { device_friendly_name: 'Library for Obsidian', platform_type: 3 }
const OWN = 'library-steam-secrets'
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

interface Answer {
	data: Record<string, unknown>
	// Steam's own result number; the HTTP status is 200 for refusals too
	result: number
}

async function call(method: string, input: Record<string, unknown>, get = false): Promise<Answer | null> {
	const json = `input_json=${encodeURIComponent(JSON.stringify(input))}`
	try {
		const resp = await requestUrl({
			url: `${AUTH}/${method}/v1/${get ? `?${json}` : ''}`,
			method: get ? 'GET' : 'POST',
			...(get ? {} : { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: json }),
			throw: false,
		})
		if (resp.status !== 200) return null
		const result = Object.keys(resp.headers).find(name => name.toLowerCase() === 'x-eresult')
		return { data: (resp.json as { response?: Record<string, unknown> }).response ?? {}, result: Number(result ? resp.headers[result] : 1) }
	} catch {
		// not the error itself: a request that carries a password or a token failed
		console.error('Library: Steam sign-in request failed', method)
		return null
	}
}

const ask = async (method: string, input: Record<string, unknown>): Promise<Record<string, unknown> | null> =>
	(await call(method, input))?.data ?? null

const text = (value: unknown): string => typeof value === 'string' ? value : ''

// Only Steam's own approval page is ever opened.
const approvalUrl = (value: unknown): string => /^https:\/\/s\.team\/q\/\d+\/\d+$/.test(text(value)) ? text(value) : ''

export async function steamApproval(): Promise<SteamApproval | null> {
	const answer = await ask('BeginAuthSessionViaQR', { device_details: DEVICE })
	const client = text(answer?.client_id)
	const request = text(answer?.request_id)
	const url = approvalUrl(answer?.challenge_url)
	return client && request && url ? { client, request, url, interval: Math.max(Number(answer?.interval) || 5, 2) } : null
}

// The account once approved, 'wait' until then or while there is no network, null when Steam dropped the approval:
// it keeps one for under a minute unless asked about it. The page's address changes too, so it is brought up to date.
export async function steamApproved(approval: SteamApproval): Promise<SteamPhoneAccount | 'wait' | null> {
	const answer = await ask('PollAuthSessionStatus', { client_id: approval.client, request_id: approval.request })
	if (!answer) return 'wait'
	if (Object.keys(answer).length === 0) return null
	approval.client = text(answer.new_client_id) || approval.client
	approval.url = approvalUrl(answer.new_challenge_url) || approval.url
	const refresh = text(answer.refresh_token)
	if (!refresh) return 'wait'
	const steamId = tokenField(refresh, 'sub')
	return typeof steamId === 'string' && /^7656119\d{10}$/.test(steamId) ? { steamId, refresh } : null
}

// PKCS #1 v1.5, the padding Steam's sign-in form uses; Web Crypto has no such encryption.
export function encryptPassword(password: string, modulus: string, exponent: string): string {
	const size = modulus.length / 2
	const message = new TextEncoder().encode(password)
	if (message.length > size - 11) return ''
	const block = new Uint8Array(size)
	const gap = size - message.length - 1
	// a zero would end the padding early
	for (let i = 2; i < gap; i++) while (block[i] === 0) crypto.getRandomValues(block.subarray(i, i + 1))
	block[1] = 2
	block.set(message, gap + 1)
	const mod = BigInt(`0x${modulus}`)
	let base = BigInt(`0x${[...block].map(b => b.toString(16).padStart(2, '0')).join('')}`)
	let out = BigInt(1)
	for (let e = parseInt(exponent, 16); e > 0; e = Math.floor(e / 2)) {
		if (e % 2 === 1) out = out * base % mod
		base = base * base % mod
	}
	const hex = out.toString(16).padStart(size * 2, '0')
	return btoa(String.fromCharCode(...(hex.match(/../g) ?? []).map(b => parseInt(b, 16))))
}

export interface SteamLogin extends SteamApproval {
	steamId: string
	// What Steam still wants: a code from the email, one from the Steam app, a tap somewhere else, or nothing.
	guard: 'email' | 'app' | 'confirm' | ''
}

export async function steamLogin(name: string, password: string): Promise<SteamLogin | 'password' | 'busy' | null> {
	const key = (await call('GetPasswordRSAPublicKey', { account_name: name }, true))?.data
	const modulus = text(key?.publickey_mod)
	const exponent = text(key?.publickey_exp)
	if (!/^([0-9a-f]{2}){128,}$/i.test(modulus) || !/^[0-9a-f]{1,8}$/i.test(exponent)) return null
	const encrypted = encryptPassword(password, modulus, exponent)
	if (!encrypted) return 'password'
	const answer = await call('BeginAuthSessionViaCredentials', {
		account_name: name,
		encrypted_password: encrypted,
		encryption_timestamp: text(key?.timestamp),
		remember_login: true,
		persistence: 1,
		website_id: 'Mobile',
		device_details: DEVICE,
	})
	if (!answer) return null
	// InvalidPassword, AccountNotFound
	if (answer.result === 5 || answer.result === 18) return 'password'
	// LimitExceeded, RateLimitExceeded, AccountLoginDeniedThrottle
	if ([25, 84, 87].includes(answer.result)) return 'busy'
	const client = text(answer.data.client_id)
	const request = text(answer.data.request_id)
	const steamId = text(answer.data.steamid)
	if (!client || !request || !steamId) return null
	const asked = answer.data.allowed_confirmations
	const kinds = (Array.isArray(asked) ? asked as Array<{ confirmation_type?: number }> : []).map(c => c.confirmation_type)
	const guard = kinds.includes(2) ? 'email' : kinds.includes(3) ? 'app' : kinds.includes(4) || kinds.includes(5) ? 'confirm' : ''
	return { client, request, steamId, url: '', interval: Math.max(Number(answer.data.interval) || 5, 2), guard }
}

// False for a wrong code, null when Steam no longer waits for one.
export async function steamCode(login: SteamLogin, code: string): Promise<boolean | null> {
	const answer = await call('UpdateAuthSessionWithSteamGuardCode', {
		client_id: login.client, steamid: login.steamId, code, code_type: login.guard === 'email' ? 2 : 3,
	})
	// InvalidLoginAuthCode, TwoFactorCodeMismatch
	if (answer?.result === 65 || answer?.result === 88) return false
	return answer?.result === 1 ? true : null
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

	// A phone keeps one secret storage for all its vaults, so each vault remembers which secrets are its own.
	private own(): Record<string, string> {
		return (this.app.loadLocalStorage(OWN) as Record<string, string> | null) ?? {}
	}

	private refreshOf(steamId: string): string {
		const secret = this.own()[steamId]
		if (secret && requireApiVersion('1.11.4')) return this.app.secretStorage.getSecret(secret) ?? ''
		return ''
	}

	has(steamId: string): boolean {
		return this.refreshOf(steamId) !== ''
	}

	keep(account: SteamPhoneAccount): void {
		if (!requireApiVersion('1.11.4')) return
		const own = this.own()
		const secret = own[account.steamId] ?? `library-steam-${Math.random().toString(36).slice(2, 10)}`
		this.access.delete(account.steamId)
		this.app.secretStorage.setSecret(secret, account.refresh)
		this.app.saveLocalStorage(OWN, { ...own, [account.steamId]: secret })
	}

	async forget(steamId: string): Promise<void> {
		const { [steamId]: secret, ...rest } = this.own()
		if (!secret) return
		const refresh = this.refreshOf(steamId)
		this.access.delete(steamId)
		if (requireApiVersion('1.11.4')) this.app.secretStorage.setSecret(secret, '')
		this.app.saveLocalStorage(OWN, Object.keys(rest).length > 0 ? rest : null)
		if (refresh) await ask('RevokeToken', { token: refresh, revoke_action: 1 })
	}

	// An account disconnected on another device, or removed from the list, takes its sign-in here with it.
	async forgetOthers(connected: string[]): Promise<void> {
		for (const steamId of Object.keys(this.own())) if (!connected.includes(steamId)) await this.forget(steamId)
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

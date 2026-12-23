import { inventoryApps, inventoryAppsScript, inventoryItems, inventoryPage, inventoryScript, type InventoryApp, type InventoryItem, type InventoryPage } from './steamInventory'
import { requestUrl } from 'obsidian'
import type { PsnTrophy } from './psn'
import { authPartition } from './session'

// Steam sign-in and library. No key: a hidden webview on the sign-in window's
// partition reads steamcommunity.com as the user (nothing is kept in settings).
const API = 'https://api.steampowered.com'
const WEB = 'https://steamcommunity.com'
// The sign-in window's partition, so the hidden webview sees its cookies.

// The OpenID window returns to steamcommunity.com with the account in the address.
export function steamAuthUrl(): string {
	const params = [
		'openid.ns=http://specs.openid.net/auth/2.0',
		'openid.mode=checkid_setup',
		`openid.return_to=${encodeURIComponent(`${WEB}/`)}`,
		`openid.realm=${encodeURIComponent(WEB)}`,
		'openid.identity=http://specs.openid.net/auth/2.0/identifier_select',
		'openid.claimed_id=http://specs.openid.net/auth/2.0/identifier_select'
	]
	return `${WEB}/openid/login?${params.join('&')}`
}

// SteamID64 out of the returned address; null on the sign-in page or another host.
export function steamIdFromRedirect(url: string): string | null {
	if (!url.startsWith(`${WEB}/`)) return null
	const match = url.match(/(?:%2F|\/)id(?:%2F|\/)(7656119\d{10})/)
	return match?.[1] ?? null
}

export interface OwnedGame {
	appId: number
	name: string
	minutes: number
	/** Last session end, epoch seconds; 0 when the game was never played. */
	lastPlayed: number
}

export interface SteamStats {
	achieved: number
	total: number
}

async function get<T>(url: string): Promise<T | null> {
	try {
		const resp = await requestUrl({ url, throw: false })
		if (resp.status !== 200) return null
		return resp.json as T
	} catch (e) {
		console.error('Library: Steam Web API error', e)
		return null
	}
}

export interface SsrGame { appid?: unknown; name?: unknown; playtime_forever?: unknown; rtime_last_played?: unknown; family_shared?: unknown }

export function gamesFromAnswer(text: string): OwnedGame[] | null {
	let games: unknown
	try {
		games = JSON.parse(text)
	} catch {
		return null
	}
	if (!Array.isArray(games)) return null
	const out: OwnedGame[] = []
	for (const g of games as SsrGame[]) {
		const appId = Number(g.appid)
		if (!Number.isSafeInteger(appId) || appId <= 0 || g.family_shared === true) continue
		out.push({
			appId,
			name: typeof g.name === 'string' && g.name ? g.name : String(appId),
			minutes: Number(g.playtime_forever) || 0,
			lastPlayed: Number(g.rtime_last_played) || 0,
		})
	}
	return out
}

export interface SteamSession {
	games(): Promise<OwnedGame[] | null>
	stats(appId: number): Promise<SteamStats | null>
	// Unlock times by achievement key, epoch seconds.
	unlocks(appId: number): Promise<Map<number, number> | null>
	inventoryApps(): Promise<InventoryApp[] | null>
	inventory(app: InventoryApp, language: string): Promise<InventoryItem[] | null>
	close(): void
}

// Steam's pages keep their data in one JSON element, with more JSON inside its strings.
function pageData(html: string): unknown {
	const raw = new DOMParser().parseFromString(html, 'text/html').getElementById('valve-ssr-data')?.textContent
	if (!raw) return null
	try {
		return JSON.parse(raw) as unknown
	} catch {
		return null
	}
}

// Every owned game with its playtime, out of the profile's games page.
export function gamesFromPage(html: string): OwnedGame[] | null {
	const data = pageData(html) as { renderContext?: { queryData?: string } } | null
	try {
		const { queries } = JSON.parse(data?.renderContext?.queryData ?? '') as { queries: Array<{ queryKey?: unknown; state?: { data?: unknown } }> }
		const owned = queries.find(q => Array.isArray(q.queryKey) && q.queryKey[0] === 'OwnedGames')
		return Array.isArray(owned?.state?.data) ? gamesFromAnswer(JSON.stringify(owned.state.data)) : null
	} catch {
		return null
	}
}

// Unlock times by achievement key, out of a game's achievements page.
export function unlocksFromPage(html: string, appId: number): Map<number, number> | null {
	const data = pageData(html)
	if (!data) return null
	const out = new Map<number, number>()
	const seen = new Set<object>()
	const walk = (value: unknown): void => {
		if (typeof value === 'string') {
			if (/^[[{]/.test(value)) try { walk(JSON.parse(value)) } catch { /* text that only looks like JSON */ }
			return
		}
		if (!value || typeof value !== 'object' || seen.has(value)) return
		seen.add(value)
		const node = value as { appid?: unknown; achievements?: unknown }
		if (node.appid === appId && node.achievements && typeof node.achievements === 'object') {
			for (const a of Object.values(node.achievements) as Array<{ unlocked?: unknown; unlock_time?: unknown; internal_key?: unknown } | null>) {
				if (a?.unlocked && a.unlock_time) out.set(Number(a.internal_key), Number(a.unlock_time))
			}
			return
		}
		for (const inner of Object.values(value)) walk(inner)
	}
	walk(data)
	return out
}

export async function steamStats(appId: number, unlocks: Promise<Map<number, number> | null>): Promise<SteamStats | null> {
	const [earned, defs] = await Promise.all([unlocks, gameAchievements(appId, 'english')])
	if (!earned || !defs || defs.length === 0) return null
	return { achieved: Math.min(earned.size, defs.length), total: defs.length }
}

// A hidden webview on the sign-in partition, on steamcommunity.com: it reads the profile's games page, whose
// server-rendered data lists every owned game with playtime, and an achievements page per game.
export async function steamSession(steamId: string): Promise<SteamSession | null> {
	if (!/^7656119\d{10}$/.test(steamId)) return null
	const win = activeDocument.win as Window & { createEl: typeof createEl }
	const view = win.createEl('webview' as keyof HTMLElementTagNameMap, {
		cls: 'library-steam-probe',
		attr: { partition: authPartition(), src: `${WEB}/profiles/${steamId}/games/?tab=all` }
	})
	activeDocument.body.appendChild(view)
	const guest = view as unknown as { executeJavaScript: (code: string) => Promise<unknown> }

	let closed = false
	const close = (): void => {
		if (closed) return
		closed = true
		view.remove()
	}
	// Nothing here may hang an import: every answer has its own deadline.
	const read = async (code: string): Promise<string> => {
		let timer = 0
		const answer = await Promise.race([
			Promise.resolve().then(() => guest.executeJavaScript(code)).catch(() => null),
			new Promise<null>(resolve => { timer = window.setTimeout(() => resolve(null), 15000) })
		])
		window.clearTimeout(timer)
		return typeof answer === 'string' ? answer : ''
	}

	// A full page load, not a fetch: it is what lets Steam renew an expired sign-in token on the way.
	const until = Date.now() + 20000
	let opened = ''
	while (Date.now() < until) {
		await new Promise<void>(resolve => { window.setTimeout(resolve, 400) })
		opened = await read('document.readyState === "complete" ? location.pathname : ""')
		if (opened) break
	}
	if (!opened.includes('/games')) {
		close()
		return null
	}

	const id = encodeURIComponent(steamId)
	const page = (path: string): Promise<string> =>
		read(`window.fetch(${JSON.stringify(`/profiles/${id}/${path}`)}).then(r => r.ok ? r.text() : "").catch(() => "")`)
	const unlocks = async (appId: number): Promise<Map<number, number> | null> =>
		Number.isSafeInteger(appId) && appId > 0 ? unlocksFromPage(await page(`stats/${String(appId)}?l=english`), appId) : null

	return {
		games: async () => gamesFromPage(await page('games/?tab=all')),
		stats: (appId) => steamStats(appId, unlocks(appId)),
		unlocks,
		inventoryApps: async () => inventoryApps(await read(inventoryAppsScript(id))),
		inventory: async (app: InventoryApp, language: string): Promise<InventoryItem[] | null> => {
			const pages: InventoryPage[] = []
			for (const context of app.contexts) {
				let start = ''
				do {
					// Steam turns away a hurried reader for hours
					if (pages.length > 0) await new Promise<void>(resolve => { window.setTimeout(resolve, 1500) })
					const answer = inventoryPage(await read(inventoryScript(id, app.appId, context, language, start)))
					// half an inventory would be stored as the whole one
					if (!answer) return null
					pages.push(answer)
					start = answer.next === start ? '' : answer.next
				} while (start)
			}
			return inventoryItems(pages)
		},
		close
	}
}

// Steam's own names for languages; English when Steam has none for it.
const STEAM_LANGUAGES: Record<string, string> = {
	ru: 'russian', de: 'german', fr: 'french', es: 'spanish', it: 'italian', ja: 'japanese', ko: 'koreana',
	zh: 'schinese', 'zh-tw': 'tchinese', pt: 'portuguese', 'pt-br': 'brazilian', pl: 'polish', tr: 'turkish',
	uk: 'ukrainian', cs: 'czech', nl: 'dutch', da: 'danish', fi: 'finnish', nb: 'norwegian', no: 'norwegian',
	sv: 'swedish', hu: 'hungarian', ro: 'romanian', th: 'thai', vi: 'vietnamese', bg: 'bulgarian', el: 'greek',
	ar: 'arabic', id: 'indonesian',
}
export function steamLanguage(language: string): string {
	const tag = language.toLowerCase()
	return STEAM_LANGUAGES[tag] ?? STEAM_LANGUAGES[tag.split('-')[0] ?? ''] ?? 'english'
}

export interface SteamAchievement {
	internal_key?: number
	localized_name?: string
	localized_desc?: string
	icon?: string
	player_percent_unlocked?: string
}

// Unlocked ones first by date, newest on top.
export function earnedAchievements(appId: number, defs: SteamAchievement[], unlocks: Map<number, number>): PsnTrophy[] {
	const out: PsnTrophy[] = []
	for (const def of defs) {
		const at = unlocks.get(def.internal_key ?? -1)
		if (!at) continue
		const rate = Number(def.player_percent_unlocked)
		out.push({
			grade: null,
			name: def.localized_name ?? '',
			detail: def.localized_desc ?? '',
			iconUrl: def.icon && /^[\w.]+$/.test(def.icon) ? `https://shared.fastly.steamstatic.com/community_assets/images/apps/${String(appId)}/${def.icon}` : null,
			earnedAt: new Date(at * 1000).toISOString(),
			rate: def.player_percent_unlocked && Number.isFinite(rate) ? rate : null,
		})
	}
	return out.sort((a, b) => b.earnedAt.localeCompare(a.earnedAt))
}

export async function gameAchievements(appId: number, language: string): Promise<SteamAchievement[] | null> {
	const json = await get<{ response?: { achievements?: SteamAchievement[] } }>(
		`${API}/IPlayerService/GetGameAchievements/v1/?appid=${String(appId)}&language=${encodeURIComponent(language)}`
	)
	return json?.response?.achievements ?? null
}

// Hours with one decimal, the unit Playtime stores.
export function playtimeHours(minutes: number): number {
	return Math.round(minutes / 6) / 10
}

import { requestUrl } from 'obsidian'
import type { NormalizedMetadata } from './providers/types'

// SoundCloud's likes, read the way its own site shows them to anyone: the page carries the id its requests are made
// with. A liked track that is on a liked album is that album's; the rest stand on their own.

export const SOUNDCLOUD_SOURCE = 'soundcloud'
const API = 'https://api-v2.soundcloud.com'

// The sign-in window is done once the site has its session: the page itself asks who signed in and hands over the id
// and the name. The session stays in the window, the plugin never sees it.
export const SOUNDCLOUD_SIGN_IN = 'https://soundcloud.com/signin'
// the page is never narrower than a desktop's: its sign-in form, a frame of its own, takes the whole window instead
export const SOUNDCLOUD_FORM = `.webAuthContainerWrapper, .webAuthContainerWrapper > iframe {
	position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; margin: 0 !important;
	transform: none !important; translate: none !important; animation: none !important; transition: none !important; z-index: 9999 !important }`
export const SOUNDCLOUD_SIGNED_IN = `(() => {
	if (location.hostname !== 'soundcloud.com' || document.readyState !== 'complete') return ''
	const token = /(?:^|; )oauth_token=([^;]+)/.exec(document.cookie)
	if (!token) return ''
	if (window.__librarySoundcloud) return window.__librarySoundcloud
	const answer = (user) => user && typeof user.id === 'number' ? JSON.stringify({ id: user.id, name: String(user.username || user.permalink || '') }) : ''
	const me = (window.__sc_hydration || []).find((part) => part.hydratable === 'meUser')
	return window.__librarySoundcloud = me && answer(me.data) ? Promise.resolve(answer(me.data))
		: window.fetch('${API}/me', { headers: { Authorization: 'OAuth ' + decodeURIComponent(token[1]) } }).then((r) => r.ok ? r.json() : null).then(answer).catch(() => '')
			.then((found) => { if (!found) setTimeout(() => { window.__librarySoundcloud = null }, 3000); return found })
})()`

// The Google, Apple and Facebook buttons fill a window they open themselves, which Obsidian does not allow. The form
// gets a stand-in that hands the address over, marked the way SoundCloud marks a sign-in without a linked window: its
// answer then comes back in the address of the page the cookie names.
const FORM = 'https://secure.soundcloud.com/web-auth?'
const BACK = 'https://secure.soundcloud.com/robots.txt'
export const SOUNDCLOUD_POPUP = {
	url: FORM,
	script: `(() => {
	if (!window.__libraryOpen) {
		window.__libraryOpen = true
		const take = (address) => {
			const url = new URL(address)
			const state = JSON.parse(atob((url.searchParams.get('state') || '').slice(2)))
			url.searchParams.set('state', '2:' + btoa(JSON.stringify(Object.assign(state, { url: true }))))
			document.cookie = 'new_connect_redirct_uri=${encodeURIComponent(BACK)}; path=/; domain=.soundcloud.com; secure; max-age=3600'
			window.__libraryPopup = url.toString()
		}
		window.open = () => ({ closed: false, close() {}, focus() {}, location: { assign: take, replace: take, set href(address) { take(address) } } })
	}
	const wanted = window.__libraryPopup || ''
	window.__libraryPopup = ''
	return wanted
})()`,
	back(address: string): string | null {
		if (!address.startsWith(`${BACK}?`)) return null
		try {
			const answer = JSON.parse(atob(new URL(address).searchParams.get('provider_params') ?? '')) as unknown
			return answer && typeof answer === 'object' ? `window.webOAuthCallback && window.webOAuthCallback(${JSON.stringify(answer)})` : null
		} catch {
			return null
		}
	},
}

// what the window handed over
export function soundcloudAccount(answer: string | null): { id: number; name: string } | null {
	try {
		const user = JSON.parse(answer ?? '') as { id?: unknown; name?: unknown } | null
		return user && Number.isSafeInteger(user.id) && Number(user.id) > 0 ? { id: Number(user.id), name: typeof user.name === 'string' && user.name ? user.name : 'SoundCloud' } : null
	} catch {
		return null
	}
}
const PAGE = 200
// a runaway list stops here: 20,000 likes
const MAX_PAGES = 100

export interface SoundcloudThing {
	id?: number
	title?: string
	duration?: number
	full_duration?: number
	genre?: string | null
	release_date?: string | null
	display_date?: string | null
	created_at?: string
	artwork_url?: string | null
	permalink_url?: string
	track_count?: number
	is_album?: boolean
	set_type?: string | null
	user?: { username?: string; avatar_url?: string | null }
	publisher_metadata?: { artist?: string | null } | null
	tracks?: { id?: number; title?: string }[]
}

export interface SoundcloudLike {
	sourceId: string
	thing: SoundcloudThing
	album: boolean
	// when it was liked, ms
	at: number
}

// one page of likes; null when it is not one
export function likesPage(data: unknown): { likes: SoundcloudLike[]; next: string } | null {
	const page = data as { collection?: { created_at?: string; track?: SoundcloudThing | null; playlist?: SoundcloudThing | null }[]; next_href?: string | null } | null
	if (!page || !Array.isArray(page.collection)) return null
	const likes: SoundcloudLike[] = []
	for (const entry of page.collection) {
		const thing = entry.track ?? entry.playlist
		if (!thing || typeof thing.id !== 'number' || !thing.title) continue
		likes.push({
			sourceId: `${SOUNDCLOUD_SOURCE}:${entry.track ? 'tracks' : 'playlists'}:${String(thing.id)}`,
			thing,
			album: !entry.track && (thing.is_album === true || /^(?:album|ep|single|compilation)$/.test(thing.set_type ?? '')),
			at: Date.parse(entry.created_at ?? '') || 0,
		})
	}
	const next = page.next_href ?? ''
	return { likes, next: next.startsWith(`${API}/`) ? next : '' }
}

export function soundcloudMeta(thing: SoundcloudThing, tracks: string[] = []): NormalizedMetadata {
	const year = Number(/^\d{4}/.exec(thing.release_date ?? thing.display_date ?? thing.created_at ?? '')?.[0])
	const artist = thing.publisher_metadata?.artist?.trim() || thing.user?.username?.trim()
	const picture = thing.artwork_url || thing.user?.avatar_url
	const genre = thing.genre?.trim()
	const length = thing.full_duration ?? thing.duration ?? 0
	const fields: Record<string, unknown> = {
		Name: thing.title?.trim(),
		Year: year || null,
		Creator: artist ? [artist] : [],
		Genre: genre ? [genre] : [],
		Cover: picture ? picture.replace(/-large(\.\w+)$/, '-t500x500$1') : null,
	}
	if (thing.permalink_url?.startsWith('https://soundcloud.com/')) fields.URL = thing.permalink_url
	if (tracks.length > 1) fields.Tracks = tracks.map(title => ({ title }))
	if (length > 0) fields.Runtime = Math.max(1, Math.round(length / 60000))
	// a like is something already listened to: complete from the start, nothing to count
	return { fields, progressTotal: null, imdbId: null }
}

let clientId = ''

async function siteClientId(): Promise<string> {
	const resp = await requestUrl({ url: 'https://soundcloud.com/discover', throw: false })
	return resp.status === 200 ? /"hydratable":"apiClient","data":\{"id":"(\w+)"/.exec(resp.text)?.[1] ?? '' : ''
}

// null: not there. Anything else that goes wrong throws, so an import stops instead of missing something quietly
async function ask<T>(address: string): Promise<T | null> {
	for (let attempt = 0; attempt < 2; attempt++) {
		if (!clientId) clientId = await siteClientId()
		if (!clientId) throw new Error('SoundCloud: no client id on its page')
		const url = new URL(address, API)
		url.searchParams.set('client_id', clientId)
		const resp = await requestUrl({ url: url.toString(), throw: false })
		if (resp.status === 200) return resp.json as T
		// the site changes its id from time to time: a fresh one, once
		if (resp.status === 404) return null
		if (resp.status !== 401 && resp.status !== 403) throw new Error(`SoundCloud answered ${String(resp.status)}`)
		clientId = ''
	}
	throw new Error('SoundCloud refused the request')
}

// every like, newest first; null when any page is missing, so half a list is never taken for the whole
export async function soundcloudLikes(userId: number): Promise<SoundcloudLike[] | null> {
	const all: SoundcloudLike[] = []
	let at = `/users/${String(userId)}/likes?limit=${String(PAGE)}`
	for (let i = 0; at && i < MAX_PAGES; i++) {
		const page = likesPage(await ask<unknown>(at))
		if (!page) return null
		all.push(...page.likes)
		at = page.next
	}
	return all
}

// an album's or a playlist's tracks in order: the site names the first five and gives ids for the rest
export async function soundcloudSet(id: string): Promise<{ thing: SoundcloudThing; ids: number[]; titles: string[] } | null> {
	const thing = await ask<SoundcloudThing>(`/playlists/${id}`)
	if (!thing || !thing.title) return null
	const names = new Map<number, string>()
	const ids: number[] = []
	for (const track of thing.tracks ?? []) {
		if (typeof track.id !== 'number') continue
		ids.push(track.id)
		if (track.title) names.set(track.id, track.title)
	}
	const missing = ids.filter(track => !names.has(track))
	for (let i = 0; i < missing.length; i += 50) {
		const some = await ask<{ id?: number; title?: string }[]>(`/tracks?ids=${missing.slice(i, i + 50).join(',')}`)
		for (const track of Array.isArray(some) ? some : []) if (typeof track.id === 'number' && track.title) names.set(track.id, track.title)
	}
	return { thing, ids, titles: ids.map(track => names.get(track)).filter((title): title is string => !!title) }
}

// a SoundCloud note's own update; null for any other source's id
export async function soundcloudFetch(sourceId: string): Promise<NormalizedMetadata | null> {
	const [, kind, id] = /^soundcloud:(tracks|playlists):(\d+)$/.exec(sourceId) ?? []
	if (!kind || !id) return null
	if (kind === 'playlists') {
		const set = await soundcloudSet(id)
		return set && soundcloudMeta(set.thing, set.titles)
	}
	const track = await ask<SoundcloudThing>(`/tracks/${id}`)
	return track?.title ? soundcloudMeta(track) : null
}

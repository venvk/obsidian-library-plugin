// A Steam account's items, game by game. Read on steamcommunity.com as the signed-in user: an inventory is private
// unless its owner opened it.

export interface InventoryApp { appId: number; count: number; contexts: string[] }
export interface InventoryItem { name: string; type: string; icon: string; count: number }
export interface InventoryPage {
	assets: [string, number][]
	items: Record<string, [string, string, string]>
	next: string
}

// what comes back from disk ends up in a script run on Steam's page: numbers only
export function isInventoryApps(data: unknown): data is InventoryApp[] {
	return Array.isArray(data) && data.every((entry: unknown) => {
		const app = entry as Partial<InventoryApp> | null
		return !!app && isAppId(app.appId) && typeof app.count === 'number' && Array.isArray(app.contexts) && app.contexts.every(isContext)
	})
}

export function isInventoryItems(data: unknown): data is InventoryItem[] {
	return Array.isArray(data) && data.every((entry: unknown) => {
		const item = entry as Partial<InventoryItem> | null
		return !!item && typeof item.name === 'string' && typeof item.type === 'string' && typeof item.count === 'number'
			&& typeof item.icon === 'string' && (item.icon === '' || item.icon.startsWith(ICONS))
	})
}

const ICONS = 'https://community.fastly.steamstatic.com/economy/image/'
const isAppId = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0
const isContext = (value: unknown): value is string => typeof value === 'string' && /^\d+$/.test(value)

// Steam hands out up to 2,000 items a request.
const PAGE = 2000

const list = (value: unknown): unknown[] => value && typeof value === 'object' ? Object.values(value) : []

// The inventory page's own table of the games that hold anything; an empty inventory is an empty array.
export function inventoryAppsScript(steamId: string): string {
	return `window.fetch("/profiles/${steamId}/inventory/").then(r => r.text()).then(t => (/g_rgAppContextData\\s*=\\s*(.*?);\\s*[\\r\\n]/.exec(t) || [])[1] || "").catch(() => "")`
}

export function inventoryApps(text: string): InventoryApp[] | null {
	let raw: unknown
	try { raw = JSON.parse(text) } catch { return null }
	if (!raw || typeof raw !== 'object') return null
	const out: InventoryApp[] = []
	for (const entry of list(raw)) {
		const app = entry as { appid?: unknown; asset_count?: unknown; rgContexts?: unknown } | null
		const appId = Number(app?.appid)
		const contexts = list(app?.rgContexts).map(c => c as { id?: unknown; asset_count?: unknown } | null)
			.filter(c => Number(c?.asset_count) > 0).map(c => String(c?.id)).filter(id => /^\d+$/.test(id))
		if (Number.isSafeInteger(appId) && appId > 0 && contexts.length > 0) out.push({ appId, count: Number(app?.asset_count) || 0, contexts })
	}
	return out
}

export function inventoryScript(steamId: string, appId: number, context: string, language: string, start: string): string {
	if (!/^\d+$/.test(steamId) || !isAppId(appId) || !isContext(context) || !/^[a-z]+$/.test(language)) return '""'
	const from = /^\d+$/.test(start) ? `&start_assetid=${start}` : ''
	return `window.fetch("/inventory/${steamId}/${String(appId)}/${context}?l=${language}&count=${String(PAGE)}${from}").then(r => r.ok ? r.json() : null).then(j => {` +
		' if (!j || !j.success) return "";' +
		' const key = x => x.classid + "_" + x.instanceid; const items = {};' +
		' for (const d of j.descriptions || []) items[key(d)] = [d.name || d.market_hash_name || "", d.type || "", d.icon_url || ""];' +
		' return JSON.stringify({ assets: (j.assets || []).map(a => [key(a), Number(a.amount) || 1]), items, next: j.more_items ? String(j.last_assetid || "") : "" }); }).catch(() => "")'
}

export function inventoryPage(text: string): InventoryPage | null {
	try {
		const page = JSON.parse(text) as InventoryPage | null
		return page && Array.isArray(page.assets) && page.items && typeof page.items === 'object' ? page : null
	} catch {
		return null
	}
}

export type InventoryKey = 'date' | 'name' | 'count' | 'type'
export interface InventorySort { key: InventoryKey; asc: boolean }

// Steam gives no dates, only its order, newest first: by date is that order or its reverse
export function sortInventory(items: InventoryItem[], sort: InventorySort): InventoryItem[] {
	const { key } = sort
	if (key === 'date') return sort.asc ? [...items].reverse() : [...items]
	const text = new Intl.Collator(undefined, { numeric: true })
	const way = sort.asc ? 1 : -1
	return [...items].sort((a, b) => way * (key === 'count' ? a.count - b.count : text.compare(a[key], b[key])) || text.compare(a.name, b.name))
}

// Copies of an item are one line with their number, in the order Steam lists them: newest first.
export function inventoryItems(pages: InventoryPage[]): InventoryItem[] {
	const out = new Map<string, InventoryItem>()
	for (const page of pages) {
		for (const [key, amount] of page.assets) {
			const [name, type, icon] = page.items[key] ?? ['', '', '']
			if (!name) continue
			const same = `${name}\n${type}\n${icon}`
			const held = out.get(same)
			if (held) held.count += amount
			else out.set(same, { name, type, count: amount, icon: /^[\w-]+$/.test(icon) ? `${ICONS}${icon}/96fx96f` : '' })
		}
	}
	return [...out.values()]
}

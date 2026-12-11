import { requestUrl } from 'obsidian'
import { SEARCH_BUDGET_MS, within } from '../util'
import type { ContentProvider, ContentType, NormalizedMetadata, SearchResult } from './types'
import { claimValues, entities, languages, searchItems, textIn, yearIn } from './wikidata'

const GEEKDO = 'https://api.geekdo.com/api'
export const BGG_PREFIX = 'bgg:'

interface GeekLink { name?: string }

interface GeekItem {
	name?: string
	yearpublished?: string
	minplayers?: string
	maxplayers?: string
	minplaytime?: string
	maxplaytime?: string
	minage?: string
	imageurl?: string
	href?: string
	short_description?: string | null
	description?: string | null
	images?: { original?: string; thumb?: string }
	links?: Record<string, GeekLink[] | undefined>
}

interface GeekStats { average?: string; avgweight?: string }

async function geek<T>(path: string): Promise<T | null> {
	try {
		const resp = await requestUrl({ url: `${GEEKDO}/${path}`, throw: false })
		return resp.status === 200 ? resp.json as T : null
	} catch (e) {
		console.error('Library: BoardGameGeek request error', e)
		return null
	}
}

export function bggId(sourceId: string): string | null {
	const id = sourceId.startsWith(BGG_PREFIX) ? sourceId.slice(BGG_PREFIX.length) : ''
	return /^\d+$/.test(id) ? id : null
}

export async function geekItem(id: string): Promise<GeekItem | null> {
	return (await geek<{ item?: GeekItem }>(`geekitems?objectid=${id}&objecttype=thing`))?.item ?? null
}

function names(links: GeekLink[] | undefined): string[] {
	return (links ?? []).map(link => link.name ?? '').filter(name => name !== '')
}

function range(min: string | undefined, max: string | undefined): string | null {
	const a = Number(min)
	const b = Number(max)
	if (!(a > 0)) return b > 0 ? String(b) : null
	return b > a ? `${String(a)}–${String(b)}` : String(a)
}

export function plainText(html: string): string {
	return html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
		.replace(/\n{3,}/g, '\n\n').trim()
}

export function boardGameFields(item: GeekItem, stats: GeekStats | null): Record<string, unknown> {
	const fields: Record<string, unknown> = {
		Name: item.name ?? null,
		Year: Number(item.yearpublished) > 0 ? Number(item.yearpublished) : null,
		Cover: item.images?.original ?? item.imageurl ?? null,
		Creator: names(item.links?.boardgamedesigner),
		// BGG's own placeholders, "(Unknown)", "(Self-Published)", "(Public Domain)", are not publishers
		Publisher: names(item.links?.boardgamepublisher).filter(name => !/^\(.*\)$/.test(name)).slice(0, 3),
		Genre: names(item.links?.boardgamecategory),
		Players: range(item.minplayers, item.maxplayers),
		'Play Time': range(item.minplaytime, item.maxplaytime),
		'Min Age': Number(item.minage) > 0 ? Number(item.minage) : null,
		URL: item.href ? `https://boardgamegeek.com${item.href}` : null,
	}
	const average = Number(stats?.average)
	if (average > 0) fields['Rating BGG'] = Math.round(average * 10) / 10
	const weight = Number(stats?.avgweight)
	if (weight > 0) fields.Weight = Math.round(weight * 100) / 100
	const about = plainText(item.description ?? '') || item.short_description || ''
	if (about) fields.Description = about
	return fields
}

// Board games: found on Wikidata by their BoardGameGeek id (P2339), in any language, then filled from BGG's own data.
export class BoardGameProvider implements ContentProvider {
	readonly id = 'bgg'
	readonly contentTypes: ContentType[] = ['boardgame']

	async search(query: string): Promise<SearchResult[]> {
		try {
			const ids = await searchItems(query, 'haswbstatement:P2339', 10)
			const langs = languages()
			const found = await entities(ids, 'labels|descriptions|claims', langs)
			const games: { item: string; bgg: string }[] = []
			for (const item of ids) {
				const bgg = claimValues(found[item], 'P2339')[0]
				if (typeof bgg === 'string' && /^\d+$/.test(bgg)) games.push({ item, bgg })
			}
			const cards = await Promise.all(games.map(game => within(geekItem(game.bgg), SEARCH_BUDGET_MS, null)))
			return games.map(({ item, bgg }, i): SearchResult => {
				const entity = found[item]
				const card = cards[i]
				const english = textIn(entity?.labels, ['en', 'mul'])
				const local = textIn(entity?.labels, langs)
				const description = textIn(entity?.descriptions, langs)
				return {
					provider: this.id,
					sourceId: BGG_PREFIX + bgg,
					title: card?.name ?? english ?? local ?? bgg,
					year: Number(card?.yearpublished) > 0 ? Number(card?.yearpublished) : yearIn(description),
					cover: card?.images?.thumb ?? card?.imageurl ?? null,
					subtitle: [local !== (card?.name ?? english) ? local : null, description].filter(Boolean).join(' · ') || null,
					raw: null,
				}
			})
		} catch (e) {
			console.error('Library: board game search error', e)
			return []
		}
	}

	async fetch(sourceId: string): Promise<NormalizedMetadata | null> {
		const id = bggId(sourceId)
		if (!id) return null
		const [item, stats] = await Promise.all([
			geekItem(id),
			geek<{ item?: { stats?: GeekStats } }>(`dynamicinfo?objectid=${id}&objecttype=thing`),
		])
		if (!item?.name) return null
		return { fields: boardGameFields(item, stats?.item?.stats ?? null), progressTotal: null, imdbId: null }
	}
}

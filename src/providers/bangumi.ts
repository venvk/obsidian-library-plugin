import { getLanguage, requestUrl } from 'obsidian'
import { plainText } from '../util'
import type { ILibrarySettings } from '../constants'
import type { ContentProvider, ContentType, NormalizedMetadata, SearchResult } from './types'

interface Subject {
	id: number
	name?: string
	name_cn?: string
	date?: string | null
	platform?: string | null
	nsfw?: boolean
	summary?: string
	images?: { large?: string; common?: string } | null
	rating?: { score?: number } | null
	eps?: number
	volumes?: number
	meta_tags?: string[]
	infobox?: { key: string; value: string | { k?: string; v?: string }[] }[]
}

const API = 'https://api.bgm.tv/v0'
const KINDS: Partial<Record<ContentType, number>> = { comic: 1, anime: 2, game: 4 }
// who made it, under the first of these keys an entry has
const CREATORS: Partial<Record<ContentType, string[]>> = {
	comic: ['作者', '原作', '作画'],
	anime: ['动画制作', '製作', '制作', '导演'],
	game: ['开发', '游戏开发商', '发行']
}
// tags that name the medium, its state or its country, not a genre
const NOT_GENRES = new Set(['TV', 'WEB', 'OVA', 'OAD', '剧场版', '动画', '漫画', '游戏', '系列', '单行本', '连载中', '已完结', '原创', '漫画改', '小说改', '游戏改', '轻小说改', '日本', '中国', '韩国', '美国', '欧美', '中国香港', '中国台湾'])
// one volume of a manga that has an entry of its own
const VOLUME = /[(（]\d+[)）]$/

// Kana or kanji: Bangumi answers such a query best, so its results go first.
export const KANA_KANJI = /[\u3040-\u30ff\u3400-\u9fff]/

// Anime, manga and games from bgm.tv, no key. Asked only for a Chinese or Japanese query or interface: its
// titles are in those languages, and for anyone else they would repeat what the other sources found.
export class BangumiProvider implements ContentProvider {
	readonly id = 'bangumi'
	readonly contentTypes: ContentType[] = ['anime', 'comic', 'game']

	static readonly PREFIX = 'bgm:'

	constructor(private prefs: () => Pick<ILibrarySettings, 'titleLanguage' | 'adultTitles'>) {}

	async search(query: string, type: ContentType): Promise<SearchResult[]> {
		const kind = KINDS[type]
		if (!kind || !(KANA_KANJI.test(query) || /^(zh|ja)/i.test(getLanguage()))) return []
		const found = await this.request<{ data?: Subject[] }>('/search/subjects?limit=20', { keyword: query, filter: { type: [kind] } })
		return (found?.data ?? [])
			.filter(subject => type !== 'comic' || (subject.platform === '漫画' && !VOLUME.test(subject.name ?? '')))
			.filter(subject => !subject.nsfw || this.prefs().adultTitles)
			.map((subject): SearchResult => {
				const title = this.title(subject)
				const other = [subject.name, subject.name_cn].find(name => name && name !== title)
				return {
					provider: this.id,
					sourceId: BangumiProvider.PREFIX + String(subject.id),
					title,
					year: yearOf(subject),
					cover: subject.images?.common ?? null,
					subtitle: [other, 'Bangumi'].filter(Boolean).join(' · '),
					raw: null
				}
			})
	}

	async fetch(sourceId: string, type: ContentType): Promise<NormalizedMetadata | null> {
		const id = sourceId.startsWith(BangumiProvider.PREFIX) ? sourceId.slice(BangumiProvider.PREFIX.length) : ''
		if (!/^\d+$/.test(id)) return null
		const subject = await this.request<Subject>(`/subjects/${id}`)
		if (!subject?.id) return null
		const fields: Record<string, unknown> = {
			Name: this.title(subject),
			Year: yearOf(subject),
			Genre: (subject.meta_tags ?? []).filter(tag => !NOT_GENRES.has(tag) && tag !== subject.platform && !(type === 'game' && this.info(subject, '平台').includes(tag))),
			Creator: this.creators(subject, type),
			Cover: subject.images?.large ?? null,
			URL: `https://bgm.tv/subject/${id}`
		}
		const score = subject.rating?.score ?? 0
		if (score > 0) fields['Rating Bangumi'] = score
		const about = plainText(subject.summary ?? '').trim()
		if (about) fields.Description = about
		const total = type === 'game' ? 0 : subject.eps || (type === 'comic' ? subject.volumes : 0) || 0
		return { fields, progressTotal: total > 0 ? total : null, imdbId: null }
	}

	private async request<T>(path: string, body?: unknown): Promise<T | null> {
		try {
			const resp = await requestUrl({
				url: API + path,
				method: body ? 'POST' : 'GET',
				headers: { Accept: 'application/json', 'User-Agent': 'venvk/obsidian-library-plugin (https://github.com/venvk/obsidian-library-plugin)' },
				...(body ? { contentType: 'application/json', body: JSON.stringify(body) } : {}),
				throw: false
			})
			return resp.status === 200 ? resp.json as T : null
		} catch (e) {
			console.error('Library: Bangumi request error', e)
			return null
		}
	}

	// The Chinese name in a Chinese interface, the original one when that is what the settings ask for, else the
	// Latin one it lists.
	private title(subject: Subject): string {
		const own = subject.name?.trim() ?? ''
		const chinese = subject.name_cn?.trim() ?? ''
		if (this.prefs().titleLanguage === 'native') return own || chinese
		if (/^zh/i.test(getLanguage())) return chinese || own
		if (/^ja/i.test(getLanguage())) return own || chinese
		const latin = [...this.info(subject, '英文名'), ...this.info(subject, '别名')].find(name => /^[\x20-\x7e\u2018\u2019]+$/.test(name) && name.length > 3)
		return latin ?? (own || chinese)
	}

	private info(subject: Subject, key: string): string[] {
		const value = (subject.infobox ?? []).find(row => row.key === key)?.value
		if (!value) return []
		return (typeof value === 'string' ? [value] : value.map(row => row.v ?? '')).map(text => text.trim()).filter(Boolean)
	}

	// "作者A（1-5）、作者B" is two names; a comma in brackets belongs to the note in them
	private creators(subject: Subject, type: ContentType): string[] {
		for (const key of CREATORS[type] ?? []) {
			const names = this.info(subject, key)
				.map(text => text.replace(/[(（][^)）]*[)）]/g, ''))
				.join('、').split(/[、,，／/\u2192]/).map(name => name.trim()).filter(Boolean)
			if (names.length > 0) return names.filter((name, i) => names.indexOf(name) === i)
		}
		return []
	}
}

function yearOf(subject: Subject): number | null {
	return Number(/^(\d{4})/.exec(subject.date ?? '')?.[1]) || null
}

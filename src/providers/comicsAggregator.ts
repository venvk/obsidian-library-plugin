import { BangumiProvider, KANA_KANJI } from './bangumi'
import { MangaProvider } from './manga'
import { SEARCH_BUDGET_MS, within } from '../util'
import type { ContentProvider, ContentType, NormalizedMetadata, SearchResult } from './types'

// Kana, kanji, hangul: such a query names a manga or manhwa.
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/

// Comic Vine first when there is a key, then Wikidata, then AniList. Source ID
// says which: Q-number = Wikidata, `manga:` = AniList, `bgm:` = Bangumi, bare number = Comic Vine.
export class ComicsAggregatorProvider implements ContentProvider {
	readonly id = 'comics'
	readonly contentTypes: ContentType[] = ['comic']

	private comicVine: ContentProvider
	private wikidata: ContentProvider
	private manga: ContentProvider
	private bangumi: ContentProvider

	constructor(comicVine: ContentProvider, wikidata: ContentProvider, manga: ContentProvider, bangumi: ContentProvider) {
		this.comicVine = comicVine
		this.wikidata = wikidata
		this.manga = manga
		this.bangumi = bangumi
	}

	async search(query: string): Promise<SearchResult[]> {
		const [fromComicVine, fromWikidata, fromManga, fromBangumi] = await Promise.all([
			within(this.comicVine.search(query, 'comic'), SEARCH_BUDGET_MS, []),
			within(this.wikidata.search(query, 'comic'), SEARCH_BUDGET_MS, []),
			within(this.manga.search(query, 'comic'), SEARCH_BUDGET_MS, []),
			within(this.bangumi.search(query, 'comic'), SEARCH_BUDGET_MS, [])
		])
		const open = CJK.test(query) ? [...fromManga, ...fromWikidata] : [...fromWikidata, ...fromManga]
		return KANA_KANJI.test(query) ? [...fromBangumi, ...fromComicVine, ...open] : [...fromComicVine, ...open, ...fromBangumi]
	}

	refreshable(sourceId: string): boolean {
		if (/^Q\d+$/.test(sourceId) || sourceId.startsWith(MangaProvider.PREFIX) || sourceId.startsWith(BangumiProvider.PREFIX)) return true
		return this.comicVine.refreshable?.(sourceId) ?? true
	}

	async fetch(sourceId: string, _type: ContentType, raw?: unknown): Promise<NormalizedMetadata | null> {
		if (/^Q\d+$/.test(sourceId)) return this.wikidata.fetch(sourceId, 'comic')
		if (sourceId.startsWith(MangaProvider.PREFIX)) return this.manga.fetch(sourceId, 'comic')
		if (sourceId.startsWith(BangumiProvider.PREFIX)) return this.bangumi.fetch(sourceId, 'comic')
		return this.comicVine.fetch(sourceId, 'comic', raw)
	}
}

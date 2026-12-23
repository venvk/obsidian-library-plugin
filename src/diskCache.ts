import type { DataAdapter } from 'obsidian'

const DAY = 24 * 3600000

// What a service answered, one file per answer in the plugin's own folder: read when its block is opened, asked for
// again after a day. Kept out of data.json, which is written whole on every change of a setting.
export class DiskCache {
	constructor(private adapter: DataAdapter, private dir: string) {}

	private path(key: string): string {
		return `${this.dir}/${key.replace(/[^a-z0-9_-]+/gi, '-')}.json`
	}

	private async read(key: string): Promise<{ at: number; data: unknown } | null> {
		try {
			const path = this.path(key)
			if (!await this.adapter.exists(path)) return null
			const held = JSON.parse(await this.adapter.read(path)) as { at?: unknown; data?: unknown } | null
			return held && typeof held.at === 'number' && held.data ? { at: held.at, data: held.data } : null
		} catch {
			// half-written or edited by hand: asked for anew
			return null
		}
	}

	private async write(key: string, data: unknown): Promise<void> {
		try {
			if (!await this.adapter.exists(this.dir)) await this.adapter.mkdir(this.dir)
			await this.adapter.write(this.path(key), JSON.stringify({ at: Date.now(), data }))
		} catch (e) {
			console.error('Library: cache write error', key, e)
		}
	}

	// Shows the stored answer at once and a fresh one when the stored is a day old, or `force`. False: neither exists.
	async show<T>(key: string, valid: (data: unknown) => data is T, load: () => Promise<T | null>, show: (data: T) => void, force = false): Promise<boolean> {
		const held = await this.read(key)
		const data = held && valid(held.data) ? held.data : null
		if (data !== null) show(data)
		if (held && data !== null && !force && Date.now() - held.at < DAY) return true
		const fresh = await load()
		if (fresh === null) return data !== null
		if (data === null || JSON.stringify(fresh) !== JSON.stringify(data)) show(fresh)
		await this.write(key, fresh)
		return true
	}

	// An account signed out takes its answers with it.
	async forget(prefix: string): Promise<void> {
		try {
			if (!await this.adapter.exists(this.dir)) return
			const start = this.path(prefix).slice(0, -'.json'.length)
			for (const path of (await this.adapter.list(this.dir)).files) if (path.startsWith(start)) await this.adapter.remove(path)
		} catch (e) {
			console.error('Library: cache clear error', prefix, e)
		}
	}
}

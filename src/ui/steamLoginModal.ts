import { App, Modal, Setting } from 'obsidian'
import { tr } from '../i18n'
import { steamApproval, steamApproved, steamCode, steamLogin, type SteamLogin, type SteamPhoneAccount } from '../steamPhone'

// Steam's sign-in on a phone: Steam's account name, password and Steam Guard code, or an approval in the Steam app.
export class SteamLoginModal extends Modal {
	private account: SteamPhoneAccount | null = null
	private closed = false
	private timer = 0

	constructor(app: App, private onAccount: (account: SteamPhoneAccount | null) => void) {
		super(app)
	}

	onOpen(): void {
		this.setTitle(tr('steam.loginTitle'))
		this.form()
	}

	onClose(): void {
		this.closed = true
		window.clearTimeout(this.timer)
		this.contentEl.empty()
		this.onAccount(this.account)
	}

	private form(): void {
		const { contentEl } = this
		contentEl.empty()
		const name = this.field(tr('steam.account'), 'username')
		const secret = this.field(tr('kitsu.password'), 'current-password')
		secret.type = 'password'
		contentEl.createEl('p', { cls: 'setting-item-description', text: tr('steam.passwordNote') })
		this.submit([name, secret], async () => {
			const password = secret.value
			if (!name.value.trim() || !password) return ''
			const login = await steamLogin(name.value.trim(), password)
			if (this.closed) return ''
			if (login === 'password') return tr('steam.wrongPassword')
			if (login === 'busy') return tr('steam.busy')
			if (!login) return tr('notice.site.failed', { site: 'Steam' })
			this.guard(login)
			return ''
		})
		new Setting(contentEl).addButton(button => button.setButtonText(tr('steam.useApp')).onClick(() => {
			contentEl.empty()
			void this.approve()
		}))
	}

	private field(name: string, fill: string): HTMLInputElement {
		let input!: HTMLInputElement
		new Setting(this.contentEl).setName(name).addText((text) => {
			input = text.inputEl
			input.setAttribute('autocomplete', fill)
			for (const help of ['autocapitalize', 'autocorrect']) input.setAttribute(help, 'off')
			input.spellcheck = false
		})
		return input
	}

	// The button, Enter in any field, and the line that says what went wrong.
	private submit(fields: HTMLInputElement[], work: () => Promise<string>): void {
		const error = this.contentEl.createEl('p', { cls: 'mod-warning', attr: { role: 'alert' } })
		new Setting(this.contentEl).addButton((button) => {
			let busy = false
			const run = async (): Promise<void> => {
				if (busy) return
				busy = true
				button.setDisabled(true)
				error.setText('')
				error.setText(await work())
				busy = false
				button.setDisabled(false)
			}
			button.setButtonText(tr('settings.connect')).setCta().onClick(() => void run())
			for (const field of fields) field.addEventListener('keydown', (e) => {
				if (e.key !== 'Enter') return
				e.preventDefault()
				void run()
			})
		})
	}

	private guard(login: SteamLogin): void {
		const { contentEl } = this
		contentEl.empty()
		let over = false
		const lost = (): void => {
			over = true
			this.form()
			contentEl.createEl('p', { cls: 'mod-warning', text: tr('notice.site.failed', { site: 'Steam' }) })
		}
		const poll = async (): Promise<void> => {
			window.clearTimeout(this.timer)
			const answer = await steamApproved(login)
			if (this.closed || over) return
			// a question asked meanwhile has set its own timer
			window.clearTimeout(this.timer)
			if (answer === 'wait') this.timer = window.setTimeout(() => void poll(), login.interval * 1000)
			else if (answer) {
				this.account = answer
				this.close()
			} else lost()
		}
		if (login.guard) contentEl.createEl('p', { text: tr(login.guard === 'email' ? 'steam.guardEmail' : login.guard === 'app' ? 'steam.guardApp' : 'steam.guardConfirm') })
		if (login.guard === 'email' || login.guard === 'app') {
			const code = this.field(tr('steam.guard'), 'one-time-code')
			this.submit([code], async () => {
				if (!code.value.trim()) return ''
				const taken = await steamCode(login, code.value.trim().toUpperCase())
				if (this.closed) return ''
				if (taken === false) return tr('steam.wrongCode')
				// already approved, or gone: the next question to Steam tells which
				await poll()
				return ''
			})
		}
		void poll()
	}

	private async approve(): Promise<void> {
		const { contentEl } = this
		const approval = await steamApproval()
		if (this.closed) return
		if (!approval) {
			contentEl.createEl('p', { text: tr('notice.site.failed', { site: 'Steam' }) })
			return
		}
		contentEl.createEl('p', { text: tr('steam.approve') })
		let current = approval
		let opened = false
		new Setting(contentEl).addButton(button => button.setButtonText(tr('steam.open')).setCta().onClick(() => {
			opened = true
			status.setText(tr('steam.waiting'))
			window.open(current.url, '_blank')
		}))
		const status = contentEl.createEl('p', { cls: 'setting-item-description', text: tr('steam.waiting') })
		const next = (): void => {
			if (!this.closed) this.timer = window.setTimeout(() => void poll(), current.interval * 1000)
		}
		// iOS stops Obsidian while the Steam app is open, long enough for Steam to drop the approval: a new one takes
		// its place, so the button always opens a live page.
		const poll = async (): Promise<void> => {
			const answer = await steamApproved(current)
			if (this.closed) return
			if (answer && answer !== 'wait') {
				this.account = answer
				this.close()
				return
			}
			if (!answer) {
				current = await steamApproval() ?? current
				if (this.closed) return
				if (opened) status.setText(tr('steam.expired'))
				opened = false
			}
			next()
		}
		next()
	}
}

import { App, Modal, Setting } from 'obsidian'
import { tr } from '../i18n'
import { steamApproval, steamApproved, type SteamPhoneAccount } from '../steamPhone'

// Steam's sign-in on a phone: approved in the Steam app, polled until then. Nothing to copy back.
export class SteamLoginModal extends Modal {
	private account: SteamPhoneAccount | null = null
	private closed = false
	private timer = 0

	constructor(app: App, private onAccount: (account: SteamPhoneAccount | null) => void) {
		super(app)
	}

	onOpen(): void {
		this.setTitle(tr('steam.loginTitle'))
		void this.start()
	}

	onClose(): void {
		this.closed = true
		window.clearTimeout(this.timer)
		this.contentEl.empty()
		this.onAccount(this.account)
	}

	private async start(): Promise<void> {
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

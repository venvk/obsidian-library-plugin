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
		new Setting(contentEl).addButton(button => button.setButtonText(tr('steam.open')).setCta().onClick(() => {
			window.open(approval.url, '_blank')
		}))
		const status = contentEl.createEl('p', { cls: 'setting-item-description', text: tr('steam.waiting') })
		let missed = 0
		const poll = async (): Promise<void> => {
			const answer = await steamApproved(approval)
			if (this.closed) return
			// one lost answer is the network waking up after the Steam app, not the end
			missed = answer ? 0 : missed + 1
			if (answer && answer !== 'wait') {
				this.account = answer
				this.close()
			} else if (missed < 4) {
				this.timer = window.setTimeout(() => void poll(), approval.interval * 1000)
			} else {
				status.setText(tr('steam.expired'))
			}
		}
		this.timer = window.setTimeout(() => void poll(), approval.interval * 1000)
	}
}

import { App, Modal, Setting } from 'obsidian'
import { tr } from '../i18n'

export interface BrowserSignIn {
	title: string
	text: string
	// The pages to open, in order: label and address.
	pages: Array<[string, string]>
	// The answer the plugin needs out of what was pasted, null when it is not there.
	read: (pasted: string) => string | null
}

// Sign-in on a phone, where Obsidian has no window of its own for it: the service's
// page opens in the browser, and what it answers is pasted back.
export class BrowserSignInModal extends Modal {
	private answer: string | null = null

	constructor(app: App, private how: BrowserSignIn, private onAnswer: (answer: string | null) => void) {
		super(app)
	}

	onOpen(): void {
		const { contentEl, how } = this
		this.setTitle(how.title)
		contentEl.createEl('p', { text: how.text })
		const open = new Setting(contentEl)
		for (const [label, url] of how.pages) {
			open.addButton(button => button.setButtonText(label).onClick(() => { window.open(url, '_blank') }))
		}
		const input = contentEl.createEl('input', {
			type: 'text',
			cls: 'library-prompt-input',
			attr: { autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': how.title },
		})
		const wrong = contentEl.createEl('p', { cls: 'mod-warning', text: tr('browser.wrong') })
		wrong.hide()
		new Setting(contentEl).addButton(button => button.setButtonText(tr('settings.connect')).setCta().onClick(() => {
			this.answer = how.read(input.value.trim())
			if (this.answer) this.close()
			else wrong.show()
		}))
	}

	onClose(): void {
		this.contentEl.empty()
		this.onAnswer(this.answer)
	}
}

import { App, Modal } from 'obsidian'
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
		const form = contentEl.createDiv({ cls: 'library-browser-sign-in' })
		for (const [label, url] of how.pages) {
			form.createEl('button', { text: label }).addEventListener('click', () => { window.open(url, '_blank') })
		}
		const input = form.createEl('input', {
			type: 'text',
			attr: { autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': how.title },
		})
		const wrong = form.createEl('p', { cls: 'mod-warning', text: tr('browser.wrong') })
		wrong.hide()
		const connect = async (): Promise<void> => {
			// nothing typed: what was copied in the browser is still in the clipboard
			if (!input.value.trim()) input.value = await navigator.clipboard.readText().catch(() => '')
			const pasted = input.value.trim()
			this.answer = how.read(pasted)
			if (this.answer) {
				this.close()
				return
			}
			// Sony's answer to a browser with no session
			wrong.setText(tr(pasted.includes('invalid_grant') ? 'browser.signInFirst' : 'browser.wrong'))
			wrong.show()
			input.value = ''
		}
		form.createEl('button', { cls: 'mod-cta', text: tr('settings.connect') }).addEventListener('click', () => {
			void connect()
		})
	}

	onClose(): void {
		this.contentEl.empty()
		this.onAnswer(this.answer)
	}
}

import {
	Notice,
	App,
	Platform,
	PluginSettingTab,
	requireApiVersion,
	SecretComponent,
	Setting,
	setIcon,
	type DropdownComponent,
	type SettingDefinition,
	type SettingDefinitionItem,
} from "obsidian";
import type LibraryPlugin from "./main";
import { WALLET_FIELD } from "./nft";
import type { ApiKeyName, ICategory, IStatsTop, TitleLanguage } from "./constants";
import { isTemplateFile, rankableProperties, toStr, topLabel } from "./util";
import { isContentType, type ContentType } from "./providers/types";
import { SITE_NAME, type WatchSite } from "./watchSites";
import type { AccountService } from "./constants";
import { ANILIST_CLIENT_ID, aniListViewer, anilistAuthUrl, tokenFromInput } from "./anilistSync";
import { codeFromInput, exchangeCode, makeVerifier, malAuthUrl, malClientPair } from "./malSync";
import { PromptModal } from "./ui/promptModal";
import { TYPE_DEFAULTS, addCategoryTop, categoryLabel, cleanFolder, isBuiltInCategory, isDefaultTypeValue, isNftCategory, newCategory, ownCreators, sectionOrder, splitOrder, type SectionEntry } from "./categories";
import { tr } from "./i18n";
import { platformMark } from "./ui/platformIcons";

// YAML sample, not UI text: verbatim in every language.
const FRONTMATTER_EXAMPLE = [
	"---",
	"Type: Movie",
	"URL: https://www.imdb.com/title/tt.....",
	"---",
].join("\n");

type TextKey =
	| "omdbApiKey"
	| "googleBooksApiKey"
	| "rawgApiKey"
	| "tmdbApiKey"
	| "comicVineApiKey"
	| "numistaApiKey"
	| "coverProperty"
	| "skipFields"
	| "twitchClientId"
	| "twitchClientSecret"
	| "etherscanApiKey"
	| "openseaApiKey";

// One row; getSettingDefinitions() (1.13+) and display() render the same rows.
interface Row {
	name: string;
	desc?: string;
	render?: (setting: Setting) => void;
	visible?: () => boolean;
	searchable?: boolean;
}

// The tabs of the settings, each with its sections under the strip.
type Page = "general" | "categories" | "connectors" | "wallets" | "keys" | "stats";
const PAGES: Page[] = ["general", "categories", "connectors", "wallets", "keys", "stats"];
const PAGE_ICONS: Record<Page, string> = { general: "settings", categories: "layout-grid", connectors: "plug", wallets: "wallet", keys: "key-round", stats: "bar-chart-3" };

// A group of rows; a group scopes row names: each category is its own (each has "Type value").
interface Section {
	page: Page;
	heading?: string;
	group?: boolean;
	rows: Row[];
}

// A text button shown as an icon; its text, kept as the tooltip, comes back as the icon if the button is relabelled.
function iconButton(button: HTMLElement, icon: string): void {
	const swap = (): void => {
		const label = button.textContent?.trim() ?? "";
		if (!label) return;
		button.setAttribute("aria-label", label);
		button.empty();
		setIcon(button, icon);
	};
	swap();
	new MutationObserver(() => {
		if (!button.querySelector("svg")) swap();
	}).observe(button, { childList: true, characterData: true, subtree: true });
}

// Rendered via a callback: a declarative row with neither name nor control is skipped.
function note(text: string): Row {
	return {
		name: "",
		searchable: false,
		render: (row) => {
			row.setDesc(text);
		},
	};
}

const SERVICE_NAME: Record<AccountService, string> = {
	...SITE_NAME,
	anilist: "AniList", mal: "MyAnimeList", kitsu: "Kitsu", trakt: "Trakt", psn: "PlayStation",
	steam: "Steam", nintendo: "Nintendo", epic: "Epic Games", ea: "EA App",
};

// these sign in by a pasted code or in a form of our own, so a phone can too
const PHONE_SIGN_IN: AccountService[] = ["anilist", "mal", "kitsu", "trakt"];

export class LibrarySettingTab extends PluginSettingTab {
	private plugin: LibraryPlugin;
	private expanded = new Set<ICategory>();
	private entryRows = new WeakMap<HTMLElement, SectionEntry>();
	// the tab open
	private page: Page = "general";
	// Edits in progress, by starting value: notes move on blur/tab close, not per keystroke.
	private libraryFrom: string | null = null;
	private folderFrom = new Map<ICategory, string>();

	constructor(app: App, plugin: LibraryPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	// 1.13+: a tab strip, then every section, shown while its tab is open; all of them indexed for the settings search.
	getSettingDefinitions(): SettingDefinitionItem[] {
		const items: SettingDefinitionItem[] = [{ name: "", searchable: false, render: (row) => this.tabStrip(row.settingEl, () => this.refreshVisibility()) }];
		for (const section of this.sections()) {
			const page = section.page;
			items.push({ type: "group", heading: section.heading, visible: () => this.page === page, items: section.rows.map((row) => this.definition(row)) });
		}
		return items;
	}

	// The strip replaces the row it is drawn in.
	private tabStrip(el: HTMLElement, open: () => void): void {
		el.empty();
		el.className = "library-settings-tabs";
		this.containerEl.addClass("library-settings");
		for (const page of PAGES) {
			const tab = el.createEl("button", { cls: page === this.page ? "is-active" : "" });
			setIcon(tab.createSpan(), PAGE_ICONS[page]);
			tab.createSpan({ text: this.pageName(page) });
			tab.addEventListener("click", () => {
				this.page = page;
				for (const other of Array.from(el.children)) other.toggleClass("is-active", other === tab);
				open();
			});
		}
	}

	private pageName(page: Page): string {
		if (page === "categories") return tr("settings.section.categories");
		if (page === "keys") return tr("settings.section.keys");
		if (page === "stats") return tr("stats.title");
		if (page === "wallets") return "NFT";
		return tr(`settings.page.${page}`);
	}

	// Before 1.13: the same rows, drawn by hand.
	display(): void {
		this.draw();
	}

	hide(): void {
		this.commitFolders(false);
		super.hide();
	}

	// A folder edit is done: changed folders offer to move their notes along.
	private commitFolders(redraw: boolean): void {
		const settings = this.plugin.settings;
		if (this.libraryFrom !== null) {
			const from = this.libraryFrom;
			this.libraryFrom = null;
			void this.plugin.moveLibraryFolder(from, settings.libraryFolder).then((followed) => {
				if (redraw && followed > 0) this.refresh();
			});
		}
		for (const [cat, from] of this.folderFrom) void this.plugin.moveCategoryFolder(cat, from, cat.folder);
		this.folderFrom.clear();
	}

	private definition(row: Row): SettingDefinition {
		const base = { name: row.name, desc: row.desc, visible: row.visible, searchable: row.searchable };
		const render = row.render;
		return render ? { ...base, render: (setting: Setting) => render(LibrarySettingTab.cleared(setting)) } : base;
	}

	// 1.13+ redraws a row by calling its render again on the same element: what the last render added goes first
	private static cleared(setting: Setting): Setting {
		setting.controlEl.empty();
		for (const child of Array.from(setting.infoEl.children)) {
			if (!child.hasClass("setting-item-name") && !child.hasClass("setting-item-description")) child.remove();
		}
		for (const child of Array.from(setting.settingEl.children)) {
			if (child !== setting.infoEl && child !== setting.controlEl) child.remove();
		}
		return setting;
	}

	private draw(): void {
		const { containerEl } = this;
		containerEl.empty();
		this.tabStrip(containerEl.createDiv(), () => this.draw());
		for (const section of this.sections()) {
			if (section.page !== this.page) continue;
			if (section.heading) new Setting(containerEl).setName(section.heading).setHeading();
			for (const row of section.rows) {
				if (row.visible && !row.visible()) continue;
				const setting = new Setting(containerEl);
				if (row.name) setting.setName(row.name);
				if (row.desc) setting.setDesc(row.desc);
				row.render?.(setting);
			}
		}
	}

	// Rows added/removed. "1.13.0" stays a literal: the lint recognizes only that form.
	refresh(): void {
		if (requireApiVersion("1.13.0")) this.update();
		else this.draw();
	}

	private refreshVisibility(): void {
		if (requireApiVersion("1.13.0")) this.refreshDomState();
		else this.draw();
	}

	private sections(): Section[] {
		const settings = this.plugin.settings;
		const categories: Section[] = [
			{ page: "categories", heading: tr("settings.section.categories"), rows: [note(tr("settings.categories.desc")), this.libraryFolderRow()] },
		];
		for (const entry of sectionOrder(settings.categories, settings.soonAt, settings.upNextAt)) {
			if (entry === "@soon" || entry === "@upNext") {
				const name = tr(entry === "@soon" ? "soon.title" : "upNext.title");
				const on = (): boolean => entry === "@soon" ? settings.showComingSoon : settings.showUpNext;
				categories.push({ page: "categories", group: true, rows: [{ name, visible: on, render: (row) => this.orderControls(row, entry) }] });
			} else categories.push({ page: "categories", group: true, rows: this.categoryRows(entry, settings.categories.indexOf(entry)) });
		}
		categories.push({ page: "categories", group: true, rows: [{ name: tr("settings.addCategory"), render: (row) => this.addCategory(row) }] });

		const statsRows: Row[] = [
			{
				name: tr("settings.showStats.name"),
				desc: tr("settings.showStats.desc"),
				render: (row) => {
					row.addToggle((toggle) =>
						toggle.setValue(settings.showStats).onChange(async (value) => {
							settings.showStats = value;
							await this.plugin.saveSettings();
						}),
					);
				},
			},
			note(tr("settings.stats.desc")),
			{
				name: tr("stats.watchTime"),
				desc: tr("stats.watchTime.desc"),
				render: (row) => {
					row.addToggle((toggle) =>
						toggle.setValue(settings.stats.watchTime).onChange(async (value) => {
							settings.stats.watchTime = value;
							await this.plugin.saveSettings();
						}),
					);
				},
			},
			{
				name: tr("settings.profile.name"),
				desc: tr("settings.profile.desc"),
				render: (row) => {
					row.addToggle((toggle) =>
						toggle.setValue(settings.showProfile).onChange(async (value) => {
							settings.showProfile = value;
							await this.plugin.saveSettings();
						}),
					);
				},
			},
			{
				name: tr("settings.diary.name"),
				desc: tr("settings.diary.desc"),
				render: (row) => {
					row.addToggle((toggle) =>
						toggle.setValue(settings.showDiary).onChange(async (value) => {
							settings.showDiary = value;
							await this.plugin.saveSettings();
						}),
					);
				},
			},
			{
				name: tr("settings.activity.name"),
				desc: tr("settings.activity.desc"),
				render: (row) => {
					row.addToggle((toggle) =>
						toggle.setValue(settings.showActivity).onChange(async (value) => {
							settings.showActivity = value;
							await this.plugin.saveSettings();
						}),
					);
				},
			},
		];
		for (const top of settings.stats.tops) {
			statsRows.push({
				name: topLabel(top, settings.categories),
				render: (row) => {
					row.addExtraButton((button) =>
						button
							.setIcon("trash")
							.setTooltip(tr("dup.remove"))
							.onClick(async () => {
								const at = settings.stats.tops.indexOf(top);
								if (at >= 0) settings.stats.tops.splice(at, 1);
								await this.plugin.saveSettings();
								this.refresh();
							}),
					);
				},
			});
		}
		statsRows.push({ name: tr("settings.stats.addTop"), render: (row) => this.addTop(row) });

		return [
			{
				page: "general",
				rows: [
					note(tr("settings.intro")),
					this.textRow("settings.coverProperty", "coverProperty", "Cover"),
					this.textRow("settings.skipFields", "skipFields", "Cast, Gallery, Trailer"),
					{
						name: tr("settings.recs.name"),
						desc: tr("settings.recs.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.showRecommendations).onChange(async (value) => {
									this.plugin.settings.showRecommendations = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
					{
						name: tr("settings.cardInfo.name"),
						desc: tr("settings.cardInfo.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.showCardInfo).onChange(async (value) => {
									this.plugin.settings.showCardInfo = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
					{
						name: tr("settings.upNext.name"),
						desc: tr("settings.upNext.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.showUpNext).onChange(async (value) => {
									this.plugin.settings.showUpNext = value;
									list.hidden = !value;
									await this.plugin.saveSettings();
									this.refresh();
								}),
							);
							// which categories feed the block, under its description while it is on; all by default
							const settings = this.plugin.settings;
							const list = row.infoEl.createDiv({ cls: "library-up-next-categories" });
							list.hidden = !settings.showUpNext || settings.categories.length < 2;
							list.createSpan({ cls: "library-up-next-caption", text: tr("settings.upNextCategories.name") });
							for (const category of settings.categories) {
								const label = list.createEl("label", { cls: "library-up-next-category" });
								const box = label.createEl("input", { type: "checkbox" });
								box.checked = settings.upNextHidden.indexOf(category.name) < 0;
								label.appendText(category.name);
								box.addEventListener("change", () => {
									const at = settings.upNextHidden.indexOf(category.name);
									if (box.checked && at >= 0) settings.upNextHidden.splice(at, 1);
									if (!box.checked && at < 0) settings.upNextHidden.push(category.name);
									void this.plugin.saveSettings();
								});
							}
						},
					},
					{
						name: tr("settings.comingSoon.name"),
						desc: tr("settings.comingSoon.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.showComingSoon).onChange(async (value) => {
									this.plugin.settings.showComingSoon = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
					{
						name: tr("settings.graphLinks.name"),
						desc: tr("settings.graphLinks.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.graphLinks).onChange(async (value) => {
									this.plugin.settings.graphLinks = value;
									await this.plugin.saveSettings();
									// every library note follows at once
									await this.plugin.rebuildGraphLinks();
								}),
							);
						},
					},
					{
						name: tr("settings.remoteDelete.name"),
						desc: tr("settings.remoteDelete.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.offerRemoteDelete).onChange(async (value) => {
									this.plugin.settings.offerRemoteDelete = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
					{
						name: tr("settings.localCovers.name"),
						desc: tr("settings.localCovers.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.localCovers).onChange(async (value) => {
									this.plugin.settings.localCovers = value;
									await this.plugin.saveSettings();
									this.plugin.coverSweep();
								}),
							);
						},
					},
					{
						name: tr("settings.upNextInCategories.name"),
						desc: tr("settings.upNextInCategories.desc"),
						visible: () => this.plugin.settings.showUpNext,
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.upNextInCategories).onChange(async (value) => {
									this.plugin.settings.upNextInCategories = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
				],
			},
			{
				page: "keys",
				heading: tr("settings.section.keys"),
				rows: [
					this.keyRow("settings.omdb", "omdbApiKey", tr("settings.omdb.placeholder")),
					this.keyRow("settings.tmdbApiKey", "tmdbApiKey", tr("settings.rawg.placeholder")),
					this.keyRow("settings.google", "googleBooksApiKey", tr("settings.google.placeholder")),
					this.keyRow("settings.rawg", "rawgApiKey", tr("settings.rawg.placeholder")),
					this.keyRow("settings.twitchId", "twitchClientId", tr("settings.rawg.placeholder")),
					this.keyRow("settings.twitchSecret", "twitchClientSecret", tr("settings.rawg.placeholder")),
					this.keyRow("settings.comicvine", "comicVineApiKey", tr("settings.comicvine.placeholder")),
					this.keyRow("settings.numista", "numistaApiKey", tr("settings.comicvine.placeholder")),
					this.keyRow("settings.etherscan", "etherscanApiKey", tr("settings.rawg.placeholder")),
					this.keyRow("settings.opensea", "openseaApiKey", tr("settings.rawg.placeholder")),
				],
			},
			{
				page: "connectors",
				heading: `${tr("settings.default.movie")} · ${tr("settings.default.series")}`,
				rows: [
					{ name: "IMDb", desc: tr("settings.imdb.desc"), render: (row) => this.siteAccount(row, "imdb") },
					{ name: "Netflix", desc: tr("settings.netflix.desc"), render: (row) => this.siteAccount(row, "netflix") },
					{ name: "Trakt", desc: tr("settings.trakt.desc"), render: (row) => this.traktAccount(row) },
				],
			},
			{
				page: "wallets",
				heading: "NFT",
				rows: [
					note(tr("settings.nft.desc")),
					{
						name: tr("settings.wallets.name"),
						desc: tr("settings.nftWallets.desc"),
						render: (row) => this.walletList(row, WALLET_FIELD),
					},
					{
						name: tr("settings.nftOat.name"),
						desc: tr("settings.nftOat.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(settings.showNftOat).onChange(async (value) => {
									settings.showNftOat = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
					{
						name: tr("settings.nftSpam.name"),
						desc: tr("settings.nftSpam.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(settings.showNftSpam).onChange(async (value) => {
									settings.showNftSpam = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
				],
			},
			{
				page: "connectors",
				heading: tr("settings.default.certificate"),
				rows: [
					{ name: "Claude Academy", desc: tr("settings.claudeacademy.desc"), render: (row) => this.siteAccount(row, "claudeacademy") },
					{ name: "Google for Education", desc: tr("settings.googleedu.desc"), render: (row) => this.siteAccount(row, "googleedu") },
					{ name: "OpenAI Academy", desc: tr("settings.openai.desc"), render: (row) => this.siteAccount(row, "openai") },
				],
			},
			{
				page: "connectors",
				heading: tr("settings.default.music"),
				rows: [{ name: "SoundCloud", desc: tr("settings.soundcloud.desc"), render: (row) => this.soundcloudAccount(row) }],
			},
			{
				page: "connectors",
				heading: tr("settings.default.video"),
				rows: [
					{ name: "YouTube", desc: tr("settings.youtube.desc"), render: (row) => this.siteAccount(row, "youtube") },
					{
						name: tr("settings.youtubeShorts.name"),
						desc: tr("settings.youtubeShorts.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(settings.youtubeIncludeShorts).onChange(async (value) => {
									settings.youtubeIncludeShorts = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
				],
			},
			{
				page: "connectors",
				heading: tr("settings.section.anime"),
				rows: [
					{ name: tr("anilist.name"), desc: tr("settings.anilist.desc"), render: (row) => this.anilistAccount(row) },
					{ name: tr("mal.name"), desc: tr("settings.mal.desc"), render: (row) => this.malAccount(row) },
					{ name: tr("kitsu.name"), desc: tr("settings.kitsu.desc"), render: (row) => this.kitsuAccount(row) },
					{
						name: tr("settings.titleLanguage.name"),
						desc: tr("settings.titleLanguage.desc"),
						render: (row) => {
							row.addDropdown((dropdown) => {
								for (const language of ["english", "romaji", "native"] as const) dropdown.addOption(language, tr(`settings.titleLanguage.${language}`));
								dropdown.setValue(settings.titleLanguage).onChange(async (value) => {
									settings.titleLanguage = value as TitleLanguage;
									await this.plugin.saveSettings();
								});
							});
						},
					},
					{
						name: tr("settings.adultTitles.name"),
						desc: tr("settings.adultTitles.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(settings.adultTitles).onChange(async (value) => {
									settings.adultTitles = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
				],
			},
			{
				page: "connectors",
				heading: tr("settings.section.games"),
				rows: [
					{ name: "PlayStation", desc: tr("settings.psn.desc"), render: (row) => this.psnAccount(row) },
					{ name: "Steam", desc: tr("settings.steam.desc"), render: (row) => this.steamAccount(row) },
					{ name: "Nintendo Switch", desc: tr("settings.nintendo.desc"), render: (row) => this.nintendoAccount(row) },
					{ name: "Epic Games", desc: tr("settings.epic.desc"), render: (row) => this.epicAccount(row) },
					{ name: "EA App", desc: tr("settings.ea.desc"), render: (row) => this.eaAccount(row) },
					{ name: "BoardGameGeek", desc: tr("settings.bgg.desc"), render: (row) => this.siteAccount(row, "bgg") },
					{
						name: tr("settings.playedOnly.name"),
						desc: tr("settings.playedOnly.desc"),
						render: (row) => {
							row.addToggle((toggle) =>
								toggle.setValue(this.plugin.settings.importPlayedOnly).onChange(async (value) => {
									this.plugin.settings.importPlayedOnly = value;
									await this.plugin.saveSettings();
								}),
							);
						},
					},
				],
			},
			...categories,
			{ page: "stats", heading: tr("stats.title"), rows: statsRows },
			{
				page: "general",
				heading: tr("settings.section.example"),
				rows: [
					{
						name: "",
						searchable: false,
						render: (row) => {
							row.setDesc(tr("settings.example.desc"));
							row.infoEl.createEl("pre", { text: FRONTMATTER_EXAMPLE });
						},
					},
				],
			},
		];
	}

	private libraryFolderRow(): Row {
		return {
			name: tr("settings.libraryFolder.name"),
			desc: tr("settings.libraryFolder.desc"),
			render: (row) => {
				row.addText((text) => {
					text
						.setPlaceholder("Library")
						.setValue(this.plugin.settings.libraryFolder)
						.onChange(async (value) => {
							if (this.libraryFrom === null) this.libraryFrom = this.plugin.settings.libraryFolder;
							this.plugin.settings.libraryFolder = cleanFolder(value);
							await this.plugin.saveSettings();
						});
					text.inputEl.addEventListener("change", () => this.commitFolders(true));
				});
			},
		};
	}

	private textRow(prefix: string, key: TextKey, placeholder: string): Row {
		return {
			name: tr(`${prefix}.name`),
			desc: tr(`${prefix}.desc`),
			render: (row) => this.textInput(row, key, placeholder),
		};
	}

	// A key field, and from 1.11.4 a pick from Obsidian's Keychain: a picked secret is read from there, the field stays off.
	// One line per address, a cross to drop it, and a button for the next one.
	private walletList(row: Setting, field: string): void {
		const settings = this.plugin.settings;
		const lines = (settings.nftWallets[field] ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
		const list = row.controlEl.createDiv({ cls: "library-wallet-list" });
		const save = async (): Promise<void> => {
			const value = lines.map((line) => line.trim()).filter(Boolean).join("\n");
			const prev = settings.nftWallets[field] ?? "";
			if (value) settings.nftWallets[field] = value;
			else delete settings.nftWallets[field];
			await this.plugin.saveSettings();
			if (value !== prev) {
				this.plugin.scheduleLazyNftImport(2500);
			}
		};
		const draw = (focus = false): void => {
			list.empty();
			if (lines.length === 0) lines.push("");
			lines.forEach((value, i) => {
				const line = list.createDiv({ cls: "library-wallet-line" });
				const input = line.createEl("input", { type: "text", value, attr: { spellcheck: "false" } });
				input.addEventListener("input", () => {
					lines[i] = input.value;
					void save();
				});
				if (focus && i === lines.length - 1) window.setTimeout(() => input.focus(), 0);
				const drop = line.createEl("button", { cls: "clickable-icon", attr: { "aria-label": tr("dup.remove") } });
				setIcon(drop, "x");
				drop.addEventListener("click", () => {
					lines.splice(i, 1);
					void save();
					draw();
				});
			});
			const add = list.createEl("button", { text: tr("settings.wallets.add") });
			add.addEventListener("click", () => {
				lines.push("");
				draw(true);
			});
		};
		draw();
	}

	private keyRow(prefix: string, key: ApiKeyName, placeholder: string): Row {
		return {
			name: tr(`${prefix}.name`),
			desc: tr(`${prefix}.desc`),
			render: (row) => {
				this.textInput(row, key, placeholder);
				const secrets = this.plugin.settings.keySecrets;
				const field = row.controlEl.querySelector("input");
				if (requireApiVersion("1.11.4")) {
					row.descEl.createDiv({ text: tr("settings.keychain") });
					if (field) field.disabled = !!secrets[key];
					row.addComponent((el) =>
						new SecretComponent(this.app, el).setValue(secrets[key] ?? "").onChange(async (id) => {
							if (id) secrets[key] = id;
							else delete secrets[key];
							if (field) field.disabled = !!id;
							await this.plugin.saveSettings();
						}),
					);
					// the picker's "Link…" button as a key icon, its words as the tooltip
					const button = row.controlEl.querySelector("button");
					if (button) iconButton(button, "key-round");
				}
			},
		};
	}

	private textInput(row: Setting, key: TextKey, placeholder: string, secret = false): void {
		row.addText((text) => {
			if (secret) text.inputEl.type = "password";
			text
				.setPlaceholder(placeholder)
				.setValue(this.plugin.settings[key])
				.onChange(async (value) => {
					this.plugin.settings[key] = value.trim();
					await this.plugin.saveSettings();
				});
		});
	}

	// Desktop signs in in a modal window; mobile pastes back the token the redirect page shows.
	private anilistAccount(row: Setting): void {
		const connected = this.plugin.settings.anilistToken.trim() !== "";
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-anilist" });
		icon.appendChild(platformMark("anilist"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("anilist", () => { this.plugin.settings.anilistToken = ""; });
					this.refresh();
				} else if (Platform.isDesktopApp) {
					await this.plugin.connectAnilist();
					this.refresh();
				} else {
					window.open(anilistAuthUrl(ANILIST_CLIENT_ID), "_blank");
					new PromptModal(
						this.app,
						"https://anilist.co/api/v2/oauth/pin#access_token=…",
						(value) => void this.anilistConnect(tokenFromInput(value)),
						tr("modal.anilist.title"),
						tr("settings.connect"),
					).open();
				}
			});
		});
		this.accountRows(row, "anilist", this.plugin.settings.anilistToken.trim() !== "");
	}

	private async anilistConnect(token: string): Promise<void> {
		const viewer = token ? await aniListViewer(token) : null;
		if (!viewer) {
			new Notice(tr("settings.anilist.invalidToken"));
			return;
		}
		this.plugin.settings.anilistToken = token;
		await this.plugin.saveSettings();
		new Notice(tr("settings.anilist.connected", { name: viewer.name }));
		this.refresh();
		void this.plugin.anilistImport(true);
	}

	private malAccount(row: Setting): void {
		const connected = this.plugin.settings.malTokens !== null;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-mal" });
		icon.appendChild(platformMark("myanimelist"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("mal", () => { this.plugin.settings.malTokens = null; });
					this.refresh();
				} else if (Platform.isDesktopApp) {
					await this.plugin.connectMal();
					this.refresh();
				} else {
					const verifier = makeVerifier();
					const { id, secret } = malClientPair(this.plugin.settings);
					window.open(malAuthUrl(id, verifier), "_blank");
					new PromptModal(
						this.app,
						"http://localhost/?code=…",
						(value) => void this.malConnect(id, secret, codeFromInput(value), verifier),
						tr("modal.mal.title"),
						tr("settings.connect"),
					).open();
				}
			});
		});
		this.accountRows(row, "mal", this.plugin.settings.malTokens !== null);
	}

	private async malConnect(id: string, secret: string, code: string, verifier: string): Promise<void> {
		const tokens = await exchangeCode(id, secret, code, verifier);
		if (!tokens) {
			new Notice(tr("notice.mal.connectFailed"));
			return;
		}
		this.plugin.settings.malTokens = tokens;
		await this.plugin.saveSettings();
		new Notice(tr("notice.mal.connected"));
		this.refresh();
		void this.plugin.malImport(true);
	}

	private kitsuAccount(row: Setting): void {
		const connected = this.plugin.settings.kitsuTokens !== null;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-kitsu" });
		icon.appendChild(platformMark("kitsu"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("kitsu", () => { this.plugin.settings.kitsuTokens = null; });
				} else {
					// desktop opens the real Kitsu site; the plain form is the mobile path
					await this.plugin.connectKitsu();
				}
				this.refresh();
			});
		});
		this.accountRows(row, "kitsu", this.plugin.settings.kitsuTokens !== null);
	}

	private traktAccount(row: Setting): void {
		const connected = this.plugin.settings.traktTokens !== null;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-trakt" });
		icon.appendChild(platformMark("trakt"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("trakt", () => { this.plugin.settings.traktTokens = null; this.plugin.settings.traktEcho = {}; });
				} else {
					await this.plugin.connectTrakt();
				}
				this.refresh();
			});
		});
		this.accountRows(row, "trakt", this.plugin.settings.traktTokens !== null);
	}

	private psnAccount(row: Setting): void {
		const connected = this.plugin.settings.psnTokens !== null;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-playstation" });
		icon.appendChild(platformMark("playstation"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("psn", () => { this.plugin.settings.psnTokens = null; });
				} else {
					await this.plugin.connectPsn();
				}
				this.refresh();
			});
		});
		this.accountRows(row, "psn", this.plugin.settings.psnTokens !== null);
	}

	private steamAccount(row: Setting): void {
		const connected = this.plugin.settings.steamId.trim() !== "";
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-steam" });
		icon.appendChild(platformMark("steam"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("steam", () => { this.plugin.settings.steamId = ""; });
				} else {
					await this.plugin.connectSteam();
				}
				this.refresh();
			});
		});
		this.accountRows(row, "steam", this.plugin.settings.steamId.trim() !== "");
	}

	private epicAccount(row: Setting): void {
		const connected = this.plugin.settings.epicTokens !== null;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-epic" });
		icon.appendChild(platformMark("epic"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("epic", () => { this.plugin.settings.epicTokens = null; });
				} else {
					await this.plugin.connectEpic();
				}
				this.refresh();
			});
		});
		this.accountRows(row, "epic", this.plugin.settings.epicTokens !== null);
	}

	private eaAccount(row: Setting): void {
		const connected = this.plugin.settings.eaTokens !== null;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-ea" });
		icon.appendChild(platformMark("ea"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("ea", () => { this.plugin.settings.eaTokens = null; });
				} else {
					await this.plugin.connectEa();
				}
				this.refresh();
			});
		});
		this.accountRows(row, "ea", this.plugin.settings.eaTokens !== null);
	}

	// A service's accounts beyond the first: each with its own Disconnect, and Add account once the first is connected.
	// Lists and scores come from every account; changes from notes go to the first.
	// A phone has no window to sign in with: the row says where to do it instead of offering a button.
	private desktopSignIn(row: Setting, name: string): void {
		row.controlEl.empty();
		row.descEl.createDiv({ cls: "library-desktop-sign-in", text: tr("notice.site.desktopOnly", { site: name }) });
	}

	private accountRows(row: Setting, service: AccountService, connected: boolean): void {
		if (!connected && !Platform.isDesktopApp && !PHONE_SIGN_IN.includes(service)) this.desktopSignIn(row, SERVICE_NAME[service]);
		const extras = this.plugin.settings.extraAccounts[service] ?? [];
		if (extras.length > 0) {
			const list = row.descEl.createDiv({ cls: "library-extra-accounts" });
			extras.forEach((account, i) => {
				const line = list.createDiv({ cls: "library-extra-account" });
				line.createSpan({ text: tr("settings.accountN", { n: i + 2 }) });
				const off = line.createEl("button", { text: tr("settings.disconnect") });
				off.addEventListener("click", () => {
					void this.plugin.removeAccount(service, account.id).then(() => this.refresh());
				});
			});
		}
		if (!connected || !Platform.isDesktopApp) return;
		row.addButton((button) => {
			button.setIcon("user-plus");
			button.setTooltip(tr("settings.addAccount"));
			button.onClick(async () => {
				await this.plugin.addAccount(service);
				this.refresh();
			});
		});
	}

	private soundcloudAccount(row: Setting): void {
		const user = this.plugin.settings.soundcloudUser;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-soundcloud" });
		icon.appendChild(platformMark("soundcloud"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${user ? " is-connected" : ""}` });
		status.setText(user ? user.name : tr("settings.notConnected"));
		if (user) {
			row.addButton((button) => {
				button.setIcon("refresh-cw");
				button.setTooltip(tr("cmd.updateAll"));
				button.onClick(() => void this.plugin.soundcloudImport(true));
			});
		}
		row.addButton((button) => {
			button.setButtonText(tr(user ? "settings.disconnect" : "settings.connect"));
			if (!user) button.setCta();
			button.onClick(async () => {
				if (user) await this.plugin.disconnectSoundcloud();
				else await this.plugin.connectSoundcloud();
				this.refresh();
			});
		});
		if (!user && !Platform.isDesktopApp) this.desktopSignIn(row, "SoundCloud");
	}

	private siteAccount(row: Setting, site: WatchSite): void {
		const state = this.plugin.settings.watchSites[site];
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: `library-platform-row-icon is-${site}` });
		icon.appendChild(platformMark(site));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${state.connected ? " is-connected" : ""}` });
		status.setText(tr(state.connected ? "settings.connected" : "settings.notConnected"));
		if (state.connected) {
			row.addButton((button) => {
				button.setIcon("refresh-cw");
				button.setTooltip(tr("cmd.updateAll"));
				button.onClick(() => void this.plugin.watchImport(site, true));
			});
		}
		row.addButton((button) => {
			button.setButtonText(tr(state.connected ? "settings.disconnect" : "settings.connect"));
			if (!state.connected) button.setCta();
			button.onClick(async () => {
				if (state.connected) {
					await this.plugin.disconnectFirst(site, () => { state.connected = false; });
				} else {
					await this.plugin.connectSite(site);
				}
				this.refresh();
			});
		});
		this.accountRows(row, site, state.connected);
	}

	// Connecting asks first: requests go through a third-party signing service.
	private nintendoAccount(row: Setting): void {
		const connected = this.plugin.settings.nintendoTokens !== null;
		row.settingEl.addClass("library-platform-row");
		const icon = createSpan({ cls: "library-platform-row-icon is-nintendo" });
		icon.appendChild(platformMark("nintendo"));
		row.nameEl.prepend(icon);
		const status = row.nameEl.createSpan({ cls: `library-platform-status${connected ? " is-connected" : ""}` });
		status.setText(tr(connected ? "settings.connected" : "settings.notConnected"));
		row.addButton((button) => {
			button.setButtonText(tr(connected ? "settings.disconnect" : "settings.connect"));
			if (!connected) button.setCta();
			button.onClick(async () => {
				if (connected) {
					await this.plugin.disconnectFirst("nintendo", () => { this.plugin.settings.nintendoTokens = null; });
				} else {
					await this.plugin.connectNintendo();
				}
				this.refresh();
			});
		});
		this.accountRows(row, "nintendo", this.plugin.settings.nintendoTokens !== null);
	}

	private categoryRows(cat: ICategory, index: number): Row[] {
		const label = (): string => categoryLabel(cat) || tr("settings.category.name", { index: index + 1 });
		const unfolded = (): boolean => this.expanded.has(cat);
		const builtIn = isBuiltInCategory(cat);
		const rows: Row[] = [
			{ name: label(), render: (row) => this.categoryControls(row, cat, label) },
			{
				name: tr("settings.category.type"),
				visible: () => !builtIn && unfolded(),
				render: (row) => {
					row.settingEl.addClass("library-settings-advanced-row");
					row.addText((text) =>
						text
							.setPlaceholder(tr("settings.category.type.placeholder"))
							.setValue(cat.typeValue)
							.onChange(async (value) => {
								// An empty Type would claim every note that has none.
								if (!value.trim()) return;
								this.retypeCategory(cat, value.trim());
								await this.plugin.saveSettings();
							}),
					);
				},
			},
			{
				name: tr("settings.category.folder"),
				visible: () => !builtIn && unfolded(),
				render: (row) => {
					row.settingEl.addClass("library-settings-advanced-row");
					this.folderInput(row, cat);
				},
			},
			{
				name: tr("settings.category.template"),
				desc: tr("settings.category.template.desc"),
				visible: () => !builtIn && unfolded(),
				render: (row) => {
					row.settingEl.addClass("library-settings-advanced-row");
					row.addText((text) =>
						text
							.setPlaceholder(tr("settings.category.template.placeholder"))
							.setValue(cat.template ?? "")
							.onChange(async (value) => {
								const path = value.trim();
								if (path) cat.template = path;
								else delete cat.template;
								await this.plugin.saveSettings();
							}),
					);
				},
			},
		];
		return rows;
	}

	private folderInput(row: Setting, cat: ICategory): void {
		row.addText((text) => {
			text
				.setPlaceholder(tr("settings.category.folder.placeholder"))
				.setValue(cat.folder)
				.onChange(async (value) => {
					if (!this.folderFrom.has(cat)) this.folderFrom.set(cat, cat.folder);
					cat.folder = value.trim();
					await this.plugin.saveSettings();
				});
			text.inputEl.setAttribute("aria-label", tr("settings.category.folder"));
			text.inputEl.addEventListener("change", () => this.commitFolders(false));
		});
	}

	// The library shows its sections in this order: an entry dropped on another
	// takes its place. Soon and Up next move like categories, while they are on.
	private orderControls(row: Setting, entry: SectionEntry): void {
		const settings = this.plugin.settings;
		const place = (moved: SectionEntry, target: SectionEntry): void => {
			const all = sectionOrder(settings.categories, settings.soonAt, settings.upNextAt);
			const from = all.indexOf(moved);
			const to = all.indexOf(target);
			if (from < 0 || to < 0 || from === to) return;
			all.splice(from, 1);
			all.splice(to, 0, moved);
			const next = splitOrder(all);
			settings.categories.splice(0, settings.categories.length, ...next.categories);
			settings.soonAt = next.soonAt;
			settings.upNextAt = next.upNextAt;
			void this.plugin.saveSettings();
			this.refresh();
		};
		// Obsidian 1.13 renders a row again into the same element: one handle,
		// and handlers assigned rather than added.
		row.settingEl.addClass("library-settings-order-row");
		row.settingEl.querySelector(".library-settings-drag")?.remove();
		const handle = createDiv({ cls: "library-settings-drag", attr: { "aria-label": tr("settings.category.drag") } });
		setIcon(handle, "grip-vertical");
		row.settingEl.prepend(handle);
		this.entryRows.set(row.settingEl, entry);
		// Pointer events, not drag and drop: a finger, a pen and a mouse all drag the
		// same way. The handle moves at once, the row itself after a finger is held on it.
		const el = row.settingEl;
		let lifted = false;
		const lift = (id: number, grabbedAt: number): void => {
			const grab = grabbedAt - el.getBoundingClientRect().top;
			let shift = 0;
			let target: HTMLElement | null = null;
			const aim = (next: HTMLElement | null): void => {
				if (next === target) return;
				target?.removeClass("is-drop-target");
				target = next;
				target?.addClass("is-drop-target");
				target?.scrollIntoView({ block: "nearest" });
			};
			const end = (): void => {
				aim(null);
				lifted = false;
				el.onpointermove = el.onpointerup = el.onpointercancel = null;
				el.removeClass("is-dragging");
				el.style.removeProperty("translate");
			};
			lifted = true;
			el.setPointerCapture(id);
			el.addClass("is-dragging");
			el.onpointermove = (move): void => {
				const under = el.doc.elementFromPoint(move.clientX, move.clientY)?.closest<HTMLElement>(".library-settings-order-row");
				if (under && this.entryRows.has(under)) aim(under);
				shift += move.clientY - grab - el.getBoundingClientRect().top;
				el.style.setProperty("translate", `0 ${shift}px`);
				// back over its own place: nothing to move
				if (Math.abs(shift) < el.offsetHeight / 2) aim(null);
			};
			el.onpointerup = (): void => {
				const to = target && this.entryRows.get(target);
				end();
				if (to) place(entry, to);
			};
			el.onpointercancel = end;
		};
		el.onpointerdown = (event): void => {
			const on = event.target as Element;
			if (event.button !== 0 || lifted) return;
			if (handle.contains(on)) {
				event.preventDefault();
				lift(event.pointerId, event.clientY);
				return;
			}
			if (event.pointerType !== "touch" || on.closest("input, select, .clickable-icon")) return;
			const { pointerId, clientX, clientY } = event;
			const forget = (): void => {
				window.clearTimeout(timer);
				el.onpointermove = el.onpointerup = el.onpointercancel = null;
			};
			const timer = window.setTimeout(() => lift(pointerId, clientY), 350);
			el.onpointermove = (move): void => {
				if (Math.hypot(move.clientX - clientX, move.clientY - clientY) > 8) forget();
			};
			el.onpointerup = el.onpointercancel = forget;
		};
		// a held row must not scroll the settings under the finger
		el.ontouchmove = (event): void => {
			if (lifted) event.preventDefault();
		};
	}

	private categoryControls(row: Setting, cat: ICategory, label: () => string): void {
		const settings = this.plugin.settings;
		const builtIn = isBuiltInCategory(cat);
		row.settingEl.toggleClass("is-custom", !builtIn);
		if (builtIn) this.folderInput(row, cat);
		if (!builtIn) row.addText((text) =>
			text
				.setPlaceholder(tr("settings.category.name.placeholder"))
				.setValue(cat.name)
				.onChange(async (value) => {
					this.renameCategory(cat, value.trim());
					row.setName(label());
					await this.plugin.saveSettings();
				}),
		);
		if (!builtIn) row.addDropdown((dropdown) => {
			this.addSourceOptions(dropdown);
			dropdown.setValue(cat.contentType).onChange(async (value) => {
				if (!isContentType(value)) return;
				const def = TYPE_DEFAULTS[value];
				const retype = Boolean(def) && (!cat.typeValue || isDefaultTypeValue(cat.typeValue));
				if (retype && def) this.retypeCategory(cat, def);
				cat.contentType = value;
				await this.plugin.saveSettings();
				if (retype) this.refresh();
			});
		});
		this.orderControls(row, cat);
		if (!builtIn) row.addExtraButton((button) => {
			const setIcon = (): void => {
				button.setIcon(this.expanded.has(cat) ? "chevron-up" : "chevron-down");
			};
			setIcon();
			button.setTooltip(tr("settings.category.advanced")).onClick(() => {
				if (this.expanded.has(cat)) this.expanded.delete(cat);
				else this.expanded.add(cat);
				setIcon();
				this.refreshVisibility();
			});
		});
		row.addExtraButton((button) =>
			button
				.setIcon("trash")
				.setTooltip(tr("dup.remove"))
				.onClick(async () => {
					const at = settings.categories.indexOf(cat);
					if (at >= 0) settings.categories.splice(at, 1);
					this.expanded.delete(cat);
					this.folderFrom.delete(cat);
					if (!settings.categories.some((c) => c.typeValue === cat.typeValue)) {
						settings.stats.tops = settings.stats.tops.filter(
							(top) => !(top.kind === "category" && top.key === cat.typeValue) && top.scope !== cat.typeValue,
						);
					}
					await this.plugin.saveSettings();
					this.refresh();
				}),
		);
	}

	private addCategory(row: Setting): void {
		let addValue = "movie";
		row.addDropdown((dropdown) => {
			this.addSourceOptions(dropdown);
			dropdown.setValue("movie");
			dropdown.onChange((value) => {
				addValue = value;
			});
		});
		row.addButton((button) =>
			button
				.setButtonText(tr("settings.addCategory"))
				.setCta()
				.onClick(async () => {
					const contentType: ContentType = isContentType(addValue) ? addValue : "movie";
					const category = newCategory(contentType, this.plugin.settings);
					this.plugin.settings.categories.push(category);
					addCategoryTop(this.plugin.settings, category.typeValue);
					await this.plugin.saveSettings();
					this.refresh();
				}),
		);
	}

	// Candidates scan the vault: built only when the row is drawn.
	private addTop(row: Setting): void {
		const candidates = this.topCandidates();
		let chosen = 0;
		row.addDropdown((dropdown) => {
			const groups = new Map<string, HTMLElement>();
			candidates.forEach((candidate, index) => {
				let group = groups.get(candidate.group);
				if (!group) {
					group = dropdown.selectEl.createEl("optgroup", { attr: { label: candidate.group } });
					groups.set(candidate.group, group);
				}
				group.createEl("option", { text: candidate.label, attr: { value: String(index) } });
			});
			if (candidates.length === 0) dropdown.addOption("", "—");
			dropdown.setValue(candidates.length > 0 ? "0" : "");
			dropdown.setDisabled(candidates.length === 0);
			dropdown.onChange((value) => {
				chosen = Number(value);
			});
		});
		row.addButton((button) =>
			button
				.setButtonText(tr("settings.stats.addTop"))
				.setCta()
				.setDisabled(candidates.length === 0)
				.onClick(async () => {
					const candidate = candidates[chosen];
					if (!candidate) return;
					this.plugin.settings.stats.tops.push(candidate.top);
					await this.plugin.saveSettings();
					this.refresh();
				}),
		);
	}

	private addSourceOptions(d: DropdownComponent): void {
		const options: Array<[string, string]> = [
			["movie", tr("settings.default.movie") + " — Cinemeta, Wikidata, OMDb"],
			["series", tr("settings.default.series") + " — Cinemeta, Wikidata, OMDb"],
			["book", tr("settings.default.book") + " — Open Library, Google Books"],
			["comic", tr("settings.default.comic") + " — Wikidata, AniList, Comic Vine"],
			["game", tr("settings.default.game") + " — Steam, Wikidata, RAWG"],
			["boardgame", tr("settings.default.boardgame") + " — BoardGameGeek, Wikidata"],
			["music", tr("settings.default.music") + " — Deezer"],
			["anime", tr("settings.default.anime") + " — AniList, MyAnimeList"],
			["collectible", tr("settings.default.collectible") + " — TCGdex, Scryfall, YGOPRODeck"],
			["certificate", tr("settings.default.certificate") + " — Credly, Anthropic Academy, Open Badges"],
			["manual", tr("settings.category.manual")],
		];
		for (const [value, label] of options) d.addOption(value, label);
	}

	private libraryFrontmatter(): Record<string, unknown>[] {
		const types = new Set(this.plugin.settings.categories.map((c) => c.typeValue));
		const list: Record<string, unknown>[] = [];
		for (const file of this.app.vault.getMarkdownFiles()) {
			if (isTemplateFile(file.path)) continue;
			const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
			if (fm && types.has(toStr(fm.Type))) list.push(fm);
		}
		return list;
	}

	// Sort, filters and the Up next choice are saved under the category name.
	private renameCategory(cat: ICategory, name: string): void {
		const settings = this.plugin.settings;
		const from = cat.name;
		if (!name) return;
		// A name another category already takes gets a number, as a new one does.
		const taken = new Set(settings.categories.filter((c) => c !== cat).map((c) => c.name));
		const base = name;
		for (let n = 2; taken.has(name); n++) name = `${base} ${String(n)}`;
		if (name === from) return;
		cat.name = name;
		if (!from || settings.categories.some((c) => c !== cat && c.name === from)) return;
		for (const state of [settings.sortState, settings.filterState] as Array<Record<string, unknown>>) {
			if (from in state && !(name in state)) state[name] = state[from];
			delete state[from];
		}
		if (settings.upNextCategory === from) settings.upNextCategory = name;
	}

	// A category column is keyed by its Type value, so it moves with the rename.
	private retypeCategory(cat: ICategory, typeValue: string): void {
		for (const top of this.plugin.settings.stats.tops) {
			if (top.kind === "category" && top.key === cat.typeValue) top.key = typeValue;
			if (top.scope === cat.typeValue) top.scope = typeValue;
		}
		cat.typeValue = typeValue;
	}

	private topCandidates(): Array<{ group: string; label: string; top: IStatsTop }> {
		const listed = new Set<string>();
		const idOf = (top: IStatsTop): string => `${top.kind}:${top.key.toLowerCase()}:${top.scope ?? ""}`;
		for (const top of this.plugin.settings.stats.tops) listed.add(idOf(top));
		const list: Array<{ group: string; label: string; top: IStatsTop }> = [];
		const offer = (group: string, label: string, top: IStatsTop): void => {
			const id = idOf(top);
			if (!top.key || listed.has(id)) return;
			listed.add(id);
			list.push({ group, label, top });
		};
		for (const cat of this.plugin.settings.categories) {
			offer(tr("settings.section.categories"), cat.name || cat.typeValue, { kind: "category", key: cat.typeValue });
		}
		// A platform's totals are chosen here, never shown unasked.
		if (this.plugin.settings.psnStats) offer(tr("settings.stats.groupPlatforms"), tr("stats.psn"), { kind: "platform", key: "playstation" });
		if (this.plugin.settings.malStats) offer(tr("settings.stats.groupPlatforms"), tr("stats.mal"), { kind: "platform", key: "myanimelist" });
		if (this.plugin.settings.nintendoStats) offer(tr("settings.stats.groupPlatforms"), tr("stats.nintendo"), { kind: "platform", key: "nintendo" });
		for (const property of rankableProperties(this.libraryFrontmatter(), this.plugin.settings.coverProperty)) {
			offer(tr("settings.stats.groupProperties"), property, { kind: "property", key: property });
		}
		for (const cat of this.plugin.settings.categories.filter((c) => isNftCategory(c))) {
			for (const key of ["Creator", "Platforms"]) {
				const top: IStatsTop = { kind: "property", key, scope: cat.typeValue };
				offer(tr("settings.stats.groupProperties"), topLabel(top, this.plugin.settings.categories), top);
			}
		}
		for (const cat of this.plugin.settings.categories) {
			if (!ownCreators(cat) || isNftCategory(cat)) continue;
			const top: IStatsTop = { kind: "property", key: "Creator", scope: cat.typeValue };
			offer(tr("settings.stats.groupProperties"), topLabel(top, this.plugin.settings.categories), top);
		}
		return list;
	}
}

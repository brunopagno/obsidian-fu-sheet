import { MarkdownView, normalizePath, Plugin, stringifyYaml } from 'obsidian';
import { registerClipboardCommands, updateCopyButton } from './clipboard';
import { DEFAULT_SETTINGS, Settings, SettingTab } from './settings';
import { Data, DEFAULTS, isSheet, SheetView, VIEW_TYPE } from './sheet';

export default class FuSheetPlugin extends Plugin {
	settings: Settings = DEFAULT_SETTINGS;

	async onload() {
		this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<Settings> | null) };
		this.addSettingTab(new SettingTab(this.app, this));

		this.registerView(VIEW_TYPE, (leaf) => {
			const view = new SheetView(leaf);
			updateCopyButton(view, this.settings.clipboardActions);
			return view;
		});

		this.addCommand({
			id: 'create-character',
			name: 'Create new Fabula Ultima character',
			callback: () => void this.createCharacter(),
		});
		registerClipboardCommands(this);

		const sync = () => this.sync();
		this.registerEvent(this.app.workspace.on('file-open', sync));
		this.registerEvent(this.app.workspace.on('active-leaf-change', sync));
		this.registerEvent(this.app.metadataCache.on('changed', sync));
		this.app.workspace.onLayoutReady(sync);
	}

	async saveSettings() {
		await this.saveData(this.settings);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			if (leaf.view instanceof SheetView) {
				updateCopyButton(leaf.view, this.settings.clipboardActions);
			}
		}
	}

	private sync() {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view?.file || !isSheet(this.app.metadataCache.getFileCache(view.file)?.frontmatter)) {
			return;
		}

		void view.leaf.setViewState({
			type: VIEW_TYPE,
			state: { file: view.file.path }
		});
	}

	/** Creates a character note next to the active file and opens it; sync() turns it into a sheet. */
	async createCharacter(frontmatter: Data = DEFAULTS, name = 'New character', body = '') {
		const activeFilePath = this.app.workspace.getActiveFile()?.path ?? '';
		const folder = this.app.fileManager.getNewFileParent(activeFilePath);
		const base = folder.isRoot() ? '' : `${folder.path}/`;
		let path = normalizePath(`${base}${name}.md`);

		for (let i = 1; this.app.vault.getAbstractFileByPath(path); i++) {
			path = normalizePath(`${base}${name} ${i}.md`);
		}

		const content = `---\n${stringifyYaml(frontmatter)}---\n${body ? `\n${body}\n` : ''}`;
		const file = await this.app.vault.create(path, content);

		await this.app.workspace.getLeaf(false).openFile(file);
	}
}

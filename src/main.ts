import { MarkdownView, normalizePath, Plugin, stringifyYaml } from 'obsidian';
import { DEFAULTS, isSheet, SheetView, VIEW_TYPE } from './sheet';

export default class FuSheetPlugin extends Plugin {
	onload() {
		this.registerView(VIEW_TYPE, (leaf) => new SheetView(leaf));

		this.addCommand({
			id: 'create-character',
			name: 'Create new Fabula Ultima character',
			callback: () => void this.createCharacter(),
		});

		const sync = () => this.sync();
		this.registerEvent(this.app.workspace.on('file-open', sync));
		this.registerEvent(this.app.workspace.on('active-leaf-change', sync));
		this.registerEvent(this.app.metadataCache.on('changed', sync));
		this.app.workspace.onLayoutReady(sync);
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

	private async createCharacter() {
		const activeFilePath = this.app.workspace.getActiveFile()?.path ?? '';
		const folder = this.app.fileManager.getNewFileParent(activeFilePath);
		const base = folder.isRoot() ? '' : `${folder.path}/`;
		let path = normalizePath(`${base}New character.md`);

		for (let i = 1; this.app.vault.getAbstractFileByPath(path); i++) {
			path = normalizePath(`${base}New character ${i}.md`);
		}

		const file = await this.app.vault.create(path, `---\n${stringifyYaml(DEFAULTS)}---\n`);

		await this.app.workspace.getLeaf(false).openFile(file);
	}
}

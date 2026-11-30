import { App, PluginSettingTab, Setting } from 'obsidian';
import type FuSheetPlugin from './main';

export interface Settings {
	clipboardActions: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	clipboardActions: true,
};

export class SettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: FuSheetPlugin) {
		super(app, plugin);
	}

	display() {
		this.containerEl.empty();

		new Setting(this.containerEl)
			.setName('Clipboard actions')
			.setDesc('Copy a character as YAML, and create characters from YAML in the clipboard (for using with external sources).')
			.addToggle((toggle) => toggle
				.setValue(this.plugin.settings.clipboardActions)
				.onChange(async (value) => {
					this.plugin.settings.clipboardActions = value;
					await this.plugin.saveSettings();
				}));
	}
}

import { App, PluginSettingTab, Setting, SettingDefinitionItem } from 'obsidian';
import type FuSheetPlugin from './main';

export interface Settings {
	clipboardActions: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	clipboardActions: true,
};

const CLIPBOARD_ACTIONS = {
	name: 'Clipboard actions',
	desc: 'Copy a character as YAML, and create characters from YAML in the clipboard (for using with external sources).',
};

export class SettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: FuSheetPlugin) {
		super(app, plugin);
	}

	/** Obsidian 1.13+: rendered by the app and included in settings search. */
	getSettingDefinitions(): SettingDefinitionItem<keyof Settings>[] {
		return [
			{
				...CLIPBOARD_ACTIONS,
				control: { type: 'toggle', key: 'clipboardActions', defaultValue: DEFAULT_SETTINGS.clipboardActions },
			},
		];
	}

	async setControlValue(key: string, value: unknown) {
		if (key === 'clipboardActions') {
			this.plugin.settings.clipboardActions = value === true;
		}
		// Not super's: saveSettings() also refreshes open sheets.
		await this.plugin.saveSettings();
	}

	/** Fallback for Obsidian before 1.13 (minAppVersion is lower); not called when definitions exist. */
	display() {
		this.containerEl.empty();

		new Setting(this.containerEl)
			.setName(CLIPBOARD_ACTIONS.name)
			.setDesc(CLIPBOARD_ACTIONS.desc)
			.addToggle((toggle) => toggle
				.setValue(this.plugin.settings.clipboardActions)
				.onChange(async (value) => {
					this.plugin.settings.clipboardActions = value;
					await this.plugin.saveSettings();
				}));
	}
}

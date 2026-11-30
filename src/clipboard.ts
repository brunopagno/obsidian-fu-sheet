import { Notice, parseYaml, stringifyYaml } from 'obsidian';
import type FuSheetPlugin from './main';
import { Data, readNoteBody, SheetView } from './sheet';

/*
 * Clipboard actions: copy a character as YAML (e.g. to paste into an LLM chat),
 * and create a character from YAML in the clipboard. All of it hides while the
 * "Clipboard actions" setting is off.
 */

export function registerClipboardCommands(plugin: FuSheetPlugin) {
	plugin.addCommand({
		id: 'copy-character-yaml',
		name: 'Copy character as YAML',
		checkCallback: (checking) => {
			const view = plugin.app.workspace.getActiveViewOfType(SheetView);
			if (!plugin.settings.clipboardActions || !view) {
				return false;
			}
			if (!checking) {
				void copyCharacter(view);
			}
			return true;
		},
	});

	plugin.addCommand({
		id: 'create-character-from-clipboard',
		name: 'Create character from clipboard',
		checkCallback: (checking) => {
			if (!plugin.settings.clipboardActions) {
				return false;
			}
			if (!checking) {
				void createCharacterFromClipboard(plugin);
			}
			return true;
		},
	});
}

/** "Copy as YAML" buttons on open sheets. */
const copyButtons = new WeakMap<SheetView, HTMLElement>();

/** Adds or removes the sheet's "Copy as YAML" button. */
export function updateCopyButton(view: SheetView, enabled: boolean) {
	const button = copyButtons.get(view);
	if (enabled && !button) {
		copyButtons.set(view, view.addAction('clipboard-copy', 'Copy as YAML', () => void copyCharacter(view)));
	} else if (!enabled && button) {
		button.remove();
		copyButtons.delete(view);
	}
}

/** The whole character, named after the file and with the note body as `notes`. */
async function copyCharacter(view: SheetView) {
	const file = view.file;
	if (!file) { return; }

	const data: Data = { name: file.basename, ...(JSON.parse(JSON.stringify(view.character)) as Data) };
	data.name = file.basename;
	delete data['fu-sheet'];
	const notes = await readNoteBody(view.app, file);
	if (notes) {
		data.notes = notes;
	}

	await navigator.clipboard.writeText(stringifyYaml(data));
	new Notice('Character copied as YAML');
}

/** The reverse of copyCharacter: `name` becomes the file name, `notes` the note body. */
async function createCharacterFromClipboard(plugin: FuSheetPlugin) {
	let data: unknown;
	try {
		data = parseYaml(withoutCodeFence(await navigator.clipboard.readText()));
	} catch {
		data = undefined;
	}
	if (typeof data !== 'object' || data === null || Array.isArray(data)) {
		new Notice('The clipboard does not contain a character in YAML');
		return;
	}

	const { name, notes, ...rest } = data as Data;
	// The marker goes first in the YAML, and is always true whatever the clipboard says.
	const frontmatter: Data = { 'fu-sheet': true, ...rest };
	frontmatter['fu-sheet'] = true;

	const fileName = typeof name === 'string' ? toFileName(name) : '';
	await plugin.createCharacter(frontmatter, fileName || undefined, typeof notes === 'string' ? notes : '');
}

/** LLMs usually wrap YAML in a ```yaml code block. */
function withoutCodeFence(text: string): string {
	const fenced = text.match(/```(?:ya?ml)?[^\n]*\n([\s\S]*?)```/i);
	return fenced?.[1] ?? text;
}

/** Drops characters that aren't allowed in note names. */
function toFileName(name: string): string {
	return name.replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim();
}

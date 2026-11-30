import { App, Component, FileView, getFrontMatterInfo, MarkdownRenderer, setIcon, TFile } from 'obsidian';

export type Data = Record<string, unknown>;

/** A character after `withDefaults`: these keys are guaranteed to hold an object or array. */
export interface Character extends Data {
	attributes: Data;
	classes: Data[];
	weapons: Data[];
	armor: Data;
	shield: Data;
	accessories: Data[];
	spells: Data[];
	bonds: Data[];
	inventory: Data[];
}

export const VIEW_TYPE = 'fu-sheet-view';

export const DEFAULTS: Character = {
	'fu-sheet': true,
	level: 5,
	identity: '',
	theme: '',
	origin: '',
	fabula: 3,
	zenit: 0,
	attributes: { mig: 8, dex: 8, ins: 8, wlp: 8 },
	classes: [],
	weapons: [],
	armor: { name: '', notes: '' },
	shield: { name: '', notes: '' },
	accessories: [],
	spells: [],
	bonds: [],
	inventory: [],
};

export const isSheet = (frontmatter: unknown) => (frontmatter as Data | undefined)?.['fu-sheet'] === true;

interface Field {
	key: string;
	label?: string;
	placeholder?: string;
	area?: boolean;
	redraw?: boolean;
}

const TRAITS: Field[] = [
	{ key: 'identity', label: 'Identity', placeholder: 'Who you are, in a short sentence' },
	{ key: 'theme', label: 'Theme', placeholder: 'Ambition, Anger, Belonging…' },
	{ key: 'origin', label: 'Origin', placeholder: 'Where you come from' },
];

const CLASS: Field[] = [
	{ key: 'name', label: 'Class' },
	{ key: 'level', label: 'Lvl', redraw: true },
	{ key: 'benefits', label: 'Free benefits', placeholder: '+5 HP, martial armor…' },
];

const SKILL: Field[] = [
	{ key: 'name', placeholder: 'Skill' },
	{ key: 'sl', placeholder: 'SL' },
	{ key: 'text', placeholder: 'Effect', area: true },
];

const WEAPON: Field[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'accuracy', label: 'Accuracy', placeholder: 'DEX + MIG' },
	{ key: 'damage', label: 'Damage', placeholder: 'HR + 6' },
	{ key: 'type', label: 'Type', placeholder: 'physical' },
	{ key: 'notes', label: 'Notes' },
];

const ARMOR: Field[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'notes', label: 'Notes', placeholder: 'DEF 10, Init −2' },
];

const SHIELD: Field[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'notes', label: 'Notes', placeholder: 'DEF +2' },
];

const SPELL: Field[] = [
	{ key: 'name', placeholder: 'Name' },
	{ key: 'mp', placeholder: 'MP' },
	{ key: 'target', placeholder: 'Targets' },
	{ key: 'duration', placeholder: 'Duration' },
	{ key: 'text', placeholder: 'Effect', area: true },
];
const SPELL_COLUMNS = ['Name', 'MP', 'Targets', 'Duration'];

const BOND_NAME: Field = { key: 'name', placeholder: 'Person, group or ideal' };

/** Accessories and inventory items. */
const NAME_NOTES: Field[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'notes', label: 'Notes' },
];

const ATTRIBUTES = { mig: 'Might', dex: 'Dexterity', ins: 'Insight', wlp: 'Willpower' };
const DICE = [6, 8, 10, 12];

/** Opposing emotions: a bond holds at most one of each pair. */
const EMOTION_PAIRS = [
	['admiration', 'inferiority'],
	['loyalty', 'mistrust'],
	['affection', 'hatred'],
];
const EMOTIONS = EMOTION_PAIRS.flat();

export class SheetView extends FileView {
	character: Character = withDefaults(undefined);
	/** Owns the rendered markdown previews; replaced on every render. */
	private previews = new Component();

	getViewType() { return VIEW_TYPE; }
	getIcon() { return 'scroll-text'; }
	getDisplayText() { return this.file?.basename ?? 'Fabula Ultima character sheet'; }

	async onOpen() {
		this.contentEl.addClass('fu-sheet');
		this.registerEvent(this.app.metadataCache.on('changed', (file) => {
			if (file === this.file && !sameData(this.read(), this.character)) {
				this.reload();
			}
		}));
	}

	async onLoadFile() { this.reload(); }

	async onUnloadFile() { this.contentEl.empty(); }

	async onRename(file: TFile) {
		await super.onRename(file);
		this.rerender();
	}

	// ------------------------------------------------------------ data

	private read(): Character {
		const frontmatter = this.file ? this.app.metadataCache.getFileCache(this.file)?.frontmatter : undefined;
		return withDefaults(frontmatter);
	}

	private reload() {
		this.character = this.read();
		this.rerender();
	}

	private save() {
		if (!this.file) { return; }

		void this.app.fileManager.processFrontMatter(this.file, (frontmatter: Data) => {
			for (const [key, value] of Object.entries(this.character)) {
				if (value === undefined) {
					delete frontmatter[key];
				} else {
					frontmatter[key] = JSON.parse(JSON.stringify(value)) as unknown;
				}
			}
		});
	}

	private saveAndRerender() {
		this.save();
		this.rerender();
	}

	private rerender() {
		const root = this.contentEl;
		const focusable = () => Array.from(root.querySelectorAll<HTMLElement>('input, textarea, select, button'));
		const focusedIndex = focusable().indexOf(activeDocument.activeElement as HTMLElement);
		const scrollTop = root.scrollTop;

		this.render(root);

		root.scrollTop = scrollTop;
		const target = focusable()[focusedIndex];
		if (target instanceof HTMLTextAreaElement) {
			target.parentElement?.addClass('is-editing');
		}
		target?.focus();
	}

	// ------------------------------------------------------------ sections

	private render(root: HTMLElement) {
		root.empty();
		this.removeChild(this.previews);
		this.previews = this.addChild(new Component());
		const sheet = root.createDiv('fu-inner');

		this.renderHeader(sheet);

		const columns = sheet.createDiv('fu-columns');
		const left = columns.createDiv('fu-column');
		this.renderTraits(left);
		this.renderBonds(left);

		const right = columns.createDiv('fu-column');
		this.renderAttributes(right);
		this.renderResources(right);

		this.renderClasses(sheet);
		this.renderEquipment(sheet);
		this.renderSpells(sheet);
		this.renderBackpack(sheet);
		void this.renderNotes(sheet);
	}

	private get level(): number {
		return Number(this.character.level) || 0;
	}

	private renderHeader(parent: HTMLElement) {
		const head = parent.createDiv('fu-head');
		head.createEl('h1', { cls: 'fu-name', text: this.file?.basename ?? '' });

		const badges = head.createDiv('fu-badges');
		this.badge(badges, 'level', 'Level', { solid: true, redraw: true });
		this.badge(badges, 'fabula', 'Fabula');
	}

	private renderTraits(parent: HTMLElement) {
		const body = tabbedSection(parent, 'Traits');
		this.fields(body.createDiv('fu-traits'), this.character, TRAITS);
	}

	private renderBonds(parent: HTMLElement) {
		const body = tabbedSection(parent, 'Bonds', 'fu-bonds');

		this.list(body, this.character.bonds, 'bond', (row, bond) => {
			const emotions = arrayAt<unknown>(bond, 'emotions');
			this.field(row, bond, BOND_NAME);

			const ticks = row.createDiv('fu-emotions');
			for (const pair of EMOTION_PAIRS) {
				const group = ticks.createDiv('fu-emotion-pair');
				for (const emotion of pair) {
					const tick = group.createEl('label', { cls: 'fu-tick' });
					const checkbox = tick.createEl('input', { type: 'checkbox' });
					checkbox.checked = emotions.includes(emotion);
					checkbox.onchange = () => {
						bond.emotions = toggleEmotion(emotions, emotion);
						this.saveAndRerender();
					};
					tick.appendText(emotion);
				}
			}

			const strength = emotions.length;
			row.createSpan({
				cls: strength ? 'fu-strength' : 'fu-strength is-zero',
				text: String(strength),
				attr: { title: 'Bond strength', 'aria-label': `Bond strength ${strength}` },
			});
		});
	}

	private renderEquipment(parent: HTMLElement) {
		const body = section(parent, 'Equipment');

		body.createEl('h4', { text: 'Weapons' });
		this.list(body, this.character.weapons, 'weapon', (row, weapon) => this.fields(row, weapon, WEAPON));

		const gear = body.createDiv('fu-gear');
		this.renderGear(gear, 'Armor', this.character.armor, ARMOR);
		this.renderGear(gear, 'Shield', this.character.shield, SHIELD);

		body.createEl('h4', { text: 'Accessories' });
		this.list(body, this.character.accessories, 'accessory', (row, accessory) => this.fields(row, accessory, NAME_NOTES));
	}

	private renderGear(parent: HTMLElement, title: string, item: Data, spec: Field[]) {
		const box = parent.createDiv();
		box.createEl('h4', { text: title });
		this.fields(box.createDiv('fu-row-fields'), item, spec);
	}

	private renderBackpack(parent: HTMLElement) {
		const body = section(parent, 'Backpack').createDiv('fu-backpack');
		const items = body.createDiv();
		this.list(items, this.character.inventory, 'item', (row, item) => this.fields(row, item, NAME_NOTES));
		this.badge(body, 'zenit', 'Zenit', { solid: true });
	}

	private renderAttributes(parent: HTMLElement) {
		const row = section(parent, 'Attributes').createDiv('fu-attributes');

		for (const [key, name] of Object.entries(ATTRIBUTES)) {
			const attribute = row.createEl('label', { cls: 'fu-attribute', attr: { title: name } });
			attribute.createSpan({ cls: 'fu-attribute-name', text: key });

			const select = attribute.createEl('select', { cls: 'dropdown', attr: { 'aria-label': name } });
			for (const size of DICE) {
				select.createEl('option', { value: String(size), text: `d${size}` });
			}
			select.value = String(diceSize(this.character.attributes[key]));
			select.onchange = () => {
				this.character.attributes[key] = Number(select.value);
				this.saveAndRerender();
			};
		}
	}

	/** HP, MP and IP, then the defenses. Placeholders show the value before bonuses. */
	private renderResources(parent: HTMLElement) {
		const body = section(parent, 'Stats');
		const { attributes } = this.character;

		const resources = [
			{ key: 'hp', label: 'HP', formula: 'MIG×5 + lvl + bonuses', base: diceSize(attributes.mig) * 5 + this.level },
			{ key: 'mp', label: 'MP', formula: 'WLP×5 + lvl + bonuses', base: diceSize(attributes.wlp) * 5 + this.level },
			{ key: 'ip', label: 'IP', formula: '6 + bonuses', base: 6 },
		];
		for (const resource of resources) {
			const row = body.createDiv(`fu-resource fu-${resource.key}`);
			row.createSpan({ cls: 'fu-resource-name', text: resource.label });
			const input = this.field(row, this.character, {
				key: resource.key,
				label: `${resource.formula}`,
				placeholder: String(resource.base),
				redraw: resource.key === 'hp',
			});

			const hp = this.character.hp;
			if (resource.key === 'hp' && hp !== undefined) {
				input.parentElement?.createSpan({ cls: 'fu-crisis', text: `Crisis ≤ ${Math.floor(Number(hp) / 2)}` });
			}
		}

		this.fields(body.createDiv('fu-defenses'), this.character, [
			{ key: 'def', label: 'Defense', placeholder: String(diceSize(attributes.dex)) },
			{ key: 'mdef', label: 'Magic defense', placeholder: String(diceSize(attributes.ins)) },
			{ key: 'init', label: 'Initiative mod.', placeholder: '0' },
		]);
	}

	private renderClasses(parent: HTMLElement) {
		const body = section(parent, 'Classes', 'fu-classes');
		const classes = this.character.classes;

		const total = classes.reduce((sum, characterClass) => sum + (Number(characterClass?.level) || 0), 0);
		body.createSpan({
			cls: total === this.level ? 'fu-banner-aside' : 'fu-banner-aside mod-warning',
			text: `${total} / ${this.level} levels`,
		});

		this.list(body, classes, 'class', (row, characterClass) => {
			this.fields(row, characterClass, CLASS);
			this.list(row.createDiv('fu-nested'), arrayAt<Data>(characterClass, 'skills'), 'skill', (skillRow, skill) => {
				this.fields(skillRow, skill, SKILL);
			});
		});
	}

	private renderSpells(parent: HTMLElement) {
		const body = section(parent, 'Spells', 'fu-spells');

		const headings = body.createDiv('fu-column-heads');
		for (const column of SPELL_COLUMNS) {
			headings.createSpan({ text: column });
		}

		this.list(body, this.character.spells, 'spell', (row, spell) => this.fields(row, spell, SPELL));
	}

	/** The note body (everything after the frontmatter), edited as plain text. */
	private async renderNotes(parent: HTMLElement) {
		const file = this.file;
		if (!file) { return; }

		const notes = section(parent, 'Notes').createDiv().createEl('textarea', {
			cls: 'fu-notes',
			attr: { placeholder: 'Backstory, session notes…', 'aria-label': 'Notes' },
		});

		notes.value = await readNoteBody(this.app, file);
		this.markdownArea(notes);

		notes.onchange = () => {
			const body = notes.value.trim();
			void this.app.vault.process(file, (current) => {
				const frontmatter = current.slice(0, getFrontMatterInfo(current).contentStart);
				return body ? `${frontmatter}\n${body}\n` : frontmatter;
			});
		};
	}

	// ------------------------------------------------------------ inputs

	private field(parent: HTMLElement, obj: Data, spec: Field) {
		const wrapper = parent.createEl('label', { cls: spec.area ? 'fu-field fu-area' : 'fu-field' });
		if (spec.label) {
			wrapper.createSpan({ cls: 'fu-label', text: spec.label });
		}

		const input = spec.area ? wrapper.createEl('textarea') : wrapper.createEl('input', { type: 'text' });
		input.placeholder = spec.placeholder ?? '';
		if (!spec.label) {
			input.ariaLabel = spec.placeholder ?? null;
		}
		this.bind(input, obj, spec.key, spec.redraw);
		if (input instanceof HTMLTextAreaElement) {
			this.markdownArea(input);
		}
		return input;
	}

	/**
	 * Shows the textarea's text as rendered markdown until it's clicked (or tabbed into),
	 * then swaps back to the raw text; leaving the textarea renders it again.
	 * Empty textareas stay as plain textareas so their placeholder shows.
	 */
	private markdownArea(textarea: HTMLTextAreaElement) {
		const container = textarea.parentElement;
		if (!container) { return; }

		const sourcePath = this.file?.path ?? '';
		const preview = container.createDiv({ cls: 'fu-preview markdown-rendered', attr: { tabindex: '0' } });

		const showPreview = () => {
			preview.empty();
			const text = textarea.value.trim();
			container.toggleClass('is-editing', !text);
			if (text) {
				void MarkdownRenderer.render(this.app, text, preview, sourcePath, this.previews);
			}
		};
		const edit = () => {
			container.addClass('is-editing');
			textarea.focus();
		};

		preview.addEventListener('click', (event) => {
			const link = (event.target as HTMLElement).closest('a');
			if (link?.hasClass('internal-link')) {
				event.preventDefault();
				void this.app.workspace.openLinkText(link.getAttr('data-href') ?? link.getAttr('href') ?? '', sourcePath, event.ctrlKey || event.metaKey);
			} else if (!link) {
				event.preventDefault();
				edit();
			}
		});
		preview.addEventListener('focus', edit);
		textarea.addEventListener('blur', showPreview);
		showPreview();
	}

	/** A round badge (level, Fabula points, zenit) bound to a top-level value. */
	private badge(parent: HTMLElement, key: string, caption: string, options: { solid?: boolean; redraw?: boolean } = {}) {
		const badge = parent.createEl('label', { cls: 'fu-badge' });
		const ring = badge.createSpan({ cls: options.solid ? 'fu-ring is-solid' : 'fu-ring' });
		const input = ring.createEl('input', { type: 'text', attr: { 'aria-label': caption } });
		this.bind(input, this.character, key, options.redraw);
		badge.createSpan({ cls: 'fu-badge-caption', text: caption });
	}

	/** Shows `obj[key]` in the input and saves it back on change. */
	private bind(input: HTMLInputElement | HTMLTextAreaElement, obj: Data, key: string, redraw = false) {
		input.value = displayValue(obj[key]);
		input.onchange = () => {
			obj[key] = parseValue(input.value);
			if (redraw) {
				this.saveAndRerender();
			} else {
				this.save();
			}
		};
	}

	private fields(parent: HTMLElement, obj: Data, specs: Field[]) {
		for (const spec of specs) {
			this.field(parent, obj, spec);
		}
	}

	private list(parent: HTMLElement, items: Data[], noun: string, renderItem: (row: HTMLElement, item: Data) => void) {
		items.forEach((entry, index) => {
			let item = entry;
			// A plain string in the YAML (`- Rope`) becomes an item with that name.
			if (typeof item !== 'object' || item === null) {
				item = items[index] = { name: String(item ?? '') };
			}

			const row = parent.createDiv('fu-row');
			renderItem(row.createDiv('fu-row-fields'), item);

			const remove = row.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': `Remove ${noun}` } });
			setIcon(remove, 'trash-2');
			remove.onclick = () => {
				items.splice(index, 1);
				this.saveAndRerender();
			};
		});

		button(parent, `+ ${capitalize(noun)}`, () => {
			items.push({});
			this.saveAndRerender();
		}, 'fu-add');
	}
}

// ------------------------------------------------------------ helpers

/** The note body: everything after the frontmatter. */
export async function readNoteBody(app: App, file: TFile): Promise<string> {
	const text = await app.vault.cachedRead(file);
	return text.slice(getFrontMatterInfo(text).contentStart).trim();
}

function withDefaults(frontmatter: Data | undefined): Character {
	const character: Data = { ...structuredClone(DEFAULTS), ...structuredClone(frontmatter ?? {}) };
	for (const [key, fallback] of Object.entries(DEFAULTS)) {
		if (typeof fallback === 'object' && fallback !== null && !sameShape(character[key], fallback)) {
			character[key] = structuredClone(fallback);
		}
	}
	// The loop above guarantees every object/array key of Character has the right shape.
	return character as Character;
}

/** `obj[key]` as an array, replacing it with an empty one if it isn't. */
function arrayAt<T>(obj: Data, key: string): T[] {
	const value = obj[key];
	if (Array.isArray(value)) {
		return value as T[];
	}
	const list: T[] = [];
	obj[key] = list;
	return list;
}

function sameShape(value: unknown, fallback: object): boolean {
	return typeof value === 'object' && value !== null && Array.isArray(value) === Array.isArray(fallback);
}

function sameData(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

function parseValue(text: string): string | number | undefined {
	const value = text.trim();
	if (value === '') {
		return undefined;
	}
	const number = Number(value);
	return Number.isFinite(number) ? number : value;
}

function displayValue(value: unknown): string {
	switch (typeof value) {
		case 'string': return value;
		case 'number':
		case 'boolean': return String(value);
		case 'object': return value === null ? '' : JSON.stringify(value);
		default: return '';
	}
}

function diceSize(value: unknown): number {
	return Number(String(value).replace(/^d/i, '')) || 8;
}

function toggleEmotion(current: unknown[], emotion: string): string[] {
	if (current.includes(emotion)) {
		return EMOTIONS.filter((e) => e !== emotion && current.includes(e));
	}
	const pair = EMOTION_PAIRS.find((p) => p.includes(emotion)) ?? [];
	return EMOTIONS.filter((e) => e === emotion || (current.includes(e) && !pair.includes(e)));
}

/** A bordered box with its title on a banner across the top edge. */
function section(parent: HTMLElement, title: string, cls = ''): HTMLElement {
	const el = parent.createDiv({ cls: ['fu-section', cls].filter(Boolean), attr: { 'aria-label': title } });
	el.createDiv({ cls: 'fu-banner', text: title });
	return el;
}

/** A bordered box with its title on a vertical tab down the left edge. */
function tabbedSection(parent: HTMLElement, title: string, cls = ''): HTMLElement {
	const el = parent.createDiv({ cls: ['fu-section', 'is-tabbed', cls].filter(Boolean), attr: { 'aria-label': title } });
	el.createDiv({ cls: 'fu-sidetab', attr: { 'aria-hidden': 'true' } }).createSpan({ text: title });
	return el;
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function button(parent: HTMLElement, text: string, onClick: () => void, cls = ''): HTMLButtonElement {
	const el = parent.createEl('button', { cls, text });
	el.onclick = onClick;
	return el;
}

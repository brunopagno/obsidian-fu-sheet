import { FileView, getFrontMatterInfo, setIcon, TFile } from 'obsidian';

type Data = Record<string, any>;

export const VIEW_TYPE = 'fu-sheet-view';

export const DEFAULTS: Data = {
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

const HEADER: Field[] = [
	{ key: 'identity', label: 'Identity', placeholder: 'Who you are, in a short sentence' },
	{ key: 'theme', label: 'Theme', placeholder: 'Ambition, Anger, Belonging…' },
	{ key: 'origin', label: 'Origin', placeholder: 'Where you come from' },
	{ key: 'level', label: 'Level', redraw: true },
	{ key: 'fabula', label: 'Fabula points' },
	{ key: 'zenit', label: 'Zenit' },
];

const CLASS: Field[] = [
	{ key: 'name', label: 'Class' },
	{ key: 'level', label: 'Level', redraw: true },
	{ key: 'benefits', label: 'Free benefits', placeholder: '+5 HP, martial armor…' },
];

const SKILL: Field[] = [
	{ key: 'name', label: 'Skill' },
	{ key: 'sl', label: 'SL' },
	{ key: 'text', label: 'Effect', area: true },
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
	{ key: 'name', label: 'Name' },
	{ key: 'mp', label: 'MP', placeholder: '10' },
	{ key: 'target', label: 'Target', placeholder: 'One creature' },
	{ key: 'duration', label: 'Duration', placeholder: 'Instantaneous' },
	{ key: 'text', label: 'Effect', area: true },
];

const BOND_NAME: Field = { key: 'name', placeholder: 'Person, group or ideal' };

/** Accessories and inventory items. */
const NAME_NOTES: Field[] = [
	{ key: 'name', label: 'Name' },
	{ key: 'notes', label: 'Notes' },
];

const ATTRIBUTES = { dex: 'Dexterity', ins: 'Insight', mig: 'Might', wlp: 'Willpower' };
const DICE = [6, 8, 10, 12];

/** Opposing emotions: a bond holds at most one of each pair. */
const EMOTION_PAIRS = [
	['admiration', 'inferiority'],
	['loyalty', 'mistrust'],
	['affection', 'hatred'],
];
const EMOTIONS = EMOTION_PAIRS.flat();

export class SheetView extends FileView {
	character: Data = {};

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

	private read(): Data {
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
					frontmatter[key] = JSON.parse(JSON.stringify(value));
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
		focusable()[focusedIndex]?.focus();
	}

	// ------------------------------------------------------------ sections

	private render(root: HTMLElement) {
		root.empty();
		const sheet = root.createDiv('fu-inner');

		this.renderHeader(sheet);

		const top = sheet.createDiv('fu-grid');
		this.renderAttributes(top);
		this.renderStats(top);

		this.renderClasses(sheet);
		this.renderEquipment(sheet);
		this.renderSpells(sheet);

		const bottom = sheet.createDiv('fu-grid');
		this.renderBonds(bottom);
		this.renderInventory(bottom);

		void this.renderNotes(sheet);
	}

	private get level(): number {
		return Number(this.character.level) || 0;
	}

	private renderHeader(parent: HTMLElement) {
		parent.createEl('h1', { text: this.file?.basename ?? '' });
		this.fields(parent.createDiv('fu-row-fields'), this.character, HEADER);
	}

	private renderAttributes(parent: HTMLElement) {
		const cards = section(parent, 'Attributes').createDiv('fu-attributes');

		for (const [key, name] of Object.entries(ATTRIBUTES)) {
			const card = cards.createDiv({ cls: 'fu-card', attr: { title: name } });
			card.createSpan({ cls: 'fu-attribute-name', text: key.toUpperCase() });

			const select = card.createEl('select', { cls: 'dropdown', attr: { 'aria-label': name } });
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

	private renderStats(parent: HTMLElement) {
		const { attributes } = this.character;
		// `base` is the value before bonuses, shown as the placeholder and in the hint.
		const stats = [
			{ key: 'hp', label: 'HP', formula: 'MIG × 5 + level + bonuses', base: diceSize(attributes.mig) * 5 + this.level },
			{ key: 'mp', label: 'MP', formula: 'WLP × 5 + level + bonuses', base: diceSize(attributes.wlp) * 5 + this.level },
			{ key: 'ip', label: 'IP', formula: '6 + bonuses', base: 6 },
			{ key: 'def', label: 'Defense', formula: 'DEX die (or armor value) + shield/bonuses', base: diceSize(attributes.dex) },
			{ key: 'mdef', label: 'M. defense', formula: 'INS die + armor/shield/bonuses', base: diceSize(attributes.ins) },
			{ key: 'init', label: 'Initiative', formula: 'Sum of armor/shield modifiers', base: 0 },
		];

		const cards = section(parent, 'Statistics').createDiv('fu-stats');
		for (const stat of stats) {
			const card = cards.createDiv('fu-card');
			const input = this.field(card, this.character, {
				key: stat.key,
				label: stat.label,
				placeholder: String(stat.base),
				redraw: true,
			});
			input.title = `${stat.formula} (${stat.base} before bonuses)`;

			const value = this.character[stat.key];
			if (value === undefined) {
				card.createDiv({ cls: 'fu-hint', text: `${stat.formula}. ${stat.base} before bonuses.` });
			} else if (stat.key === 'hp') {
				card.createDiv({ cls: 'fu-hint mod-warning', text: `Crisis ≤ ${Math.floor(Number(value) / 2)}` });
			}
		}
	}

	private renderClasses(parent: HTMLElement) {
		const body = section(parent, 'Classes');
		const classes: Data[] = this.character.classes;

		const total = classes.reduce((sum, characterClass) => sum + (Number(characterClass?.level) || 0), 0);
		body.createDiv({
			cls: total === this.level ? 'fu-hint' : 'fu-hint mod-warning',
			text: `Class levels: ${total} / ${this.level}`,
		});

		this.list(body, classes, 'class', (row, characterClass) => {
			this.fields(row, characterClass, CLASS);
			if (!Array.isArray(characterClass.skills)) {
				characterClass.skills = [];
			}
			this.list(row.createDiv('fu-nested'), characterClass.skills, 'skill', (skillRow, skill) => {
				this.fields(skillRow, skill, SKILL);
			});
		});
	}

	private renderEquipment(parent: HTMLElement) {
		const body = section(parent, 'Equipment');

		body.createEl('h4', { text: 'Weapons' });
		this.list(body, this.character.weapons, 'weapon', (row, weapon) => this.fields(row, weapon, WEAPON));

		const gear = body.createDiv('fu-grid');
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

	private renderSpells(parent: HTMLElement) {
		const body = section(parent, 'Spells');
		this.list(body, this.character.spells, 'spell', (row, spell) => this.fields(row, spell, SPELL));
	}

	private renderBonds(parent: HTMLElement) {
		const body = section(parent, 'Bonds');

		this.list(body, this.character.bonds, 'bond', (row, bond) => {
			if (!Array.isArray(bond.emotions)) {
				bond.emotions = [];
			}
			this.field(row, bond, BOND_NAME);
			row.createSpan({
				cls: 'fu-strength',
				text: String(bond.emotions.length),
				attr: { title: 'Bond strength', 'aria-label': 'Bond strength' },
			});

			const emotions = row.createDiv('fu-emotions');
			for (const pair of EMOTION_PAIRS) {
				const group = emotions.createDiv('fu-emotion-pair');
				for (const emotion of pair) {
					const active = bond.emotions.includes(emotion);
					button(group, emotion, () => {
						bond.emotions = toggleEmotion(bond.emotions, emotion);
						this.saveAndRerender();
					}, active ? 'mod-cta' : '');
				}
			}
		});
	}

	private renderInventory(parent: HTMLElement) {
		const body = section(parent, 'Inventory');
		this.list(body, this.character.inventory, 'item', (row, item) => this.fields(row, item, NAME_NOTES));
	}

	/** The note body (everything after the frontmatter), edited as plain text. */
	private async renderNotes(parent: HTMLElement) {
		const file = this.file;
		if (!file) { return; }

		const notes = section(parent, 'Notes').createEl('textarea', {
			cls: 'fu-notes',
			attr: { placeholder: 'Backstory, session notes…', 'aria-label': 'Notes' },
		});

		const text = await this.app.vault.cachedRead(file);
		notes.value = text.slice(getFrontMatterInfo(text).contentStart).trim();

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
		input.value = String(obj[spec.key] ?? '');
		input.placeholder = spec.placeholder ?? '';
		if (!spec.label) {
			input.ariaLabel = spec.placeholder ?? null;
		}

		input.onchange = () => {
			obj[spec.key] = parseValue(input.value);
			if (spec.redraw) {
				this.saveAndRerender();
			} else {
				this.save();
			}
		};
		return input;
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

		button(parent, `Add ${noun}`, () => {
			items.push({});
			this.saveAndRerender();
		});
	}
}

// ------------------------------------------------------------ helpers

function withDefaults(frontmatter: Data | undefined): Data {
	const character = { ...structuredClone(DEFAULTS), ...structuredClone(frontmatter ?? {}) };
	for (const [key, fallback] of Object.entries(DEFAULTS)) {
		if (typeof fallback === 'object' && !sameShape(character[key], fallback)) {
			character[key] = structuredClone(fallback);
		}
	}
	return character;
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

function diceSize(value: unknown): number {
	return Number(String(value).replace(/^d/i, '')) || 8;
}

function toggleEmotion(current: string[], emotion: string): string[] {
	if (current.includes(emotion)) {
		return current.filter((e) => e !== emotion);
	}
	const pair = EMOTION_PAIRS.find((p) => p.includes(emotion)) ?? [];
	const kept = current.filter((e) => !pair.includes(e));
	return EMOTIONS.filter((e) => e === emotion || kept.includes(e));
}

function section(parent: HTMLElement, title: string): HTMLElement {
	const el = parent.createDiv('fu-section');
	el.createEl('h3', { text: title });
	return el;
}

function button(parent: HTMLElement, text: string, onClick: () => void, cls = ''): HTMLButtonElement {
	const el = parent.createEl('button', { cls, text });
	el.onclick = onClick;
	return el;
}

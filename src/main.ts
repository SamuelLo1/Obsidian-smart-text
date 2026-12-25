import {
	Editor,
	MarkdownView,
	MarkdownFileInfo,
	Modal,
	Notice,
	Plugin,
	TFile,
	WorkspaceLeaf,
} from 'obsidian';

import { CustomSidebarView, VIEW_TYPE_SIDEBAR } from './view';

import {
	DEFAULT_SETTINGS,
	MyPluginSettings,
	SampleSettingTab,
} from './settings';
import minisearch from 'minisearch';
import { semanticSearch } from './search/search';

// Remember to rename these classes and interfaces!

/**
 * The plugin's entry point. Obsidian creates one instance of this class
 * when the plugin is enabled and calls {@link MyPlugin.onload}.
 */
export default class MyPlugin extends Plugin {
	/** The current settings, loaded in {@link MyPlugin.onload}. */
	settings!: MyPluginSettings;

	/**
	 * Called when the plugin is enabled. Register commands, views and
	 * event handlers here, so Obsidian can remove them when the plugin
	 * is disabled.
	 */
	async onload() {
		await this.loadSettings();

		/* search bar 
		TODO: add the actual search bar component view that renders and allows text
		current just implement the backend 
		
		*/ 
		this.addCommand({
			id: 'open-search-bar', 
			name: 'Open search bar',
			checkCallback: (checking: boolean) => {
				const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (markdownView) {
					if (!checking) {
						let currentFile : TFile | null = markdownView.file;
						new Notice(`Current file: ${currentFile?.basename}`);
						this.activateView();
						// TODO: open a side view

					}
					return true;
				}
				return false;
			}
		})

		this.registerView(
			VIEW_TYPE_SIDEBAR,
			(leaf) => new CustomSidebarView(leaf, { title: this.app.workspace.getActiveFile()?.basename ?? '', content: '', headings: [] })
		);

		const vaultFiles: TFile[] = this.app.vault.getMarkdownFiles();
		console.log('Vault files:', vaultFiles); 

		const documents = await Promise.all(
			vaultFiles.map(async (file, index) => {
			const content = await this.app.vault.cachedRead(file);
			return {
				id: index,
				path: file.path,
				basename: file.basename,
				content: content,
			};
      	}));
    
		console.log('Documents:', documents);
		// index search 
		let miniSearch = new minisearch({
			fields: ['basename', 'content'], 
			storeFields: ['basename']
		})

		miniSearch.addAll(documents); 
		let results = miniSearch.search('apple');
    
		console.log('Search results for "apple":', results);

		// semantic search via embeddings
		const semanticResults = await semanticSearch('apple', documents);
		console.log('Semantic search results for "apple":', semanticResults);

		// This creates an icon in the left ribbon.
		this.addRibbonIcon('dice', 'Sample', (_evt: MouseEvent) => {
			// Called when the user clicks the icon.
			new Notice('This is a notice!');
		});

		this.addRibbonIcon('dice', 'Greet', () => {
			new Notice('Hello, world!');
		});

		// This adds a status bar item to the bottom of the app. Does not work on mobile apps.
		const statusBarItemEl = this.addStatusBarItem();
		statusBarItemEl.setText('Status bar text');

		// This adds a simple command that can be triggered anywhere
		this.addCommand({
			id: 'open-modal-simple',
			name: 'Open modal (simple)',
			callback: () => {
				new SampleModal(this.app).open();
			},
		});
		// This adds an editor command that can perform some operation on the current editor instance
		this.addCommand({
			id: 'replace-selected',
			name: 'Replace selected content',
			editorCallback: (
				editor: Editor,
				_ctx: MarkdownView | MarkdownFileInfo,
			) => {
				editor.replaceSelection('Sample editor command');
			},
		});
		// This adds a complex command that can check whether the current state of the app allows execution of the command
		this.addCommand({
			id: 'open-modal-complex',
			name: 'Open modal (complex)',
			checkCallback: (checking: boolean) => {
				// Conditions to check
				const markdownView =
					this.app.workspace.getActiveViewOfType(MarkdownView);
				if (markdownView) {
					// If checking is true, we're simply "checking" if the command can be run.
					// If checking is false, then we want to actually perform the operation.
					if (!checking) {
						new SampleModal(this.app).open();
					}

					// This command will only show up in Command Palette when the check function returns true
					return true;
				}
				return false;
			},
		});

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new SampleSettingTab(this.app, this));

		// If the plugin hooks up any global DOM events (on parts of the app that doesn't belong to this plugin)
		// Using this function will automatically remove the event listener when this plugin is disabled.
		this.registerDomEvent(activeDocument, 'click', (_evt: MouseEvent) => {
			new Notice('Hello');
		});

		// When registering intervals, this function will automatically clear the interval when the plugin is disabled.
		this.registerInterval(
			window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000),
		);
		/* TODO: final processing can be an await function that awaits for all the semantic and regular search to return to compute final scores*/
	}

	/**
	 * Called when the plugin is disabled. Anything registered with the
	 * `register*` helpers is cleaned up automatically.
	 */
	onunload() {}


	async activateView() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null | undefined = null;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_SIDEBAR);

		if (leaves.length > 0) {
			// Reuse the existing leaf if the view is already open
			leaf = leaves[0];
		} else {
			// Create a new tab in the right sidebar (use getLeftLeaf(false) for left)
			leaf = workspace.getRightLeaf(false);
			if (leaf) {
				await leaf.setViewState({ type: VIEW_TYPE_SIDEBAR, active: true });
			}
		}

		// Reveal the leaf in case the sidebar is collapsed
		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}
	/**
	 * Loads the saved settings, filling in a default for every value that
	 * has not been saved yet.
	 */
	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<MyPluginSettings>,
		);
	}

	/** Saves the current settings to the plugin's `data.json`. */
	async saveSettings() {
		await this.saveData(this.settings);
	}

	
}

/** A modal that shows a short message, opened by the sample commands. */
class SampleModal extends Modal {
	onOpen() {
		const { contentEl } = this;
		contentEl.setText('Woah!');
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
